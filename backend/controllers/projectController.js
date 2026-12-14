const mongoose = require('mongoose');
const ProjectResult = require('../models/ProjectResult');
const { ensureDbConnected } = require('../utils/dbHelper');
const { VERSIONS } = require('../evaluation-engine/config/rubricConfig');
const { evaluateGithubRepository } = require('../evaluation-engine/services/evaluationService');
const {
  adaptEvaluation,
  adaptEvaluationList,
} = require('../evaluation-engine/adapters/legacyAdapter');
const { redactSecrets } = require('../evaluation-engine/validators/evaluationValidator');
const { redactAllSecrets } = require('../evaluation-engine/inspection/repoInspector');

const getRepositoryCoordinates = (githubUrl) => {
  try {
    const parsed = new URL(githubUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!owner || !repo) return null;
    return { owner, repo };
  } catch {
    return null;
  }
};

function sanitizeErrorMessage(message, fallback = 'Project analysis could not be completed.') {
  if (typeof message !== 'string' || !message.trim()) {
    return fallback;
  }
  return redactSecrets(redactAllSecrets(message.trim()));
}

function redactPayloadSecretsNonMutating(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return redactSecrets(redactAllSecrets(value));
  }
  if (typeof value !== 'object' || value instanceof Date) return value;
  if (typeof value.toHexString === 'function') return value;
  if (seen.has(value)) return value;
  seen.add(value);

  if (Array.isArray(value)) {
    const out = value.map((item) => redactPayloadSecretsNonMutating(item, seen));
    seen.delete(value);
    return out;
  }

  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = redactPayloadSecretsNonMutating(value[key], seen);
  }
  seen.delete(value);
  return out;
}

function buildAdapterInputRecord(project) {
  if (!project || typeof project !== 'object') return project;

  const hasEvalObj =
    project.evaluation && typeof project.evaluation === 'object' && !Array.isArray(project.evaluation);
  const topSchemaVersion =
    typeof project.schemaVersion === 'string' && project.schemaVersion.trim()
      ? project.schemaVersion.trim()
      : null;

  if (hasEvalObj) {
    if ('schema_version' in project.evaluation || !topSchemaVersion) {
      return project;
    }
    return {
      ...project,
      evaluation: {
        ...project.evaluation,
        schema_version: topSchemaVersion,
      },
    };
  }

  if (topSchemaVersion) {
    return {
      ...project,
      evaluation: {
        schema_version: topSchemaVersion,
        ...(project.overallScore !== undefined ? { overall_score: project.overallScore } : {}),
        ...(project.evaluatedWeightCoverage !== undefined
          ? { evaluation_confidence: { evaluated_weight_coverage: project.evaluatedWeightCoverage } }
          : {}),
      },
    };
  }

  return project;
}

const HISTORY_PROJECTION_EVAL_KEYS = new Set([
  'schema_version',
  'evaluation_status',
  'impressivenessScore',
  'complexityLevel',
  'overall_score',
  'evaluation_confidence',
]);

function isProjectedSummaryEvaluationOnly(evaluation) {
  if (!evaluation || typeof evaluation !== 'object' || Array.isArray(evaluation)) {
    return false;
  }
  const keys = Object.keys(evaluation);
  return keys.length > 0 && keys.every((k) => HISTORY_PROJECTION_EVAL_KEYS.has(k));
}

function isValidCompletedV1Result(result) {
  return Boolean(
    result &&
      typeof result === 'object' &&
      result.evaluation &&
      typeof result.evaluation === 'object' &&
      !Array.isArray(result.evaluation) &&
      result.evaluation.schema_version === VERSIONS.schemaVersion &&
      Array.isArray(result.evaluation.dimension_scores) &&
      result.scoring_metrics &&
      typeof result.scoring_metrics === 'object'
  );
}

