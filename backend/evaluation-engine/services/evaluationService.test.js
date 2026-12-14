const assert = require('assert');
const { DIMENSIONS, VERSIONS, getScoreLabel } = require('../config/rubricConfig');
const { inspectRepository } = require('../inspection/repoInspector');
const {
  evaluateGithubRepository,
  normalizeEvaluatedDimensionScore,
  extractGroqErrorDiagnostics,
  mapGroqError,
} = require('./evaluationService');
const { validateEvaluationOutput } = require('../validators/evaluationValidator');

function makeSyntheticInspection(overrides = {}) {
  return inspectRepository({
    githubUrl: 'https://github.com/example-org/service-test-repo',
    description: 'Synthetic full-stack app for orchestration tests',
    language: 'JavaScript',
    defaultBranch: 'main',
    commitSha: 'feedface9876543210',
    readme: '# Service Test Repo\nHandles user requests and React UI.',
    dependencies: { express: '^4.19.0', react: '^18.2.0' },
    allFiles: [
      'README.md',
      'package.json',
      'backend/server.js',
      'backend/controllers/itemController.js',
      'frontend/src/App.jsx',
    ],
    sourceFiles: [
      { path: 'package.json', content: '{"name":"service-test-repo","dependencies":{"express":"^4.19.0"}}' },
      { path: 'backend/server.js', content: 'const express = require("express");\nconst app = express();\napp.listen(5000);' },
      { path: 'backend/controllers/itemController.js', content: 'exports.list = (req, res) => res.json([]);' },
      { path: 'frontend/src/App.jsx', content: 'export default function App() { return <main>Items</main>; }' },
    ],
    ...overrides,
  });
}

function buildValidAiPayload({
  targetRole = 'Full Stack Developer',
  roleSource = 'user_selected',
  roleInferenceReason = null,
  experienceLevel = 'Fresher',
  experienceSource = 'default_assessment',
  evaluatedScore = 80,
  overallScoreOverride = null,
  coverageOverride = null,
  citedPath = 'backend/controllers/itemController.js',
} = {}) {
  return {
    schema_version: VERSIONS.schemaVersion,
    evaluation_status: 'completed',
    project: {
      name: 'service-test-repo',
      description: 'Express REST API and React frontend application.',
      repository_url: 'https://github.com/example-org/service-test-repo',
      primary_languages: ['JavaScript'],
      verified_technologies: ['Express', 'React'],
      project_category: 'Web Application',
      architecture_summary: 'Modular Express controller paired with React frontend entry.',
    },
    project_understanding: {
      project_name: 'service-test-repo',
      project_purpose: 'Minimal Express REST API paired with a React frontend entry view.',
      problem_solved: 'Demonstrates full-stack request handling between frontend and backend modules.',
      intended_users: 'Unknown / not verifiable from inspected evidence',
      project_type: 'Full-stack web application',
      architecture_summary: 'Express server routes requests to itemController alongside React App component.',
      key_features: [
        {
          name: 'Item listing API handler',
          status: 'implemented',
          summary: 'Exports Express handler returning JSON item list.',
          evidence_paths: [citedPath],
        },
        {
          name: 'User request handling noted in README',
          status: 'readme_only',
          summary: 'README mentions request handling beyond simple item listing.',
          evidence_paths: [],
        },
      ],
      technologies: [
        {
          name: 'Express',
          category: 'Backend Framework',
          verified_in_code: true,
          evidence_paths: ['backend/server.js'],
        },
        {
          name: 'React',
          category: 'Frontend Library',
          verified_in_code: true,
          evidence_paths: ['frontend/src/App.jsx'],
        },
      ],
      component_interactions: [
        'backend/server.js initializes Express server; backend/controllers/itemController.js exposes list endpoint.',
      ],
      implementation_evidence: [
        {
          area: 'Backend API endpoint',
          summary: 'Verified item listing handler exporting Express JSON response.',
          evidence_paths: [citedPath],
        },
      ],
      unverified_claims: [
        'Automated test coverage and production deployment details are not verified in inspected code.',
      ],
    },
    evaluation_context: {
      target_role: targetRole,
      role_selection_source: roleSource,
      experience_level: experienceLevel,
      experience_selection_source: experienceSource,
      role_inference_reason: roleInferenceReason,
      evaluation_focus: 'Engineering evaluation aligned to role and baseline.',
    },
    repository_inspection: {
      inspection_status: 'completed',
      total_files_discovered: 5,
      candidate_files_identified: 4,
      files_inspected: [
        {
          path: 'backend/controllers/itemController.js',
          purpose: 'Handles item listing endpoint',
          observations: 'Exports Express handler returning JSON array.',
          evaluation_dimensions: ['architecture', 'functionality'],
        },
        {
          path: 'backend/server.js',
          purpose: 'Server entry point',
          observations: 'Creates Express server on port 5000.',
          evaluation_dimensions: ['architecture'],
        },
      ],
      files_excluded: [],
      areas_inspected: ['Backend server and controllers', 'Frontend entry'],
      areas_not_verified: ['Automated tests'],
      coverage_percentage: 80,
      inspection_summary: 'Inspected core backend, frontend, and README files.',
      limitations: ['Automated tests were not executed.'],
    },
    project_assessment: {
      overall_summary: 'Clean minimal full-stack structure with missing automated tests.',
      technical_maturity: 'Strong',
      role_readiness: 'Promising',
      experience_level_alignment: 'Aligned with expected engineering scope.',
      main_observation: 'Core API endpoint is clear, while test coverage is absent.',
    },
    dimension_scores: DIMENSIONS.map((dim) => {
      if (dim.id === 'testing') {
        return {
          dimension_id: dim.id,
          dimension_name: dim.name,
          status: 'not_verifiable',
          weight: dim.weight,
          score: null,
          score_label: null,
          assessment: 'No automated test files were included in retrieved source files.',
          evidence: [],
          strengths: [],
          weaknesses: [],
          confidence: 'low',
        };
      }
      return {
        dimension_id: dim.id,
        dimension_name: dim.name,
        status: 'evaluated',
        weight: dim.weight,
        score: evaluatedScore,
        score_label: getScoreLabel(evaluatedScore),
        assessment: `Observed consistent implementation evidence for ${dim.name}.`,
        evidence: [
          {
            file_path: citedPath,
            line_start: 1,
            line_end: 1,
            component: 'list',
            observation: 'Exports Express route handler returning JSON item list cleanly.',
            evidence_type: 'direct',
          },
        ],
        strengths: [`Clean structure observed in ${dim.id}.`],
        weaknesses: [`Additional edge-case guards could strengthen ${dim.id}.`],
        confidence: 'medium',
      };
    }),
    overall_score: overallScoreOverride,
    strengths: [
      {
        title: 'Modular Express controller',
        description: 'Separates route handler into itemController module.',
        evidence_paths: ['backend/controllers/itemController.js'],
        impact: 'Improves separation of concerns.',
        confidence: 'medium',
      },
    ],
    weaknesses: [
      {
        title: 'No automated tests present',
        description: 'No test files were found in inspected sources.',
        evidence_paths: ['backend/server.js'],
        impact: 'Regressions are not automatically verified.',
        confidence: 'high',
      },
    ],
    technical_findings: [],
    improvement_plan: [
      {
        priority: 'important',
        title: 'Add controller unit tests',
        problem: 'Controllers lack automated regression tests.',
        affected_files: ['backend/controllers/itemController.js'],
        recommended_action: 'Add automated unit tests verifying response payloads and status codes.',
        expected_outcome: 'Higher confidence during changes.',
        related_dimensions: ['testing'],
        estimated_effort: 'small',
      },
    ],
    learning_recommendations: [
      {
        topic: 'Node.js API testing',
        reason: 'Automated testing coverage could not be verified.',
        what_to_learn: 'Integration and unit testing for Express handlers.',
        practical_exercise: 'Write tests for itemController.list.',
        related_dimension: 'testing',
        priority: 'important',
      },
    ],
    interview_preparation: {
      likely_questions: [
        {
          question: 'How would you handle database errors inside itemController.list?',
          reason: 'Handler currently returns a static empty array without error middleware.',
          related_files: ['backend/controllers/itemController.js'],
          suggested_answer_points: [
            'Wrap async operations in try/catch and delegate to Express error middleware.',
          ],
          difficulty: 'beginner',
        },
      ],
      technical_discussion_points: ['Express error middleware architecture'],
      topics_to_revise: ['Async Express handlers'],
    },
    resume_readiness: {
      status: 'developing',
      summary: 'Good foundational layout; add tests and error handling before highlighting.',
      verified_resume_points: [
        {
          statement: 'Implemented Express backend endpoint and React entry module.',
          evidence_paths: ['backend/server.js', 'frontend/src/App.jsx'],
          verification_status: 'verified',
        },
      ],
      missing_information: ['Confirm solo vs team authorship.'],
      suggested_improvements: ['Add automated test suite and README run instructions.'],
    },
    evaluation_confidence: {
      level: 'medium',
      evaluated_weight_coverage: coverageOverride,
      evidence_quality: 'moderate',
      reason: 'Core backend and frontend entry files were inspected.',
    },
    limitations: ['Automated tests were not executed.'],
  };
}

