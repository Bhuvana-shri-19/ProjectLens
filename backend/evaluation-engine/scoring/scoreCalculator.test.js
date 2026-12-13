const assert = require('assert');
const { DIMENSIONS, getScoreLabel } = require('../config/rubricConfig');
const {
  calculateOverallScore,
  calculateEvaluatedWeightCoverage,
  calculateEvaluationMetrics,
} = require('./scoreCalculator');

function buildAllEvaluated(scoreMap = {}, defaultScore = 80) {
  return DIMENSIONS.map((dim) => {
    const score = Object.prototype.hasOwnProperty.call(scoreMap, dim.id)
      ? scoreMap[dim.id]
      : defaultScore;
    return {
      dimension_id: dim.id,
      dimension_name: dim.name,
      status: 'evaluated',
      weight: dim.weight,
      score,
      score_label: getScoreLabel(score),
    };
  });
}

function runScoreCalculatorTests() {
  // 1. All 10 dimensions evaluated (uniform 80)
  const all80 = buildAllEvaluated({}, 80);
  const metricsAll80 = calculateEvaluationMetrics(all80);
  assert.deepStrictEqual(metricsAll80, {
    overall_score: 80,
    overall_score_label: 'Strong',
    evaluated_weight_coverage: 100,
    evaluated_dimension_count: 10,
    not_verifiable_dimension_count: 0,
    not_applicable_dimension_count: 0,
    evaluated_weight: 100,
    applicable_weight: 100,
  });
  console.log('1. All 10 dimensions evaluated: PASS');

  // 2. Mixed evaluated, not_verifiable, and not_applicable
  // testing (10) -> not_verifiable, practical_impact (8) -> not_applicable
  // evaluated weight = 82, applicable weight = 92, coverage = (82/92)*100 = 89.1304 -> 89.1
  // Let technical_depth (12) = 90, rest evaluated (70 weight) = 70 -> (90*12 + 70*70)/82 = (1080+4900)/82 = 5980/82 = 72.926 -> 73 (Competent)
  const mixed = buildAllEvaluated({ technical_depth: 90 }, 70).map((d) => {
    if (d.dimension_id === 'testing') {
      return { ...d, status: 'not_verifiable', score: null, score_label: null };
    }
    if (d.dimension_id === 'practical_impact') {
      return { ...d, status: 'not_applicable', score: null, score_label: null };
    }
    return d;
  });
  const metricsMixed = calculateEvaluationMetrics(mixed);
  assert.deepStrictEqual(metricsMixed, {
    overall_score: 73,
    overall_score_label: 'Competent',
    evaluated_weight_coverage: 89.1,
    evaluated_dimension_count: 8,
    not_verifiable_dimension_count: 1,
    not_applicable_dimension_count: 1,
    evaluated_weight: 82,
    applicable_weight: 92,
  });
  console.log('2. Mixed evaluated / not_verifiable / not_applicable: PASS');

  // 3. All dimensions not_verifiable
  const allUnverifiable = DIMENSIONS.map((dim) => ({
    dimension_id: dim.id,
    status: 'not_verifiable',
    weight: dim.weight,
    score: null,
    score_label: null,
  }));
  assert.strictEqual(calculateOverallScore(allUnverifiable), null);
  assert.strictEqual(calculateEvaluatedWeightCoverage(allUnverifiable), 0);
  assert.deepStrictEqual(calculateEvaluationMetrics(allUnverifiable), {
    overall_score: null,
    overall_score_label: null,
    evaluated_weight_coverage: 0,
    evaluated_dimension_count: 0,
    not_verifiable_dimension_count: 10,
    not_applicable_dimension_count: 0,
    evaluated_weight: 0,
    applicable_weight: 100,
  });
  console.log('3. All dimensions not_verifiable: PASS');

  // 4. All dimensions not_applicable
  const allNotApplicable = DIMENSIONS.map((dim) => ({
    dimension_id: dim.id,
    status: 'not_applicable',
    weight: dim.weight,
    score: null,
    score_label: null,
  }));
  assert.strictEqual(calculateOverallScore(allNotApplicable), null);
  assert.strictEqual(calculateEvaluatedWeightCoverage(allNotApplicable), null);
  assert.deepStrictEqual(calculateEvaluationMetrics(allNotApplicable), {
    overall_score: null,
    overall_score_label: null,
    evaluated_weight_coverage: null,
    evaluated_dimension_count: 0,
    not_verifiable_dimension_count: 0,
    not_applicable_dimension_count: 10,
    evaluated_weight: 0,
    applicable_weight: 0,
  });
  console.log('4. All dimensions not_applicable: PASS');

  // 5. One evaluated dimension only (documentation weight 8, score 85; rest not_verifiable)
  // coverage = (8 / 100) * 100 = 8.0
  const oneEvaluated = DIMENSIONS.map((dim) =>
    dim.id === 'documentation'
      ? { dimension_id: dim.id, status: 'evaluated', score: 85, score_label: 'Strong' }
      : { dimension_id: dim.id, status: 'not_verifiable', score: null, score_label: null }
  );
  assert.deepStrictEqual(calculateEvaluationMetrics(oneEvaluated), {
    overall_score: 85,
    overall_score_label: 'Strong',
    evaluated_weight_coverage: 8,
    evaluated_dimension_count: 1,
    not_verifiable_dimension_count: 9,
    not_applicable_dimension_count: 0,
    evaluated_weight: 8,
    applicable_weight: 100,
  });
  console.log('5. One evaluated dimension only: PASS');

  // 6. Score values 0 and 100
  const allZero = buildAllEvaluated({}, 0);
  assert.strictEqual(calculateOverallScore(allZero), 0);
  assert.strictEqual(calculateEvaluationMetrics(allZero).overall_score_label, 'Very Weak');

  const allHundred = buildAllEvaluated({}, 100);
  assert.strictEqual(calculateOverallScore(allHundred), 100);
  assert.strictEqual(calculateEvaluationMetrics(allHundred).overall_score_label, 'Exceptional');
  console.log('6. Score values 0 and 100: PASS');

  // 7. Every score-label boundary
  const boundaries = [
    [0, 'Very Weak'],
    [19, 'Very Weak'],
    [20, 'Weak'],
    [39, 'Weak'],
    [40, 'Developing'],
    [59, 'Developing'],
    [60, 'Competent'],
    [74, 'Competent'],
    [75, 'Strong'],
    [89, 'Strong'],
    [90, 'Exceptional'],
    [100, 'Exceptional'],
  ];
  for (const [score, expectedLabel] of boundaries) {
    const sample = buildAllEvaluated({}, score);
    const metrics = calculateEvaluationMetrics(sample);
    assert.strictEqual(metrics.overall_score, score);
    assert.strictEqual(metrics.overall_score_label, expectedLabel);
  }
  console.log('7. Every score-label boundary: PASS');

  // 8. Duplicate dimension IDs
  const withDuplicate = [...all80.slice(0, 9), all80[0]];
  assert.throws(() => calculateOverallScore(withDuplicate), /Duplicate dimension_id/);
  console.log('8. Duplicate dimension IDs rejected: PASS');

  // 9. Missing dimensions
  const missingOne = all80.slice(0, 9);
  assert.throws(() => calculateOverallScore(missingOne), /Missing required dimension/);
  console.log('9. Missing dimensions rejected: PASS');

  // 10. Unknown dimensions
  const withUnknown = [...all80.slice(0, 9), { dimension_id: 'magic_vibe', status: 'evaluated', score: 90, score_label: 'Exceptional' }];
  assert.throws(() => calculateOverallScore(withUnknown), /Unknown dimension_id/);
  console.log('10. Unknown dimensions rejected: PASS');

  // 11. Invalid status values
  const invalidStatus = all80.map((d, i) => (i === 0 ? { ...d, status: 'skipped' } : d));
  assert.throws(() => calculateOverallScore(invalidStatus), /Invalid status/);
  console.log('11. Invalid status values rejected: PASS');

  // 12. Decimal, negative, and >100 scores
  const decimalScore = all80.map((d, i) => (i === 0 ? { ...d, score: 80.5 } : d));
  assert.throws(() => calculateOverallScore(decimalScore), /integer score from 0 to 100/);

  const negativeScore = all80.map((d, i) => (i === 0 ? { ...d, score: -1, score_label: 'Very Weak' } : d));
  assert.throws(() => calculateOverallScore(negativeScore), /integer score from 0 to 100/);

  const overHundredScore = all80.map((d, i) => (i === 0 ? { ...d, score: 101, score_label: 'Exceptional' } : d));
  assert.throws(() => calculateOverallScore(overHundredScore), /integer score from 0 to 100/);

  const nonNullExcludedScore = all80.map((d, i) =>
    i === 0 ? { ...d, status: 'not_verifiable', score: 0, score_label: null } : d
  );
  assert.throws(() => calculateOverallScore(nonNullExcludedScore), /must have score null/);
  console.log('12. Decimal, negative, >100, and non-null excluded scores rejected: PASS');

  // 13. Incorrect score labels
  const wrongLabel = all80.map((d, i) => (i === 0 ? { ...d, score: 85, score_label: 'Competent' } : d));
  assert.throws(() => calculateOverallScore(wrongLabel), /mismatched score_label/);
  console.log('13. Incorrect score labels rejected: PASS');

  // 14. Attempted manipulation through AI-provided weights
  // AI claims technical_depth weight = 999 (score 100) and all others weight = 0 (score 50)
  // Canonical result MUST be (100*12 + 50*88)/100 = (1200+4400)/100 = 56 (Developing)
  const manipulatedWeights = buildAllEvaluated({ technical_depth: 100 }, 50).map((d) => ({
    ...d,
    weight: d.dimension_id === 'technical_depth' ? 999 : 0,
  }));
  const manipulatedMetrics = calculateEvaluationMetrics(manipulatedWeights);
  assert.strictEqual(manipulatedMetrics.overall_score, 56);
  assert.strictEqual(manipulatedMetrics.overall_score_label, 'Developing');
  assert.strictEqual(manipulatedMetrics.evaluated_weight, 100);
  assert.strictEqual(manipulatedMetrics.evaluated_weight_coverage, 100);
  console.log('14. AI-provided weight manipulation ignored: PASS');

  console.log('ALL SCORE CALCULATOR TESTS PASSED');
}

runScoreCalculatorTests();
