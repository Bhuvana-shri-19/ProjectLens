/**
 * ProjectLens Evaluation Engine — Deterministic Scoring & Coverage Engine
 *
 * Computes overall_score and evaluated_weight_coverage strictly from validated
 * dimension scores and canonical weights defined in rubricConfig.js.
 * AI-supplied weights are always ignored.
 */

const {
  DIMENSIONS,
  SCORE_SCALE,
  DIMENSION_STATUSES,
  ROUNDING_POLICY,
  getDimensionsMap,
  getScoreLabel,
  isValidScoreLabelForScore,
} = require('../config/rubricConfig');

function roundToDecimalPlaces(value, decimalPlaces) {
  const factor = Math.pow(10, decimalPlaces);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function createScoreValidationError(message, details = []) {
  const error = new Error(message);
  error.name = 'ScoreValidationError';
  error.code = 'SCORE_VALIDATION_ERROR';
  error.statusCode = 502;
  error.details = details;
  return error;
}

/**
 * Validates all 10 required dimension entries and resolves each dimension's
 * canonical configured weight from rubricConfig.js (ignoring AI-provided weights).
 */
function validateDimensionScores(dimensionScores) {
  if (!Array.isArray(dimensionScores)) {
    throw createScoreValidationError('dimension_scores must be an array.');
  }

  const dimensionsMap = getDimensionsMap();
  const seenIds = new Set();
  const errors = [];
  const normalized = [];

  for (let i = 0; i < dimensionScores.length; i++) {
    const item = dimensionScores[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`Dimension entry at index ${i} must be an object.`);
      continue;
    }

    const id = item.dimension_id;
    if (typeof id !== 'string' || !id.trim()) {
      errors.push(`Dimension entry at index ${i} is missing a valid dimension_id.`);
      continue;
    }

    if (seenIds.has(id)) {
      errors.push(`Duplicate dimension_id "${id}".`);
      continue;
    }

    const canonical = dimensionsMap[id];
    if (!canonical) {
      errors.push(`Unknown dimension_id "${id}".`);
      continue;
    }

    seenIds.add(id);

    const status = item.status;
    if (!DIMENSION_STATUSES.includes(status)) {
      errors.push(
        `Invalid status "${status}" for dimension "${id}". Allowed: ${DIMENSION_STATUSES.join(', ')}.`
      );
      continue;
    }

    if (status === 'evaluated') {
      if (
        typeof item.score !== 'number' ||
        !Number.isInteger(item.score) ||
        item.score < 0 ||
        item.score > 100
      ) {
        errors.push(
          `Evaluated dimension "${id}" must have an integer score from 0 to 100 (received ${item.score}).`
        );
        continue;
      }

      const expectedLabel = getScoreLabel(item.score);
      if (typeof item.score_label !== 'string' || !isValidScoreLabelForScore(item.score, item.score_label)) {
        errors.push(
          `Dimension "${id}" has mismatched score_label "${item.score_label}" for score ${item.score} (expected "${expectedLabel}").`
        );
        continue;
      }

      normalized.push({
        dimension_id: canonical.id,
        dimension_name: canonical.name,
        status,
        canonical_weight: canonical.weight,
        score: item.score,
        score_label: expectedLabel,
      });
    } else {
      if (item.score !== null) {
        errors.push(
          `Dimension "${id}" with status "${status}" must have score null (received ${item.score}).`
        );
        continue;
      }

      if (item.score_label !== null && item.score_label !== undefined) {
        errors.push(
          `Dimension "${id}" with status "${status}" must have score_label null (received "${item.score_label}").`
        );
        continue;
      }

      normalized.push({
        dimension_id: canonical.id,
        dimension_name: canonical.name,
        status,
        canonical_weight: canonical.weight,
        score: null,
        score_label: null,
      });
    }
  }

  // Require all 10 configured dimensions
  for (const dim of DIMENSIONS) {
    if (!seenIds.has(dim.id)) {
      errors.push(`Missing required dimension "${dim.id}".`);
    }
  }

  if (errors.length > 0) {
    throw createScoreValidationError(
      `Dimension score validation failed: ${errors.join(' ')}`,
      errors
    );
  }

  return normalized;
}