async function runTests() {
  // 1. Successful full evaluation pipeline (including 413 adaptive tier fallback!)
  {
    const inspection = makeSyntheticInspection();
    let callCount = 0;
    const tiersSeen = [];

    const result = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async ({ tier }) => {
          callCount += 1;
          tiersSeen.push(tier.name);
          if (callCount === 1) {
            const err = new Error('Request entity too large');
            err.status = 413;
            throw err;
          }
          return JSON.stringify(buildValidAiPayload());
        },
      }
    );

    assert.deepStrictEqual(tiersSeen, ['full-sample', 'compact-sample']);
    assert.strictEqual(result.evaluation.overall_score, 80);
    assert.strictEqual(result.evaluation.evaluation_confidence.evaluated_weight_coverage, 90);
    assert.strictEqual(result.scoring_metrics.overall_score, 80);
    assert.strictEqual(result.scoring_metrics.overall_score_label, 'Strong');
    assert.strictEqual(result.scoring_metrics.evaluated_weight_coverage, 90);
    assert.strictEqual(result.metadata.schema_version, VERSIONS.schemaVersion);
    assert.strictEqual(result.metadata.methodology_version, VERSIONS.methodologyVersion);
    assert.strictEqual(result.metadata.rubric_version, VERSIONS.rubricVersion);
    assert.strictEqual(result.metadata.commit_sha, 'feedface9876543210');
    assert.strictEqual(result.metadata.tier_used, 'compact-sample');
    assert(typeof result.metadata.evaluated_at === 'string');
    console.log('1. Successful full evaluation pipeline (with 413 fallback): PASS');
  }

  // 2. Explicit target role and experience
  {
    const inspection = makeSyntheticInspection();
    const result = await evaluateGithubRepository(
      {
        githubUrl: 'https://github.com/example-org/service-test-repo',
        targetRole: 'Backend Developer',
        experienceLevel: 'Junior Developer',
      },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async () =>
          JSON.stringify(
            buildValidAiPayload({
              targetRole: 'Backend Developer',
              roleSource: 'user_selected',
              experienceLevel: 'Junior Developer',
              experienceSource: 'user_selected',
            })
          ),
      }
    );

    assert.strictEqual(result.metadata.role_context.target_role, 'Backend Developer');
    assert.strictEqual(result.metadata.role_context.role_selection_source, 'user_selected');
    assert.strictEqual(result.metadata.experience_context.experience_level, 'Junior Developer');
    assert.strictEqual(result.metadata.experience_context.is_provisional, false);
    console.log('2. Explicit target role and experience: PASS');
  }

  // 3. Missing role and default experience
  {
    const inspection = makeSyntheticInspection();
    const result = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async () =>
          JSON.stringify(
            buildValidAiPayload({
              targetRole: 'Full Stack Developer',
              roleSource: 'ai_inferred',
              roleInferenceReason: 'Contains Express backend controllers and React UI entry.',
              experienceLevel: 'Fresher',
              experienceSource: 'default_assessment',
            })
          ),
      }
    );

    assert.strictEqual(result.metadata.role_context.target_role, null);
    assert.strictEqual(result.metadata.role_context.role_selection_source, 'ai_inferred');
    assert.strictEqual(result.metadata.experience_context.experience_level, 'Fresher');
    assert.strictEqual(result.metadata.experience_context.experience_selection_source, 'default_assessment');
    assert.strictEqual(result.metadata.experience_context.is_provisional, true);
    console.log('3. Missing role and default experience: PASS');
  }

  // 4. Repository inspection failure & invalid input
  {
    await assert.rejects(
      () => evaluateGithubRepository({ githubUrl: 'http://not-github.com/foo' }),
      (err) => err.name === 'EvaluationServiceError' && err.code === 'INVALID_INPUT' && err.statusCode === 400
    );

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/missing' },
          {
            inspectGithubRepository: async () => {
              const e = new Error('Repository not found or not publicly accessible.');
              e.statusCode = 404;
              throw e;
            },
          }
        ),
      (err) => err.name === 'EvaluationServiceError' && err.statusCode === 404
    );
    console.log('4. Repository inspection failure and invalid URL input: PASS');
  }

  // 5. Empty repository
  {
    const emptyInspection = inspectRepository({
      githubUrl: 'https://github.com/example-org/empty',
      allFiles: [],
      sourceFiles: [],
      readme: '',
    });

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/empty' },
          { inspectGithubRepository: async () => emptyInspection }
        ),
      (err) =>
        err.name === 'EvaluationServiceError' &&
        err.code === 'EMPTY_OR_UNUSABLE_REPOSITORY' &&
        err.statusCode === 422
    );
    console.log('5. Empty repository rejected cleanly: PASS');
  }

  // 6. Context-budget failure
  {
    const inspection = makeSyntheticInspection();
    await assert.rejects(
      () =>
        evaluateGithubRepository(
          {
            githubUrl: 'https://github.com/example-org/service-test-repo',
            budgetOptions: { maxFiles: 0 },
          },
          { inspectGithubRepository: async () => inspection }
        ),
      (err) =>
        err.name === 'EvaluationServiceError' &&
        err.code === 'INVALID_BUDGET_OPTION' &&
        err.statusCode === 400
    );
    console.log('6. Context-budget failure handled cleanly: PASS');
  }

  // 7. Groq API failure (401, 429 rate limit, network)
  {
    const inspection = makeSyntheticInspection();

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => {
              const e = new Error('Unauthorized');
              e.status = 401;
              throw e;
            },
          }
        ),
      (err) => err.code === 'GROQ_INVALID_KEY' && err.statusCode === 502
    );

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => {
              const e = new Error('Rate limit reached');
              e.status = 429;
              throw e;
            },
          }
        ),
      (err) => err.code === 'GROQ_RATE_LIMIT' && err.statusCode === 429
    );

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => {
              const e = new Error('ETIMEDOUT');
              e.code = 'ETIMEDOUT';
              throw e;
            },
          }
        ),
      (err) => err.code === 'GROQ_NETWORK_ERROR' && err.statusCode === 503
    );
    console.log('7. Groq API failure error mapping: PASS');
  }

  // 8 & 11a. Invalid JSON response + retry limit enforcement
  {
    const inspection = makeSyntheticInspection();
    let calls = 0;

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => {
              calls += 1;
              return '{ broken json :::';
            },
          }
        ),
      (err) => err.code === 'INVALID_AI_JSON' && err.statusCode === 502
    );
    assert.strictEqual(calls, 2, 'Expected initial attempt + exactly 1 repair attempt (total 2 calls)');
    console.log('8 & 11a. Invalid JSON response rejected after max 1 repair retry: PASS');
  }

  // 9 & 11b. Invalid evaluation response + retry limit enforcement
  {
    const inspection = makeSyntheticInspection();
    let calls = 0;

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => {
              calls += 1;
              return JSON.stringify({ schema_version: 'projectlens-evaluation-v1', invalid: true });
            },
          }
        ),
      (err) => err.code === 'EVALUATION_VALIDATION_FAILED' && err.statusCode === 502
    );
    assert.strictEqual(calls, 2, 'Expected initial attempt + exactly 1 repair attempt (total 2 calls)');
    console.log('9 & 11b. Invalid evaluation response rejected after max 1 repair retry: PASS');
  }

  // 10. One controlled validation retry succeeds cleanly
  {
    const inspection = makeSyntheticInspection();
    let calls = 0;
    const seenMessages = [];

    const result = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async ({ messages }) => {
          calls += 1;
          seenMessages.push(messages);
          if (calls === 1) {
            return 'not-valid-json';
          }
          return JSON.stringify(buildValidAiPayload());
        },
      }
    );

    assert.strictEqual(calls, 2);
    assert.strictEqual(result.metadata.repair_attempted, true);
    assert.strictEqual(result.metadata.repair_attempts, 1);
    assert(seenMessages[1].some((m) => m.content.includes('could not be parsed as valid JSON')));
    console.log('10. One controlled validation retry succeeds: PASS');
  }

  // 12. Trusted retrieved paths passed to validator (fabricated AI path rejected)
  {
    const inspection = makeSyntheticInspection();
    let capturedRetrievedFiles = null;

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            validateEvaluationOutput: (parsed, opts) => {
              capturedRetrievedFiles = opts.retrievedFiles;
              return require('../validators/evaluationValidator').validateEvaluationOutput(parsed, opts);
            },
            callGroq: async () =>
              JSON.stringify(
                buildValidAiPayload({
                  citedPath: 'src/fabricated/nonexistentFile.js',
                })
              ),
          }
        ),
      (err) => err.code === 'EVALUATION_VALIDATION_FAILED'
    );

    assert.deepStrictEqual(capturedRetrievedFiles, inspection.trusted_retrieved_paths);
    console.log('12. Trusted retrieved paths enforced by validator: PASS');
  }

  // 13 & 14. AI-supplied score metrics rejected & deterministic backend score calculation
  {
    const inspection = makeSyntheticInspection();

    // AI attempts to supply overall_score: 99 -> rejected even after retry if unfixed
    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () =>
              JSON.stringify(
                buildValidAiPayload({
                  overallScoreOverride: 99,
                  coverageOverride: 100,
                })
              ),
          }
        ),
      (err) => err.code === 'EVALUATION_VALIDATION_FAILED'
    );

    // When AI sets overall_score=null & coverage=null, backend calculates deterministic weighted score
    const mixedPayload = buildValidAiPayload();
    // Set technical_depth (weight 12) = 90, code_quality (weight 12) = 70, all other evaluated (weight 66) = 80
    // Sum = 90*12 + 70*12 + 80*66 = 1080 + 840 + 5280 = 7200; 7200 / 90 = 80
    // Now set code_quality = 75 -> 1080 + 900 + 5280 = 7260; 7260 / 90 = 80.666 -> rounds to 81
    mixedPayload.dimension_scores[0].score = 90;
    mixedPayload.dimension_scores[0].score_label = 'Exceptional';
    mixedPayload.dimension_scores[1].score = 75;
    mixedPayload.dimension_scores[1].score_label = 'Strong';

    const res = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async () => JSON.stringify(mixedPayload),
      }
    );
    assert.strictEqual(res.evaluation.overall_score, 81);
    assert.strictEqual(res.metadata.overall_score_label, 'Strong');
    assert.strictEqual(res.metadata.evaluated_weight_coverage, 90);
    console.log('13 & 14. AI metrics rejected and deterministic backend scoring verified: PASS');
  }

  // 15. No secret leakage in errors or outputs
  {
    const inspection = makeSyntheticInspection();
    const syntheticGroqKey = 'gsk_SecretLeakTest1234567890abcdef';
    const syntheticMongo = 'mongodb+srv://user:SecretPwd99@cluster.example.invalid/db';

    let caught = null;
    try {
      await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => {
            throw new Error(`API failed using key ${syntheticGroqKey} and uri ${syntheticMongo}`);
          },
        }
      );
    } catch (err) {
      caught = err;
    }

    assert(caught !== null);
    assert.strictEqual(caught.message.includes(syntheticGroqKey), false, 'Groq secret leaked in error!');
    assert.strictEqual(caught.message.includes(syntheticMongo), false, 'Mongo URI leaked in error!');
    console.log('15. No secret leakage in errors: PASS');
  }

  // 16. Regression: reproduce finish_reason="length" omitting overall_score, strengths, weaknesses, technical_findings, improvement_plan
  {
    const inspection = makeSyntheticInspection();
    const truncatedPayload = buildValidAiPayload();
    delete truncatedPayload.overall_score;
    delete truncatedPayload.strengths;
    delete truncatedPayload.weaknesses;
    delete truncatedPayload.technical_findings;
    delete truncatedPayload.improvement_plan;
    delete truncatedPayload.learning_recommendations;
    delete truncatedPayload.interview_preparation;
    delete truncatedPayload.resume_readiness;
    delete truncatedPayload.evaluation_confidence;
    delete truncatedPayload.limitations;

    let calls = 0;
    const seenMessages = [];
    let caught = null;
    try {
      await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async ({ messages }) => {
            calls += 1;
            seenMessages.push(messages);
            return {
              content: JSON.stringify(truncatedPayload),
              finishReason: 'length',
            };
          },
        }
      );
    } catch (err) {
      caught = err;
    }

    assert(caught !== null);
    assert.strictEqual(caught.code, 'EVALUATION_VALIDATION_FAILED');
    assert.strictEqual(calls, 2);
    const errorPaths = (caught.details || []).map((e) => e.path);
    for (const expectedMissing of [
      'overall_score',
      'strengths',
      'weaknesses',
      'technical_findings',
      'improvement_plan',
    ]) {
      assert(
        errorPaths.includes(expectedMissing),
        `Expected missing top-level error for ${expectedMissing}`
      );
      assert(
        caught.message.includes(`[${expectedMissing}]`),
        `Expected error message to mention [${expectedMissing}]`
      );
    }
    const repairSystem = seenMessages[1].find((m) => m.role === 'system')?.content || '';
    const repairGuidance = seenMessages[1][seenMessages[1].length - 1]?.content || '';
    assert(repairSystem.includes('projectlens-evaluation-v1'));
    assert(repairSystem.includes('"overall_score": null'));
    assert(repairGuidance.includes('finish_reason="length"'));
    assert(repairGuidance.includes('Include ALL 18 top-level keys'));
    console.log('16. Regression (truncation error preserves full schema on repair & rejects unfixed output): PASS');
  }

  // 17. Regression: finish_reason="length" triggers repair prompt and succeeds when complete 17-key JSON returned
  {
    const inspection = makeSyntheticInspection();
    const truncatedPayload = buildValidAiPayload();
    delete truncatedPayload.overall_score;
    delete truncatedPayload.strengths;
    delete truncatedPayload.weaknesses;
    delete truncatedPayload.technical_findings;
    delete truncatedPayload.improvement_plan;

    let calls = 0;
    const seenMessages = [];
    const result = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async ({ messages }) => {
          calls += 1;
          seenMessages.push(messages);
          if (calls === 1) {
            return {
              content: JSON.stringify(truncatedPayload),
              finishReason: 'length',
            };
          }
          return {
            content: JSON.stringify(buildValidAiPayload()),
            finishReason: 'stop',
          };
        },
      }
    );

    assert.strictEqual(calls, 2);
    assert.strictEqual(result.metadata.repair_attempted, true);
    assert.strictEqual(result.metadata.repair_attempts, 1);
    assert.strictEqual(typeof result.evaluation.overall_score, 'number');
    assert.strictEqual(typeof result.evaluation.evaluation_confidence.evaluated_weight_coverage, 'number');
    const repairMsg = seenMessages[1][seenMessages[1].length - 1].content;
    assert(repairMsg.includes('finish_reason="length"'));
    console.log('17. Regression (finish_reason="length" controlled repair succeeds with valid 17-key output): PASS');
  }

  // 18. Regression: verified_resume_points empty evidence_paths failure -> repair prompt guidance & strict validation
  {
    const inspection = makeSyntheticInspection();

    // 18a. Initial failure reproduces exact missing evidence_paths error; repair moves unverified claim to missing_information
    const badResumePayload = buildValidAiPayload();
    badResumePayload.resume_readiness = {
      status: 'developing',
      summary: 'Project implements core routes, though deployment claims lack evidence.',
      verified_resume_points: [
        {
          statement: 'Served 5,000 active production users cleanly.',
          evidence_paths: [],
          verification_status: 'verified',
        },
      ],
      missing_information: [],
      suggested_improvements: ['Add verification details for deployment.'],
    };

    const repairedResumePayload = buildValidAiPayload();
    repairedResumePayload.resume_readiness = {
      status: 'developing',
      summary: 'Core API files verified; deployment scale remains unverified.',
      verified_resume_points: [
        {
          statement: 'Implemented Express server entry and controller endpoints.',
          evidence_paths: ['backend/server.js'],
          verification_status: 'verified',
        },
      ],
      missing_information: [
        'Active user metrics and production deployment status could not be verified from inspected repository files.',
      ],
      suggested_improvements: ['Document deployment setup in README.md.'],
    };

    let calls = 0;
    const seenMessages = [];
    const repairedResult = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async ({ messages }) => {
          calls += 1;
          seenMessages.push(messages);
          return JSON.stringify(calls === 1 ? badResumePayload : repairedResumePayload);
        },
      }
    );

    assert.strictEqual(calls, 2);
    assert.strictEqual(repairedResult.metadata.repair_attempted, true);
    assert.deepStrictEqual(
      repairedResult.evaluation.resume_readiness.verified_resume_points[0].evidence_paths,
      ['backend/server.js']
    );
    const repairSystem = seenMessages[1].find((m) => m.role === 'system')?.content || '';
    const repairUser = seenMessages[1][seenMessages[1].length - 1]?.content || '';
    assert(repairSystem.includes('resume_readiness.missing_information'));
    assert(repairUser.includes('resume_readiness.verified_resume_points[0].evidence_paths'));
    assert(repairUser.includes('resume_readiness.missing_information'));

    // 18b. If AI still leaves verified_resume_points[0].evidence_paths empty after repair, reject strictly without dummy paths
    let rejected = null;
    try {
      await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => JSON.stringify(badResumePayload),
        }
      );
    } catch (err) {
      rejected = err;
    }

    assert(rejected !== null);
    assert.strictEqual(rejected.code, 'EVALUATION_VALIDATION_FAILED');
    assert(
      rejected.message.includes(
        '[resume_readiness.verified_resume_points[0].evidence_paths] verified_resume_points entry must include at least one evidence path.'
      )
    );
    console.log('18. Regression (verified_resume_points evidence_paths repair & strict rejection): PASS');
  }

  // 19. Regression: reliability score handling ("fifty", 50, "50", invalid words, out-of-range)
  {
    const inspection = makeSyntheticInspection();

    const makeWithReliabilityScore = (scoreValue, scoreLabel = 'Developing') => {
      const payload = buildValidAiPayload();
      const rel = payload.dimension_scores.find((d) => d.dimension_id === 'reliability');
      rel.score = scoreValue;
      rel.score_label = scoreLabel;
      return payload;
    };

    // 19a. Direct unit checks on strict score normalization
    assert.strictEqual(normalizeEvaluatedDimensionScore('fifty'), 50);
    assert.strictEqual(normalizeEvaluatedDimensionScore(' Fifty '), 50);
    assert.strictEqual(normalizeEvaluatedDimensionScore(50), 50);
    assert.strictEqual(normalizeEvaluatedDimensionScore('50'), 50);
    assert.strictEqual(normalizeEvaluatedDimensionScore('seventy-five'), 75);
    assert.strictEqual(normalizeEvaluatedDimensionScore('zero'), 0);
    assert.strictEqual(normalizeEvaluatedDimensionScore('one hundred'), 100);

    for (const invalidVal of [
      'about fifty',
      'fifty ten',
      'twenty twenty',
      'high',
      'fifty percent',
      'negative fifty',
      'one hundred five',
      'two hundred',
      '50.5',
      '-5',
      '105',
      '',
    ]) {
      assert.strictEqual(
        normalizeEvaluatedDimensionScore(invalidVal),
        invalidVal,
        `Ambiguous/invalid score "${invalidVal}" must NOT be converted`
      );
    }

    // 19b. Direct validator still rejects raw string/word without normalization
    const directValidatorRes = validateEvaluationOutput(makeWithReliabilityScore('fifty'), {
      retrievedFiles: inspection.trusted_retrieved_paths,
    });
    assert.strictEqual(directValidatorRes.valid, false);
    assert(directValidatorRes.errors.some((e) => /received fifty/i.test(e.message)));

    // 19c. Pipeline safely normalizes "reliability": "fifty", "reliability": 50, and "reliability": "50"
    for (const validInputScore of ['fifty', 50, '50']) {
      const res = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => JSON.stringify(makeWithReliabilityScore(validInputScore, 'Developing')),
        }
      );

      const reliabilityDim = res.evaluation.dimension_scores.find(
        (d) => d.dimension_id === 'reliability'
      );
      assert.strictEqual(reliabilityDim.score, 50);
      assert.strictEqual(typeof reliabilityDim.score, 'number');
      assert.strictEqual(reliabilityDim.score_label, 'Developing');
      // Weighted sum: all other evaluated dimensions (weight 82) = 80, reliability (weight 8) = 50
      // (80*82 + 50*8) / 90 = (6560 + 400) / 90 = 6960 / 90 = 77.33 -> 77 (Strong)
      assert.strictEqual(res.evaluation.overall_score, 77);
      assert.strictEqual(res.metadata.overall_score_label, 'Strong');
    }

    // 19d. Excluded dimension with "fifty" is NOT normalized into a passable score (stays rejected)
    const excludedBad = makeWithReliabilityScore('fifty', null);
    const relExcluded = excludedBad.dimension_scores.find((d) => d.dimension_id === 'reliability');
    relExcluded.status = 'not_verifiable';
    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => JSON.stringify(excludedBad),
          }
        ),
      (err) => err.code === 'EVALUATION_VALIDATION_FAILED'
    );

    // 19e. Invalid words & out-of-range scores trigger numeric repair prompt and reject cleanly if unfixed
    for (const badScore of ['about fifty', 'high', -1, 101, '105']) {
      let repairPromptSeen = '';
      let systemPromptSeen = '';
      let rejected = null;
      try {
        await evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async ({ messages }) => {
              if (messages.length > 2) {
                systemPromptSeen = messages[0].content;
                repairPromptSeen = messages[messages.length - 1].content;
              }
              return JSON.stringify(makeWithReliabilityScore(badScore, 'Developing'));
            },
          }
        );
      } catch (err) {
        rejected = err;
      }
      assert(rejected !== null, `Expected rejection for invalid score ${String(badScore)}`);
      assert.strictEqual(rejected.code, 'EVALUATION_VALIDATION_FAILED');
      assert(systemPromptSeen.includes('"score":50'));
      assert(repairPromptSeen.includes('unquoted JSON integer from 0 to 100'));
      assert(repairPromptSeen.includes('"score":50'));
    }

    console.log('19. Regression (reliability score handling: "fifty", 50, "50", invalid words, out-of-range): PASS');
  }

  // 20. Step 4: structured project_understanding preserved & backend inspection metadata attached (and AI spoofing rejected)
  {
    const inspection = makeSyntheticInspection();
    const res = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async () => JSON.stringify(buildValidAiPayload()),
      }
    );

    assert.strictEqual(res.evaluation.project_understanding.project_name, 'service-test-repo');
    assert.strictEqual(res.evaluation.project_understanding.key_features[0].status, 'implemented');
    assert.strictEqual(res.evaluation.project_understanding.key_features[1].status, 'readme_only');
    assert(res.evaluation.project_understanding.unverified_claims.length >= 1);

    assert(res.evaluation.inspection_metrics && typeof res.evaluation.inspection_metrics === 'object');
    assert(res.evaluation.architecture_profile && typeof res.evaluation.architecture_profile === 'object');
    assert(res.evaluation.inspection_completeness && typeof res.evaluation.inspection_completeness === 'object');
    assert(res.evaluation.confidence_assessment && typeof res.evaluation.confidence_assessment === 'object');
    assert(Array.isArray(res.evaluation.inspection_limitations));
    assert.deepStrictEqual(res.evaluation.inspection_metrics, res.metadata.inspection_metrics);
    assert.deepStrictEqual(res.evaluation.confidence_assessment, res.metadata.confidence_assessment);

    // AI attempting to inject or override backend-owned inspection_completeness must be rejected
    const spoofedPayload = buildValidAiPayload();
    spoofedPayload.inspection_completeness = { status: 'complete', layer_coverage_percentage: 100 };
    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => JSON.stringify(spoofedPayload),
          }
        ),
      (err) => err.code === 'EVALUATION_VALIDATION_FAILED'
    );
    console.log('20. Step 4 project_understanding & backend inspection metadata attachment: PASS');
  }

  // 21 & 22. Step 4: confidence ceiling enforcement + fallback on missing/invalid AI confidence + independent coverage
  {
    const baseInspection = makeSyntheticInspection();
    // Simulate a partial repository where backend ceiling is medium
    const partialBudgetContext = (insp, opts) => {
      const budget = require('../inspection/contextBudgeter').buildContextBudget(insp, opts);
      return {
        ...budget,
        confidence_assessment: {
          level: 'medium',
          max_allowed_confidence: 'medium',
          evidence_quality: 'moderate',
          reasons: ['Some lower-priority files were omitted to fit prompt limits.'],
        },
        inspection_completeness: {
          ...budget.inspection_completeness,
          status: 'partial',
          layer_coverage_percentage: 75,
          rubric_coverage_independent: true,
        },
      };
    };

    // Case 21: AI claims "high" confidence when backend ceiling is "medium" -> clamped to "medium"
    const overconfident = buildValidAiPayload();
    overconfident.evaluation_confidence = {
      level: 'high',
      evaluated_weight_coverage: null,
      evidence_quality: 'strong',
      reason: 'Everything looks thoroughly implemented.',
    };

    const clampedRes = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => baseInspection,
        buildContextBudget: partialBudgetContext,
        getGroqModel: () => 'synthetic-model',
        callGroq: async () => JSON.stringify(overconfident),
      }
    );

    assert.strictEqual(clampedRes.evaluation.evaluation_confidence.level, 'medium');
    assert(clampedRes.evaluation.evaluation_confidence.reason.includes('Capped at "medium"'));
    assert(
      clampedRes.evaluation.evaluation_confidence.reason.includes(
        'Some lower-priority files were omitted'
      )
    );
    assert.strictEqual(clampedRes.metadata.confidence_enforcement.action, 'clamped_to_max_allowed');
    // Rubric coverage stays 90 while inspection completeness is 75% (kept strictly separate!)
    assert.strictEqual(clampedRes.evaluation.evaluation_confidence.evaluated_weight_coverage, 90);
    assert.strictEqual(clampedRes.evaluation.inspection_completeness.layer_coverage_percentage, 75);

    // Case 22: Missing or invalid AI evaluation_confidence falls back to backend confidence_assessment
    for (const badConfidence of [null, undefined, { level: 'certain', evaluated_weight_coverage: null }]) {
      const brokenConfPayload = buildValidAiPayload();
      brokenConfPayload.evaluation_confidence = badConfidence;

      const fallbackRes = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => baseInspection,
          buildContextBudget: partialBudgetContext,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => JSON.stringify(brokenConfPayload),
        }
      );
      assert.strictEqual(fallbackRes.evaluation.evaluation_confidence.level, 'medium');
      assert.strictEqual(fallbackRes.evaluation.evaluation_confidence.evaluated_weight_coverage, 90);
      assert(fallbackRes.evaluation.evaluation_confidence.reason.includes('Some lower-priority files'));
      assert.strictEqual(fallbackRes.metadata.confidence_enforcement.applied, true);
    }
    console.log('21 & 22. Step 4 confidence ceiling clamping & missing/invalid fallback: PASS');
  }

  // 23 & 24. Step 4: omitted source file reference rejected & 10-dimension weighted scoring untouched
  {
    const extraContent = Array.from({ length: 8 }, (_, idx) => ({
      path: `backend/services/extraService${idx}.js`,
      content: `exports.fn${idx} = () => ${idx};\n`.repeat(140),
    }));
    const inspection = inspectRepository({
      githubUrl: 'https://github.com/example-org/service-test-repo',
      description: 'Repo with files that will be omitted on tighter budget tiers',
      language: 'JavaScript',
      defaultBranch: 'main',
      commitSha: 'deadbeef12345678',
      readme: '# Repo',
      dependencies: { express: '^4.19.0' },
      allFiles: [
        'README.md',
        'package.json',
        'backend/server.js',
        'backend/controllers/itemController.js',
        'frontend/src/App.jsx',
        ...extraContent.map((f) => f.path),
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"service-test-repo","dependencies":{"express":"^4.19.0"}}' },
        { path: 'backend/server.js', content: 'const express = require("express");\napp.listen(5000);' },
        { path: 'backend/controllers/itemController.js', content: 'exports.list = (req, res) => res.json([]);' },
        { path: 'frontend/src/App.jsx', content: 'export default function App() { return <main>Hi</main>; }' },
        ...extraContent,
      ],
    });

    // Force tighter tier where some retrieved extraService files are omitted from AI context
    const budget = require('../inspection/contextBudgeter').buildContextBudget(inspection, {
      tier: 'minimal-core',
    });
    const omittedPath = budget.coverage_and_limitations.omitted_files_not_ai_inspected.find(
      (p) =>
        p.startsWith('backend/services/extraService') &&
        inspection.trusted_retrieved_paths.includes(p)
    );
    assert(
      omittedPath,
      'Expected at least one retrieved extraService file to be omitted under minimal-core'
    );

    const badOmittedCitation = buildValidAiPayload();
    badOmittedCitation.project_understanding.implementation_evidence.push({
      area: 'Omitted extra service',
      summary: 'Pretends to inspect an omitted service file.',
      evidence_paths: [omittedPath],
    });

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          {
            githubUrl: 'https://github.com/example-org/service-test-repo',
            budgetOptions: { tier: 'minimal-core' },
          },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async () => JSON.stringify(badOmittedCitation),
          }
        ),
      (err) =>
        err.code === 'EVALUATION_VALIDATION_FAILED' &&
        (err.details || []).some((d) => d.code === 'OMITTED_FILE_PATH_NOT_INSPECTED')
    );
    console.log('23 & 24. Step 4 omitted file reference rejected & rubric scoring preserved: PASS');
  }

  // 25 & 26. Task 1 & 2: actual token usage telemetry, TPM vs context-window distinction, and stage-separated AI evidence metrics
  {
    const inspection = makeSyntheticInspection();

    // 25a: TPM throttle falls back cleanly and records actual token usage
    let callIdx = 0;
    const tpmFallbackRes = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        callGroq: async ({ tier }) => {
          callIdx += 1;
          if (callIdx === 1) {
            const err = new Error('Request too large for model on tokens per minute (TPM): Limit 8000');
            err.status = 413;
            throw err;
          }
          assert.strictEqual(tier.name, 'compact-sample');
          return {
            content: JSON.stringify(buildValidAiPayload()),
            finishReason: 'stop',
            usage: { prompt_tokens: 4120, completion_tokens: 1180, total_tokens: 5300 },
          };
        },
      }
    );

    assert.strictEqual(tpmFallbackRes.metadata.tier_used, 'compact-sample');
    assert.strictEqual(tpmFallbackRes.metadata.tier_fallback_history.length, 1);
    assert.strictEqual(tpmFallbackRes.metadata.tier_fallback_history[0].reason_type, 'tpm_throttle');
    assert.strictEqual(tpmFallbackRes.metadata.token_usage.actual.is_measured, true);
    assert.strictEqual(tpmFallbackRes.metadata.token_usage.actual.prompt_tokens, 4120);
    assert.strictEqual(tpmFallbackRes.metadata.token_usage.actual.completion_tokens, 1180);
    assert.strictEqual(tpmFallbackRes.metadata.token_usage.actual.total_tokens, 5300);

    // Stage-separated metrics match actual supplied & AI-inspected paths (never conflating repo-inspected with AI-inspected)
    const stageMetrics = tpmFallbackRes.evaluation.inspection_metrics.stage_metrics;
    assert.strictEqual(
      stageMetrics.repository_inspected_files,
      inspection.inspection_metrics.inspected_files
    );
    assert.strictEqual(
      stageMetrics.files_supplied_to_groq,
      tpmFallbackRes.metadata.supplied_to_groq_paths.length
    );
    assert(stageMetrics.ai_inspected_evidence_files >= 1);
    const suppliedSet = new Set(tpmFallbackRes.metadata.supplied_to_groq_paths);
    for (const p of stageMetrics.ai_inspected_evidence_paths) {
      assert(suppliedSet.has(p), `AI evidence path ${p} was not in supplied_to_groq_paths`);
    }
    assert(stageMetrics.per_layer.api.ai_inspected_evidence >= 1);

    // 25b: context_length_exceeded classified distinctly as context_window
    let ctxCaught = null;
    try {
      await evaluateGithubRepository(
        {
          githubUrl: 'https://github.com/example-org/service-test-repo',
          budgetOptions: { tier: 'minimal-core' },
        },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => {
            const err = new Error('This model maximum context length is 8192 tokens.');
            err.code = 'context_length_exceeded';
            throw err;
          },
        }
      );
    } catch (err) {
      ctxCaught = err;
    }
    assert(ctxCaught !== null);
    assert.strictEqual(ctxCaught.code, 'GROQ_PAYLOAD_TOO_LARGE');
    assert.strictEqual(ctxCaught.limitType, 'context_window');

    console.log('25 & 26. Token telemetry, TPM vs context-window distinction, and stage metrics: PASS');
  }

  // 27-31. Regression: omitted 5 tail fields, single missing field, truncated JSON, repair success, repair still failing, valid complete response
  {
    const inspection = makeSyntheticInspection();
    const fiveTailKeys = [
      'improvement_plan',
      'learning_recommendations',
      'interview_preparation',
      'resume_readiness',
      'limitations',
    ];

    // 27a. Missing all five tail fields -> repair prompt names all 5 + schemas; if unfixed, rejects without fabrication
    {
      const missingFive = buildValidAiPayload();
      for (const k of fiveTailKeys) delete missingFive[k];
      let calls = 0;
      let repairMsgSeen = '';
      let caught = null;
      try {
        await evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            callGroq: async ({ messages }) => {
              calls += 1;
              if (calls === 2) {
                repairMsgSeen = messages[messages.length - 1].content;
              }
              return JSON.stringify(missingFive);
            },
          }
        );
      } catch (err) {
        caught = err;
      }
      assert(caught !== null);
      assert.strictEqual(caught.code, 'EVALUATION_VALIDATION_FAILED');
      assert.strictEqual(calls, 2);
      for (const k of fiveTailKeys) {
        assert(repairMsgSeen.includes(k), `Expected repair prompt to mention missing field ${k}`);
        assert(caught.message.includes(`[${k}]`), `Expected final error to mention [${k}]`);
      }
      assert(repairMsgSeen.includes('Required top-level keys (18'));
      assert(repairMsgSeen.includes('Required tail & action section structures'));
    }

    // 27b. Missing only one field (`limitations`) -> rejects if unfixed and names the field in repair prompt
    {
      const missingOne = buildValidAiPayload();
      delete missingOne.limitations;
      let calls = 0;
      let repairMsgSeen = '';
      await assert.rejects(
        () =>
          evaluateGithubRepository(
            { githubUrl: 'https://github.com/example-org/service-test-repo' },
            {
              inspectGithubRepository: async () => inspection,
              getGroqModel: () => 'synthetic-model',
              callGroq: async ({ messages }) => {
                calls += 1;
                if (calls === 2) repairMsgSeen = messages[messages.length - 1].content;
                return JSON.stringify(missingOne);
              },
            }
          ),
        (err) => err.code === 'EVALUATION_VALIDATION_FAILED' && err.message.includes('[limitations]')
      );
      assert.strictEqual(calls, 2);
      assert(repairMsgSeen.includes('limitations'));
    }

    // 28. Truncated mid-JSON Groq response (`finishReason: 'length'`) -> triggers complete schema repair and succeeds when fixed
    {
      let calls = 0;
      let repairMsgSeen = '';
      const validComplete = buildValidAiPayload();
      const truncatedMidJson = JSON.stringify(validComplete).slice(0, 420);

      const repairedFromTruncatedJson = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async ({ messages }) => {
            calls += 1;
            if (calls === 1) {
              return { content: truncatedMidJson, finishReason: 'length' };
            }
            repairMsgSeen = messages[messages.length - 1].content;
            return { content: JSON.stringify(validComplete), finishReason: 'stop' };
          },
        }
      );
      assert.strictEqual(calls, 2);
      assert.strictEqual(repairedFromTruncatedJson.metadata.repair_attempted, true);
      assert.strictEqual(repairedFromTruncatedJson.evaluation.overall_score, 80);
      assert(repairMsgSeen.includes('Required top-level keys (18'));
      assert(repairMsgSeen.includes('Required tail & action section structures'));
    }

    // 29. Missing 5 tail fields -> successful repair produces complete validated evaluation
    {
      const missingFive = buildValidAiPayload();
      for (const k of fiveTailKeys) delete missingFive[k];
      let calls = 0;
      const repairedOk = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => {
            calls += 1;
            return calls === 1 ? JSON.stringify(missingFive) : JSON.stringify(buildValidAiPayload());
          },
        }
      );
      assert.strictEqual(calls, 2);
      assert.strictEqual(repairedOk.metadata.repair_attempts, 1);
      for (const k of fiveTailKeys) {
        assert(k in repairedOk.evaluation, `Expected repaired evaluation to include ${k}`);
      }
      assert.strictEqual(repairedOk.evaluation.overall_score, 80);
    }

    // 30. Repair response still failing validation (e.g. still omits resume_readiness & limitations) -> rejected cleanly
    {
      const missingFive = buildValidAiPayload();
      for (const k of fiveTailKeys) delete missingFive[k];
      const stillBrokenRepair = buildValidAiPayload();
      delete stillBrokenRepair.resume_readiness;
      delete stillBrokenRepair.limitations;
      let calls = 0;
      await assert.rejects(
        () =>
          evaluateGithubRepository(
            { githubUrl: 'https://github.com/example-org/service-test-repo' },
            {
              inspectGithubRepository: async () => inspection,
              getGroqModel: () => 'synthetic-model',
              callGroq: async () => {
                calls += 1;
                return calls === 1 ? JSON.stringify(missingFive) : JSON.stringify(stillBrokenRepair);
              },
            }
          ),
        (err) =>
          err.code === 'EVALUATION_VALIDATION_FAILED' &&
          err.message.includes('[resume_readiness]') &&
          err.message.includes('[limitations]')
      );
      assert.strictEqual(calls, 2);
    }

    // 31. Valid complete 18-key evaluation passes on first try with zero repairs
    {
      let calls = 0;
      const cleanRes = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          callGroq: async () => {
            calls += 1;
            return JSON.stringify(buildValidAiPayload());
          },
        }
      );
      assert.strictEqual(calls, 1);
      assert.strictEqual(cleanRes.metadata.repair_attempted, false);
      assert.strictEqual(cleanRes.evaluation.overall_score, 80);
    }

    console.log('27-31. Regression (5-field & 1-field omission, truncation, repair success/failure, valid complete): PASS');
  }

  // 32-35. TPM 429 retry-after handling, exhausted backoff, context-window vs quota classification, and compact repair under TPM constraints
  {
    const { extractRetryAfterMs } = require('./evaluationService');
    const inspection = makeSyntheticInspection();

    // 32a. Retry-After parsing unit checks (header seconds, reset duration, message hint)
    assert.strictEqual(
      extractRetryAfterMs({ headers: { 'retry-after': '7' } }).delayMs,
      7000
    );
    assert.strictEqual(
      extractRetryAfterMs({ headers: { 'x-ratelimit-reset-tokens': '6.5s' } }).delayMs,
      6500
    );
    assert.strictEqual(
      extractRetryAfterMs({ message: 'Rate limit reached. Please try again in 4.2s.' }).delayMs,
      4200
    );

    // 32b. Simulated TPM 429 with Retry-After succeeds after waiting
    {
      const slept = [];
      let calls = 0;
      const res = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          sleep: async (ms) => {
            slept.push(ms);
          },
          callGroq: async () => {
            calls += 1;
            if (calls === 1) {
              const err = new Error('Rate limit reached on tokens per minute (TPM)');
              err.status = 429;
              err.headers = { 'retry-after': '7' };
              throw err;
            }
            return {
              content: JSON.stringify(buildValidAiPayload()),
              finishReason: 'stop',
              usage: { prompt_tokens: 2800, completion_tokens: 1400, total_tokens: 4200 },
            };
          },
        }
      );

      assert.strictEqual(calls, 2);
      assert.deepStrictEqual(slept, [7000]);
      assert.strictEqual(res.metadata.tpm_retry_attempts, 1);
      assert.strictEqual(res.metadata.tpm_total_delay_ms, 7000);
      assert.strictEqual(res.metadata.tpm_retry_history[0].retry_after_source, 'retry-after-header');
      assert.strictEqual(res.metadata.token_usage.actual.total_tokens, 4200);
    }

    // 33. Exhausted TPM 429 retries across all tiers -> bounded attempts, actionable error & telemetry
    {
      const slept = [];
      let calls = 0;
      let caught = null;
      try {
        await evaluateGithubRepository(
          {
            githubUrl: 'https://github.com/example-org/service-test-repo',
            budgetOptions: { tier: 'minimal-core' },
          },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            maxTpmRetries: 2,
            sleep: async (ms) => {
              slept.push(ms);
            },
            callGroq: async () => {
              calls += 1;
              const err = new Error('Rate limit reached on TPM. Please try again in 5s.');
              err.status = 429;
              throw err;
            },
          }
        );
      } catch (err) {
        caught = err;
      }

      assert(caught !== null);
      assert.strictEqual(caught.code, 'GROQ_RATE_LIMIT');
      assert.strictEqual(caught.statusCode, 429);
      assert.strictEqual(caught.limitType, 'tpm_throttle');
      assert.strictEqual(calls, 3); // 1 initial + 2 retries
      assert.deepStrictEqual(slept, [5000, 5000]);
      assert.strictEqual(caught.details.tpm_retry_attempts, 2);
      assert.strictEqual(caught.details.tpm_total_delay_ms, 10000);
      assert(caught.message.includes('Wait at least 5s'));
    }

    // 34. Context-window error does not sleep and quota_exhausted fails immediately without retrying
    {
      const slept = [];
      let ctxCalls = 0;
      let ctxCaught = null;
      try {
        await evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            sleep: async (ms) => slept.push(ms),
            callGroq: async () => {
              ctxCalls += 1;
              const err = new Error('This model maximum context length is 8192 tokens.');
              err.code = 'context_length_exceeded';
              throw err;
            },
          }
        );
      } catch (err) {
        ctxCaught = err;
      }
      assert.strictEqual(ctxCaught.code, 'GROQ_PAYLOAD_TOO_LARGE');
      assert.strictEqual(ctxCaught.limitType, 'context_window');
      assert.strictEqual(slept.length, 0, 'Context window errors must not sleep');
      assert.strictEqual(ctxCalls, 4, 'Should fall back across all 4 payload tiers');

      let quotaCalls = 0;
      await assert.rejects(
        () =>
          evaluateGithubRepository(
            { githubUrl: 'https://github.com/example-org/service-test-repo' },
            {
              inspectGithubRepository: async () => inspection,
              getGroqModel: () => 'synthetic-model',
              sleep: async (ms) => slept.push(ms),
              callGroq: async () => {
                quotaCalls += 1;
                const err = new Error('You exceeded your current quota and billing limit.');
                err.status = 429;
                err.code = 'insufficient_quota';
                throw err;
              },
            }
          ),
        (err) => err.code === 'GROQ_QUOTA_EXCEEDED' && err.statusCode === 429
      );
      assert.strictEqual(quotaCalls, 1, 'Billing quota exhaustion must not retry');
    }

    // 35. Schema repair uses compact context (no raw source re-sent) and safely retries TPM 429 on repair call
    {
      const missingTail = buildValidAiPayload();
      delete missingTail.improvement_plan;
      delete missingTail.limitations;
      const slept = [];
      const seenMessages = [];
      let calls = 0;

      const repairedRes = await evaluateGithubRepository(
        { githubUrl: 'https://github.com/example-org/service-test-repo' },
        {
          inspectGithubRepository: async () => inspection,
          getGroqModel: () => 'synthetic-model',
          sleep: async (ms) => slept.push(ms),
          callGroq: async ({ messages }) => {
            calls += 1;
            seenMessages.push(messages);
            if (calls === 1) {
              return {
                content: JSON.stringify(missingTail),
                finishReason: 'stop',
                usage: { prompt_tokens: 3400, completion_tokens: 1800, total_tokens: 5200 },
              };
            }
            if (calls === 2) {
              const err = new Error('TPM rate limit exceeded on repair. Please try again in 5s.');
              err.status = 429;
              throw err;
            }
            return {
              content: JSON.stringify(buildValidAiPayload()),
              finishReason: 'stop',
              usage: { prompt_tokens: 1650, completion_tokens: 1450, total_tokens: 3100 },
            };
          },
        }
      );

      assert.strictEqual(calls, 3);
      assert.deepStrictEqual(slept, [5000]);
      assert.strictEqual(repairedRes.metadata.repair_attempts, 1);
      assert.strictEqual(repairedRes.metadata.repair_used_compact_context, true);
      assert.strictEqual(repairedRes.metadata.tpm_retry_attempts, 1);
      assert.strictEqual(repairedRes.metadata.tpm_retry_history[0].call_type, 'repair');
      assert.strictEqual(repairedRes.metadata.token_usage.actual.per_call.length, 2);
      assert.strictEqual(repairedRes.metadata.token_usage.actual.total_tokens, 8300);

      // Compact repair prompt must NOT re-send full raw source blocks
      const initialUserMsg = seenMessages[0][1].content;
      const repairUserMsg = seenMessages[1][1].content;
      assert.strictEqual(repairUserMsg.includes('<<<BEGIN_UNTRUSTED_REPOSITORY_DATA>>>'), false);
      assert.strictEqual(repairUserMsg.includes('--- FILE:'), false);
      assert(repairUserMsg.includes('Trusted Inspected File Paths'));
      assert(repairUserMsg.includes('Repair Context (compact mode'));
      assert(initialUserMsg.includes('<<<BEGIN_UNTRUSTED_REPOSITORY_DATA>>>'));
    }

    console.log('32-35. TPM 429 Retry-After, exhaustion, classification, and compact repair under TPM: PASS');
  }

  // 36. TPD limit (message and header signal): 0 retries, no tier cascade, actionable GROQ_TPD_LIMIT
  {
    const inspection = makeSyntheticInspection();

    for (const errFactory of [
      () => {
        const err = new Error('Rate limit reached for tokens per day (TPD): Limit 100000.');
        err.status = 429;
        err.code = 'rate_limit_exceeded';
        err.headers = { 'x-ratelimit-reset-tokens': '2h15m' };
        return err;
      },
      () => {
        const err = new Error('Daily token quota exceeded for model.');
        err.status = 429;
        err.type = 'tokens';
        err.headers = {
          'x-ratelimit-remaining-tokens': '0',
          'x-ratelimit-reset-tokens': '3h5m',
        };
        return err;
      },
    ]) {
      let calls = 0;
      const slept = [];

      await assert.rejects(
        () =>
          evaluateGithubRepository(
            { githubUrl: 'https://github.com/example-org/service-test-repo' },
            {
              inspectGithubRepository: async () => inspection,
              getGroqModel: () => 'synthetic-model',
              maxTpmRetries: 3,
              sleep: async (ms) => slept.push(ms),
              callGroq: async () => {
                calls += 1;
                throw errFactory();
              },
            }
          ),
        (err) => {
          assert.strictEqual(err.code, 'GROQ_TPD_LIMIT');
          assert.strictEqual(err.statusCode, 429);
          assert.strictEqual(err.limitType, 'tpd_limit');
          assert(err.message.includes('daily token limit (TPD)'), err.message);
          assert(err.message.includes('Wait ~'), err.message);
          return true;
        }
      );

      assert.strictEqual(calls, 1, 'TPD must not perform futile retries or tier fallback');
      assert.strictEqual(slept.length, 0);
    }
    console.log('36. TPD limit zero-retry actionable handling: PASS');
  }

  // 37. RPD limit (message and header signal): 0 retries, no tier cascade, actionable GROQ_RPD_LIMIT
  {
    const inspection = makeSyntheticInspection();

    for (const errFactory of [
      () => {
        const err = new Error('Rate limit reached for requests per day (RPD): Limit 100.');
        err.status = 429;
        err.headers = { 'x-ratelimit-reset-requests': '14m24s' };
        return err;
      },
      () => {
        const err = new Error('Rate limit reached for requests.');
        err.status = 429;
        err.headers = {
          'x-ratelimit-limit-requests': '100',
          'x-ratelimit-remaining-requests': '0',
          'x-ratelimit-reset-requests': '14m24s',
          'x-ratelimit-remaining-tokens': '8000',
        };
        return err;
      },
    ]) {
      let calls = 0;
      const slept = [];

      await assert.rejects(
        () =>
          evaluateGithubRepository(
            { githubUrl: 'https://github.com/example-org/service-test-repo' },
            {
              inspectGithubRepository: async () => inspection,
              getGroqModel: () => 'synthetic-model',
              maxTpmRetries: 3,
              sleep: async (ms) => slept.push(ms),
              callGroq: async () => {
                calls += 1;
                throw errFactory();
              },
            }
          ),
        (err) => {
          assert.strictEqual(err.code, 'GROQ_RPD_LIMIT');
          assert.strictEqual(err.statusCode, 429);
          assert.strictEqual(err.limitType, 'rpd_limit');
          assert(err.message.includes('daily request limit (RPD)'), err.message);
          assert(err.message.includes('14m 24s'), err.message);
          return true;
        }
      );

      assert.strictEqual(calls, 1, 'RPD must not perform futile retries or tier fallback');
      assert.strictEqual(slept.length, 0);
    }
    console.log('37. RPD limit zero-retry actionable handling: PASS');
  }

  // 38. Billing quota: 0 retries, GROQ_QUOTA_EXCEEDED; non-billing "quota" does not falsely classify as billing
  {
    const inspection = makeSyntheticInspection();
    let billingCalls = 0;
    const slept = [];

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            maxTpmRetries: 3,
            sleep: async (ms) => slept.push(ms),
            callGroq: async () => {
              billingCalls += 1;
              const err = new Error('You exceeded your current quota, check your billing plan.');
              err.status = 429;
              err.code = 'insufficient_quota';
              throw err;
            },
          }
        ),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_QUOTA_EXCEEDED');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'billing_quota');
        return true;
      }
    );
    assert.strictEqual(billingCalls, 1);
    assert.strictEqual(slept.length, 0);

    // Non-billing message containing bare word "quota" + reset header -> unknown_429 or daily limit, NEVER billing_quota
    let nonBillingCalls = 0;
    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            maxTpmRetries: 2,
            sleep: async () => {},
            callGroq: async () => {
              nonBillingCalls += 1;
              const err = new Error('Request quota exceeded temporarily.');
              err.status = 429;
              throw err;
            },
          }
        ),
      (err) => {
        assert.notStrictEqual(err.code, 'GROQ_QUOTA_EXCEEDED');
        assert.strictEqual(err.code, 'GROQ_RATE_LIMIT');
        assert.strictEqual(err.limitType, 'unknown_429');
        return true;
      }
    );
    assert.strictEqual(nonBillingCalls, 2);
    console.log('38. Billing quota vs non-billing "quota" wording: PASS');
  }

  // 39. unknown_429: conservative bounded retry (max 1 even if maxTpmRetries is 3) and no 4-tier cascade
  {
    const inspection = makeSyntheticInspection();
    let calls = 0;
    const slept = [];

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'synthetic-model',
            maxTpmRetries: 3,
            sleep: async (ms) => slept.push(ms),
            callGroq: async () => {
              calls += 1;
              const err = new Error('Too many requests');
              err.status = 429;
              throw err;
            },
          }
        ),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_RATE_LIMIT');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'unknown_429');
        return true;
      }
    );

    assert.strictEqual(calls, 2, 'unknown_429 should attempt at most 1 retry (2 total calls) without tier fallback');
    assert.strictEqual(slept.length, 1);
    console.log('39. Unknown 429 conservative bounded retry: PASS');
  }

  // 40. Header-driven TPM token reset (x-ratelimit-reset-tokens: 3.5s) retries accurately and succeeds
  {
    const inspection = makeSyntheticInspection();
    let calls = 0;
    const slept = [];

    const result = await evaluateGithubRepository(
      { githubUrl: 'https://github.com/example-org/service-test-repo' },
      {
        inspectGithubRepository: async () => inspection,
        getGroqModel: () => 'synthetic-model',
        maxTpmRetries: 2,
        sleep: async (ms) => slept.push(ms),
        callGroq: async () => {
          calls += 1;
          if (calls === 1) {
            const err = new Error('Rate limit reached for tokens per min (TPM)');
            err.status = 429;
            err.headers = {
              'x-ratelimit-remaining-tokens': '0',
              'x-ratelimit-reset-tokens': '3.5s',
            };
            throw err;
          }
          return JSON.stringify(buildValidAiPayload());
        },
      }
    );

    assert.strictEqual(calls, 2);
    assert.deepStrictEqual(slept, [3500]);
    assert.strictEqual(result.scoring_metrics.overall_score, 80);
    console.log('40. Header-driven TPM token reset retry & success: PASS');
  }

  // 41. Groq error diagnostics capture all 11 sanitized fields and redact secrets
  {
    const errWithSecrets = new Error(
      'Spend limit hit with Bearer gsk_very_secret_token_99999 and authorization=topsecret123; GROQ_API_KEY=gsk_another_secret_key'
    );
    errWithSecrets.status = 429;
    errWithSecrets.code = 'billing_hard_limit_reached';
    errWithSecrets.type = 'insufficient_quota';
    errWithSecrets.headers = new Headers({
      'Retry-After': '45',
      'X-RateLimit-Limit-Tokens': '8000',
      'X-RateLimit-Remaining-Tokens': '120',
      'X-RateLimit-Reset-Tokens': '12s',
      'X-RateLimit-Limit-Requests': '100',
      'X-RateLimit-Remaining-Requests': '88',
      'X-RateLimit-Reset-Requests': '14m24s',
      Authorization: 'Bearer gsk_header_secret_must_never_appear',
      'X-Api-Key': 'secret_header_value_999',
    });

    const diag = extractGroqErrorDiagnostics(errWithSecrets);
    assert.strictEqual(diag.status, 429);
    assert.strictEqual(diag.code, 'billing_hard_limit_reached');
    assert.strictEqual(diag.type, 'insufficient_quota');
    assert.strictEqual(diag.retry_after, '45');
    assert.strictEqual(diag.x_ratelimit_limit_tokens, '8000');
    assert.strictEqual(diag.x_ratelimit_remaining_tokens, '120');
    assert.strictEqual(diag.x_ratelimit_reset_tokens, '12s');
    assert.strictEqual(diag.x_ratelimit_limit_requests, '100');
    assert.strictEqual(diag.x_ratelimit_remaining_requests, '88');
    assert.strictEqual(diag.x_ratelimit_reset_requests, '14m24s');
    assert.strictEqual(diag.classification, 'billing_quota');

    const serializedDiag = JSON.stringify(diag);
    assert(!serializedDiag.includes('gsk_very_secret_token_99999'));
    assert(!serializedDiag.includes('gsk_another_secret_key'));
    assert(!serializedDiag.includes('topsecret123'));
    assert(!serializedDiag.includes('gsk_header_secret_must_never_appear'));
    assert(!serializedDiag.includes('secret_header_value_999'));
    assert(diag.message.includes('[REDACTED_SECRET]'));

    const logged = [];
    const mapped = mapGroqError(errWithSecrets, 'openai/gpt-oss-120b', null, (...args) => {
      logged.push(args.join(' '));
    });
    assert.strictEqual(mapped.code, 'GROQ_QUOTA_EXCEEDED');
    assert.strictEqual(mapped.statusCode, 429);
    assert.strictEqual(mapped.limitType, 'billing_quota');
    assert.strictEqual(logged.length, 1);
    assert(logged[0].includes('[Groq Error Diagnostics]'));
    assert(logged[0].includes('"status":429'));
    assert(logged[0].includes('"code":"billing_hard_limit_reached"'));
    assert(logged[0].includes('"x_ratelimit_reset_requests":"14m24s"'));
    assert(!logged[0].includes('gsk_very_secret_token_99999'));
    assert(!logged[0].includes('secret_header_value_999'));
    console.log('41. Groq error diagnostics capture & secret redaction: PASS');
  }

  // 42. evaluateGithubRepository logs sanitized Groq diagnostics on failure while preserving zero-retry 429 behavior
  {
    const inspection = makeSyntheticInspection();
    const diagLogs = [];
    let calls = 0;

    await assert.rejects(
      () =>
        evaluateGithubRepository(
          { githubUrl: 'https://github.com/example-org/service-test-repo' },
          {
            inspectGithubRepository: async () => inspection,
            getGroqModel: () => 'openai/gpt-oss-120b',
            maxTpmRetries: 2,
            sleep: async () => {
              throw new Error('Must not retry billing_quota');
            },
            logError: (...args) => diagLogs.push(args.join(' ')),
            callGroq: async () => {
              calls += 1;
              const err = new Error('You exceeded your current quota; token sk-live-secret-abcdef1234567890');
              err.status = 429;
              err.code = 'insufficient_quota';
              err.type = 'billing_error';
              err.headers = {
                'retry-after': '30',
                'x-ratelimit-limit-tokens': '8000',
                'x-ratelimit-remaining-tokens': '8000',
                'x-ratelimit-reset-tokens': '0s',
                'x-ratelimit-limit-requests': '100',
                'x-ratelimit-remaining-requests': '99',
                'x-ratelimit-reset-requests': '15s',
                authorization: 'Bearer gsk_auth_secret_should_not_log',
              };
              throw err;
            },
          }
        ),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_QUOTA_EXCEEDED');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'billing_quota');
        assert.strictEqual(err.details?.groq_diagnostics?.status, 429);
        assert.strictEqual(err.details?.groq_diagnostics?.code, 'insufficient_quota');
        assert.strictEqual(err.details?.groq_diagnostics?.type, 'billing_error');
        assert.strictEqual(err.details?.groq_diagnostics?.x_ratelimit_limit_requests, '100');
        assert.strictEqual(err.details?.groq_diagnostics?.x_ratelimit_remaining_requests, '99');
        return true;
      }
    );

    assert.strictEqual(calls, 1);
    assert.strictEqual(diagLogs.length, 1);
    assert(diagLogs[0].includes('[Groq Error Diagnostics]'));
    assert(diagLogs[0].includes('"classification":"billing_quota"'));
    assert(!diagLogs[0].includes('sk-live-secret-abcdef1234567890'));
    assert(!diagLogs[0].includes('gsk_auth_secret_should_not_log'));
    console.log('42. Pipeline Groq error diagnostics log with preserved billing_quota handling: PASS');
  }

  console.log('ALL EVALUATION SERVICE TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
