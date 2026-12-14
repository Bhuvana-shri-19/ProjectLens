const assert = require('assert');
const mongoose = require('mongoose');
const ProjectResult = require('./ProjectResult');
const { VERSIONS } = require('../evaluation-engine/config/rubricConfig');
const {
  detectEvaluationFormat,
  adaptEvaluation,
} = require('../evaluation-engine/adapters/legacyAdapter');

function runTests() {
  const userId = new mongoose.Types.ObjectId();

  // 1 & 5. Creating a new v1 record with complete metadata and canonical versions
  {
    const evaluatedAt = new Date('2026-12-10T15:30:00.000Z');
    const doc = new ProjectResult({
      userId,
      projectName: 'v1-sample-repo',
      githubUrl: 'https://github.com/example-org/v1-sample-repo',
      repositoryOwner: 'example-org',
      repositoryName: 'v1-sample-repo',
      repoInfo: {
        name: 'v1-sample-repo',
        description: 'Sample v1 repository',
        language: 'JavaScript',
      },
      evaluation: {
        schema_version: VERSIONS.schemaVersion,
        overall_score: 82,
        dimension_scores: [],
        evaluation_confidence: { evaluated_weight_coverage: 90 },
      },
      overallScore: 82,
      schemaVersion: VERSIONS.schemaVersion,
      methodologyVersion: VERSIONS.methodologyVersion,
      rubricVersion: VERSIONS.rubricVersion,
      evaluatedWeightCoverage: 90,
      targetRole: 'Full Stack Developer',
      experienceLevel: 'Fresher',
      roleSelectionSource: 'user_selected',
      experienceSelectionSource: 'default_assessment',
      isProvisionalExperienceLevel: true,
      commitSha: 'abc123def4567890',
      evaluatedAt,
    });

    const validationErr = doc.validateSync();
    assert.strictEqual(validationErr, undefined, `Unexpected validation error: ${validationErr}`);
    assert.strictEqual(doc.schemaVersion, 'projectlens-evaluation-v1');
    assert.strictEqual(doc.methodologyVersion, 'projectlens-methodology-v1');
    assert.strictEqual(doc.rubricVersion, 'projectlens-rubrics-v1');
    assert.strictEqual(doc.evaluatedWeightCoverage, 90);
    assert.strictEqual(doc.targetRole, 'Full Stack Developer');
    assert.strictEqual(doc.experienceLevel, 'Fresher');
    assert.strictEqual(doc.roleSelectionSource, 'user_selected');
    assert.strictEqual(doc.experienceSelectionSource, 'default_assessment');
    assert.strictEqual(doc.isProvisionalExperienceLevel, true);
    assert.strictEqual(doc.commitSha, 'abc123def4567890');
    assert.strictEqual(doc.evaluatedAt.toISOString(), evaluatedAt.toISOString());
    console.log('1 & 5. Creating new v1 ProjectResult with canonical metadata: PASS');
  }

  // 2. Nullable metadata values remain null (never converted to 0 or false)
  {
    const doc = new ProjectResult({
      userId,
      projectName: 'nullable-repo',
      githubUrl: 'https://github.com/example-org/nullable-repo',
      evaluation: { schema_version: VERSIONS.schemaVersion, overall_score: null },
      overallScore: null,
      evaluatedWeightCoverage: null,
      targetRole: null,
      experienceLevel: null,
      roleSelectionSource: null,
      experienceSelectionSource: null,
      isProvisionalExperienceLevel: null,
      commitSha: null,
      evaluatedAt: null,
    });

    const validationErr = doc.validateSync();
    assert.strictEqual(validationErr, undefined);
    assert.strictEqual(doc.overallScore, null);
    assert.strictEqual(doc.evaluatedWeightCoverage, null);
    assert.strictEqual(doc.targetRole, null);
    assert.strictEqual(doc.experienceLevel, null);
    assert.strictEqual(doc.roleSelectionSource, null);
    assert.strictEqual(doc.experienceSelectionSource, null);
    assert.strictEqual(doc.isProvisionalExperienceLevel, null);
    assert.strictEqual(doc.commitSha, null);
    assert.strictEqual(doc.evaluatedAt, null);

    // Invalid enum and out-of-range coverage still rejected
    const badDoc = new ProjectResult({
      userId,
      projectName: 'bad-enum',
      githubUrl: 'https://github.com/example-org/bad',
      evaluation: {},
      targetRole: 'Wizard',
      evaluatedWeightCoverage: 120,
    });
    const badErr = badDoc.validateSync();
    assert(badErr && badErr.errors.targetRole);
    assert(badErr && badErr.errors.evaluatedWeightCoverage);
    console.log('2. Nullable metadata values remain null and invalid enums rejected: PASS');
  }

  // 3. Existing legacy documents without new fields remain readable and detectable as legacy-v0
  {
    const legacyPlain = {
      _id: new mongoose.Types.ObjectId(),
      userId,
      projectName: 'old-legacy-project',
      githubUrl: 'https://github.com/example-org/old-legacy',
      repositoryOwner: 'example-org',
      repositoryName: 'old-legacy',
      repoInfo: { name: 'old-legacy', language: 'JavaScript', stars: 7 },
      evaluation: {
        impressivenessScore: 84,
        complexityLevel: 'Intermediate',
        strengths: ['Clean Express routes'],
        scoreBreakdown: { technicalDepth: 84 },
      },
      overallScore: 84,
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      updatedAt: new Date('2026-06-01T10:00:00.000Z'),
    };

    const hydrated = ProjectResult.hydrate(legacyPlain);
    assert.strictEqual(hydrated.validateSync(), undefined);
    assert.strictEqual(hydrated.schemaVersion, null);
    assert.strictEqual(hydrated.methodologyVersion, null);
    assert.strictEqual(hydrated.evaluatedWeightCoverage, null);
    assert.strictEqual(hydrated.isProvisionalExperienceLevel, null);
    assert.strictEqual(hydrated.overallScore, 84);
    assert.strictEqual(hydrated.repoInfo.stars, 7);

    const hydratedPlain = hydrated.toObject();
    const detected = detectEvaluationFormat(hydratedPlain);
    assert.strictEqual(detected.format, 'legacy-v0');
    assert.strictEqual(detected.is_legacy, true);

    const adapted = adaptEvaluation(hydratedPlain);
    assert.strictEqual(adapted.format, 'legacy-v0');
    assert.strictEqual(adapted.legacy_evaluation.impressivenessScore, 84);
    console.log('3. Legacy documents without new fields remain readable & detectable as legacy-v0: PASS');
  }

  // 4. Unknown schema versions remain detectable as unsupported
  {
    const futureDoc = ProjectResult.hydrate({
      _id: new mongoose.Types.ObjectId(),
      userId,
      projectName: 'future-v2-project',
      githubUrl: 'https://github.com/example-org/future-v2',
      schemaVersion: 'projectlens-evaluation-v2',
      evaluation: {
        schema_version: 'projectlens-evaluation-v2',
        overall_score: 95,
      },
      overallScore: 95,
    });

    assert.strictEqual(futureDoc.validateSync(), undefined);
    const plain = futureDoc.toObject();
    const detected = detectEvaluationFormat(plain);
    assert.strictEqual(detected.format, 'unsupported');
    assert.strictEqual(detected.is_unsupported, true);
    assert.strictEqual(detected.is_legacy, false);
    assert.strictEqual(detected.is_v1, false);

    const adapted = adaptEvaluation(plain);
    assert.strictEqual(adapted.format, 'unsupported');
    assert.strictEqual(adapted.v1_evaluation, null);
    assert.strictEqual(adapted.legacy_evaluation, null);
    console.log('4. Unknown schema versions remain detectable as unsupported: PASS');
  }

  // 6. Existing index preserved
  {
    const indexes = ProjectResult.schema.indexes();
    const hasUserCreatedIdx = indexes.some(
      ([fields]) => fields.userId === 1 && fields.createdAt === -1
    );
    assert.strictEqual(hasUserCreatedIdx, true, 'Expected { userId: 1, createdAt: -1 } index');
    console.log('6. Existing indexes preserved: PASS');
  }

  // 7. Task 3: optional history summary fields validate cleanly and stay null on old records
  {
    const summaryDoc = new ProjectResult({
      userId,
      projectName: 'enriched-v1-repo',
      githubUrl: 'https://github.com/example-org/enriched-v1-repo',
      evaluation: { schema_version: VERSIONS.schemaVersion, overall_score: 79 },
      overallScore: 79,
      projectType: 'Full-stack web application',
      architectureType: 'multi_area',
      inspectionCompleteness: {
        status: 'partial',
        layer_coverage_percentage: 100,
        eligible_file_coverage_percentage: 42.5,
      },
      confidenceLevel: 'medium',
      evaluationStatus: 'completed',
    });
    assert.strictEqual(summaryDoc.validateSync(), undefined);
    assert.strictEqual(summaryDoc.architectureType, 'multi_area');
    assert.strictEqual(summaryDoc.confidenceLevel, 'medium');
    assert.strictEqual(summaryDoc.evaluationStatus, 'completed');

    const badSummary = new ProjectResult({
      userId,
      projectName: 'bad-arch',
      githubUrl: 'https://github.com/example-org/bad-arch',
      evaluation: {},
      architectureType: 'imaginary_arch',
    });
    const err = badSummary.validateSync();
    assert(err && err.errors.architectureType);
    console.log('7. Task 3 optional history summary fields validated cleanly: PASS');
  }

  console.log('ALL PROJECT RESULT MODEL TESTS PASSED');
}

runTests();
