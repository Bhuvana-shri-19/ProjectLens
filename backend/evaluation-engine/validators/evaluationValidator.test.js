const assert = require('assert');
const { DIMENSIONS, VERSIONS, getScoreLabel } = require('../config/rubricConfig');
const {
  validateEvaluationOutput,
  assertValidEvaluationOutput,
  validateEvidenceItem,
  containsSecretLikeValue,
  redactSecrets,
} = require('./evaluationValidator');

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function buildValidEvidence(overrides = {}) {
  return {
    file_path: 'backend/controllers/userController.js',
    line_start: 15,
    line_end: 42,
    component: 'createUser',
    observation: 'Validates incoming payload fields before creating a user record in MongoDB.',
    evidence_type: 'direct',
    ...overrides,
  };
}

function buildValidDimensionScores() {
  return DIMENSIONS.map((dim, idx) => {
    if (dim.id === 'testing') {
      return {
        dimension_id: dim.id,
        dimension_name: dim.name,
        status: 'not_verifiable',
        weight: dim.weight,
        score: null,
        score_label: null,
        assessment: 'No automated test suite or test runner scripts were present in retrieved files.',
        evidence: [],
        strengths: [],
        weaknesses: [],
        confidence: 'low',
      };
    }

    if (dim.id === 'practical_impact') {
      return {
        dimension_id: dim.id,
        dimension_name: dim.name,
        status: 'not_applicable',
        weight: dim.weight,
        score: null,
        score_label: null,
        assessment: 'Production deployment impact is outside static inspection scope for this library.',
        evidence: [],
        strengths: [],
        weaknesses: [],
        confidence: 'low',
      };
    }

    const score = 70 + idx; // 70..79
    return {
      dimension_id: dim.id,
      dimension_name: dim.name,
      status: 'evaluated',
      weight: dim.weight,
      score,
      score_label: getScoreLabel(score),
      assessment: `Observed solid implementation practices for ${dim.name} in inspected source modules.`,
      evidence: [
        buildValidEvidence({
          file_path: idx % 2 === 0 ? 'backend/controllers/userController.js' : 'frontend/src/App.jsx',
          line_start: idx % 2 === 0 ? 15 : null,
          line_end: idx % 2 === 0 ? 42 : null,
          evidence_type: idx % 2 === 0 ? 'direct' : 'documentation',
        }),
      ],
      strengths: [`Clear ${dim.name.toLowerCase()} structure observed in source files.`],
      weaknesses: [`Further refinement possible for ${dim.name.toLowerCase()} edge cases.`],
      confidence: 'medium',
    };
  });
}

