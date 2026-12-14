const assert = require('assert');
const { DIMENSIONS, VERSIONS, getScoreLabel } = require('../config/rubricConfig');
const {
  LEGACY_SCHEMA_VERSION,
  UNSUPPORTED_FORMAT,
  LEGACY_SCORE_BREAKDOWN_KEYS,
  detectEvaluationFormat,
  isLegacyEvaluation,
  isV1Evaluation,
  isUnsupportedEvaluation,
  adaptEvaluation,
  adaptEvaluationList,
} = require('./legacyAdapter');

function buildSampleLegacyEvaluation(overrides = {}) {
  return {
    impressivenessScore: 84,
    complexityLevel: 'Intermediate',
    interviewerVerdict: 'Strong CRUD foundation with clean separation of Express routes.',
    projectSummary: 'Task management web app built with Express and React.',
    strengths: ['Clear controller structure', 'Consistent HTTP status handling'],
    weaknesses: ['Missing automated test suite'],
    improvementSuggestions: ['Add Jest/Supertest integration tests'],
    resumePoints: ['Built REST API endpoints using Express and MongoDB'],
    interviewQuestions: [
      {
        question: 'How does authentication middleware protect project routes?',
        expectedAnswer: 'Verifies JWT bearer token and attaches user to req.user.',
        topic: 'Authentication',
      },
    ],
    scoreBreakdown: {
      technicalDepth: 82,
      codeQuality: 85,
      functionality: 88,
      architecture: 84,
      innovation: 78,
      realWorldImpact: 80,
      resumeReadiness: 86,
    },
    evidence: [
      {
        file: 'backend/controllers/projectController.js',
        observation: 'Handles project retrieval and deletion cleanly.',
        category: 'strength',
      },
    ],
    evaluationLimitations: ['Only sampled source files were reviewed.'],
    ...overrides,
  };
}

function buildSampleV1Evaluation(overrides = {}) {
  return {
    schema_version: VERSIONS.schemaVersion,
    evaluation_status: 'completed',
    project: {
      name: 'V1SampleApp',
      description: 'Modern Express API with automated tests.',
      repository_url: 'https://github.com/example-org/v1-sample-app',
      primary_languages: ['JavaScript'],
      verified_technologies: ['Express', 'Node.js'],
      project_category: 'Backend API',
      architecture_summary: 'Layered Express API architecture.',
    },
    evaluation_context: {
      target_role: 'Backend Developer',
      role_selection_source: 'user_selected',
      experience_level: 'Junior Developer',
      experience_selection_source: 'user_selected',
      role_inference_reason: null,
      evaluation_focus: 'Backend API design and reliability',
    },
    repository_inspection: {
      inspection_status: 'completed',
      total_files_discovered: 10,
      candidate_files_identified: 6,
      files_inspected: [],
      files_excluded: [],
      areas_inspected: ['API routes'],
      areas_not_verified: [],
      coverage_percentage: 60,
      inspection_summary: 'Inspected core backend routes.',
      limitations: [],
    },
    project_assessment: {
      overall_summary: 'Well-structured backend implementation.',
      technical_maturity: 'Strong',
      role_readiness: 'Promising',
      experience_level_alignment: 'Aligned with Junior Developer expectations.',
      main_observation: 'Clean API validation and tests.',
    },
    dimension_scores: DIMENSIONS.map((dim) => ({
      dimension_id: dim.id,
      dimension_name: dim.name,
      status: 'evaluated',
      weight: dim.weight,
      score: 78,
      score_label: getScoreLabel(78),
      assessment: 'Consistent implementation observed.',
      evidence: [],
      strengths: [],
      weaknesses: [],
      confidence: 'medium',
    })),
    overall_score: 78,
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
      summary: 'Strong backend portfolio artifact.',
      verified_resume_points: [],
      missing_information: [],
      suggested_improvements: [],
    },
    evaluation_confidence: {
      level: 'high',
      evaluated_weight_coverage: 100,
      evidence_quality: 'strong',
      reason: 'All dimensions evaluated.',
    },
    limitations: [],
    ...overrides,
  };
}

