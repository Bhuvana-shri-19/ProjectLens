const assert = require('assert');
const { DIMENSIONS, VERSIONS, getScoreLabel } = require('../config/rubricConfig');
const { inspectRepository } = require('../inspection/repoInspector');
const {
  evaluateGithubRepository,
  normalizeEvaluatedDimensionScore,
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
    assert(repairGuidance.includes('Include ALL 17 top-level keys'));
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

  console.log('ALL EVALUATION SERVICE TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
