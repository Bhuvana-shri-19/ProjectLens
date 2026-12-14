const assert = require('assert');
const { VERSIONS, DIMENSIONS, getScoreLabel } = require('../evaluation-engine/config/rubricConfig');
const { createProjectController } = require('./projectController');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function makeSampleEvaluationResult(overallScore = 82) {
  return {
    evaluation: {
      schema_version: VERSIONS.schemaVersion,
      evaluation_status: 'completed',
      project: {
        name: 'sample-repo',
        description: 'Sample full-stack repository',
        repository_url: 'https://github.com/example-org/sample-repo',
        primary_languages: ['JavaScript'],
        verified_technologies: ['Express', 'React'],
        project_category: 'Web Application',
        architecture_summary: 'Express API and React frontend.',
      },
      evaluation_context: {
        target_role: 'Full Stack Developer',
        role_selection_source: 'user_selected',
        experience_level: 'Fresher',
        experience_selection_source: 'default_assessment',
        role_inference_reason: null,
        evaluation_focus: 'Full-stack fundamentals',
      },
      repository_inspection: {
        inspection_status: 'completed',
        total_files_discovered: 8,
        candidate_files_identified: 5,
        files_inspected: [],
        files_excluded: [],
        areas_inspected: ['API controllers'],
        areas_not_verified: [],
        coverage_percentage: 62.5,
        inspection_summary: 'Inspected core source modules.',
        limitations: [],
      },
      project_assessment: {
        overall_summary: 'Clean implementation.',
        technical_maturity: 'Strong',
        role_readiness: 'Promising',
        experience_level_alignment: 'Matches Fresher baseline.',
        main_observation: 'Consistent structure.',
      },
      dimension_scores: DIMENSIONS.map((dim) => ({
        dimension_id: dim.id,
        dimension_name: dim.name,
        status: overallScore === null ? 'not_verifiable' : 'evaluated',
        weight: dim.weight,
        score: overallScore,
        score_label: overallScore === null ? null : getScoreLabel(overallScore),
        assessment: 'Assessed from inspected code.',
        evidence: [],
        strengths: [],
        weaknesses: [],
        confidence: 'medium',
      })),
      overall_score: overallScore,
      strengths: [],
      weaknesses: [],
      technical_findings: [],
      improvement_plan: [],
      learning_recommendations: [],
      interview_preparation: {
        likely_questions: [],
        technical_discussion_points: [],
        topics_to_revise: [],
      },
      resume_readiness: {
        status: 'good',
        summary: 'Strong sample project.',
        verified_resume_points: [],
        missing_information: [],
        suggested_improvements: [],
      },
      evaluation_confidence: {
        level: 'medium',
        evaluated_weight_coverage: overallScore === null ? null : 100,
        evidence_quality: 'moderate',
        reason: 'Inspected core files.',
      },
      limitations: [],
    },
    scoring_metrics: {
      overall_score: overallScore,
      overall_score_label: overallScore === null ? null : getScoreLabel(overallScore),
      evaluated_weight_coverage: overallScore === null ? null : 100,
    },
    metadata: {
      schema_version: VERSIONS.schemaVersion,
      methodology_version: VERSIONS.methodologyVersion,
      rubric_version: VERSIONS.rubricVersion,
      evaluated_at: overallScore === null ? null : '2026-12-10T09:59:55.000Z',
      commit_sha: overallScore === null ? null : 'cafebabe12345678',
      role_context: {
        target_role: 'Full Stack Developer',
        role_selection_source: 'user_selected',
      },
      experience_context: {
        experience_level: 'Fresher',
        experience_selection_source: 'default_assessment',
        is_provisional: true,
      },
      repository: {
        owner: 'example-org',
        name: 'sample-repo',
        primary_language: 'JavaScript',
        commit_sha: overallScore === null ? null : 'cafebabe12345678',
      },
    },
  };
}