/**
 * Calculates overall_score from evaluated dimensions only:
 * Math.round(Sum(score * canonical_weight) / Sum(evaluated canonical weights))
 * Returns null when zero dimensions are evaluated.
 */
function calculateOverallScore(dimensionScores) {
  const normalized = validateDimensionScores(dimensionScores);

  let weightedSum = 0;
  let evaluatedWeight = 0;

  for (const dim of normalized) {
    if (dim.status === 'evaluated') {
      weightedSum += dim.score * dim.canonical_weight;
      evaluatedWeight += dim.canonical_weight;
    }
  }

  if (evaluatedWeight === 0) {
    return null;
  }

  return Math.round(weightedSum / evaluatedWeight);
}

/**
 * Calculates evaluated_weight_coverage:
 * (Sum(evaluated canonical weights) / Sum(applicable canonical weights)) * 100
 * Rounded to 1 decimal place. Returns null if applicable weight is 0.
 */
function calculateEvaluatedWeightCoverage(dimensionScores) {
  const normalized = validateDimensionScores(dimensionScores);

  let evaluatedWeight = 0;
  let applicableWeight = 0;

  for (const dim of normalized) {
    if (dim.status !== 'not_applicable') {
      applicableWeight += dim.canonical_weight;
      if (dim.status === 'evaluated') {
        evaluatedWeight += dim.canonical_weight;
      }
    }
  }

  if (applicableWeight === 0) {
    return null;
  }

  const rawCoverage = (evaluatedWeight / applicableWeight) * 100;
  return roundToDecimalPlaces(rawCoverage, ROUNDING_POLICY.coverageDecimalPlaces);
}

/**
 * Calculates all overall scoring and coverage metrics in one validated pass.
 */
function calculateEvaluationMetrics(dimensionScores) {
  const normalized = validateDimensionScores(dimensionScores);

  let weightedSum = 0;
  let evaluatedWeight = 0;
  let applicableWeight = 0;
  let evaluatedCount = 0;
  let notVerifiableCount = 0;
  let notApplicableCount = 0;

  for (const dim of normalized) {
    if (dim.status === 'evaluated') {
      evaluatedCount += 1;
      evaluatedWeight += dim.canonical_weight;
      applicableWeight += dim.canonical_weight;
      weightedSum += dim.score * dim.canonical_weight;
    } else if (dim.status === 'not_verifiable') {
      notVerifiableCount += 1;
      applicableWeight += dim.canonical_weight;
    } else if (dim.status === 'not_applicable') {
      notApplicableCount += 1;
    }
  }

  const overallScore =
    evaluatedWeight > 0 ? Math.round(weightedSum / evaluatedWeight) : null;

  const overallScoreLabel =
    overallScore !== null ? getScoreLabel(overallScore) : null;

  const evaluatedWeightCoverage =
    applicableWeight > 0
      ? roundToDecimalPlaces(
          (evaluatedWeight / applicableWeight) * 100,
          ROUNDING_POLICY.coverageDecimalPlaces
        )
      : null;

  return {
    overall_score: overallScore,
    overall_score_label: overallScoreLabel,
    evaluated_weight_coverage: evaluatedWeightCoverage,
    evaluated_dimension_count: evaluatedCount,
    not_verifiable_dimension_count: notVerifiableCount,
    not_applicable_dimension_count: notApplicableCount,
    evaluated_weight: evaluatedWeight,
    applicable_weight: applicableWeight,
  };
}

module.exports = {
  DIMENSIONS,
  SCORE_SCALE,
  validateDimensionScores,
  calculateOverallScore,
  calculateEvaluatedWeightCoverage,
  calculateEvaluationMetrics,
};
