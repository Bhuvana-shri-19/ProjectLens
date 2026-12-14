/**
 * ProjectLens Evaluation Engine — Legacy Evaluation Adapter
 *
 * Detects whether a stored project record or evaluation object uses the
 * canonical v1 schema (projectlens-evaluation-v1) or legacy-v0 format,
 * normalizes records safely without mutating inputs, preserves original
 * legacy scores without fabricating v1 dimension scores, and redacts any
 * secret-like content.
 */

const {
  VERSIONS,
  getScoreLabel,
} = require('../config/rubricConfig');

const {
  calculateEvaluationMetrics,
} = require('../scoring/scoreCalculator');

const {
  redactSecrets,
} = require('../validators/evaluationValidator');

const {
  redactAllSecrets,
} = require('../inspection/repoInspector');

const LEGACY_SCHEMA_VERSION = 'legacy-v0';
const UNSUPPORTED_FORMAT = 'unsupported';

const LEGACY_SCORE_BREAKDOWN_KEYS = Object.freeze([
  'technicalDepth',
  'codeQuality',
  'functionality',
  'architecture',
  'innovation',
  'realWorldImpact',
  'resumeReadiness',
]);

const V1_ONLY_SECTIONS = Object.freeze([
  'evaluation_context',
  'repository_inspection',
  'dimension_scores',
  'overall_score',
  'technical_findings',
  'improvement_plan',
  'learning_recommendations',
  'evaluation_confidence.evaluated_weight_coverage',
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeString(value) {
  if (typeof value !== 'string') return value;
  return redactSecrets(redactAllSecrets(value));
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Safely deep-clones arbitrary record/evaluation data, strips prototype-pollution
 * keys, preserves Date/ObjectId-like IDs cleanly, and redacts secret strings.
 */
function sanitizeClone(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  // Handle Mongoose ObjectId or custom toHexString objects without mutating
  if (typeof value === 'object' && typeof value.toHexString === 'function') {
    return value.toHexString();
  }

  if (typeof value !== 'object') return null;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const clonedArr = value.map((item) => sanitizeClone(item, seen));
    seen.delete(value);
    return clonedArr;
  }

  const clonedObj = {};
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    clonedObj[key] = sanitizeClone(value[key], seen);
  }
  seen.delete(value);
  return clonedObj;
}

function normalizeFiniteScore(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0 || value > 100) return null;
  return value;
}

function sanitizeStringArray(arr) {
  if (!Array.isArray(arr)) return null;
  return arr
    .filter((item) => typeof item === 'string' && item.trim().length > 0)
    .map((item) => sanitizeString(item.trim()));
}

function isValidTimestamp(val) {
  if (val instanceof Date) return !Number.isNaN(val.getTime());
  if (typeof val === 'string' && val.trim()) return !Number.isNaN(Date.parse(val));
  return false;
}

function normalizeTimestamp(val) {
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? null : val.trim();
  }
  return null;
}

/**
 * Inspects an evaluation object (or record containing `.evaluation`) and
 * determines whether it is recognized v1 or legacy-v0.
 */
function detectEvaluationFormat(input) {
  const evalObj =
    isPlainObject(input) && 'evaluation' in input && !('schema_version' in input)
      ? input.evaluation
      : input;

  if (!isPlainObject(evalObj)) {
    return {
      format: LEGACY_SCHEMA_VERSION,
      is_v1: false,
      is_legacy: true,
      is_unsupported: false,
      schema_version: LEGACY_SCHEMA_VERSION,
      evaluation_format: LEGACY_SCHEMA_VERSION,
      source_schema_version: null,
      version_status: 'missing_or_malformed_evaluation',
    };
  }

  const rawVersion = evalObj.schema_version;

  if (rawVersion === VERSIONS.schemaVersion) {
    return {
      format: 'v1',
      is_v1: true,
      is_legacy: false,
      is_unsupported: false,
      schema_version: VERSIONS.schemaVersion,
      evaluation_format: 'v1',
      source_schema_version: VERSIONS.schemaVersion,
      version_status: 'recognized_v1',
    };
  }

  if (
    rawVersion === undefined ||
    rawVersion === null ||
    (typeof rawVersion === 'string' && rawVersion.trim() === '')
  ) {
    return {
      format: LEGACY_SCHEMA_VERSION,
      is_v1: false,
      is_legacy: true,
      is_unsupported: false,
      schema_version: LEGACY_SCHEMA_VERSION,
      evaluation_format: LEGACY_SCHEMA_VERSION,
      source_schema_version: null,
      version_status: 'missing_schema_version',
    };
  }

  const sanitizedVersion = sanitizeString(String(rawVersion).trim());
  return {
    format: UNSUPPORTED_FORMAT,
    is_v1: false,
    is_legacy: false,
    is_unsupported: true,
    schema_version: sanitizedVersion,
    evaluation_format: UNSUPPORTED_FORMAT,
    source_schema_version: sanitizedVersion,
    version_status: 'unsupported_schema_version',
  };
}