function runTests() {
  // 1 & 7 & 8. Valid legacy evaluation: preserves legacy scores, identifies legacy-v0, no invented v1 dimension scores
  {
    const legacy = buildSampleLegacyEvaluation();
    const adapted = adaptEvaluation(legacy);

    assert.strictEqual(adapted.schema_version, LEGACY_SCHEMA_VERSION);
    assert.strictEqual(adapted.evaluation_format, 'legacy-v0');
    assert.strictEqual(adapted.is_legacy, true);
    assert.strictEqual(adapted.is_v1, false);
    assert.strictEqual(adapted.v1_evaluation, null);
    assert.strictEqual(adapted.score_summary.display_score, 84);
    assert.strictEqual(adapted.score_summary.score_source, 'legacy_impressiveness_score');
    assert.strictEqual(adapted.score_summary.overall_score, null);
    assert.strictEqual(adapted.score_summary.evaluated_weight_coverage, null);
    assert.strictEqual(adapted.score_summary.is_v1_weighted_score, false);

    assert.strictEqual(adapted.legacy_evaluation.impressivenessScore, 84);
    for (const key of LEGACY_SCORE_BREAKDOWN_KEYS) {
      assert.strictEqual(
        adapted.legacy_evaluation.scoreBreakdown[key],
        legacy.scoreBreakdown[key]
      );
    }
    assert.strictEqual('dimension_scores' in adapted.legacy_evaluation, false);
    assert(adapted.unavailable_fields.includes('dimension_scores'));
    assert(adapted.unavailable_fields.includes('overall_score'));
    console.log('1, 7 & 8. Valid legacy evaluation & preserved legacy scores: PASS');
  }

  // 2. Valid v1 evaluation (standalone and wrapped in ProjectResult record)
  {
    const v1 = buildSampleV1Evaluation();
    const adaptedStandalone = adaptEvaluation(v1);

    assert.strictEqual(isV1Evaluation(v1), true);
    assert.strictEqual(isLegacyEvaluation(v1), false);
    assert.strictEqual(adaptedStandalone.schema_version, VERSIONS.schemaVersion);
    assert.strictEqual(adaptedStandalone.evaluation_format, 'v1');
    assert.strictEqual(adaptedStandalone.is_v1, true);
    assert.strictEqual(adaptedStandalone.is_legacy, false);
    assert.strictEqual(adaptedStandalone.legacy_evaluation, null);
    assert.strictEqual(adaptedStandalone.score_summary.display_score, 78);
    assert.strictEqual(adaptedStandalone.score_summary.score_label, 'Strong');
    assert.strictEqual(adaptedStandalone.score_summary.overall_score, 78);
    assert.strictEqual(adaptedStandalone.score_summary.evaluated_weight_coverage, 100);
    assert.strictEqual(adaptedStandalone.score_summary.is_v1_weighted_score, true);
    assert.strictEqual(adaptedStandalone.v1_evaluation.dimension_scores.length, 10);

    // Wrapped inside ProjectResult with overall_score: null -> calculated safely via scoreCalculator
    const v1WithoutOverall = buildSampleV1Evaluation({ overall_score: null });
    const record = {
      _id: '66f1a2b3c4d5e6f708091011',
      projectName: 'V1SampleApp',
      githubUrl: 'https://github.com/example-org/v1-sample-app',
      evaluation: v1WithoutOverall,
      createdAt: '2026-10-01T12:00:00.000Z',
    };
    const adaptedRecord = adaptEvaluation(record);
    assert.strictEqual(adaptedRecord.is_v1, true);
    assert.strictEqual(adaptedRecord.score_summary.overall_score, 78);
    assert.strictEqual(adaptedRecord.score_summary.evaluated_weight_coverage, 100);
    console.log('2. Valid v1 evaluation recognized and normalized: PASS');
  }

  // 3. Missing, null, and empty schema versions detected as legacy-v0
  {
    const missingVer = buildSampleLegacyEvaluation();
    delete missingVer.schema_version;
    const dMissing = detectEvaluationFormat(missingVer);
    assert.strictEqual(dMissing.format, 'legacy-v0');
    assert.strictEqual(dMissing.is_legacy, true);
    assert.strictEqual(dMissing.is_unsupported, false);
    assert.strictEqual(dMissing.schema_version, 'legacy-v0');
    assert.strictEqual(dMissing.version_status, 'missing_schema_version');

    const nullVer = buildSampleLegacyEvaluation({ schema_version: null });
    const dNull = detectEvaluationFormat(nullVer);
    assert.strictEqual(dNull.format, 'legacy-v0');
    assert.strictEqual(dNull.is_legacy, true);
    assert.strictEqual(dNull.is_unsupported, false);
    const adaptedNull = adaptEvaluation(nullVer);
    assert.strictEqual(adaptedNull.format, 'legacy-v0');
    assert.strictEqual(adaptedNull.legacy_evaluation.impressivenessScore, 84);

    const emptyVer = buildSampleLegacyEvaluation({ schema_version: '   ' });
    const dEmpty = detectEvaluationFormat(emptyVer);
    assert.strictEqual(dEmpty.format, 'legacy-v0');
    assert.strictEqual(dEmpty.is_legacy, true);
    assert.strictEqual(dEmpty.is_unsupported, false);
    const adaptedEmpty = adaptEvaluation(emptyVer);
    assert.strictEqual(adaptedEmpty.format, 'legacy-v0');
    assert.strictEqual(adaptedEmpty.legacy_evaluation.impressivenessScore, 84);
    console.log('3. Missing, null, and empty schema versions detected as legacy-v0: PASS');
  }

  // 4. Unknown future/unrecognized schema version treated as unsupported (never legacy or v1)
  {
    const futureRecord = {
      _id: 'rec-future-v2',
      projectName: 'FutureRepo',
      githubUrl: 'https://github.com/example-org/future-repo',
      repositoryOwner: 'example-org',
      repositoryName: 'future-repo',
      repoInfo: { name: 'future-repo', language: 'Rust', stars: 42 },
      overallScore: 93,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T11:00:00.000Z',
      evaluation: buildSampleV1Evaluation({
        schema_version: 'projectlens-evaluation-v2',
        overall_score: 93,
        impressivenessScore: 93,
      }),
    };

    const before = JSON.stringify(futureRecord);
    const detected = detectEvaluationFormat(futureRecord);
    assert.strictEqual(detected.format, UNSUPPORTED_FORMAT);
    assert.strictEqual(detected.is_v1, false);
    assert.strictEqual(detected.is_legacy, false);
    assert.strictEqual(detected.is_unsupported, true);
    assert.strictEqual(isUnsupportedEvaluation(futureRecord), true);
    assert.strictEqual(isLegacyEvaluation(futureRecord), false);
    assert.strictEqual(isV1Evaluation(futureRecord), false);
    assert.strictEqual(detected.version_status, 'unsupported_schema_version');
    assert.strictEqual(detected.source_schema_version, 'projectlens-evaluation-v2');

    const adapted = adaptEvaluation(futureRecord);
    assert.strictEqual(adapted.format, 'unsupported');
    assert.strictEqual(adapted.evaluation_format, 'unsupported');
    assert.strictEqual(adapted.is_legacy, false);
    assert.strictEqual(adapted.is_v1, false);
    assert.strictEqual(adapted.is_unsupported, true);
    assert.strictEqual(adapted.v1_evaluation, null);
    assert.strictEqual(adapted.legacy_evaluation, null);
    assert.strictEqual(adapted.score_summary.display_score, null);
    assert.strictEqual(adapted.score_summary.overall_score, null);
    assert.strictEqual(adapted.score_summary.score_source, 'unavailable');
    assert.strictEqual(adapted.id, 'rec-future-v2');
    assert.strictEqual(adapted.projectName, 'FutureRepo');
    assert.strictEqual(adapted.repositoryOwner, 'example-org');
    assert.strictEqual(adapted.createdAt, '2026-12-01T10:00:00.000Z');
    assert.strictEqual(adapted.updatedAt, '2026-12-01T11:00:00.000Z');
    assert(adapted.compatibility_notes.some((n) => /unsupported schema_version/i.test(n)));
    assert.strictEqual(JSON.stringify(futureRecord), before, 'Future record was mutated!');
    console.log('4. Unknown future schema version handled as unsupported without exposing data: PASS');
  }

  // 5. Missing legacy fields documented rather than fabricated
  {
    const partialLegacy = {
      impressivenessScore: 71,
      strengths: ['Clean API endpoints'],
    };
    const adapted = adaptEvaluation(partialLegacy);

    assert.strictEqual(adapted.is_legacy, true);
    assert.strictEqual(adapted.legacy_evaluation.impressivenessScore, 71);
    assert.strictEqual(adapted.legacy_evaluation.scoreBreakdown, null);
    assert.deepStrictEqual(adapted.legacy_evaluation.weaknesses, []);
    assert(adapted.unavailable_fields.includes('scoreBreakdown'));
    assert(adapted.unavailable_fields.includes('weaknesses'));
    assert(adapted.unavailable_fields.includes('interviewQuestions'));
    assert(adapted.unavailable_fields.includes('complexityLevel'));
    console.log('5. Missing legacy fields documented without fabrication: PASS');
  }

  // 6. Malformed legacy evaluations & primitive/null inputs handled without crashing
  {
    for (const bad of [null, undefined, 'broken', 42, [], new Date()]) {
      const adapted = adaptEvaluation(bad);
      assert.strictEqual(adapted.schema_version, 'legacy-v0');
      assert.strictEqual(adapted.is_legacy, true);
      assert.strictEqual(adapted.legacy_evaluation, null);
      assert.strictEqual(adapted.v1_evaluation, null);
      assert.strictEqual(adapted.score_summary.display_score, null);
    }

    const malformedObj = {
      _id: 'rec-malformed-1',
      projectName: 'Broken Legacy',
      githubUrl: 'https://github.com/example-org/broken',
      overallScore: 65,
      createdAt: 'not-a-valid-date',
      evaluation: {
        impressivenessScore: 999, // invalid score
        strengths: 'not-an-array',
        scoreBreakdown: { technicalDepth: 'bad', codeQuality: 74 },
        interviewQuestions: [{ question: 123 }, 'What does main() do?'],
      },
    };
    const adaptedMalformed = adaptEvaluation(malformedObj);
    assert.strictEqual(adaptedMalformed.id, 'rec-malformed-1');
    assert.strictEqual(adaptedMalformed.createdAt, null);
    assert.strictEqual(adaptedMalformed.legacy_evaluation.impressivenessScore, null);
    assert.strictEqual(adaptedMalformed.score_summary.display_score, 65);
    assert.strictEqual(adaptedMalformed.score_summary.score_source, 'legacy_record_score');
    assert.deepStrictEqual(adaptedMalformed.legacy_evaluation.interviewQuestions, ['What does main() do?']);
    assert.strictEqual(adaptedMalformed.legacy_evaluation.scoreBreakdown.technicalDepth, null);
    assert.strictEqual(adaptedMalformed.legacy_evaluation.scoreBreakdown.codeQuality, 74);
    console.log('6. Malformed legacy evaluation handled gracefully: PASS');
  }

  // 9. No mutation of input objects
  {
    const legacyRecord = {
      _id: '66f1a2b3c4d5e6f708091012',
      projectName: 'ImmutableProject',
      githubUrl: 'https://github.com/example-org/immutable',
      repositoryOwner: 'example-org',
      repositoryName: 'immutable',
      repoInfo: { name: 'immutable', language: 'TypeScript', stars: 12 },
      evaluation: buildSampleLegacyEvaluation(),
      overallScore: 84,
      createdAt: '2026-09-15T10:20:30.000Z',
      updatedAt: '2026-09-15T10:25:00.000Z',
    };
    const before = JSON.stringify(legacyRecord);
    const adapted = adaptEvaluation(legacyRecord);
    adapted.legacy_evaluation.strengths.push('MUTATED');
    adapted.repoInfo.stars = 999;
    const after = JSON.stringify(legacyRecord);

    assert.strictEqual(after, before, 'Original record was mutated!');
    console.log('9. No mutation of input: PASS');
  }

  // 10. Secret redaction across legacy, v1, and metadata fields
  {
    const fakeGroq = 'gsk_LegacyAdapterSecretToken1234567890';
    const fakeGithub = 'ghp_LegacyAdapterGithubToken1234567890';
    const fakeMongo = 'mongodb+srv://admin:SecretPass99@cluster.example.invalid/prod';

    const leakyRecord = {
      _id: 'rec-secret-1',
      projectName: `Project ${fakeGroq}`,
      githubUrl: 'https://github.com/example-org/leaky',
      repoInfo: { description: `Uses ${fakeMongo}` },
      evaluation: buildSampleLegacyEvaluation({
        projectSummary: `Reads ${fakeGithub}`,
        strengths: [`Token ${fakeGroq}`],
      }),
    };

    const adapted = adaptEvaluation(leakyRecord);
    const serialized = JSON.stringify(adapted);
    assert.strictEqual(serialized.includes(fakeGroq), false, 'Groq secret leaked!');
    assert.strictEqual(serialized.includes(fakeGithub), false, 'GitHub token leaked!');
    assert.strictEqual(serialized.includes(fakeMongo), false, 'Mongo URI leaked!');
    console.log('10. Secret redaction verified: PASS');
  }

  // 11. Existing project IDs, repository metadata, timestamps, and list adaptation preserved
  {
    const fakeObjectId = {
      toHexString: () => '507f1f77bcf86cd799439011',
    };
    const createdDate = new Date('2026-08-01T08:00:00.000Z');
    const updatedDate = new Date('2026-08-02T09:30:00.000Z');

    const records = [
      {
        _id: fakeObjectId,
        projectName: 'HistoryProj',
        githubUrl: 'https://github.com/example-org/history-proj',
        repositoryOwner: 'example-org',
        repositoryName: 'history-proj',
        repoInfo: { name: 'history-proj', description: 'Saved record', language: 'JavaScript', stars: 5 },
        evaluation: buildSampleLegacyEvaluation(),
        overallScore: 84,
        createdAt: createdDate,
        updatedAt: updatedDate,
      },
      {
        _id: '507f1f77bcf86cd799439022',
        projectName: 'V1Proj',
        githubUrl: 'https://github.com/example-org/v1-proj',
        repositoryOwner: 'example-org',
        repositoryName: 'v1-proj',
        repoInfo: { name: 'v1-proj', language: 'Python', stars: 3 },
        evaluation: buildSampleV1Evaluation(),
        overallScore: 78,
        createdAt: '2026-09-01T10:00:00.000Z',
      },
    ];

    const adaptedList = adaptEvaluationList(records);
    assert.strictEqual(adaptedList.length, 2);
    assert.strictEqual(adaptedList[0].id, '507f1f77bcf86cd799439011');
    assert.strictEqual(adaptedList[0].projectName, 'HistoryProj');
    assert.strictEqual(adaptedList[0].repositoryOwner, 'example-org');
    assert.strictEqual(adaptedList[0].repositoryName, 'history-proj');
    assert.strictEqual(adaptedList[0].repoInfo.stars, 5);
    assert.strictEqual(adaptedList[0].createdAt, '2026-08-01T08:00:00.000Z');
    assert.strictEqual(adaptedList[0].updatedAt, '2026-08-02T09:30:00.000Z');
    assert.strictEqual(adaptedList[0].is_legacy, true);

    assert.strictEqual(adaptedList[1].id, '507f1f77bcf86cd799439022');
    assert.strictEqual(adaptedList[1].is_v1, true);
    assert.strictEqual(adaptedList[1].createdAt, '2026-09-01T10:00:00.000Z');
    console.log('11. Existing project IDs, metadata, timestamps, and list adaptation preserved: PASS');
  }

  // 12 & 13. Step 4: existing 17-key v1 records vs enriched v1 records with project_understanding & inspection metadata
  {
    const baseV1Record = {
      _id: 'v1-old-17',
      projectName: 'OldV1Proj',
      githubUrl: 'https://github.com/example-org/old-v1',
      evaluation: buildSampleV1Evaluation(),
      overallScore: 78,
    };
    const adaptedOldV1 = adaptEvaluation(baseV1Record);
    assert.strictEqual(adaptedOldV1.format, 'v1');
    assert.strictEqual(adaptedOldV1.v1_evaluation.project_understanding, undefined);
    assert(adaptedOldV1.unavailable_fields.includes('project_understanding'));
    assert(adaptedOldV1.unavailable_fields.includes('inspection_completeness'));
    assert(adaptedOldV1.compatibility_notes.some((n) => n.includes('project_understanding')));

    const enrichedV1Eval = {
      ...buildSampleV1Evaluation(),
      project_understanding: {
        project_name: 'NewV1Proj',
        project_purpose: 'Evaluates API endpoints.',
        problem_solved: 'Structured validation.',
        intended_users: 'Backend developers',
        project_type: 'Backend API',
        architecture_summary: 'Express controller/service architecture.',
        key_features: [],
        technologies: [],
        component_interactions: [],
        implementation_evidence: [],
        unverified_claims: [],
      },
      inspection_metrics: { total_discovered_files: 6, eligible_files: 5, inspected_files: 5 },
      architecture_profile: { architecture_type: 'backend_only', detected_layers: ['backend'] },
      inspection_completeness: { status: 'complete', layer_coverage_percentage: 100 },
      confidence_assessment: { level: 'high', max_allowed_confidence: 'high' },
    };
    const adaptedEnrichedV1 = adaptEvaluation({
      _id: 'v1-enriched-1',
      projectName: 'NewV1Proj',
      evaluation: enrichedV1Eval,
    });
    assert.strictEqual(adaptedEnrichedV1.format, 'v1');
    assert.strictEqual(adaptedEnrichedV1.v1_evaluation.project_understanding.project_name, 'NewV1Proj');
    assert.strictEqual(adaptedEnrichedV1.v1_evaluation.architecture_profile.architecture_type, 'backend_only');
    assert.strictEqual(adaptedEnrichedV1.unavailable_fields.includes('project_understanding'), false);
    assert.strictEqual(adaptedEnrichedV1.compatibility_notes.length, 0);
    console.log('12 & 13. Step 4 17-key v1 vs enriched v1 adapter compatibility: PASS');
  }

  console.log('ALL LEGACY ADAPTER TESTS PASSED');
}

runTests();