function buildValidEvaluation() {
  return {
    schema_version: VERSIONS.schemaVersion,
    evaluation_status: 'completed',
    project: {
      name: 'TaskTracker',
      description: 'Full-stack task management web application built with React and Express.',
      repository_url: 'https://github.com/example/tasktracker',
      primary_languages: ['JavaScript'],
      verified_technologies: ['React', 'Express', 'MongoDB'],
      project_category: 'Web Application',
      architecture_summary: 'React frontend communicating with an Express REST API backed by MongoDB.',
    },
    evaluation_context: {
      target_role: 'Full Stack Developer',
      role_selection_source: 'user_selected',
      experience_level: 'Fresher',
      experience_selection_source: 'default_assessment',
      role_inference_reason: null,
      evaluation_focus: 'Entry-level full-stack engineering readiness',
    },
    repository_inspection: {
      inspection_status: 'partial',
      total_files_discovered: 24,
      candidate_files_identified: 10,
      files_inspected: [
        {
          path: 'backend/controllers/userController.js',
          purpose: 'Handles user registration and lookup endpoints',
          observations: 'Implements validation checks and error responses for user routes.',
          evaluation_dimensions: ['architecture', 'reliability', 'security'],
        },
        {
          path: 'frontend/src/App.jsx',
          purpose: 'Root React application shell and route definitions',
          observations: 'Renders navigation and primary task dashboard views.',
          evaluation_dimensions: ['code_quality', 'functionality'],
        },
        {
          path: 'README.md',
          purpose: 'Project setup and usage documentation',
          observations: 'Documents local setup commands and environment variables.',
          evaluation_dimensions: ['documentation'],
        },
      ],
      files_excluded: [
        {
          path: 'backend/.env',
          reason: 'Sensitive environment file excluded by security policy',
        },
      ],
      areas_inspected: ['API controllers', 'Frontend root routing', 'README documentation'],
      areas_not_verified: ['Automated test execution', 'Production deployment scripts'],
      coverage_percentage: 41.7,
      inspection_summary: 'Inspected core controller, frontend entry, and README documentation files.',
      limitations: ['Automated tests were not executed.', 'Only selected source files were inspected.'],
    },
    project_assessment: {
      overall_summary: 'Cleanly organized Express and React application with clear controller separation.',
      technical_maturity: 'Competent',
      role_readiness: 'Promising',
      experience_level_alignment: 'Matches expected Fresher full-stack implementation standards.',
      main_observation: 'Core API and UI flows are structured clearly, though test coverage is missing.',
    },
    dimension_scores: buildValidDimensionScores(),
    overall_score: null,
    strengths: [
      {
        title: 'Separated controller input validation',
        description: 'User creation validates required fields before invoking persistence logic.',
        evidence_paths: ['backend/controllers/userController.js'],
        impact: 'Reduces invalid database writes and improves API predictability.',
        confidence: 'high',
      },
    ],
    weaknesses: [
      {
        title: 'Missing automated test coverage',
        description: 'No unit or integration test files were discovered in the inspected repository.',
        evidence_paths: ['README.md'],
        impact: 'Regressions in API handlers cannot be caught automatically.',
        confidence: 'medium',
      },
    ],
    technical_findings: [
      {
        id: 'FIND-001',
        title: 'Missing rate limiting on user endpoints',
        category: 'security',
        severity: 'medium',
        finding_type: 'potential_risk',
        description: 'Controller routes inspected do not reference request throttling middleware.',
        evidence: [
          buildValidEvidence({
            file_path: 'backend/controllers/userController.js',
            line_start: null,
            line_end: null,
            evidence_type: 'inferred',
            observation: 'No rate-limiter invocation appears around the user registration handler.',
          }),
        ],
        potential_impact: 'Public endpoints could be exposed to automated abuse.',
        recommendation: 'Add express-rate-limit middleware on authentication and registration routes.',
        verification_status: 'partially_verified',
      },
    ],
    improvement_plan: [
      {
        priority: 'important',
        title: 'Add automated controller tests',
        problem: 'API handlers currently lack automated regression coverage.',
        affected_files: ['backend/controllers/userController.js'],
        recommended_action: 'Write integration tests covering valid and invalid registration payloads.',
        expected_outcome: 'Early detection of API contract and validation regressions.',
        related_dimensions: ['testing', 'reliability'],
        estimated_effort: 'medium',
      },
    ],
    learning_recommendations: [
      {
        topic: 'API integration testing with Supertest',
        reason: 'Inspected Express routes currently have no automated test suite.',
        what_to_learn: 'HTTP assertion testing and isolated test fixtures.',
        practical_exercise: 'Add two integration tests for user registration success and validation errors.',
        related_dimension: 'testing',
        priority: 'important',
      },
    ],
    interview_preparation: {
      likely_questions: [
        {
          question: 'How does createUser validate incoming payloads before persistence?',
          reason: 'Validation logic was observed inside the user controller.',
          related_files: ['backend/controllers/userController.js'],
          suggested_answer_points: [
            'Describe required field checks and HTTP status codes returned on failure.',
            'Explain why validation happens before database writes.',
          ],
          difficulty: 'beginner',
        },
      ],
      technical_discussion_points: ['Trade-offs between controller validation and schema middleware'],
      topics_to_revise: ['Express error-handling middleware', 'Automated API testing'],
    },
    resume_readiness: {
      status: 'good',
      summary: 'Strong candidate project once automated tests are added.',
      verified_resume_points: [
        {
          statement: 'Built a full-stack task management application with React, Express, and MongoDB.',
          evidence_paths: ['frontend/src/App.jsx', 'backend/controllers/userController.js'],
          verification_status: 'verified',
        },
      ],
      missing_information: ['Confirm whether all modules were implemented individually.'],
      suggested_improvements: ['Document API endpoints and add automated test instructions to README.md.'],
    },
    evaluation_confidence: {
      level: 'medium',
      evaluated_weight_coverage: null,
      evidence_quality: 'moderate',
      reason: 'Core backend controller and frontend entry were inspected, while tests remain absent.',
    },
    limitations: ['Only selected source files were inspected.', 'Automated tests were not executed.'],
  };
}