function isLegacyEvaluation(input) {
  return detectEvaluationFormat(input).is_legacy;
}

function isV1Evaluation(input) {
  return detectEvaluationFormat(input).is_v1;
}

function isUnsupportedEvaluation(input) {
  return detectEvaluationFormat(input).is_unsupported;
}

function normalizeLegacyEvaluationObject(rawEvaluation, unavailableFields) {
  if (!isPlainObject(rawEvaluation)) {
    unavailableFields.push('evaluation');
    return {
      evaluation: null,
      legacyScore: null,
    };
  }

  const cloned = sanitizeClone(rawEvaluation);

  const legacyScore = normalizeFiniteScore(
    typeof cloned.impressivenessScore === 'string' && cloned.impressivenessScore.trim() !== ''
      ? Number(cloned.impressivenessScore)
      : cloned.impressivenessScore
  );

  if (legacyScore === null) {
    unavailableFields.push('impressivenessScore');
  }

  if (typeof cloned.complexityLevel !== 'string' || !cloned.complexityLevel.trim()) {
    unavailableFields.push('complexityLevel');
  }
  if (typeof cloned.interviewerVerdict !== 'string' || !cloned.interviewerVerdict.trim()) {
    unavailableFields.push('interviewerVerdict');
  }
  if (typeof cloned.projectSummary !== 'string' || !cloned.projectSummary.trim()) {
    unavailableFields.push('projectSummary');
  }

  // Normalize scoreBreakdown safely without inventing missing sub-scores
  let normalizedBreakdown = null;
  if (isPlainObject(cloned.scoreBreakdown)) {
    normalizedBreakdown = {};
    for (const key of LEGACY_SCORE_BREAKDOWN_KEYS) {
      const val = normalizeFiniteScore(
        typeof cloned.scoreBreakdown[key] === 'string' && cloned.scoreBreakdown[key].trim() !== ''
          ? Number(cloned.scoreBreakdown[key])
          : cloned.scoreBreakdown[key]
      );
      if (val !== null) {
        normalizedBreakdown[key] = val;
      } else {
        normalizedBreakdown[key] = null;
        unavailableFields.push(`scoreBreakdown.${key}`);
      }
    }
  } else {
    unavailableFields.push('scoreBreakdown');
  }

  const strengths = sanitizeStringArray(cloned.strengths);
  if (strengths === null) unavailableFields.push('strengths');

  const weaknesses = sanitizeStringArray(cloned.weaknesses);
  if (weaknesses === null) unavailableFields.push('weaknesses');

  const improvementSuggestions = sanitizeStringArray(cloned.improvementSuggestions);
  if (improvementSuggestions === null) unavailableFields.push('improvementSuggestions');

  const resumePoints = sanitizeStringArray(cloned.resumePoints);
  if (resumePoints === null) unavailableFields.push('resumePoints');

  let interviewQuestions = null;
  if (Array.isArray(cloned.interviewQuestions)) {
    interviewQuestions = cloned.interviewQuestions
      .map((item) => {
        if (typeof item === 'string' && item.trim()) {
          return item.trim();
        }
        if (isPlainObject(item) && typeof item.question === 'string' && item.question.trim()) {
          return {
            question: item.question.trim(),
            expectedAnswer: typeof item.expectedAnswer === 'string' ? item.expectedAnswer.trim() : null,
            topic: typeof item.topic === 'string' ? item.topic.trim() : null,
          };
        }
        return null;
      })
      .filter(Boolean);
  } else {
    unavailableFields.push('interviewQuestions');
  }

  let evidence = null;
  if (Array.isArray(cloned.evidence)) {
    evidence = cloned.evidence
      .filter((item) => isPlainObject(item))
      .map((item) => ({
        file: typeof item.file === 'string' ? item.file.trim() : null,
        observation: typeof item.observation === 'string' ? item.observation.trim() : null,
        category: typeof item.category === 'string' ? item.category.trim() : null,
      }));
  } else {
    unavailableFields.push('evidence');
  }

  const evaluationLimitations = sanitizeStringArray(cloned.evaluationLimitations);
  if (evaluationLimitations === null) unavailableFields.push('evaluationLimitations');

  // Preserve any extra original legacy fields while normalizing known fields cleanly
  const normalizedLegacy = {
    ...cloned,
    schema_version: LEGACY_SCHEMA_VERSION,
    impressivenessScore: legacyScore,
    complexityLevel:
      typeof cloned.complexityLevel === 'string' && cloned.complexityLevel.trim()
        ? cloned.complexityLevel.trim()
        : null,
    interviewerVerdict:
      typeof cloned.interviewerVerdict === 'string' && cloned.interviewerVerdict.trim()
        ? cloned.interviewerVerdict.trim()
        : null,
    projectSummary:
      typeof cloned.projectSummary === 'string' && cloned.projectSummary.trim()
        ? cloned.projectSummary.trim()
        : null,
    scoreBreakdown: normalizedBreakdown,
    strengths: strengths ?? [],
    weaknesses: weaknesses ?? [],
    improvementSuggestions: improvementSuggestions ?? [],
    resumePoints: resumePoints ?? [],
    interviewQuestions: interviewQuestions ?? [],
    evidence: evidence ?? [],
    evaluationLimitations: evaluationLimitations ?? [],
  };

  return {
    evaluation: normalizedLegacy,
    legacyScore,
  };
}