async function runTests() {
  // 1 & 2 & 3 & 4 & 10. Successful v1 analysis, overallScore persistence, authenticated userId, spoofed userId ignored, exact response shape
  {
    let capturedEvalArgs = null;
    let capturedCreateDoc = null;
    const savedAt = new Date('2026-12-10T10:00:00.000Z');

    const controller = createProjectController({
      ensureDbConnected: () => true,
      evaluateGithubRepository: async (args) => {
        capturedEvalArgs = args;
        return makeSampleEvaluationResult(82);
      },
      ProjectResult: {
        create: async (doc) => {
          capturedCreateDoc = doc;
          return {
            _id: 'proj-123',
            ...doc,
            createdAt: savedAt,
          };
        },
      },
    });

    const req = {
      user: { _id: 'auth-user-1' },
      body: {
        githubUrl: 'https://github.com/example-org/sample-repo.git',
        userId: 'spoofed-attacker-id',
        targetRole: 'Full Stack Developer',
        experienceLevel: 'Junior Developer',
        // Spoofed client metadata must never override backend-computed values
        schemaVersion: 'spoofed-schema-v99',
        overallScore: 100,
        evaluatedWeightCoverage: 0,
        commitSha: 'spoofedsha',
        isProvisionalExperienceLevel: false,
      },
    };
    const res = createMockRes();

    await controller.analyzeProject(req, res);

    assert.strictEqual(res.statusCode, 201);
    assert.deepStrictEqual(capturedEvalArgs, {
      githubUrl: 'https://github.com/example-org/sample-repo',
      targetRole: 'Full Stack Developer',
      experienceLevel: 'Junior Developer',
    });

    // User-supplied userId and spoofed metadata never override backend values
    assert.strictEqual(capturedCreateDoc.userId, 'auth-user-1');
    assert.strictEqual(capturedCreateDoc.overallScore, 82);
    assert.strictEqual(capturedCreateDoc.projectName, 'sample-repo');
    assert.strictEqual(capturedCreateDoc.repositoryOwner, 'example-org');
    assert.strictEqual(capturedCreateDoc.repositoryName, 'sample-repo');
    assert.strictEqual(capturedCreateDoc.evaluation.schema_version, VERSIONS.schemaVersion);
    assert.strictEqual(capturedCreateDoc.schemaVersion, VERSIONS.schemaVersion);
    assert.strictEqual(capturedCreateDoc.methodologyVersion, VERSIONS.methodologyVersion);
    assert.strictEqual(capturedCreateDoc.rubricVersion, VERSIONS.rubricVersion);
    assert.strictEqual(capturedCreateDoc.evaluatedWeightCoverage, 100);
    assert.strictEqual(capturedCreateDoc.targetRole, 'Full Stack Developer');
    assert.strictEqual(capturedCreateDoc.experienceLevel, 'Fresher');
    assert.strictEqual(capturedCreateDoc.roleSelectionSource, 'user_selected');
    assert.strictEqual(capturedCreateDoc.experienceSelectionSource, 'default_assessment');
    assert.strictEqual(capturedCreateDoc.isProvisionalExperienceLevel, true);
    assert.strictEqual(capturedCreateDoc.commitSha, 'cafebabe12345678');
    assert.strictEqual(
      capturedCreateDoc.evaluatedAt.toISOString(),
      '2026-12-10T09:59:55.000Z'
    );

    // Exact API response shape preserved
    assert.deepStrictEqual(Object.keys(res.body).sort(), ['data', 'success']);
    assert.strictEqual(res.body.success, true);
    assert.deepStrictEqual(Object.keys(res.body.data).sort(), [
      'createdAt',
      'evaluation',
      'id',
      'repoInfo',
    ]);
    assert.strictEqual(res.body.data.id, 'proj-123');
    assert.strictEqual(res.body.data.createdAt, savedAt);
    assert.strictEqual(res.body.data.evaluation.overall_score, 82);
    console.log('1, 2, 3, 4 & 10. Successful v1 analysis, scoring persistence, auth userId, and response shape: PASS');
  }

  // 2b. Null overall_score persisted cleanly as overallScore: null when 0 dimensions evaluated
  {
    let capturedCreateDoc = null;
    const controller = createProjectController({
      ensureDbConnected: () => true,
      evaluateGithubRepository: async () => makeSampleEvaluationResult(null),
      ProjectResult: {
        create: async (doc) => {
          capturedCreateDoc = doc;
          return { _id: 'proj-null', ...doc, createdAt: new Date() };
        },
      },
    });

    const req = {
      user: { _id: 'auth-user-1' },
      body: { githubUrl: 'https://github.com/example-org/sample-repo' },
    };
    const res = createMockRes();
    await controller.analyzeProject(req, res);

    assert.strictEqual(res.statusCode, 201);
    assert.strictEqual(capturedCreateDoc.overallScore, null);
    assert.strictEqual(capturedCreateDoc.evaluatedWeightCoverage, null);
    assert.strictEqual(capturedCreateDoc.commitSha, null);
    assert.strictEqual(capturedCreateDoc.evaluatedAt, null);
    console.log('2b. Null overall_score and nullable metadata persisted safely: PASS');
  }

  // 5. Invalid inputs rejected without calling evaluation or saving records
  {
    let evalCalls = 0;
    let createCalls = 0;
    const controller = createProjectController({
      ensureDbConnected: () => true,
      evaluateGithubRepository: async () => {
        evalCalls += 1;
        return makeSampleEvaluationResult(80);
      },
      ProjectResult: {
        create: async () => {
          createCalls += 1;
          return {};
        },
      },
    });

    const resUnauth = createMockRes();
    await controller.analyzeProject({ body: { githubUrl: 'https://github.com/a/b' } }, resUnauth);
    assert.strictEqual(resUnauth.statusCode, 401);

    const resBadUrl = createMockRes();
    await controller.analyzeProject(
      { user: { _id: 'u1' }, body: { githubUrl: 'http://evil.example.com/a/b' } },
      resBadUrl
    );
    assert.strictEqual(resBadUrl.statusCode, 400);
    assert.strictEqual(resBadUrl.body.success, false);
    assert.strictEqual(evalCalls, 0);
    assert.strictEqual(createCalls, 0);
    console.log('5. Invalid inputs rejected before evaluation or persistence: PASS');
  }

  // 6. Evaluation service failure does not save a record (and redacts secrets)
  {
    let createCalls = 0;
    const syntheticSecret = 'gsk_ControllerLeakGuardSecret12345678';

    for (const [statusCode, msg] of [
      [400, 'Unsupported target role "BadRole".'],
      [422, 'Repository is empty or contains no safe inspectable source files.'],
      [429, 'Groq API rate limit exceeded.'],
      [502, `Validation failed near token ${syntheticSecret}`],
      [500, 'Deterministic score calculation failed.'],
    ]) {
      const controller = createProjectController({
        ensureDbConnected: () => true,
        evaluateGithubRepository: async () => {
          const err = new Error(msg);
          err.statusCode = statusCode;
          throw err;
        },
        ProjectResult: {
          create: async () => {
            createCalls += 1;
            return {};
          },
        },
      });

      const res = createMockRes();
      await controller.analyzeProject(
        { user: { _id: 'u1' }, body: { githubUrl: 'https://github.com/example-org/sample-repo' } },
        res
      );
      assert.strictEqual(res.statusCode, statusCode);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.includes(syntheticSecret), false, 'Secret leaked in error response!');
    }

    assert.strictEqual(createCalls, 0);
    console.log('6. Evaluation service failures never create records and redact secrets: PASS');
  }

  // 7. Incomplete / non-v1 evaluation returned by service is never saved
  {
    let createCalls = 0;
    const controller = createProjectController({
      ensureDbConnected: () => true,
      evaluateGithubRepository: async () => ({
        evaluation: { impressivenessScore: 90 }, // missing v1 schema_version & dimension_scores
      }),
      ProjectResult: {
        create: async () => {
          createCalls += 1;
          return {};
        },
      },
    });

    const res = createMockRes();
    await controller.analyzeProject(
      { user: { _id: 'u1' }, body: { githubUrl: 'https://github.com/example-org/sample-repo' } },
      res
    );

    assert.strictEqual(res.statusCode, 502);
    assert.strictEqual(res.body.success, false);
    assert.strictEqual(createCalls, 0);
    console.log('7. Invalid evaluation response is never saved: PASS');
  }

  // 8. Database unavailable behavior (both readiness guard & create() DB failure)
  {
    let evalCalls = 0;
    const controllerDisconnected = createProjectController({
      ensureDbConnected: (res) => {
        res.status(503).json({ success: false, error: 'Database connection unavailable.' });
        return false;
      },
      evaluateGithubRepository: async () => {
        evalCalls += 1;
        return makeSampleEvaluationResult(80);
      },
    });

    const resDisconnected = createMockRes();
    await controllerDisconnected.analyzeProject(
      { user: { _id: 'u1' }, body: { githubUrl: 'https://github.com/example-org/sample-repo' } },
      resDisconnected
    );
    assert.strictEqual(resDisconnected.statusCode, 503);
    assert.strictEqual(evalCalls, 0);

    const controllerDbCrash = createProjectController({
      ensureDbConnected: () => true,
      evaluateGithubRepository: async () => makeSampleEvaluationResult(80),
      ProjectResult: {
        create: async () => {
          throw new Error('mongodb+srv://user:SecretDBPass99@cluster.invalid/db connection lost');
        },
      },
    });
    const resDbCrash = createMockRes();
    await controllerDbCrash.analyzeProject(
      { user: { _id: 'u1' }, body: { githubUrl: 'https://github.com/example-org/sample-repo' } },
      resDbCrash
    );
    assert.strictEqual(resDbCrash.statusCode, 503);
    assert.strictEqual(resDbCrash.body.success, false);
    assert.strictEqual(resDbCrash.body.error.includes('SecretDBPass99'), false);
    console.log('8. Database unavailable and persistence failure handling: PASS');
  }

  // 9. List, detail, and delete remain strictly user-scoped
  {
    const queriesSeen = [];
    const controller = createProjectController({
      ensureDbConnected: () => true,
      isValidObjectId: (id) => /^[0-9a-f]{24}$/i.test(id),
      ProjectResult: {
        find(filter) {
          queriesSeen.push({ op: 'find', filter });
          return {
            select() {
              return this;
            },
            sort() {
              return this;
            },
            async lean() {
              return [{ _id: '66f1a2b3c4d5e6f708091011', projectName: 'Mine', overallScore: 82 }];
            },
          };
        },
        findOne(filter) {
          queriesSeen.push({ op: 'findOne', filter });
          return {
            async lean() {
              return filter.userId === 'user-A' && filter._id === '66f1a2b3c4d5e6f708091011'
                ? { _id: filter._id, userId: 'user-A', projectName: 'Mine' }
                : null;
            },
          };
        },
        async findOneAndDelete(filter) {
          queriesSeen.push({ op: 'findOneAndDelete', filter });
          return filter.userId === 'user-A' && filter._id === '66f1a2b3c4d5e6f708091011'
            ? { _id: filter._id }
            : null;
        },
      },
    });

    const resList = createMockRes();
    await controller.getProjects({ user: { _id: 'user-A' } }, resList);
    assert.strictEqual(resList.statusCode, 200);
    assert.strictEqual(resList.body.count, 1);
    assert.deepStrictEqual(queriesSeen[0], { op: 'find', filter: { userId: 'user-A' } });

    // User-B cannot fetch User-A's project
    const resOtherGet = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'user-B' }, params: { id: '66f1a2b3c4d5e6f708091011' } },
      resOtherGet
    );
    assert.strictEqual(resOtherGet.statusCode, 404);
    assert.deepStrictEqual(queriesSeen[1], {
      op: 'findOne',
      filter: { _id: '66f1a2b3c4d5e6f708091011', userId: 'user-B' },
    });

    // User-B cannot delete User-A's project
    const resOtherDelete = createMockRes();
    await controller.deleteProject(
      { user: { _id: 'user-B' }, params: { id: '66f1a2b3c4d5e6f708091011' } },
      resOtherDelete
    );
    assert.strictEqual(resOtherDelete.statusCode, 404);
    assert.deepStrictEqual(queriesSeen[2], {
      op: 'findOneAndDelete',
      filter: { _id: '66f1a2b3c4d5e6f708091011', userId: 'user-B' },
    });

    // User-A can delete their own project
    const resOwnDelete = createMockRes();
    await controller.deleteProject(
      { user: { _id: 'user-A' }, params: { id: '66f1a2b3c4d5e6f708091011' } },
      resOwnDelete
    );
    assert.strictEqual(resOwnDelete.statusCode, 200);

    // Invalid ObjectId returns 400
    const resBadId = createMockRes();
    await controller.getProjectById({ user: { _id: 'user-A' }, params: { id: 'not-an-id' } }, resBadId);
    assert.strictEqual(resBadId.statusCode, 400);
    console.log('9. List, detail, and delete remain strictly user-scoped: PASS');
  }

  // 10. Step 3.3 — Legacy adapter integration in history (mixed legacy-v0, v1, unsupported) and detail routes
  {
    const syntheticSecret = 'gsk_LegacyControllerSecretNeverExpose123456';
    const legacyDoc = {
      _id: '66f1a2b3c4d5e6f708091111',
      userId: 'user-A',
      projectName: 'legacy-app',
      githubUrl: 'https://github.com/example-org/legacy-app',
      repositoryOwner: 'example-org',
      repositoryName: 'legacy-app',
      repoInfo: { name: 'legacy-app', language: 'JavaScript', stars: 4 },
      overallScore: 84,
      schemaVersion: null,
      evaluation: {
        impressivenessScore: 84,
        complexityLevel: 'Intermediate',
        projectSummary: 'Legacy CRUD app',
        strengths: ['Good structure'],
        weaknesses: ['Missing tests'],
        scoreBreakdown: {
          technicalDepth: 84,
          codeQuality: 85,
          functionality: 88,
          architecture: 82,
          innovation: 76,
          realWorldImpact: 80,
          resumeReadiness: 85,
        },
      },
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    };

    const legacyLeakyDoc = {
      ...legacyDoc,
      _id: '66f1a2b3c4d5e6f708091199',
      evaluation: {
        ...legacyDoc.evaluation,
        projectSummary: `Connected with key ${syntheticSecret}`,
      },
    };

    const v1Eval = makeSampleEvaluationResult(88).evaluation;
    const v1Doc = {
      _id: '66f1a2b3c4d5e6f708092222',
      userId: 'user-A',
      projectName: 'v1-app',
      githubUrl: 'https://github.com/example-org/v1-app',
      repositoryOwner: 'example-org',
      repositoryName: 'v1-app',
      repoInfo: { name: 'v1-app', language: 'TypeScript' },
      overallScore: 88,
      schemaVersion: VERSIONS.schemaVersion,
      methodologyVersion: VERSIONS.methodologyVersion,
      rubricVersion: VERSIONS.rubricVersion,
      evaluatedWeightCoverage: 100,
      targetRole: 'Full Stack Developer',
      experienceLevel: 'Fresher',
      isProvisionalExperienceLevel: true,
      evaluatedAt: '2026-12-09T12:00:00.000Z',
      evaluation: v1Eval,
      createdAt: '2026-12-09T12:00:00.000Z',
      updatedAt: '2026-12-09T12:00:00.000Z',
    };

    const unsupportedDoc = {
      _id: '66f1a2b3c4d5e6f708093333',
      userId: 'user-A',
      projectName: 'future-v2-app',
      githubUrl: 'https://github.com/example-org/future-v2-app',
      repositoryOwner: 'example-org',
      repositoryName: 'future-v2-app',
      repoInfo: { name: 'future-v2-app', language: 'Go' },
      overallScore: 92,
      schemaVersion: 'projectlens-evaluation-v2',
      evaluation: {
        schema_version: 'projectlens-evaluation-v2',
        overall_score: 92,
        experimental: true,
      },
      createdAt: '2026-12-10T08:00:00.000Z',
      updatedAt: '2026-12-10T08:00:00.000Z',
    };

    // Simulate MongoDB summary projection for getProjects (partial projected evaluation scalars)
    const mixedHistoryProjected = [
      {
        _id: legacyDoc._id,
        projectName: legacyDoc.projectName,
        githubUrl: legacyDoc.githubUrl,
        repositoryOwner: legacyDoc.repositoryOwner,
        repositoryName: legacyDoc.repositoryName,
        repoInfo: legacyDoc.repoInfo,
        overallScore: legacyDoc.overallScore,
        schemaVersion: legacyDoc.schemaVersion,
        createdAt: legacyDoc.createdAt,
        updatedAt: legacyDoc.updatedAt,
        evaluation: {
          impressivenessScore: 84,
          complexityLevel: 'Intermediate',
        },
      },
      {
        _id: v1Doc._id,
        projectName: v1Doc.projectName,
        githubUrl: v1Doc.githubUrl,
        repositoryOwner: v1Doc.repositoryOwner,
        repositoryName: v1Doc.repositoryName,
        repoInfo: v1Doc.repoInfo,
        overallScore: v1Doc.overallScore,
        schemaVersion: v1Doc.schemaVersion,
        methodologyVersion: v1Doc.methodologyVersion,
        rubricVersion: v1Doc.rubricVersion,
        evaluatedWeightCoverage: v1Doc.evaluatedWeightCoverage,
        targetRole: v1Doc.targetRole,
        experienceLevel: v1Doc.experienceLevel,
        isProvisionalExperienceLevel: v1Doc.isProvisionalExperienceLevel,
        evaluatedAt: v1Doc.evaluatedAt,
        createdAt: v1Doc.createdAt,
        updatedAt: v1Doc.updatedAt,
        evaluation: {
          schema_version: VERSIONS.schemaVersion,
          overall_score: 88,
          evaluation_confidence: { evaluated_weight_coverage: 100 },
        },
      },
      {
        _id: unsupportedDoc._id,
        projectName: unsupportedDoc.projectName,
        githubUrl: unsupportedDoc.githubUrl,
        repositoryOwner: unsupportedDoc.repositoryOwner,
        repositoryName: unsupportedDoc.repositoryName,
        repoInfo: unsupportedDoc.repoInfo,
        overallScore: unsupportedDoc.overallScore,
        schemaVersion: unsupportedDoc.schemaVersion,
        createdAt: unsupportedDoc.createdAt,
        updatedAt: unsupportedDoc.updatedAt,
        evaluation: {
          schema_version: 'projectlens-evaluation-v2',
          overall_score: 92,
        },
      },
    ];

    const docsById = new Map([
      [legacyDoc._id, legacyDoc],
      [legacyLeakyDoc._id, legacyLeakyDoc],
      [v1Doc._id, v1Doc],
      [unsupportedDoc._id, unsupportedDoc],
    ]);

    const controller = createProjectController({
      ensureDbConnected: () => true,
      isValidObjectId: (id) => /^[0-9a-f]{24}$/i.test(id),
      ProjectResult: {
        find(filter) {
          assert.strictEqual(filter.userId, 'user-A');
          return {
            select() {
              return this;
            },
            sort() {
              return this;
            },
            async lean() {
              return mixedHistoryProjected;
            },
          };
        },
        findOne(filter) {
          return {
            async lean() {
              if (filter.userId !== 'user-A') return null;
              return docsById.get(filter._id) || null;
            },
          };
        },
      },
    });

    // Mixed history test
    const resHistory = createMockRes();
    await controller.getProjects({ user: { _id: 'user-A' } }, resHistory);
    assert.strictEqual(resHistory.statusCode, 200);
    assert.strictEqual(resHistory.body.success, true);
    assert.strictEqual(resHistory.body.count, 3);

    const [histLegacy, histV1, histUnsupported] = resHistory.body.data;
    assert.strictEqual(histLegacy.projectName, 'legacy-app');
    assert.strictEqual(histLegacy.overallScore, 84);
    assert.strictEqual('evaluation' in histLegacy, false);
    assert.strictEqual(histLegacy.evaluationView.format, 'legacy-v0');
    assert.strictEqual(histLegacy.evaluationView.is_legacy, true);
    assert.strictEqual(histLegacy.evaluationView.score_summary.display_score, 84);

    assert.strictEqual(histV1.projectName, 'v1-app');
    assert.strictEqual(histV1.overallScore, 88);
    assert.strictEqual(histV1.evaluatedWeightCoverage, 100);
    assert.strictEqual('evaluation' in histV1, false);
    assert.strictEqual(histV1.evaluationView.format, 'v1');
    assert.strictEqual(histV1.evaluationView.is_v1, true);
    assert.strictEqual(histV1.evaluationView.score_summary.overall_score, 88);

    assert.strictEqual(histUnsupported.projectName, 'future-v2-app');
    assert.strictEqual('evaluation' in histUnsupported, false);
    assert.strictEqual(histUnsupported.evaluationView.format, 'unsupported');
    assert.strictEqual(histUnsupported.evaluationView.is_unsupported, true);
    assert.strictEqual(histUnsupported.evaluationView.v1_evaluation, null);
    assert.strictEqual(histUnsupported.evaluationView.legacy_evaluation, null);

    // Detail test: legacy-v0
    const beforeLegacy = JSON.stringify(legacyDoc);
    const resLegacyDetail = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'user-A' }, params: { id: legacyDoc._id } },
      resLegacyDetail
    );
    assert.strictEqual(resLegacyDetail.statusCode, 200);
    assert.deepStrictEqual(resLegacyDetail.body.data.evaluation, legacyDoc.evaluation);
    assert.strictEqual(resLegacyDetail.body.data.evaluationView.format, 'legacy-v0');
    assert.strictEqual(resLegacyDetail.body.data.evaluationView.legacy_evaluation.impressivenessScore, 84);
    assert.strictEqual(resLegacyDetail.body.data.evaluationView.v1_evaluation, null);
    assert.strictEqual(JSON.stringify(legacyDoc), beforeLegacy, 'Legacy doc was mutated!');

    // Detail test: v1
    const resV1Detail = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'user-A' }, params: { id: v1Doc._id } },
      resV1Detail
    );
    assert.strictEqual(resV1Detail.statusCode, 200);
    assert.deepStrictEqual(resV1Detail.body.data.evaluation, v1Doc.evaluation);
    assert.strictEqual(resV1Detail.body.data.evaluationView.format, 'v1');
    assert.strictEqual(resV1Detail.body.data.evaluationView.v1_evaluation.schema_version, VERSIONS.schemaVersion);
    assert.strictEqual(resV1Detail.body.data.evaluationView.legacy_evaluation, null);

    // Detail test: unsupported
    const resUnsupportedDetail = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'user-A' }, params: { id: unsupportedDoc._id } },
      resUnsupportedDetail
    );
    assert.strictEqual(resUnsupportedDetail.statusCode, 200);
    assert.deepStrictEqual(resUnsupportedDetail.body.data.evaluation, unsupportedDoc.evaluation);
    assert.strictEqual(resUnsupportedDetail.body.data.evaluationView.format, 'unsupported');
    assert.strictEqual(resUnsupportedDetail.body.data.evaluationView.v1_evaluation, null);
    assert.strictEqual(resUnsupportedDetail.body.data.evaluationView.legacy_evaluation, null);

    // Detail test: secret redaction on legacy payloads without mutating stored record
    const resLeaky = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'user-A' }, params: { id: legacyLeakyDoc._id } },
      resLeaky
    );
    assert.strictEqual(resLeaky.statusCode, 200);
    assert.strictEqual(JSON.stringify(resLeaky.body).includes(syntheticSecret), false);
    assert(legacyLeakyDoc.evaluation.projectSummary.includes(syntheticSecret), 'Stored doc mutated!');

    // Cross-user detail access still blocked (404)
    const resCrossUser = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'user-B' }, params: { id: v1Doc._id } },
      resCrossUser
    );
    assert.strictEqual(resCrossUser.statusCode, 404);
    console.log('10. Legacy adapter integration across history & detail (all 3 formats + secret safety): PASS');
  }

  // 11. Task 3 & 4: history API summary fields across enriched v1, old 17-key v1, and legacy-v0 without returning full evaluation
  {
    const enrichedEvalResult = makeSampleEvaluationResult(85);
    enrichedEvalResult.evaluation.project_understanding = {
      project_name: 'enriched-app',
      project_type: 'Full-stack SaaS',
    };
    enrichedEvalResult.evaluation.architecture_profile = {
      architecture_type: 'multi_area',
    };
    enrichedEvalResult.evaluation.inspection_completeness = {
      status: 'partial',
      layer_coverage_percentage: 100,
      eligible_file_coverage_percentage: 55.5,
    };

    const stored = [];
    const controller = createProjectController({
      ensureDbConnected: () => true,
      evaluateGithubRepository: async () => enrichedEvalResult,
      ProjectResult: {
        async create(doc) {
          const rec = { _id: '66f1a2b3c4d5e6f708092001', createdAt: new Date('2026-12-14T10:00:00.000Z'), ...doc };
          stored.push(rec);
          return rec;
        },
        find() {
          return {
            select() {
              return this;
            },
            sort() {
              return this;
            },
            async lean() {
              return [
                // 1) Enriched v1 history projection (no full evaluation.project_understanding)
                {
                  _id: '66f1a2b3c4d5e6f708092001',
                  userId: 'u-hist',
                  projectName: 'enriched-app',
                  projectType: 'Full-stack SaaS',
                  architectureType: 'multi_area',
                  overallScore: 85,
                  inspectionCompleteness: {
                    status: 'partial',
                    layer_coverage_percentage: 100,
                    eligible_file_coverage_percentage: 55.5,
                  },
                  confidenceLevel: 'medium',
                  evaluationStatus: 'completed',
                  schemaVersion: VERSIONS.schemaVersion,
                  evaluation: {
                    schema_version: VERSIONS.schemaVersion,
                    evaluation_status: 'completed',
                    overall_score: 85,
                    evaluation_confidence: { level: 'medium', evaluated_weight_coverage: 100 },
                  },
                },
                // 2) Old 17-key v1 record (no new summary columns)
                {
                  _id: '66f1a2b3c4d5e6f708092002',
                  userId: 'u-hist',
                  projectName: 'old-v1-app',
                  overallScore: 76,
                  schemaVersion: VERSIONS.schemaVersion,
                  evaluation: {
                    schema_version: VERSIONS.schemaVersion,
                    overall_score: 76,
                    evaluation_confidence: { evaluated_weight_coverage: 90 },
                  },
                },
                // 3) Legacy-v0 record
                {
                  _id: '66f1a2b3c4d5e6f708092003',
                  userId: 'u-hist',
                  projectName: 'legacy-app',
                  overallScore: 72,
                  schemaVersion: null,
                  evaluation: {
                    impressivenessScore: 72,
                    complexityLevel: 'Intermediate',
                  },
                },
              ];
            },
          };
        },
        findOne() {
          return {
            async lean() {
              return stored[0] || null;
            },
          };
        },
      },
    });

    const analyzeRes = createMockRes();
    await controller.analyzeProject(
      { user: { _id: 'u-hist' }, body: { githubUrl: 'https://github.com/example-org/enriched-app' } },
      analyzeRes
    );
    assert.strictEqual(analyzeRes.statusCode, 201);
    assert.strictEqual(stored[0].projectType, 'Full-stack SaaS');
    assert.strictEqual(stored[0].architectureType, 'multi_area');
    assert.strictEqual(stored[0].confidenceLevel, 'medium');
    assert.strictEqual(stored[0].evaluationStatus, 'completed');
    assert.strictEqual(stored[0].inspectionCompleteness.eligible_file_coverage_percentage, 55.5);

    const listRes = createMockRes();
    await controller.getProjects({ user: { _id: 'u-hist' } }, listRes);
    assert.strictEqual(listRes.statusCode, 200);
    assert.strictEqual(listRes.body.data.length, 3);

    const [histEnriched, histOldV1, histLegacy] = listRes.body.data;
    assert.strictEqual('evaluation' in histEnriched, false);
    assert.deepStrictEqual(histEnriched.summary, {
      project_name: 'enriched-app',
      project_type: 'Full-stack SaaS',
      architecture_type: 'multi_area',
      overall_score: 85,
      inspection_completeness: {
        status: 'partial',
        layer_coverage_percentage: 100,
        eligible_file_coverage_percentage: 55.5,
      },
      confidence_level: 'medium',
      evaluation_status: 'completed',
    });

    // Old 17-key v1 and legacy-v0 keep missing summary fields null without fabrication
    assert.strictEqual('evaluation' in histOldV1, false);
    assert.strictEqual(histOldV1.summary.project_name, 'old-v1-app');
    assert.strictEqual(histOldV1.summary.overall_score, 76);
    assert.strictEqual(histOldV1.summary.project_type, null);
    assert.strictEqual(histOldV1.summary.architecture_type, null);
    assert.strictEqual(histOldV1.summary.inspection_completeness, null);

    assert.strictEqual('evaluation' in histLegacy, false);
    assert.strictEqual(histLegacy.summary.project_name, 'legacy-app');
    assert.strictEqual(histLegacy.summary.overall_score, 72);
    assert.strictEqual(histLegacy.summary.project_type, null);
    assert.strictEqual(histLegacy.summary.architecture_type, null);
    assert.strictEqual(histLegacy.summary.inspection_completeness, null);
    assert.strictEqual(histLegacy.summary.confidence_level, null);
    assert.strictEqual(histLegacy.summary.evaluation_status, null);

    // Detail endpoint still returns full evaluation including project_understanding
    const detailRes = createMockRes();
    await controller.getProjectById(
      { user: { _id: 'u-hist' }, params: { id: '66f1a2b3c4d5e6f708092001' } },
      detailRes
    );
    assert.strictEqual(detailRes.statusCode, 200);
    assert.strictEqual(detailRes.body.data.evaluation.project_understanding.project_type, 'Full-stack SaaS');
    console.log('11. Task 3 & 4 history summary support across enriched v1, old v1, and legacy-v0: PASS');
  }

  console.log('ALL PROJECT CONTROLLER TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