function createProjectController(dependencies = {}) {
  const ProjectResultModel = dependencies.ProjectResult || ProjectResult;
  const checkDbConnected = dependencies.ensureDbConnected || ensureDbConnected;
  const runEvaluation = dependencies.evaluateGithubRepository || evaluateGithubRepository;
  const runAdaptEvaluation = dependencies.adaptEvaluation || adaptEvaluation;
  const runAdaptEvaluationList = dependencies.adaptEvaluationList || adaptEvaluationList;
  const isValidObjectId =
    dependencies.isValidObjectId || ((id) => mongoose.Types.ObjectId.isValid(id));

  const analyzeProject = async (req, res) => {
    try {
      if (!(await checkDbConnected(res))) return;

      if (!req.user || !req.user._id) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required to analyze a project.',
        });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { githubUrl } = body;
      const repository =
        typeof githubUrl === 'string'
          ? getRepositoryCoordinates(githubUrl.trim())
          : null;

      if (!repository) {
        return res.status(400).json({
          success: false,
          error: 'Provide a valid public GitHub repository URL (https://github.com/owner/repository).',
        });
      }

      const normalizedUrl = `https://github.com/${repository.owner}/${repository.repo}`;
      const targetRole = body.targetRole !== undefined ? body.targetRole : body.target_role;
      const experienceLevel =
        body.experienceLevel !== undefined ? body.experienceLevel : body.experience_level;

      // Always scope analysis and persistence strictly to req.user._id; ignore any req.body.userId
      const evaluationResult = await runEvaluation({
        githubUrl: normalizedUrl,
        targetRole,
        experienceLevel,
      });

      if (!isValidCompletedV1Result(evaluationResult)) {
        return res.status(502).json({
          success: false,
          error: 'The evaluation service returned an invalid or incomplete response.',
        });
      }

      const { evaluation, scoring_metrics: scoringMetrics, metadata } = evaluationResult;
      const repoMeta = metadata?.repository || {};
      const v1Project = evaluation.project || {};

      const rawOverall =
        scoringMetrics.overall_score !== undefined
          ? scoringMetrics.overall_score
          : evaluation.overall_score;

      const overallScore =
        typeof rawOverall === 'number' &&
        Number.isInteger(rawOverall) &&
        rawOverall >= 0 &&
        rawOverall <= 100
          ? rawOverall
          : null;

      const rawCoverage =
        scoringMetrics.evaluated_weight_coverage !== undefined
          ? scoringMetrics.evaluated_weight_coverage
          : evaluation.evaluation_confidence?.evaluated_weight_coverage;

      const evaluatedWeightCoverage =
        typeof rawCoverage === 'number' &&
        Number.isFinite(rawCoverage) &&
        rawCoverage >= 0 &&
        rawCoverage <= 100
          ? rawCoverage
          : null;

      const evalContext = evaluation.evaluation_context || {};
      const roleCtx = metadata?.role_context || {};
      const expCtx = metadata?.experience_context || {};

      const roleSelectionSource =
        roleCtx.role_selection_source ?? evalContext.role_selection_source ?? null;
      const experienceSelectionSource =
        expCtx.experience_selection_source ?? evalContext.experience_selection_source ?? null;

      const isProvisionalExperienceLevel =
        typeof expCtx.is_provisional === 'boolean'
          ? expCtx.is_provisional
          : experienceSelectionSource
          ? experienceSelectionSource === 'default_assessment'
          : null;

      const rawCommitSha = metadata?.commit_sha ?? repoMeta.commit_sha ?? null;
      const commitSha =
        typeof rawCommitSha === 'string' && rawCommitSha.trim() ? rawCommitSha.trim() : null;

      const evaluatedAt =
        metadata?.evaluated_at && !Number.isNaN(Date.parse(metadata.evaluated_at))
          ? new Date(metadata.evaluated_at)
          : null;

      const repoInfo = {
        name: repoMeta.name || v1Project.name || repository.repo,
        description:
          typeof v1Project.description === 'string' ? v1Project.description : null,
        language:
          repoMeta.primary_language ||
          (Array.isArray(v1Project.primary_languages) ? v1Project.primary_languages[0] : null) ||
          null,
      };

      let savedProject;
      try {
        savedProject = await ProjectResultModel.create({
          userId: req.user._id,
          projectName: repoMeta.name || v1Project.name || repository.repo,
          githubUrl: normalizedUrl,
          repositoryOwner: repoMeta.owner || repository.owner,
          repositoryName: repoMeta.name || repository.repo,
          repoInfo,
          evaluation,
          overallScore,
          schemaVersion:
            evaluation.schema_version || metadata?.schema_version || VERSIONS.schemaVersion,
          methodologyVersion: metadata?.methodology_version || VERSIONS.methodologyVersion,
          rubricVersion: metadata?.rubric_version || VERSIONS.rubricVersion,
          evaluatedWeightCoverage,
          targetRole: evalContext.target_role ?? roleCtx.target_role ?? null,
          experienceLevel: expCtx.experience_level ?? evalContext.experience_level ?? null,
          roleSelectionSource,
          experienceSelectionSource,
          isProvisionalExperienceLevel,
          commitSha,
          evaluatedAt,
          projectType:
            typeof evaluation.project_understanding?.project_type === 'string' &&
            evaluation.project_understanding.project_type.trim()
              ? evaluation.project_understanding.project_type.trim()
              : typeof v1Project.project_category === 'string' &&
                v1Project.project_category.trim()
              ? v1Project.project_category.trim()
              : null,
          architectureType: evaluation.architecture_profile?.architecture_type ?? null,
          inspectionCompleteness:
            evaluation.inspection_completeness &&
            typeof evaluation.inspection_completeness === 'object'
              ? {
                  status: evaluation.inspection_completeness.status ?? null,
                  layer_coverage_percentage:
                    evaluation.inspection_completeness.layer_coverage_percentage ?? null,
                  eligible_file_coverage_percentage:
                    evaluation.inspection_completeness.eligible_file_coverage_percentage ?? null,
                }
              : null,
          confidenceLevel: evaluation.evaluation_confidence?.level ?? null,
          evaluationStatus: evaluation.evaluation_status ?? null,
        });
      } catch (dbError) {
        const safeDbMessage = sanitizeErrorMessage(
          dbError?.message,
          'Unable to save project evaluation.'
        );
        console.error('Project persistence failed:', safeDbMessage);

        if (dbError?.name === 'ValidationError') {
          return res.status(400).json({
            success: false,
            error: 'Project evaluation data could not be stored due to validation constraints.',
          });
        }

        return res.status(503).json({
          success: false,
          error: 'Unable to save project evaluation due to a database error.',
        });
      }

      return res.status(201).json({
        success: true,
        data: {
          id: savedProject._id,
          repoInfo: savedProject.repoInfo,
          evaluation: savedProject.evaluation,
          createdAt: savedProject.createdAt,
        },
      });
    } catch (error) {
      const safeMessage = sanitizeErrorMessage(
        error?.message,
        'Project analysis could not be completed.'
      );
      console.error('Project analysis failed:', safeMessage);

      let status = 500;
      if (
        Number.isInteger(error?.statusCode) &&
        error.statusCode >= 400 &&
        error.statusCode < 600
      ) {
        status = error.statusCode;
      } else if (safeMessage && /not found/i.test(safeMessage)) {
        status = 404;
      }

      return res.status(status).json({
        success: false,
        error: safeMessage || 'Project analysis could not be completed.',
      });
    }
  };

  const getProjects = async (req, res) => {
    try {
      if (!(await checkDbConnected(res))) return;
      if (!req.user || !req.user._id) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required to view project history.',
        });
      }

      const projects = await ProjectResultModel.find({ userId: req.user._id })
        .select(
          'projectName projectType architectureType inspectionCompleteness confidenceLevel evaluationStatus githubUrl repositoryOwner repositoryName repoInfo overallScore schemaVersion methodologyVersion rubricVersion evaluatedWeightCoverage targetRole experienceLevel isProvisionalExperienceLevel evaluatedAt evaluation.schema_version evaluation.evaluation_status evaluation.impressivenessScore evaluation.complexityLevel evaluation.overall_score evaluation.evaluation_confidence.level evaluation.evaluation_confidence.evaluated_weight_coverage createdAt updatedAt'
        )
        .sort({ createdAt: -1 })
        .lean();

      const adapterInputs = projects.map(buildAdapterInputRecord);
      const evaluationViews = runAdaptEvaluationList(adapterInputs);

      const formattedProjects = projects.map((project, index) => {
        const safeProject = redactPayloadSecretsNonMutating(project);
        const evaluationView = evaluationViews[index];
        const summary = {
          project_name: safeProject.projectName || evaluationView?.projectName || null,
          project_type: safeProject.projectType ?? null,
          architecture_type: safeProject.architectureType ?? null,
          overall_score:
            evaluationView?.score_summary?.display_score ??
            (typeof safeProject.overallScore === 'number' ? safeProject.overallScore : null),
          inspection_completeness:
            safeProject.inspectionCompleteness &&
            typeof safeProject.inspectionCompleteness === 'object'
              ? safeProject.inspectionCompleteness
              : null,
          confidence_level:
            safeProject.confidenceLevel ??
            safeProject.evaluation?.evaluation_confidence?.level ??
            null,
          evaluation_status:
            safeProject.evaluationStatus ??
            safeProject.evaluation?.evaluation_status ??
            null,
        };

        // Strip internal summary projection if full evaluation was not part of history payload
        if (isProjectedSummaryEvaluationOnly(safeProject.evaluation)) {
          delete safeProject.evaluation;
        }
        return {
          ...safeProject,
          summary,
          evaluationView,
        };
      });

      return res.status(200).json({
        success: true,
        count: formattedProjects.length,
        data: formattedProjects,
      });
    } catch (error) {
      console.error('Fetch project history failed:', sanitizeErrorMessage(error?.message));
      return res.status(500).json({ success: false, error: 'Unable to retrieve project history.' });
    }
  };

  const getProjectById = async (req, res) => {
    try {
      if (!(await checkDbConnected(res))) return;
      if (!req.user || !req.user._id) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required to view this project.',
        });
      }

      const { id } = req.params;
      if (!isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid project ID.' });
      }

      const project = await ProjectResultModel.findOne({ _id: id, userId: req.user._id }).lean();
      if (!project) {
        return res.status(404).json({ success: false, error: 'Project not found.' });
      }

      const evaluationView = runAdaptEvaluation(buildAdapterInputRecord(project));
      const safeProject = redactPayloadSecretsNonMutating(project);

      return res.status(200).json({
        success: true,
        data: {
          ...safeProject,
          evaluationView,
        },
      });
    } catch (error) {
      console.error('Fetch project failed:', sanitizeErrorMessage(error?.message));
      return res.status(500).json({ success: false, error: 'Unable to retrieve this project.' });
    }
  };

  const deleteProject = async (req, res) => {
    try {
      if (!(await checkDbConnected(res))) return;
      if (!req.user || !req.user._id) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required to delete this project.',
        });
      }

      const { id } = req.params;
      if (!isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid project ID.' });
      }

      const project = await ProjectResultModel.findOneAndDelete({
        _id: id,
        userId: req.user._id,
      });
      if (!project) {
        return res.status(404).json({ success: false, error: 'Project not found.' });
      }

      return res.status(200).json({ success: true, message: 'Project deleted successfully.' });
    } catch (error) {
      console.error('Delete project failed:', sanitizeErrorMessage(error?.message));
      return res.status(500).json({ success: false, error: 'Unable to delete this project.' });
    }
  };

  return {
    analyzeProject,
    getProjects,
    getProjectById,
    deleteProject,
  };
}

const defaultHandlers = createProjectController();

module.exports = {
  ...defaultHandlers,
  createProjectController,
  getRepositoryCoordinates,
};