function resolveV1MetricsSafely(v1Eval) {
  let overallScore = normalizeFiniteScore(v1Eval.overall_score);
  let coverage = normalizeFiniteScore(v1Eval?.evaluation_confidence?.evaluated_weight_coverage);
  let overallLabel = overallScore !== null ? getScoreLabel(overallScore) : null;

  if (overallScore === null && Array.isArray(v1Eval.dimension_scores)) {
    try {
      const calculated = calculateEvaluationMetrics(v1Eval.dimension_scores);
      overallScore = calculated.overall_score;
      coverage = calculated.evaluated_weight_coverage;
      overallLabel = calculated.overall_score_label;
    } catch {
      // Leave unavailable if incomplete
    }
  }

  return {
    overallScore,
    overallLabel,
    coverage,
  };
}

function extractRecordEnvelope(input) {
  const looksLikeRecord =
    isPlainObject(input) &&
    ('_id' in input ||
      'id' in input ||
      'evaluation' in input ||
      'projectName' in input ||
      'githubUrl' in input ||
      'repoInfo' in input ||
      'overallScore' in input);

  if (!looksLikeRecord) {
    return {
      isRecordEnvelope: false,
      id: null,
      projectName: null,
      githubUrl: null,
      repositoryOwner: null,
      repositoryName: null,
      repoInfo: {},
      recordOverallScore: null,
      createdAt: null,
      updatedAt: null,
      rawEvaluation: input,
    };
  }

  const rawId = input._id !== undefined ? input._id : input.id;
  const preservedId = sanitizeClone(rawId) ?? null;

  const repoInfo = isPlainObject(input.repoInfo) ? sanitizeClone(input.repoInfo) : {};
  const recordOverallScore = normalizeFiniteScore(input.overallScore);

  const createdAt = isValidTimestamp(input.createdAt) ? normalizeTimestamp(input.createdAt) : null;
  const updatedAt = isValidTimestamp(input.updatedAt) ? normalizeTimestamp(input.updatedAt) : null;

  return {
    isRecordEnvelope: true,
    id: preservedId,
    projectName:
      typeof input.projectName === 'string' && input.projectName.trim()
        ? sanitizeString(input.projectName.trim())
        : null,
    githubUrl:
      typeof input.githubUrl === 'string' && input.githubUrl.trim()
        ? sanitizeString(input.githubUrl.trim())
        : null,
    repositoryOwner:
      typeof input.repositoryOwner === 'string' && input.repositoryOwner.trim()
        ? sanitizeString(input.repositoryOwner.trim())
        : null,
    repositoryName:
      typeof input.repositoryName === 'string' && input.repositoryName.trim()
        ? sanitizeString(input.repositoryName.trim())
        : null,
    repoInfo,
    recordOverallScore,
    createdAt,
    updatedAt,
    rawEvaluation: 'evaluation' in input ? input.evaluation : null,
  };
}