function runTests() {
  const retrievedFiles = [
    'backend/controllers/userController.js',
    'frontend/src/App.jsx',
    'README.md',
  ];

  // 1. Valid complete v1 evaluation
  {
    const valid = buildValidEvaluation();
    const res = validateEvaluationOutput(valid, { retrievedFiles });
    assert.strictEqual(res.valid, true, `Expected valid evaluation, got errors: ${JSON.stringify(res.errors)}`);
    assert.strictEqual(res.errors.length, 0);
    assert.strictEqual(res.normalized_dimensions.length, 10);
    assert.strictEqual(res.summary.error_count, 0);
    assert.strictEqual(res.summary.schema_version, VERSIONS.schemaVersion);

    const asserted = assertValidEvaluationOutput(valid, { retrievedFiles });
    assert.strictEqual(asserted.valid, true);
    console.log('1. Valid complete v1 evaluation: PASS');
  }

  // 2. Missing required fields (top-level and nested)
  {
    const missingTop = buildValidEvaluation();
    delete missingTop.project_assessment;
    delete missingTop.limitations;
    const res1 = validateEvaluationOutput(missingTop);
    assert.strictEqual(res1.valid, false);
    assert(res1.errors.some((e) => e.path === 'project_assessment' && e.code === 'MISSING_TOP_LEVEL_FIELD'));
    assert(res1.errors.some((e) => e.path === 'limitations' && e.code === 'MISSING_TOP_LEVEL_FIELD'));

    const missingNested = buildValidEvaluation();
    delete missingNested.evaluation_context.role_inference_reason;
    delete missingNested.project.name;
    const res2 = validateEvaluationOutput(missingNested);
    assert.strictEqual(res2.valid, false);
    assert(res2.errors.some((e) => e.path === 'evaluation_context.role_inference_reason'));
    assert(res2.errors.some((e) => e.path === 'project.name'));
    console.log('2. Missing required fields rejected: PASS');
  }

  // 3. Invalid nested structures & unexpected / unsafe keys
  {
    const badNested = buildValidEvaluation();
    badNested.project = 'not-an-object';
    badNested.evaluation_confidence = [];
    badNested.extra_ai_field = { unexpected: true };
    const res = validateEvaluationOutput(badNested);
    assert.strictEqual(res.valid, false);
    assert(res.errors.some((e) => e.path === 'project' && e.code === 'INVALID_OBJECT'));
    assert(res.errors.some((e) => e.path === 'evaluation_confidence' && e.code === 'INVALID_OBJECT'));
    assert(res.errors.some((e) => e.path === 'extra_ai_field' && e.code === 'UNEXPECTED_TOP_LEVEL_FIELD'));

    const protoObj = JSON.parse(JSON.stringify(buildValidEvaluation()));
    Object.defineProperty(protoObj.project, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
    });
    const resProto = validateEvaluationOutput(protoObj);
    assert.strictEqual(resProto.valid, false);
    assert(resProto.errors.some((e) => e.code === 'UNSAFE_OBJECT_KEY'));
    console.log('3. Invalid nested structures & unsafe keys rejected: PASS');
  }

  // 4. Missing, duplicate, and unknown dimensions (+ name/weight mismatches)
  {
    const missingDim = buildValidEvaluation();
    missingDim.dimension_scores.pop();
    const resMissing = validateEvaluationOutput(missingDim);
    assert.strictEqual(resMissing.valid, false);
    assert(resMissing.errors.some((e) => e.path === 'dimension_scores' && /Missing required dimension/i.test(e.message)));

    const dupDim = buildValidEvaluation();
    dupDim.dimension_scores[9] = clone(dupDim.dimension_scores[0]);
    const resDup = validateEvaluationOutput(dupDim);
    assert.strictEqual(resDup.valid, false);
    assert(resDup.errors.some((e) => /Duplicate dimension_id/i.test(e.message)));

    const unknownDim = buildValidEvaluation();
    unknownDim.dimension_scores[0].dimension_id = 'made_up_dimension';
    const resUnknown = validateEvaluationOutput(unknownDim);
    assert.strictEqual(resUnknown.valid, false);
    assert(resUnknown.errors.some((e) => /Unknown dimension_id/i.test(e.message)));

    const weightMismatch = buildValidEvaluation();
    weightMismatch.dimension_scores[0].weight = 99;
    weightMismatch.dimension_scores[0].dimension_name = 'Wrong Name';
    const resWeight = validateEvaluationOutput(weightMismatch);
    assert.strictEqual(resWeight.valid, false);
    assert(resWeight.errors.some((e) => e.code === 'DIMENSION_WEIGHT_MISMATCH'));
    assert(resWeight.errors.some((e) => e.code === 'DIMENSION_NAME_MISMATCH'));
    console.log('4. Missing, duplicate, unknown, and mismatched dimensions rejected: PASS');
  }

  // 5. Invalid statuses, roles, experience levels, and enums
  {
    const badEnums = buildValidEvaluation();
    badEnums.evaluation_status = 'done';
    badEnums.evaluation_context.target_role = 'DevOps Ninja';
    badEnums.evaluation_context.experience_level = 'Principal Fellow';
    badEnums.evaluation_context.role_selection_source = 'ai_inferred';
    badEnums.evaluation_context.role_inference_reason = null; // required when ai_inferred
    badEnums.repository_inspection.inspection_status = 'unknown';
    badEnums.project_assessment.technical_maturity = 'Master';
    badEnums.project_assessment.role_readiness = 'Hired';
    badEnums.technical_findings[0].category = 'magic';
    badEnums.technical_findings[0].severity = 'blocker';
    badEnums.technical_findings[0].finding_type = 'guess';
    badEnums.technical_findings[0].verification_status = 'assumed';
    badEnums.improvement_plan[0].priority = 'urgent';
    badEnums.improvement_plan[0].estimated_effort = 'huge';
    badEnums.interview_preparation.likely_questions[0].difficulty = 'expert';
    badEnums.resume_readiness.status = 'amazing';
    badEnums.evaluation_confidence.level = 'certain';
    badEnums.evaluation_confidence.evidence_quality = 'perfect';

    const res = validateEvaluationOutput(badEnums);
    assert.strictEqual(res.valid, false);
    assert(res.errors.some((e) => e.path === 'evaluation_status'));
    assert(res.errors.some((e) => e.path === 'evaluation_context.target_role'));
    assert(res.errors.some((e) => e.path === 'evaluation_context.experience_level'));
    assert(res.errors.some((e) => e.path === 'evaluation_context.role_inference_reason'));
    assert(res.errors.some((e) => e.path === 'repository_inspection.inspection_status'));
    assert(res.errors.some((e) => e.path === 'project_assessment.technical_maturity'));
    assert(res.errors.some((e) => e.path === 'project_assessment.role_readiness'));
    assert(res.errors.some((e) => e.path === 'technical_findings[0].category'));
    assert(res.errors.some((e) => e.path === 'technical_findings[0].severity'));
    assert(res.errors.some((e) => e.path === 'technical_findings[0].finding_type'));
    assert(res.errors.some((e) => e.path === 'technical_findings[0].verification_status'));
    assert(res.errors.some((e) => e.path === 'improvement_plan[0].priority'));
    assert(res.errors.some((e) => e.path === 'improvement_plan[0].estimated_effort'));
    assert(res.errors.some((e) => e.path === 'interview_preparation.likely_questions[0].difficulty'));
    assert(res.errors.some((e) => e.path === 'resume_readiness.status'));
    assert(res.errors.some((e) => e.path === 'evaluation_confidence.level'));
    assert(res.errors.some((e) => e.path === 'evaluation_confidence.evidence_quality'));
    console.log('5. Invalid statuses, roles, experience levels, and enums rejected: PASS');
  }

  // 6. Invalid score-label combinations & excluded dimension non-null scores/labels
  {
    const badScores = buildValidEvaluation();
    badScores.dimension_scores[0].score = 85;
    badScores.dimension_scores[0].score_label = 'Developing'; // should be Strong

    const testingDim = badScores.dimension_scores.find((d) => d.dimension_id === 'testing');
    testingDim.score = 0; // not_verifiable must be null
    testingDim.score_label = 'Very Weak';

    const impactDim = badScores.dimension_scores.find((d) => d.dimension_id === 'practical_impact');
    delete impactDim.score_label; // schema requires explicit null

    const res = validateEvaluationOutput(badScores);
    assert.strictEqual(res.valid, false);
    assert(res.errors.some((e) => /mismatched score_label/i.test(e.message)));
    assert(res.errors.some((e) => /must have score null/i.test(e.message)));
    assert(res.errors.some((e) => e.code === 'EXCLUDED_DIMENSION_LABEL_NOT_NULL'));
    console.log('6. Invalid score-label combinations and non-null excluded scores/labels rejected: PASS');
  }

  // 7. Invalid evidence structures & fabricated paths
  {
    const badEvidence = buildValidEvaluation();
    badEvidence.dimension_scores[0].evidence = [
      buildValidEvidence({
        file_path: 'src/nonexistent/fabricatedFile.js',
        line_start: 50,
        line_end: 10, // line_end < line_start
        observation: 'N/A', // meaningless
        evidence_type: 'guessed', // invalid
      }),
    ];
    badEvidence.dimension_scores[1].evidence = []; // evaluated dimension with 0 evidence

    const res = validateEvaluationOutput(badEvidence, { retrievedFiles });
    assert.strictEqual(res.valid, false);
    assert(res.errors.some((e) => e.code === 'UNRETRIEVED_FILE_PATH'));
    assert(res.errors.some((e) => e.code === 'INVALID_LINE_RANGE'));
    assert(res.errors.some((e) => e.code === 'MEANINGLESS_OBSERVATION'));
    assert(res.errors.some((e) => e.code === 'INVALID_ENUM_VALUE' && e.path.endsWith('.evidence_type')));
    assert(res.errors.some((e) => e.code === 'MISSING_DIMENSION_EVIDENCE'));

    // Also verify validateEvidenceItem catches line_end non-null when line_start is null
    const itemErrors = [];
    validateEvidenceItem(
      buildValidEvidence({ line_start: null, line_end: 20 }),
      'evidence[0]',
      itemErrors
    );
    assert(itemErrors.some((e) => e.code === 'INVALID_LINE_RANGE'));
    console.log('7. Invalid evidence structures and fabricated paths rejected: PASS');
  }

  // 8. Null line numbers allowed when unavailable, fabricated line numbers rejected when unavailable
  {
    const evalNullLines = buildValidEvaluation();
    for (const dim of evalNullLines.dimension_scores) {
      for (const ev of dim.evidence) {
        ev.line_start = null;
        ev.line_end = null;
      }
    }
    const resAllowed = validateEvaluationOutput(evalNullLines, {
      retrievedFiles,
      lineNumbersAvailable: false,
    });
    assert.strictEqual(resAllowed.valid, true, `Expected null line numbers to pass: ${JSON.stringify(resAllowed.errors)}`);

    const evalFabricatedLines = buildValidEvaluation(); // contains line_start: 15, line_end: 42
    const resRejected = validateEvaluationOutput(evalFabricatedLines, {
      retrievedFiles,
      lineNumbersAvailable: false,
    });
    assert.strictEqual(resRejected.valid, false);
    assert(resRejected.errors.some((e) => e.code === 'FABRICATED_LINE_NUMBER'));
    console.log('8. Null line numbers handling & unavailable-line guard: PASS');
  }

  // 9. AI-supplied overall_score or evaluated_weight_coverage rejected
  {
    const aiMetrics = buildValidEvaluation();
    aiMetrics.overall_score = 88;
    aiMetrics.evaluation_confidence.evaluated_weight_coverage = 82.5;

    const res = validateEvaluationOutput(aiMetrics, { retrievedFiles });
    assert.strictEqual(res.valid, false);
    assert(res.errors.some((e) => e.path === 'overall_score' && e.code === 'AI_COMPUTED_OVERALL_SCORE_FORBIDDEN'));
    assert(
      res.errors.some(
        (e) =>
          e.path === 'evaluation_confidence.evaluated_weight_coverage' &&
          e.code === 'AI_COMPUTED_COVERAGE_FORBIDDEN'
      )
    );

    // Backend post-calculation mode permits valid computed metrics
    const resComputed = validateEvaluationOutput(aiMetrics, {
      retrievedFiles,
      allowComputedMetrics: true,
    });
    assert.strictEqual(resComputed.valid, true);
    console.log('9. AI-supplied overall_score and evaluated_weight_coverage rejected: PASS');
  }

  // 10. Malformed JSON-like objects & unexpected data types
  {
    for (const badRoot of [null, undefined, 'string', 42, [], true]) {
      const res = validateEvaluationOutput(badRoot);
      assert.strictEqual(res.valid, false);
      assert.strictEqual(res.errors[0].code, 'INVALID_ROOT_TYPE');
    }

    const badTypes = buildValidEvaluation();
    badTypes.repository_inspection.total_files_discovered = '24';
    badTypes.repository_inspection.coverage_percentage = 150;
    badTypes.limitations = 'Not an array';
    const resBadTypes = validateEvaluationOutput(badTypes);
    assert.strictEqual(resBadTypes.valid, false);
    assert(resBadTypes.errors.some((e) => e.path === 'repository_inspection.total_files_discovered'));
    assert(resBadTypes.errors.some((e) => e.path === 'repository_inspection.coverage_percentage'));
    assert(resBadTypes.errors.some((e) => e.path === 'limitations' && e.code === 'INVALID_ARRAY'));
    console.log('10. Malformed root values and unexpected data types rejected: PASS');
  }

  // 11. Secret-like content rejected and NEVER exposed in validation errors
  {
    const fakeGroqSecret = 'gsk_testFakeSecretToken1234567890abcdef';
    const fakeMongoSecret = 'mongodb+srv://adminUser:SuperSecretPass99@cluster0.example.mongodb.net/db';
    const fakeGithubSecret = 'ghp_AbCdEfGhIjKlMnOpQrStUvWxYz1234567890';

    assert.strictEqual(containsSecretLikeValue(fakeGroqSecret), true);
    assert.strictEqual(redactSecrets(`token=${fakeGroqSecret}`).includes(fakeGroqSecret), false);

    const leaky = buildValidEvaluation();
    leaky.schema_version = fakeGroqSecret; // invalid enum/version AND secret-like
    leaky.project.description = `Reads connection string ${fakeMongoSecret}`;
    leaky.dimension_scores[0].evidence[0].observation = `Uses token ${fakeGithubSecret} in header`;
    leaky.repository_inspection.files_inspected.push({
      path: 'backend/.env',
      purpose: 'Contains runtime variables',
      observations: 'Loaded via dotenv in entry file.',
      evaluation_dimensions: ['security'],
    });

    const res = validateEvaluationOutput(leaky);
    assert.strictEqual(res.valid, false);
    assert(res.errors.some((e) => e.code === 'SECRET_CONTENT_DETECTED'));
    assert(res.errors.some((e) => e.code === 'SENSITIVE_FILE_PATH_NOT_ALLOWED'));

    const serializedErrors = JSON.stringify(res.errors);
    assert.strictEqual(serializedErrors.includes(fakeGroqSecret), false, 'Groq secret leaked in validation errors!');
    assert.strictEqual(serializedErrors.includes(fakeMongoSecret), false, 'Mongo URI leaked in validation errors!');
    assert.strictEqual(serializedErrors.includes(fakeGithubSecret), false, 'GitHub token leaked in validation errors!');

    let thrownMessage = '';
    try {
      assertValidEvaluationOutput(leaky);
    } catch (err) {
      thrownMessage = err.message;
      assert.strictEqual(err.code, 'EVALUATION_VALIDATION_ERROR');
      assert.strictEqual(err.statusCode, 502);
    }
    assert(thrownMessage.length > 0);
    assert.strictEqual(thrownMessage.includes(fakeGroqSecret), false);
    assert.strictEqual(thrownMessage.includes(fakeMongoSecret), false);
    assert.strictEqual(thrownMessage.includes(fakeGithubSecret), false);
    console.log('11. Secret-like content rejected and redacted from validation errors: PASS');
  }

  // 12. Regression: resume_readiness verified_resume_points evidence_paths & unverified classification
  {
    // 12a. Verified point with missing evidence_paths -> rejected
    const missingPaths = buildValidEvaluation();
    delete missingPaths.resume_readiness.verified_resume_points[0].evidence_paths;
    const missingRes = validateEvaluationOutput(missingPaths, { retrievedFiles });
    assert.strictEqual(missingRes.valid, false);
    assert(
      missingRes.errors.some(
        (e) =>
          e.path === 'resume_readiness.verified_resume_points[0].evidence_paths' &&
          e.code === 'MISSING_EVIDENCE_PATHS'
      )
    );

    // 12b. Verified point with empty evidence_paths -> rejected
    const emptyPaths = buildValidEvaluation();
    emptyPaths.resume_readiness.verified_resume_points[0].evidence_paths = [];
    const emptyRes = validateEvaluationOutput(emptyPaths, { retrievedFiles });
    assert.strictEqual(emptyRes.valid, false);
    assert(
      emptyRes.errors.some(
        (e) =>
          e.path === 'resume_readiness.verified_resume_points[0].evidence_paths' &&
          e.code === 'MISSING_EVIDENCE_PATHS'
      )
    );

    // 12c. Verified point with fabricated / unretrieved path -> rejected
    const fabricatedPaths = buildValidEvaluation();
    fabricatedPaths.resume_readiness.verified_resume_points[0].evidence_paths = [
      'src/fabricated/nonexistent.js',
    ];
    const fabricatedRes = validateEvaluationOutput(fabricatedPaths, { retrievedFiles });
    assert.strictEqual(fabricatedRes.valid, false);
    assert(
      fabricatedRes.errors.some(
        (e) => e.path === 'resume_readiness.verified_resume_points[0].evidence_paths[0]'
      )
    );

    // 12d. Valid verified point with trusted evidence path -> accepted
    const trustedPoint = buildValidEvaluation();
    trustedPoint.resume_readiness.verified_resume_points = [
      {
        statement: 'Implemented backend user controller endpoints.',
        evidence_paths: ['backend/controllers/userController.js'],
        verification_status: 'verified',
      },
    ];
    const trustedRes = validateEvaluationOutput(trustedPoint, { retrievedFiles });
    assert.strictEqual(
      trustedRes.valid,
      true,
      `Expected valid resume point with trusted path, got: ${JSON.stringify(trustedRes.errors)}`
    );

    // 12e. Unverifiable claim moved to missing_information with empty verified_resume_points -> accepted
    const unverifiedMoved = buildValidEvaluation();
    unverifiedMoved.resume_readiness.verified_resume_points = [];
    unverifiedMoved.resume_readiness.missing_information = [
      'Production deployment status and user traffic metrics could not be verified from inspected repository files.',
    ];
    const movedRes = validateEvaluationOutput(unverifiedMoved, { retrievedFiles });
    assert.strictEqual(
      movedRes.valid,
      true,
      `Expected valid evaluation when unverified claims are placed in missing_information, got: ${JSON.stringify(movedRes.errors)}`
    );

    console.log('12. Regression (resume_readiness evidence_paths & unverified classification): PASS');
  }

  // 13. Step 4: project_understanding validation & omitted-file rejection
  {
    const baseEval = buildValidEvaluation();
    const validPU = {
      project_name: 'sample-repo',
      project_purpose: 'REST API backend for managing user records.',
      problem_solved: 'Handles validated user creation with controller/model separation.',
      intended_users: 'Web application end users',
      project_type: 'Backend REST API',
      architecture_summary: 'Express routes delegate to controller handlers and Mongoose models.',
      key_features: [
        {
          name: 'User creation endpoint',
          status: 'implemented',
          summary: 'Validates payload and stores user record.',
          evidence_paths: ['backend/controllers/userController.js'],
        },
        {
          name: 'Email notifications noted in README',
          status: 'readme_only',
          summary: 'Mentioned in README without email service code.',
          evidence_paths: [],
        },
      ],
      technologies: [
        {
          name: 'Express',
          category: 'Backend Framework',
          verified_in_code: true,
          evidence_paths: ['backend/controllers/userController.js'],
        },
      ],
      component_interactions: ['userController creates user records after validating request payload'],
      implementation_evidence: [
        {
          area: 'User controller',
          summary: 'Verified payload checks in userController.',
          evidence_paths: ['backend/controllers/userController.js'],
        },
      ],
      unverified_claims: ['README email notification feature lacks inspected code evidence.'],
    };

    const withPU = { ...clone(baseEval), project_understanding: validPU };
    const validRes = validateEvaluationOutput(withPU, {
      retrievedFiles,
      aiSuppliedFiles: ['README.md', 'backend/controllers/userController.js', 'frontend/src/App.jsx'],
      requireProjectUnderstanding: true,
    });
    assert.strictEqual(validRes.valid, true, JSON.stringify(validRes.errors));

    // Omitted file present in retrievedFiles but NOT in aiSuppliedFiles -> rejected!
    const withOmitted = clone(withPU);
    withOmitted.project_understanding.implementation_evidence[0].evidence_paths = ['frontend/src/App.jsx'];
    const omittedRes = validateEvaluationOutput(withOmitted, {
      retrievedFiles,
      aiSuppliedFiles: ['README.md', 'backend/controllers/userController.js'],
      requireProjectUnderstanding: true,
    });
    assert.strictEqual(omittedRes.valid, false);
    assert(omittedRes.errors.some((e) => e.code === 'OMITTED_FILE_PATH_NOT_INSPECTED'));

    // Implemented feature missing evidence_paths -> rejected!
    const missingFeaturePath = clone(withPU);
    missingFeaturePath.project_understanding.key_features[0].evidence_paths = [];
    const missingPathRes = validateEvaluationOutput(missingFeaturePath, { retrievedFiles });
    assert.strictEqual(missingPathRes.valid, false);
    assert(missingPathRes.errors.some((e) => e.code === 'MISSING_IMPLEMENTATION_EVIDENCE_PATH'));
    console.log('13. Step 4 project_understanding & omitted-file path enforcement: PASS');
  }

  // 14 & 15. Confidence ceiling validation, AI inspection-metadata guard, and 17-key v1 compatibility
  {
    const overconfident = buildValidEvaluation();
    overconfident.evaluation_confidence.level = 'high';
    const ceilingRes = validateEvaluationOutput(overconfident, {
      retrievedFiles,
      maxAllowedConfidence: 'medium',
    });
    assert.strictEqual(ceilingRes.valid, false);
    assert(ceilingRes.errors.some((e) => e.code === 'CONFIDENCE_EXCEEDS_MAX_ALLOWED'));

    const withAiMeta = { ...buildValidEvaluation(), inspection_metrics: { total_discovered_files: 5 } };
    const metaGuardRes = validateEvaluationOutput(withAiMeta, {
      retrievedFiles,
      allowBackendInspectionMetadata: false,
    });
    assert.strictEqual(metaGuardRes.valid, false);
    assert(metaGuardRes.errors.some((e) => e.code === 'AI_INSPECTION_METADATA_FORBIDDEN'));

    // Stored 17-key v1 record without project_understanding still validates with default options
    const legacyV1Res = validateEvaluationOutput(buildValidEvaluation(), { retrievedFiles });
    assert.strictEqual(legacyV1Res.valid, true);
    console.log('14 & 15. Confidence ceiling, backend metadata guard, and 17-key v1 compatibility: PASS');
  }

  console.log('ALL EVALUATION VALIDATOR TESTS PASSED');
}

runTests();