/**
 * Safely normalizes either a stored MongoDB project record or a standalone
 * evaluation object (v1 or legacy-v0) without mutating inputs, fabricating
 * missing fields, or converting legacy scores into v1 weighted scores.
 */
function adaptEvaluation(input) {
  if (input === null || input === undefined || typeof input !== 'object' || Array.isArray(input) || input instanceof Date) {
    return {
      id: null,
      format: LEGACY_SCHEMA_VERSION,
      schema_version: LEGACY_SCHEMA_VERSION,
      evaluation_format: LEGACY_SCHEMA_VERSION,
      is_legacy: true,
      is_v1: false,
      is_unsupported: false,
      source_schema_version: null,
      version_status: 'invalid_or_empty_input',
      projectName: null,
      githubUrl: null,
      repositoryOwner: null,
      repositoryName: null,
      repoInfo: {},
      createdAt: null,
      updatedAt: null,
      score_summary: {
        display_score: null,
        score_label: null,
        score_source: 'unavailable',
        overall_score: null,
        evaluated_weight_coverage: null,
        is_v1_weighted_score: false,
      },
      legacy_evaluation: null,
      v1_evaluation: null,
      unavailable_fields: [...V1_ONLY_SECTIONS, 'evaluation'],
      compatibility_notes: [
        'Input record or evaluation was missing or malformed; returned safe empty legacy-v0 representation without fabricating data.',
      ],
    };
  }

  const envelope = extractRecordEnvelope(input);
  const detection = detectEvaluationFormat(
    envelope.isRecordEnvelope ? envelope.rawEvaluation : input
  );

  const unavailableFields = [];
  const compatibilityNotes = [];

  if (detection.is_v1) {
    const v1Clone = sanitizeClone(
      envelope.isRecordEnvelope ? envelope.rawEvaluation : input
    );
    const metrics = resolveV1MetricsSafely(v1Clone);

    if (metrics.overallScore === null) unavailableFields.push('overall_score');
    if (metrics.coverage === null) {
      unavailableFields.push('evaluation_confidence.evaluated_weight_coverage');
    }

    if (!isPlainObject(v1Clone?.project_understanding)) {
      unavailableFields.push('project_understanding');
      compatibilityNotes.push(
        'Structured project_understanding was not recorded in this earlier v1 evaluation and was not fabricated.'
      );
    }

    const missingInspectionMeta = [];
    for (const metaKey of [
      'inspection_metrics',
      'architecture_profile',
      'inspection_completeness',
      'confidence_assessment',
    ]) {
      if (!isPlainObject(v1Clone?.[metaKey])) {
        unavailableFields.push(metaKey);
        missingInspectionMeta.push(metaKey);
      }
    }
    if (missingInspectionMeta.length > 0) {
      compatibilityNotes.push(
        'Repository inspection completeness metadata was not recorded in this earlier v1 evaluation and was not fabricated.'
      );
    }

    return {
      id: envelope.id,
      format: 'v1',
      schema_version: VERSIONS.schemaVersion,
      evaluation_format: 'v1',
      is_legacy: false,
      is_v1: true,
      is_unsupported: false,
      source_schema_version: VERSIONS.schemaVersion,
      version_status: 'recognized_v1',
      projectName: envelope.projectName || v1Clone?.project?.name || null,
      githubUrl: envelope.githubUrl || v1Clone?.project?.repository_url || null,
      repositoryOwner: envelope.repositoryOwner,
      repositoryName: envelope.repositoryName,
      repoInfo: envelope.repoInfo,
      createdAt: envelope.createdAt,
      updatedAt: envelope.updatedAt,
      score_summary: {
        display_score: metrics.overallScore ?? envelope.recordOverallScore,
        score_label: metrics.overallLabel,
        score_source: metrics.overallScore !== null ? 'v1_weighted_rubric' : 'unavailable',
        overall_score: metrics.overallScore,
        evaluated_weight_coverage: metrics.coverage,
        is_v1_weighted_score: true,
      },
      legacy_evaluation: null,
      v1_evaluation: v1Clone,
      unavailable_fields: Array.from(new Set(unavailableFields)),
      compatibility_notes: compatibilityNotes,
    };
  }

  if (detection.is_unsupported) {
    return {
      id: envelope.id,
      format: UNSUPPORTED_FORMAT,
      schema_version: detection.source_schema_version,
      evaluation_format: UNSUPPORTED_FORMAT,
      is_legacy: false,
      is_v1: false,
      is_unsupported: true,
      source_schema_version: detection.source_schema_version,
      version_status: detection.version_status,
      projectName: envelope.projectName,
      githubUrl: envelope.githubUrl,
      repositoryOwner: envelope.repositoryOwner,
      repositoryName: envelope.repositoryName,
      repoInfo: envelope.repoInfo,
      createdAt: envelope.createdAt,
      updatedAt: envelope.updatedAt,
      score_summary: {
        display_score: null,
        score_label: null,
        score_source: 'unavailable',
        overall_score: null,
        evaluated_weight_coverage: null,
        is_v1_weighted_score: false,
      },
      legacy_evaluation: null,
      v1_evaluation: null,
      unavailable_fields: ['legacy_evaluation', 'v1_evaluation', ...V1_ONLY_SECTIONS],
      compatibility_notes: [
        `Evaluation uses unsupported schema_version "${detection.source_schema_version}" and cannot be treated as a valid v1 or legacy-v0 report.`,
      ],
    };
  }

  // Legacy-v0 normalization path (never invents v1 dimension scores or weighted metrics)
  for (const v1Field of V1_ONLY_SECTIONS) {
    unavailableFields.push(v1Field);
  }

  if (detection.version_status === 'missing_schema_version') {
    compatibilityNotes.push(
      'Evaluation had no schema_version field and was identified as legacy-v0.'
    );
  } else {
    compatibilityNotes.push(
      'Evaluation payload was missing or malformed; unavailable fields are documented rather than fabricated.'
    );
  }

  compatibilityNotes.push(
    'Original legacy scores are preserved; 10-dimension v1 scores and evaluated_weight_coverage are not available for legacy-v0 records.'
  );

  const rawEvalObj = envelope.isRecordEnvelope ? envelope.rawEvaluation : input;
  const { evaluation: normalizedLegacy, legacyScore } = normalizeLegacyEvaluationObject(
    rawEvalObj,
    unavailableFields
  );

  const displayScore = legacyScore !== null ? legacyScore : envelope.recordOverallScore;
  const scoreSource =
    legacyScore !== null
      ? 'legacy_impressiveness_score'
      : envelope.recordOverallScore !== null
      ? 'legacy_record_score'
      : 'unavailable';

  return {
    id: envelope.id,
    format: LEGACY_SCHEMA_VERSION,
    schema_version: LEGACY_SCHEMA_VERSION,
    evaluation_format: LEGACY_SCHEMA_VERSION,
    is_legacy: true,
    is_v1: false,
    is_unsupported: false,
    source_schema_version: detection.source_schema_version,
    version_status: detection.version_status,
    projectName: envelope.projectName,
    githubUrl: envelope.githubUrl,
    repositoryOwner: envelope.repositoryOwner,
    repositoryName: envelope.repositoryName,
    repoInfo: envelope.repoInfo,
    createdAt: envelope.createdAt,
    updatedAt: envelope.updatedAt,
    score_summary: {
      display_score: displayScore,
      score_label: normalizedLegacy?.complexityLevel ?? null,
      score_source: scoreSource,
      overall_score: null,
      evaluated_weight_coverage: null,
      is_v1_weighted_score: false,
    },
    legacy_evaluation: normalizedLegacy,
    v1_evaluation: null,
    unavailable_fields: Array.from(new Set(unavailableFields)),
    compatibility_notes: compatibilityNotes,
  };
}

function adaptEvaluationList(records) {
  if (!Array.isArray(records)) return [];
  return records.map((record) => adaptEvaluation(record));
}

module.exports = {
  LEGACY_SCHEMA_VERSION,
  UNSUPPORTED_FORMAT,
  LEGACY_SCORE_BREAKDOWN_KEYS,
  V1_ONLY_SECTIONS,
  detectEvaluationFormat,
  isLegacyEvaluation,
  isV1Evaluation,
  isUnsupportedEvaluation,
  adaptEvaluation,
  adaptEvaluationList,
};
