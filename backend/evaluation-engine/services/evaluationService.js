/**
 * ProjectLens Evaluation Engine — Evaluation Orchestration Service
 *
 * Orchestrates the end-to-end v1 evaluation pipeline:
 * 1. Input validation (GitHub URL, role, experience level)
 * 2. Repository inspection via repoInspector
 * 3. Adaptive context budgeting via contextBudgeter
 * 4. Prompt generation via promptBuilder
 * 5. Groq execution via aiHelper client/model/tiers (with at most 1 repair retry)
 * 6. Strict output validation against trusted retrieved paths
 * 7. Deterministic backend scoring via scoreCalculator
 * 8. Final v1 evaluation assembly with backend-owned metadata
 *
 * Does not modify aiHelper.js, githubHelper.js, or other existing modules.
 */

const {
  VERSIONS,
  EVIDENCE_QUALITY_LEVELS,
  isValidTargetRole,
  resolveExperienceContext,
} = require('../config/rubricConfig');

const {
  inspectGithubRepository: defaultInspectGithubRepository,
  normalizeRepoPath,
  redactAllSecrets,
} = require('../inspection/repoInspector');

const {
  ALL_ASSESSOR_LAYERS,
  classifyAssessorLayer,
} = require('../inspection/completenessAssessor');

const {
  buildContextBudget: defaultBuildContextBudget,
} = require('../inspection/contextBudgeter');

const {
  buildEvaluationPrompt: defaultBuildEvaluationPrompt,
  buildCompactRepairUserContext: defaultBuildCompactRepairUserContext,
} = require('../prompts/promptBuilder');

const {
  estimateTokensFromChars,
} = require('../inspection/contextBudgeter');

const {
  TOP_LEVEL_KEYS,
  AI_EXTENDED_KEYS,
  CONFIDENCE_RANK,
  validateEvaluationOutput: defaultValidateEvaluationOutput,
  redactSecrets,
} = require('../validators/evaluationValidator');

const {
  calculateEvaluationMetrics: defaultCalculateEvaluationMetrics,
} = require('../scoring/scoreCalculator');

const {
  getGroqClient: defaultGetGroqClient,
  getGroqModel: defaultGetGroqModel,
  classifyGroqLimitError,
  extractRateLimitInfo,
  formatDurationHuman,
  PAYLOAD_TIERS,
} = require('../../utils/aiHelper');

const MAX_VALIDATION_REPAIR_ATTEMPTS = 1;
const MAX_TPM_RETRIES = 2;
const DEFAULT_TPM_RETRY_BASE_DELAY_MS = 1000;
const MAX_TPM_RETRY_DELAY_MS = 15000;

function sanitizeServiceText(text) {
  if (typeof text !== 'string' || !text) return 'Unknown error';
  return redactSecrets(redactAllSecrets(text));
}

function createEvaluationServiceError(
  message,
  statusCode = 500,
  code = 'EVALUATION_SERVICE_ERROR',
  details = null
) {
  const err = new Error(sanitizeServiceText(message));
  err.name = 'EvaluationServiceError';
  err.statusCode = statusCode;
  err.code = code;
  if (details !== null && details !== undefined) {
    err.details = details;
  }
  return err;
}

function isValidGithubRepoUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
      return false;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    return parts.length >= 2 && Boolean(parts[0]) && Boolean(parts[1].replace(/\.git$/i, ''));
  } catch {
    return false;
  }
}

function extractRetryAfterMs(error, maxDelayMs = MAX_TPM_RETRY_DELAY_MS, classification = null) {
  if (!error || typeof error !== 'object') {
    return { delayMs: null, source: null };
  }

  if (typeof error.retryAfterMs === 'number' && Number.isFinite(error.retryAfterMs)) {
    return {
      delayMs: Math.min(Math.max(250, Math.ceil(error.retryAfterMs)), maxDelayMs),
      source: 'error-property',
    };
  }

  const info = extractRateLimitInfo(error);

  if (info.retryAfterHeaderMs !== null) {
    return {
      delayMs: Math.min(Math.max(250, info.retryAfterHeaderMs), maxDelayMs),
      source: 'retry-after-header',
    };
  }

  if (classification === 'tpm_throttle' || classification === null) {
    if (info.resetTokensMs !== null) {
      return {
        delayMs: Math.min(Math.max(250, info.resetTokensMs), maxDelayMs),
        source: 'x-ratelimit-reset-tokens',
      };
    }
  }

  if (info.messageHintMs !== null) {
    return {
      delayMs: Math.min(Math.max(250, info.messageHintMs), maxDelayMs),
      source: 'message-hint',
    };
  }

  if (info.resetTokensMs !== null && info.resetTokensMs <= maxDelayMs) {
    return {
      delayMs: Math.min(Math.max(250, info.resetTokensMs), maxDelayMs),
      source: 'x-ratelimit-reset-tokens',
    };
  }

  if (info.resetRequestsMs !== null && info.resetRequestsMs <= maxDelayMs) {
    return {
      delayMs: Math.min(Math.max(250, info.resetRequestsMs), maxDelayMs),
      source: 'x-ratelimit-reset-requests',
    };
  }

  return { delayMs: null, source: null };
}

function classifyPayloadOrContextError(error) {
  const kind = classifyGroqLimitError(error);
  if (kind === 'context_window') return 'context_window';
  if (kind === 'tpm_throttle') return 'tpm_throttle';
  return null;
}

function isPayloadOrContextError(error) {
  const kind = classifyGroqLimitError(error);
  if (kind === 'context_window') return true;
  if (kind === 'tpm_throttle') {
    return extractRateLimitInfo(error).isPayloadTooLarge;
  }
  return false;
}

function sanitizeDiagnosticField(value, maxLength = 120) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  let cleaned = sanitizeServiceText(raw);
  cleaned = cleaned
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED_SECRET]')
    .replace(
      /\b(authorization|x-api-key|api[-_ ]?key)\s*[:=]\s*["']?[^\s,;]+/gi,
      '$1=[REDACTED_SECRET]'
    );
  if (cleaned.length > maxLength) {
    return `${cleaned.slice(0, maxLength)}...`;
  }
  return cleaned;
}

function extractGroqErrorDiagnostics(error) {
  if (!error || typeof error !== 'object') {
    return {
      status: null,
      code: null,
      type: null,
      message: null,
      retry_after: null,
      x_ratelimit_limit_tokens: null,
      x_ratelimit_remaining_tokens: null,
      x_ratelimit_reset_tokens: null,
      x_ratelimit_limit_requests: null,
      x_ratelimit_remaining_requests: null,
      x_ratelimit_reset_requests: null,
      classification: null,
    };
  }

  const rawStatus = error?.statusCode ?? error?.status ?? error?.response?.status;
  const status = typeof rawStatus === 'number' && Number.isFinite(rawStatus) ? rawStatus : null;
  const rawMessage =
    typeof error?.message === 'string' && error.message
      ? error.message
      : typeof error?.error?.message === 'string'
        ? error.error.message
        : null;
  const rateInfo = extractRateLimitInfo(error);

  return {
    status,
    code: sanitizeDiagnosticField(error?.code || error?.error?.code, 80),
    type: sanitizeDiagnosticField(error?.type || error?.error?.type, 80),
    message: sanitizeDiagnosticField(rawMessage, 400),
    retry_after: sanitizeDiagnosticField(rateInfo.retryAfter, 64),
    x_ratelimit_limit_tokens: sanitizeDiagnosticField(rateInfo.limitTokens, 64),
    x_ratelimit_remaining_tokens: sanitizeDiagnosticField(rateInfo.remainingTokens, 64),
    x_ratelimit_reset_tokens: sanitizeDiagnosticField(rateInfo.resetTokens, 64),
    x_ratelimit_limit_requests: sanitizeDiagnosticField(rateInfo.limitRequests, 64),
    x_ratelimit_remaining_requests: sanitizeDiagnosticField(rateInfo.remainingRequests, 64),
    x_ratelimit_reset_requests: sanitizeDiagnosticField(rateInfo.resetRequests, 64),
    classification: classifyGroqLimitError(error),
  };
}

function mapGroqError(error, model, telemetry = null, logFn = console.error) {
  if (error && error.name === 'EvaluationServiceError') {
    return error;
  }

  const diagnostics = extractGroqErrorDiagnostics(error);
  const logError = typeof logFn === 'function' ? logFn : console.error;
  logError(
    '[Groq Error Diagnostics]',
    JSON.stringify({
      model: typeof model === 'string' ? model : null,
      ...diagnostics,
    })
  );

  const buildMappedError = (message, statusCode, code, extraDetails = null, limitType = null) => {
    const mergedDetails = {
      ...(extraDetails || {}),
      ...(telemetry || {}),
      groq_diagnostics: diagnostics,
    };
    const err = createEvaluationServiceError(message, statusCode, code, mergedDetails);
    if (limitType) {
      err.limitType = limitType;
    }
    return err;
  };

  const safeMessage = sanitizeServiceText(error?.message || 'Groq API request failed.');
  const status = error?.statusCode || error?.status || error?.response?.status;
  const errorCode = error?.code || error?.error?.code;
  const detailedLimit = diagnostics.classification;
  const rateInfo = extractRateLimitInfo(error);

  if (status === 401 || errorCode === 'GROQ_INVALID_KEY') {
    return buildMappedError(
      'Groq API authentication failed (401). Please verify backend GROQ_API_KEY configuration.',
      502,
      'GROQ_INVALID_KEY'
    );
  }

  if (detailedLimit === 'billing_quota') {
    return buildMappedError(
      'Groq account billing or credit quota exhausted (429). Check your Groq account billing and usage credits.',
      429,
      'GROQ_QUOTA_EXCEEDED',
      { limit_type: 'billing_quota' },
      'billing_quota'
    );
  }

  if (detailedLimit === 'context_window') {
    return buildMappedError(
      `Repository evaluation prompt exceeded Groq model context-window limits (${model}). Reduce file scope or inspect smaller slices.`,
      413,
      'GROQ_PAYLOAD_TOO_LARGE',
      { limit_type: 'context_window' },
      'context_window'
    );
  }

  if (detailedLimit === 'tpd_limit') {
    const resetMs = rateInfo.resetTokensMs ?? rateInfo.retryAfterHeaderMs ?? rateInfo.messageHintMs;
    const resetHuman = formatDurationHuman(resetMs);
    const resetNote = resetHuman
      ? ` Wait ~${resetHuman} for the daily token window to reset.`
      : ' Wait for the daily token quota window to reset before retrying.';
    return buildMappedError(
      `Groq daily token limit (TPD) reached (429) for ${model}.${resetNote}`,
      429,
      'GROQ_TPD_LIMIT',
      {
        limit_type: 'tpd_limit',
        reset_tokens: rateInfo.resetTokens,
        reset_tokens_ms: resetMs,
        limit_tokens: rateInfo.limitTokens,
        remaining_tokens: rateInfo.remainingTokens,
      },
      'tpd_limit'
    );
  }

  if (detailedLimit === 'rpd_limit') {
    const resetMs = rateInfo.resetRequestsMs ?? rateInfo.retryAfterHeaderMs ?? rateInfo.messageHintMs;
    const resetHuman = formatDurationHuman(resetMs);
    const resetNote = resetHuman
      ? ` Wait ~${resetHuman} for the daily request window to reset.`
      : ' Wait for the daily request quota window to reset before retrying.';
    return buildMappedError(
      `Groq daily request limit (RPD) reached (429) for ${model}.${resetNote}`,
      429,
      'GROQ_RPD_LIMIT',
      {
        limit_type: 'rpd_limit',
        reset_requests: rateInfo.resetRequests,
        reset_requests_ms: resetMs,
        limit_requests: rateInfo.limitRequests,
        remaining_requests: rateInfo.remainingRequests,
      },
      'rpd_limit'
    );
  }

  if (detailedLimit === 'tpm_throttle' && rateInfo.isPayloadTooLarge) {
    return buildMappedError(
      `Repository evaluation prompt exceeded Groq tokens-per-minute (TPM) single-request payload limits (${model}). Retry in ~60 seconds or use a model/tier with higher TPM.`,
      413,
      'GROQ_PAYLOAD_TOO_LARGE',
      { limit_type: 'tpm_throttle' },
      'tpm_throttle'
    );
  }

  if (detailedLimit === 'tpm_throttle') {
    const retryHint = extractRetryAfterMs(error, MAX_TPM_RETRY_DELAY_MS, 'tpm_throttle');
    const waitText = retryHint.delayMs
      ? ` Wait at least ${Math.ceil(retryHint.delayMs / 1000)}s before retrying.`
      : ' Wait ~60 seconds for the tokens-per-minute (TPM) rolling window to reset before retrying.';
    return buildMappedError(
      `Groq TPM rate limit exceeded (429) after bounded retries.${waitText}`,
      429,
      'GROQ_RATE_LIMIT',
      {
        limit_type: 'tpm_throttle',
        retry_after_ms: retryHint.delayMs,
        limit_tokens: rateInfo.limitTokens,
        remaining_tokens: rateInfo.remainingTokens,
        reset_tokens: rateInfo.resetTokens,
      },
      'tpm_throttle'
    );
  }

  if (detailedLimit === 'unknown_429' || status === 429 || errorCode === 'GROQ_RATE_LIMIT') {
    const retryHint = extractRetryAfterMs(error, MAX_TPM_RETRY_DELAY_MS, 'unknown_429');
    const waitText = retryHint.delayMs
      ? ` Wait at least ${Math.ceil(retryHint.delayMs / 1000)}s before retrying.`
      : ' Wait a moment before retrying.';
    return buildMappedError(
      `Groq API rate limit exceeded (429).${waitText}`,
      429,
      'GROQ_RATE_LIMIT',
      {
        limit_type: 'unknown_429',
        retry_after_ms: retryHint.delayMs,
      },
      'unknown_429'
    );
  }

  if (
    status === 404 ||
    errorCode === 'model_not_found' ||
    errorCode === 'model_decommissioned' ||
    errorCode === 'GROQ_MODEL_UNAVAILABLE' ||
    /decommissioned|model.*not found/i.test(safeMessage)
  ) {
    return buildMappedError(
      `Configured Groq model (${model}) is unavailable: ${safeMessage}`,
      502,
      'GROQ_MODEL_UNAVAILABLE'
    );
  }

  const isNetworkError =
    error?.name === 'APIConnectionError' ||
    error?.name === 'APIConnectionTimeoutError' ||
    ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'GROQ_NETWORK_ERROR'].includes(
      errorCode
    ) ||
    /network|timeout|ECONN|ENOTFOUND|fetch failed|connection error/i.test(safeMessage);

  if (isNetworkError) {
    return buildMappedError(
      'Network error while communicating with Groq API.',
      503,
      'GROQ_NETWORK_ERROR'
    );
  }

  if (errorCode === 'GROQ_KEY_MISSING' || errorCode === 'GROQ_KEY_PLACEHOLDER') {
    return buildMappedError(safeMessage, 500, errorCode);
  }

  return buildMappedError(
    `Groq API error: ${safeMessage}`,
    typeof status === 'number' && status >= 500 ? 503 : 502,
    'GROQ_API_ERROR'
  );
}

const SCORE_UNIT_WORDS = Object.freeze({
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
});

const SCORE_TENS_WORDS = Object.freeze({
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
});

/**
 * Normalizes unambiguous integer strings ("50") and standard English integer words ("fifty")
 * in 0..100 to a plain JavaScript integer. Ambiguous phrases, non-integers, and out-of-range
 * values are returned unchanged so strict validation rejects them cleanly.
 */
function normalizeEvaluatedDimensionScore(rawScore) {
  if (typeof rawScore === 'number' || typeof rawScore !== 'string') {
    return rawScore;
  }

  const trimmed = rawScore.trim();
  if (!trimmed) {
    return rawScore;
  }

  if (/^\d+$/.test(trimmed)) {
    const parsedInt = Number(trimmed);
    if (Number.isSafeInteger(parsedInt) && parsedInt >= 0 && parsedInt <= 100) {
      return parsedInt;
    }
    return rawScore;
  }

  const normalized = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (normalized === 'hundred' || normalized === 'one hundred' || normalized === 'one-hundred') {
    return 100;
  }

  if (Object.prototype.hasOwnProperty.call(SCORE_UNIT_WORDS, normalized)) {
    return SCORE_UNIT_WORDS[normalized];
  }

  if (Object.prototype.hasOwnProperty.call(SCORE_TENS_WORDS, normalized)) {
    return SCORE_TENS_WORDS[normalized];
  }

  const compoundParts = normalized.includes('-')
    ? normalized.split('-')
    : normalized.split(' ');
  if (compoundParts.length === 2) {
    const [tensWord, unitWord] = compoundParts;
    if (
      Object.prototype.hasOwnProperty.call(SCORE_TENS_WORDS, tensWord) &&
      Object.prototype.hasOwnProperty.call(SCORE_UNIT_WORDS, unitWord) &&
      SCORE_UNIT_WORDS[unitWord] >= 1 &&
      SCORE_UNIT_WORDS[unitWord] <= 9
    ) {
      return SCORE_TENS_WORDS[tensWord] + SCORE_UNIT_WORDS[unitWord];
    }
  }

  return rawScore;
}

function normalizeParsedEvaluationPayload(parsedCandidate) {
  if (
    !parsedCandidate ||
    typeof parsedCandidate !== 'object' ||
    Array.isArray(parsedCandidate) ||
    !Array.isArray(parsedCandidate.dimension_scores)
  ) {
    return parsedCandidate;
  }

  return {
    ...parsedCandidate,
    dimension_scores: parsedCandidate.dimension_scores.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || item.status !== 'evaluated') {
        return item;
      }
      const normalizedScore = normalizeEvaluatedDimensionScore(item.score);
      if (normalizedScore === item.score) {
        return item;
      }
      return {
        ...item,
        score: normalizedScore,
      };
    }),
  };
}

function collectAiInspectedEvidencePaths(evaluationObj, suppliedPaths) {
  const suppliedSet = new Set((suppliedPaths || []).map(normalizeRepoPath).filter(Boolean));
  const cited = new Set();

  function addIfSupplied(rawPath) {
    const norm = normalizeRepoPath(rawPath);
    if (norm && suppliedSet.has(norm)) {
      cited.add(norm);
    }
  }

  if (!evaluationObj || typeof evaluationObj !== 'object') {
    return [];
  }

  for (const fi of evaluationObj.repository_inspection?.files_inspected || []) {
    addIfSupplied(fi?.path);
  }
  for (const dim of evaluationObj.dimension_scores || []) {
    for (const ev of dim?.evidence || []) addIfSupplied(ev?.file_path);
  }
  for (const s of evaluationObj.strengths || []) {
    for (const p of s?.evidence_paths || []) addIfSupplied(p);
  }
  for (const w of evaluationObj.weaknesses || []) {
    for (const p of w?.evidence_paths || []) addIfSupplied(p);
  }
  for (const tf of evaluationObj.technical_findings || []) {
    for (const ev of tf?.evidence || []) addIfSupplied(ev?.file_path);
  }
  for (const rp of evaluationObj.resume_readiness?.verified_resume_points || []) {
    for (const p of rp?.evidence_paths || []) addIfSupplied(p);
  }
  const pu = evaluationObj.project_understanding || {};
  for (const kf of pu.key_features || []) {
    for (const p of kf?.evidence_paths || []) addIfSupplied(p);
  }
  for (const t of pu.technologies || []) {
    for (const p of t?.evidence_paths || []) addIfSupplied(p);
  }
  for (const ie of pu.implementation_evidence || []) {
    for (const p of ie?.evidence_paths || []) addIfSupplied(p);
  }

  return Array.from(cited).sort();
}

function buildStageSeparatedInspectionMetrics(
  baseInspectionMetrics,
  stageMetrics,
  aiInspectedEvidencePaths
) {
  const clonedBase =
    baseInspectionMetrics && typeof baseInspectionMetrics === 'object'
      ? JSON.parse(JSON.stringify(baseInspectionMetrics))
      : {};
  const clonedStage =
    stageMetrics && typeof stageMetrics === 'object'
      ? JSON.parse(JSON.stringify(stageMetrics))
      : null;

  const aiLayerCounts = {};
  for (const layer of ALL_ASSESSOR_LAYERS) {
    aiLayerCounts[layer] = 0;
  }
  for (const evPath of aiInspectedEvidencePaths) {
    const layer = classifyAssessorLayer(evPath);
    aiLayerCounts[layer] = (aiLayerCounts[layer] || 0) + 1;
  }

  const basePerLayer = clonedBase.per_layer || {};
  const stagePerLayer = clonedStage?.per_layer || {};
  const mergedPerLayer = {};

  for (const layer of ALL_ASSESSOR_LAYERS) {
    const bLayer = basePerLayer[layer] || {};
    const sLayer = stagePerLayer[layer] || {};
    const aiCount = aiLayerCounts[layer] || 0;
    mergedPerLayer[layer] = {
      ...bLayer,
      layer,
      repository_discovered: sLayer.repository_discovered ?? bLayer.discovered ?? 0,
      repository_eligible: sLayer.repository_eligible ?? bLayer.eligible ?? 0,
      repository_inspected: sLayer.repository_inspected ?? bLayer.inspected ?? 0,
      supplied_to_groq: sLayer.supplied_to_groq ?? 0,
      ai_inspected_evidence: aiCount,
      omitted_before_ai: sLayer.omitted_before_ai ?? bLayer.skipped ?? 0,
      truncated_before_ai: sLayer.truncated_before_ai ?? bLayer.truncated ?? 0,
    };
    if (clonedStage && clonedStage.per_layer) {
      clonedStage.per_layer[layer] = {
        ...sLayer,
        ai_inspected_evidence: aiCount,
      };
    }
  }

  const resolvedStageMetrics = {
    repository_discovered_files:
      clonedStage?.repository_discovered_files ?? clonedBase.total_discovered_files ?? null,
    repository_eligible_files:
      clonedStage?.repository_eligible_files ?? clonedBase.eligible_files ?? null,
    repository_inspected_files:
      clonedStage?.repository_inspected_files ?? clonedBase.inspected_files ?? null,
    files_supplied_to_groq: clonedStage?.files_supplied_to_groq ?? null,
    source_files_supplied_to_groq: clonedStage?.source_files_supplied_to_groq ?? null,
    readme_supplied_to_groq: clonedStage?.readme_supplied_to_groq ?? null,
    supplied_to_groq_paths: clonedStage?.supplied_to_groq_paths ?? [],
    ai_inspected_evidence_files: aiInspectedEvidencePaths.length,
    ai_inspected_evidence_paths: [...aiInspectedEvidencePaths],
    files_omitted_before_ai: clonedStage?.files_omitted_before_ai ?? clonedBase.skipped_files ?? null,
    files_truncated_before_ai:
      clonedStage?.files_truncated_before_ai ?? clonedBase.truncated_files ?? null,
    truncated_before_ai_paths:
      clonedStage?.truncated_before_ai_paths ?? clonedBase.truncated_file_paths ?? [],
    per_layer: mergedPerLayer,
  };

  return {
    ...clonedBase,
    per_layer: mergedPerLayer,
    repository_discovered_files: resolvedStageMetrics.repository_discovered_files,
    repository_inspected_files: resolvedStageMetrics.repository_inspected_files,
    files_supplied_to_groq: resolvedStageMetrics.files_supplied_to_groq,
    ai_inspected_evidence_files: resolvedStageMetrics.ai_inspected_evidence_files,
    ai_inspected_evidence_paths: resolvedStageMetrics.ai_inspected_evidence_paths,
    files_omitted_before_ai: resolvedStageMetrics.files_omitted_before_ai,
    files_truncated_before_ai: resolvedStageMetrics.files_truncated_before_ai,
    stage_metrics: resolvedStageMetrics,
  };
}

function parseAiJsonResponse(rawContent) {
  if (rawContent !== null && typeof rawContent === 'object' && !Array.isArray(rawContent)) {
    return rawContent;
  }

  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    throw createEvaluationServiceError(
      'AI evaluator returned an empty response.',
      502,
      'EMPTY_AI_RESPONSE'
    );
  }

  let cleaned = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    throw createEvaluationServiceError(
      'AI evaluator returned invalid JSON that could not be parsed.',
      502,
      'INVALID_AI_JSON'
    );
  }
}

function enforceConfidencePolicy(parsedCandidate, backendConfidenceAssessment) {
  if (!parsedCandidate || typeof parsedCandidate !== 'object' || Array.isArray(parsedCandidate)) {
    return {
      evaluation: parsedCandidate,
      enforcement: { applied: false, action: 'none', max_allowed_confidence: null },
    };
  }

  if (!backendConfidenceAssessment || typeof backendConfidenceAssessment !== 'object') {
    return {
      evaluation: parsedCandidate,
      enforcement: { applied: false, action: 'none', max_allowed_confidence: null },
    };
  }

  const maxAllowed = CONFIDENCE_RANK[backendConfidenceAssessment.max_allowed_confidence]
    ? backendConfidenceAssessment.max_allowed_confidence
    : CONFIDENCE_RANK[backendConfidenceAssessment.level]
      ? backendConfidenceAssessment.level
      : 'high';

  const backendLevel = CONFIDENCE_RANK[backendConfidenceAssessment.level]
    ? CONFIDENCE_RANK[backendConfidenceAssessment.level] <= CONFIDENCE_RANK[maxAllowed]
      ? backendConfidenceAssessment.level
      : maxAllowed
    : maxAllowed;

  const backendQuality = EVIDENCE_QUALITY_LEVELS.includes(backendConfidenceAssessment.evidence_quality)
    ? backendConfidenceAssessment.evidence_quality
    : backendLevel === 'high'
      ? 'strong'
      : backendLevel === 'medium'
        ? 'moderate'
        : 'limited';

  const backendReason =
    Array.isArray(backendConfidenceAssessment.reasons) && backendConfidenceAssessment.reasons.length > 0
      ? backendConfidenceAssessment.reasons.map((r) => sanitizeServiceText(String(r))).join(' ')
      : 'Confidence determined by backend repository inspection completeness assessment.';

  const aiConfidence = parsedCandidate.evaluation_confidence;
  const isMissingOrInvalidObj =
    !aiConfidence || typeof aiConfidence !== 'object' || Array.isArray(aiConfidence);

  if (isMissingOrInvalidObj) {
    return {
      evaluation: {
        ...parsedCandidate,
        evaluation_confidence: {
          level: backendLevel,
          evaluated_weight_coverage: null,
          evidence_quality: backendQuality,
          reason: backendReason,
        },
      },
      enforcement: {
        applied: true,
        action: 'fallback_missing_or_invalid_object',
        original_ai_level: null,
        final_level: backendLevel,
        max_allowed_confidence: maxAllowed,
      },
    };
  }

  const aiLevel =
    typeof aiConfidence.level === 'string' && CONFIDENCE_RANK[aiConfidence.level]
      ? aiConfidence.level
      : null;

  const aiQualityValid = EVIDENCE_QUALITY_LEVELS.includes(aiConfidence.evidence_quality);
  const aiReasonValid = typeof aiConfidence.reason === 'string' && aiConfidence.reason.trim().length > 0;
  const coverageField =
    'evaluated_weight_coverage' in aiConfidence ? aiConfidence.evaluated_weight_coverage : null;

  let finalLevel = aiLevel;
  let action = 'accepted';
  let finalReason = aiReasonValid ? aiConfidence.reason.trim() : backendReason;

  if (!aiLevel) {
    finalLevel = backendLevel;
    action = 'fallback_invalid_level';
    if (aiReasonValid && !finalReason.includes(backendReason)) {
      finalReason = `${finalReason} Backend confidence policy applied: ${backendReason}`;
    }
  } else if (CONFIDENCE_RANK[aiLevel] > CONFIDENCE_RANK[maxAllowed]) {
    finalLevel = maxAllowed;
    action = 'clamped_to_max_allowed';
    finalReason = aiReasonValid
      ? `${finalReason} Capped at "${maxAllowed}" by repository inspection completeness: ${backendReason}`
      : backendReason;
  }

  const applied =
    action !== 'accepted' || !aiQualityValid || !aiReasonValid || !('evaluated_weight_coverage' in aiConfidence);

  return {
    evaluation: {
      ...parsedCandidate,
      evaluation_confidence: {
        level: finalLevel,
        evaluated_weight_coverage: coverageField,
        evidence_quality: aiQualityValid ? aiConfidence.evidence_quality : backendQuality,
        reason: finalReason,
      },
    },
    enforcement: {
      applied,
      action,
      original_ai_level: aiLevel,
      final_level: finalLevel,
      max_allowed_confidence: maxAllowed,
    },
  };
}

function buildRepairInstruction(
  failureKind,
  details,
  { truncatedByLength = false, missingTopLevelKeys = [] } = {}
) {
  const requiredTopLevelKeys = [...TOP_LEVEL_KEYS, ...AI_EXTENDED_KEYS];
  const requiredKeyTotal = requiredTopLevelKeys.length;
  const uniqueMissingTopLevel = Array.from(
    new Set(Array.isArray(missingTopLevelKeys) ? missingTopLevelKeys.filter(Boolean) : [])
  );
  const looksIncompleteOrTruncated = truncatedByLength || uniqueMissingTopLevel.length >= 2;

  const truncationNotice = looksIncompleteOrTruncated
    ? [
        truncatedByLength
          ? 'Your previous response was truncated because it reached the output token limit (finish_reason="length").'
          : `Your previous response was incomplete and omitted ${uniqueMissingTopLevel.length} required top-level field(s), likely due to output budget pressure on earlier sections.`,
        `To fit comfortably within <=2500 output tokens while finishing ALL ${requiredKeyTotal} required top-level keys:`,
        '- Keep every assessment, summary, and problem/action sentence concise (<=12 words).',
        '- Include 1 key evidence item per evaluated dimension and 1-2 concise items in arrays (strengths, weaknesses, technical_findings, improvement_plan, learning_recommendations, likely_questions, verified_resume_points, key_features, implementation_evidence).',
        '- Do NOT exhaust tokens on earlier sections before completing the tail fields.',
      ]
    : [];

  const requiredKeysListLine = `Required top-level keys (${requiredKeyTotal}, ALL mandatory): ${requiredTopLevelKeys.join(', ')}.`;

  const tailSchemaReminder = [
    'Required tail & action section structures (NEVER omit these):',
    '- improvement_plan: [{ priority: "critical|important|recommended|optional", title, problem, affected_files: [path], recommended_action, expected_outcome, related_dimensions: [dimension_id], estimated_effort: "small|medium|large" }]',
    '- learning_recommendations: [{ topic, reason, what_to_learn, practical_exercise, related_dimension: dimension_id, priority: "critical|important|recommended|optional" }]',
    '- interview_preparation: { likely_questions: [{ question, reason, related_files: [path], suggested_answer_points: [str], difficulty: "beginner|intermediate|advanced" }], technical_discussion_points: [str], topics_to_revise: [str] }',
    '- resume_readiness: { status: "not_ready|developing|good|strong", summary, verified_resume_points: [{ statement, evidence_paths: [>=1 trusted path], verification_status: "verified|partially_verified" }], missing_information: [str], suggested_improvements: [str] }',
    '- evaluation_confidence: { level: "high|medium|low", evaluated_weight_coverage: null, evidence_quality: "strong|moderate|limited", reason }',
    '- limitations: [str]',
  ];

  if (failureKind === 'INVALID_AI_JSON' || failureKind === 'EMPTY_AI_RESPONSE') {
    return [
      failureKind === 'EMPTY_AI_RESPONSE'
        ? 'Your previous response was empty.'
        : 'Your previous response could not be parsed as valid JSON.',
      ...truncationNotice,
      'Return ONLY a single strictly valid, complete JSON object matching the projectlens-evaluation-v1 schema.',
      'Do NOT include Markdown code fences, comments, or any text outside the JSON object.',
      requiredKeysListLine,
      `Include ALL ${requiredKeyTotal} required top-level keys (including project_understanding, improvement_plan, learning_recommendations, interview_preparation, resume_readiness, evaluation_confidence, limitations), with overall_score=null and evaluation_confidence.evaluated_weight_coverage=null.`,
      ...tailSchemaReminder,
    ].join('\n');
  }

  const issueLines = Array.isArray(details)
    ? details
        .slice(0, 12)
        .map((e) => `- [${e.path}] ${sanitizeServiceText(e.message)}`)
    : ['- Schema validation failed.'];

  const missingSummaryLines =
    uniqueMissingTopLevel.length > 0
      ? [
          `MISSING REQUIRED TOP-LEVEL FIELDS THAT MUST BE INCLUDED: ${uniqueMissingTopLevel.join(', ')}.`,
        ]
      : [];

  return [
    'Your previous JSON response failed ProjectLens v1 schema validation with these errors:',
    ...issueLines,
    ...missingSummaryLines,
    ...(truncationNotice.length ? ['', ...truncationNotice] : []),
    '',
    'Fix ALL reported issues and return ONLY the corrected valid JSON object matching projectlens-evaluation-v1.',
    requiredKeysListLine,
    'Rules reminder:',
    `- Include ALL ${requiredKeyTotal} top-level keys (including project_understanding, overall_score, strengths, weaknesses, technical_findings, improvement_plan, learning_recommendations, interview_preparation, resume_readiness, evaluation_confidence, limitations) and NO backend inspection metadata keys.`,
    '- project_understanding MUST include all 11 fields (project_name, project_purpose, problem_solved, intended_users, project_type, architecture_summary, key_features, technologies, component_interactions, implementation_evidence, unverified_claims). Implemented features, verified technologies, and implementation_evidence MUST cite only paths from Trusted Inspected File Paths (NEVER omitted or fabricated paths).',
    '- overall_score MUST be null and evaluation_confidence.evaluated_weight_coverage MUST be null.',
    '- Only cite file paths from Trusted Inspected File Paths.',
    '- Use null line numbers when unavailable.',
    '- Dimension score MUST be an unquoted JSON integer from 0 to 100 (NEVER a string or number word) or null when not_verifiable/not_applicable. Valid JSON example: {"dimension_id":"reliability","status":"evaluated","weight":8,"score":50,"score_label":"Developing"}.',
    '- Match exact inclusive score_label bands: 0-19="Very Weak", 20-39="Weak", 40-59="Developing", 60-74="Competent", 75-89="Strong", 90-100="Exceptional".',
    '- Every evidence item (in dimension_scores and technical_findings) MUST be an object { file_path, line_start, line_end, component, observation, evidence_type }.',
    '- Every strengths[], weaknesses[], and resume_readiness.verified_resume_points[] item MUST have a non-empty evidence_paths array citing only retrieved file paths from Trusted Inspected File Paths (never invent paths).',
    '- If a resume claim lacks support from any retrieved file path, remove it from verified_resume_points and place it in resume_readiness.missing_information (set verified_resume_points: [] if none can be verified).',
    ...tailSchemaReminder,
    '- Never fabricate findings or invent evidence; never include secrets or credentials.',
  ].join('\n');
}

function getTierSequence(requestedTierName) {
  if (!requestedTierName) {
    return [...PAYLOAD_TIERS];
  }
  const idx = PAYLOAD_TIERS.findIndex((t) => t.name === requestedTierName);
  if (idx === -1) {
    throw createEvaluationServiceError(
      `Unsupported budget tier "${String(requestedTierName)}".`,
      400,
      'INVALID_INPUT'
    );
  }
  return PAYLOAD_TIERS.slice(idx);
}

/**
 * Evaluates a public GitHub repository end to end using deterministic
 * inspection, budgeting, prompt generation, controlled Groq execution,
 * strict validation, and backend scoring.
 *
 * @param {object} input
 * @param {string} input.githubUrl
 * @param {string|null} [input.targetRole]
 * @param {string|null} [input.experienceLevel]
 * @param {object} [input.budgetOptions]
 * @param {object} [input.inspectionOptions]
 * @param {object} [dependencies] - Optional dependency overrides for testing.
 * @returns {Promise<object>} Final evaluation, scoring metrics, and backend metadata.
 */
async function evaluateGithubRepository(input, dependencies = {}) {
  const deps = {
    inspectGithubRepository:
      dependencies.inspectGithubRepository || defaultInspectGithubRepository,
    buildContextBudget:
      dependencies.buildContextBudget || defaultBuildContextBudget,
    buildEvaluationPrompt:
      dependencies.buildEvaluationPrompt || defaultBuildEvaluationPrompt,
    buildCompactRepairUserContext:
      dependencies.buildCompactRepairUserContext || defaultBuildCompactRepairUserContext,
    validateEvaluationOutput:
      dependencies.validateEvaluationOutput || defaultValidateEvaluationOutput,
    calculateEvaluationMetrics:
      dependencies.calculateEvaluationMetrics || defaultCalculateEvaluationMetrics,
    getGroqClient: dependencies.getGroqClient || defaultGetGroqClient,
    getGroqModel: dependencies.getGroqModel || defaultGetGroqModel,
    callGroq: dependencies.callGroq || null,
    sleep:
      typeof dependencies.sleep === 'function'
        ? dependencies.sleep
        : (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    maxTpmRetries:
      typeof dependencies.maxTpmRetries === 'number' && dependencies.maxTpmRetries >= 0
        ? Math.min(dependencies.maxTpmRetries, 4)
        : MAX_TPM_RETRIES,
    maxRetryDelayMs:
      typeof dependencies.maxRetryDelayMs === 'number' && dependencies.maxRetryDelayMs > 0
        ? Math.min(dependencies.maxRetryDelayMs, 60000)
        : MAX_TPM_RETRY_DELAY_MS,
    logError:
      typeof dependencies.logError === 'function' ? dependencies.logError : console.error,
  };

  // 1. Validate inputs
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw createEvaluationServiceError(
      'Evaluation input must be a plain object.',
      400,
      'INVALID_INPUT'
    );
  }

  const githubUrl = typeof input.githubUrl === 'string' ? input.githubUrl.trim() : '';
  if (!isValidGithubRepoUrl(githubUrl)) {
    throw createEvaluationServiceError(
      'A valid public https://github.com/<owner>/<repo> URL is required.',
      400,
      'INVALID_INPUT'
    );
  }

  const rawRole = input.targetRole !== undefined ? input.targetRole : input.target_role;
  let targetRole = null;
  if (rawRole !== undefined && rawRole !== null && String(rawRole).trim() !== '') {
    const trimmedRole = String(rawRole).trim();
    if (!isValidTargetRole(trimmedRole)) {
      throw createEvaluationServiceError(
        `Unsupported target role "${trimmedRole}".`,
        400,
        'INVALID_INPUT'
      );
    }
    targetRole = trimmedRole;
  }

  const rawExperience =
    input.experienceLevel !== undefined ? input.experienceLevel : input.experience_level;
  let experienceCtx;
  try {
    experienceCtx = resolveExperienceContext(rawExperience);
  } catch (err) {
    throw createEvaluationServiceError(err.message, 400, 'INVALID_INPUT');
  }

  const budgetOptions =
    input.budgetOptions && typeof input.budgetOptions === 'object' ? input.budgetOptions : {};
  const tierSequence = getTierSequence(budgetOptions.tier);

  // 2. Inspect GitHub repository
  let inspectionResult;
  try {
    inspectionResult = await deps.inspectGithubRepository(
      githubUrl,
      input.inspectionOptions || {}
    );
  } catch (err) {
    throw createEvaluationServiceError(
      `GitHub repository inspection failed: ${sanitizeServiceText(err?.message)}`,
      err?.statusCode || 502,
      err?.code || 'GITHUB_INSPECTION_FAILED'
    );
  }

  // 3. Reject failed or unusable inspections (e.g. empty repository or zero source files)
  if (
    !inspectionResult ||
    typeof inspectionResult !== 'object' ||
    inspectionResult.inspection?.inspection_status === 'failed' ||
    !Array.isArray(inspectionResult.trusted_retrieved_paths) ||
    inspectionResult.trusted_retrieved_paths.length === 0 ||
    !Array.isArray(inspectionResult.content_payload?.source_files) ||
    inspectionResult.content_payload.source_files.length === 0
  ) {
    throw createEvaluationServiceError(
      'Repository is empty or contains no safe inspectable source files for evaluation.',
      422,
      'EMPTY_OR_UNUSABLE_REPOSITORY',
      {
        inspection_limitations: inspectionResult?.inspection_limitations || [],
      }
    );
  }

  // Prepare Groq execution helper
  const model = deps.getGroqModel();

  function normalizeGroqExecutionResult(rawOrEnvelope) {
    if (
      rawOrEnvelope &&
      typeof rawOrEnvelope === 'object' &&
      !Array.isArray(rawOrEnvelope) &&
      ('content' in rawOrEnvelope || 'finishReason' in rawOrEnvelope || 'finish_reason' in rawOrEnvelope)
    ) {
      return {
        content: rawOrEnvelope.content,
        finishReason: rawOrEnvelope.finishReason ?? rawOrEnvelope.finish_reason ?? null,
        usage:
          rawOrEnvelope.usage && typeof rawOrEnvelope.usage === 'object'
            ? rawOrEnvelope.usage
            : null,
      };
    }
    return {
      content: rawOrEnvelope,
      finishReason: null,
      usage: null,
    };
  }

  async function executeGroq({ messages, tier, promptResult }) {
    if (typeof deps.callGroq === 'function') {
      const mockResp = await deps.callGroq({
        messages,
        model,
        maxCompletionTokens: tier.maxCompletionTokens,
        temperature: 0.2,
        tier,
        promptResult,
      });
      return normalizeGroqExecutionResult(mockResp);
    }

    const groq = deps.getGroqClient();
    const requestParams = {
      model,
      messages,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      max_completion_tokens: tier.maxCompletionTokens,
    };

    if (/gpt-oss|qwen/i.test(model)) {
      requestParams.reasoning_effort = 'low';
    }

    const response = await groq.chat.completions.create(requestParams);
    const choice = response?.choices?.[0];
    return {
      content: choice?.message?.content,
      finishReason: choice?.finish_reason || null,
      usage: response?.usage
        ? {
            prompt_tokens:
              typeof response.usage.prompt_tokens === 'number'
                ? response.usage.prompt_tokens
                : null,
            completion_tokens:
              typeof response.usage.completion_tokens === 'number'
                ? response.usage.completion_tokens
                : null,
            total_tokens:
              typeof response.usage.total_tokens === 'number'
                ? response.usage.total_tokens
                : null,
          }
        : null,
    };
  }

  // 4-7. Context budgeting -> Prompt building -> Groq call (adaptive payload tiers + bounded TPM retries + max 1 repair retry)
  let validatedParsed = null;
  let normalizedDimensions = null;
  let usedTier = null;
  let usedBudget = null;
  let usedPrompt = null;
  let repairAttempts = 0;
  let repairUsedCompactContext = false;
  let repairEstimatedPromptTokens = null;
  let finalConfidenceEnforcement = { applied: false, action: 'none', max_allowed_confidence: null };
  const tierFallbackHistory = [];
  const tpmRetryHistory = [];
  let tpmTotalDelayMs = 0;
  const tokenUsageTracker = {
    is_measured: false,
    prompt_tokens: null,
    completion_tokens: null,
    total_tokens: null,
    api_calls: 0,
    per_call: [],
  };

  function recordTokenUsage(usage, { callType = 'initial', tierName = null } = {}) {
    tokenUsageTracker.api_calls += 1;
    if (!usage || typeof usage !== 'object') {
      tokenUsageTracker.per_call.push({
        call_type: callType,
        tier: tierName,
        is_measured: false,
        prompt_tokens: null,
        completion_tokens: null,
        total_tokens: null,
      });
      return;
    }
    const hasPrompt = typeof usage.prompt_tokens === 'number' && Number.isFinite(usage.prompt_tokens);
    const hasCompletion =
      typeof usage.completion_tokens === 'number' && Number.isFinite(usage.completion_tokens);
    const hasTotal = typeof usage.total_tokens === 'number' && Number.isFinite(usage.total_tokens);
    if (!hasPrompt && !hasCompletion && !hasTotal) {
      tokenUsageTracker.per_call.push({
        call_type: callType,
        tier: tierName,
        is_measured: false,
        prompt_tokens: null,
        completion_tokens: null,
        total_tokens: null,
      });
      return;
    }

    tokenUsageTracker.is_measured = true;
    if (hasPrompt) {
      tokenUsageTracker.prompt_tokens = (tokenUsageTracker.prompt_tokens || 0) + usage.prompt_tokens;
    }
    if (hasCompletion) {
      tokenUsageTracker.completion_tokens =
        (tokenUsageTracker.completion_tokens || 0) + usage.completion_tokens;
    }
    if (hasTotal) {
      tokenUsageTracker.total_tokens = (tokenUsageTracker.total_tokens || 0) + usage.total_tokens;
    }
    tokenUsageTracker.per_call.push({
      call_type: callType,
      tier: tierName,
      is_measured: true,
      prompt_tokens: hasPrompt ? usage.prompt_tokens : null,
      completion_tokens: hasCompletion ? usage.completion_tokens : null,
      total_tokens: hasTotal ? usage.total_tokens : null,
    });
  }

  async function executeGroqWithTpmRetry({ messages, tier, promptResult, callType = 'initial' }) {
    for (let tpmAttempt = 0; ; tpmAttempt++) {
      try {
        const res = await executeGroq({ messages, tier, promptResult });
        recordTokenUsage(res.usage, { callType, tierName: tier.name });
        return res;
      } catch (err) {
        const limitKind = classifyGroqLimitError(err);
        const rateInfo = extractRateLimitInfo(err);
        const isRollingTpm429 = limitKind === 'tpm_throttle' && !rateInfo.isPayloadTooLarge;
        const isUnknown429 = limitKind === 'unknown_429';
        const allowedRetries = isRollingTpm429
          ? deps.maxTpmRetries
          : isUnknown429
            ? Math.min(deps.maxTpmRetries, 1)
            : 0;

        if ((isRollingTpm429 || isUnknown429) && tpmAttempt < allowedRetries) {
          const hint = extractRetryAfterMs(err, deps.maxRetryDelayMs, limitKind);
          const defaultBackoff = isUnknown429
            ? Math.min(DEFAULT_TPM_RETRY_BASE_DELAY_MS * 2, deps.maxRetryDelayMs)
            : Math.min(DEFAULT_TPM_RETRY_BASE_DELAY_MS * Math.pow(2, tpmAttempt), deps.maxRetryDelayMs);
          const backoffMs = hint.delayMs !== null ? hint.delayMs : defaultBackoff;

          tpmTotalDelayMs += backoffMs;
          tpmRetryHistory.push({
            attempt: tpmAttempt + 1,
            tier: tier.name,
            call_type: callType,
            classification: limitKind,
            delay_ms: backoffMs,
            retry_after_source: hint.source || (isUnknown429 ? 'conservative_backoff' : 'exponential_backoff'),
            reason: sanitizeServiceText(err?.message || 'Rate limit reached'),
          });
          await deps.sleep(backoffMs);
          continue;
        }
        throw err;
      }
    }
  }

  for (let tierIdx = 0; tierIdx < tierSequence.length; tierIdx++) {
    const tier = tierSequence[tierIdx];

    // Step 4: Context budgeting
    let budgetedContext;
    try {
      budgetedContext = deps.buildContextBudget(inspectionResult, {
        ...budgetOptions,
        tier: tier.name,
        targetRole,
      });
    } catch (err) {
      throw createEvaluationServiceError(
        `Context budgeting failed: ${sanitizeServiceText(err?.message)}`,
        err?.statusCode || 400,
        err?.code === 'INVALID_BUDGET_OPTION' ? 'INVALID_BUDGET_OPTION' : 'CONTEXT_BUDGET_FAILED'
      );
    }

    if (!budgetedContext?.ai_context?.source_files?.length) {
      throw createEvaluationServiceError(
        'No inspectable source files remained within context budget.',
        422,
        'CONTEXT_BUDGET_FAILED'
      );
    }

    // Step 5: Prompt building
    let promptResult;
    try {
      promptResult = deps.buildEvaluationPrompt({
        budgetedContext,
        targetRole,
        experienceLevel: experienceCtx.isProvisional
          ? undefined
          : experienceCtx.experienceLevel,
      });
    } catch (err) {
      throw createEvaluationServiceError(
        `Prompt generation failed: ${sanitizeServiceText(err?.message)}`,
        err?.statusCode || 400,
        'PROMPT_BUILD_FAILED'
      );
    }

    usedTier = tier;
    usedBudget = budgetedContext;
    usedPrompt = promptResult;

    // Step 6: Groq invocation (with bounded TPM retry + adaptive payload-tier fallback on context/TPM errors)
    let groqResult;
    try {
      groqResult = await executeGroqWithTpmRetry({
        messages: promptResult.messages,
        tier,
        promptResult,
        callType: 'initial',
      });
    } catch (groqErr) {
      const limitKind = classifyGroqLimitError(groqErr);
      const rateInfo = extractRateLimitInfo(groqErr);
      const canFallbackTier = limitKind === 'context_window' || limitKind === 'tpm_throttle';
      if (canFallbackTier && tierIdx < tierSequence.length - 1) {
        const hint = extractRetryAfterMs(groqErr, deps.maxRetryDelayMs, limitKind);
        tierFallbackHistory.push({
          tier: tier.name,
          reason_type: limitKind,
          limit_detail: rateInfo.isPayloadTooLarge ? 'tpm_payload_too_large' : limitKind,
          stage: 'initial',
          estimated_prompt_tokens: promptResult.metadata?.estimated_prompt_tokens?.tokens ?? null,
          retry_after_ms: hint.delayMs,
          message: sanitizeServiceText(groqErr?.message || ''),
        });
        if (limitKind === 'tpm_throttle' && !rateInfo.isPayloadTooLarge) {
          const fallbackDelayMs = hint.delayMs !== null ? hint.delayMs : DEFAULT_TPM_RETRY_BASE_DELAY_MS;
          tpmTotalDelayMs += fallbackDelayMs;
          await deps.sleep(fallbackDelayMs);
        }
        continue;
      }
      throw mapGroqError(
        groqErr,
        model,
        {
          tpm_retry_attempts: tpmRetryHistory.length,
          tpm_total_delay_ms: tpmTotalDelayMs,
          tier_fallback_history: tierFallbackHistory,
          token_usage: {
            estimated_prompt_tokens: promptResult.metadata?.estimated_prompt_tokens?.tokens ?? null,
            actual: tokenUsageTracker,
          },
        },
        deps.logError
      );
    }

    // Step 7: Parse and validate against trusted inspection paths (max 1 controlled repair retry)
    let currentRaw = groqResult.content;
    let currentFinishReason = groqResult.finishReason;
    let attemptParseError = null;
    let attemptValidationResult = null;
    let lastConfidenceEnforcement = { applied: false, action: 'none', max_allowed_confidence: null };

    const backendConfidenceAssessment =
      budgetedContext?.confidence_assessment || inspectionResult?.confidence_assessment || null;
    const maxAllowedConfidence =
      backendConfidenceAssessment?.max_allowed_confidence ||
      backendConfidenceAssessment?.level ||
      null;
    const aiSuppliedPaths =
      Array.isArray(promptResult?.metadata?.trusted_paths) && promptResult.metadata.trusted_paths.length > 0
        ? promptResult.metadata.trusted_paths
        : (budgetedContext?.ai_context?.source_files || []).map((f) => f.path);

    for (let attempt = 0; attempt <= MAX_VALIDATION_REPAIR_ATTEMPTS; attempt++) {
      attemptParseError = null;
      attemptValidationResult = null;

      let parsedCandidate = null;
      let rawParsedDraft = null;
      try {
        const parsedNormalized = normalizeParsedEvaluationPayload(parseAiJsonResponse(currentRaw));
        rawParsedDraft = parsedNormalized;
        const otherRequiredKeys = [...TOP_LEVEL_KEYS, ...AI_EXTENDED_KEYS].filter(
          (k) => k !== 'evaluation_confidence'
        );
        const isIncompleteTopLevel =
          !parsedNormalized ||
          typeof parsedNormalized !== 'object' ||
          Array.isArray(parsedNormalized) ||
          otherRequiredKeys.some((k) => !(k in parsedNormalized));

        // Do not silently synthesize missing evaluation_confidence onto an incomplete/truncated object;
        // let validation report all missing top-level fields accurately on incomplete responses.
        if (!isIncompleteTopLevel || 'evaluation_confidence' in parsedNormalized) {
          const confidenceResult = enforceConfidencePolicy(
            parsedNormalized,
            backendConfidenceAssessment
          );
          parsedCandidate = confidenceResult.evaluation;
          lastConfidenceEnforcement = confidenceResult.enforcement;
        } else {
          parsedCandidate = parsedNormalized;
          lastConfidenceEnforcement = {
            applied: false,
            action: 'deferred_incomplete_payload',
            max_allowed_confidence: maxAllowedConfidence,
          };
        }
      } catch (parseErr) {
        attemptParseError = parseErr;
      }

      if (!attemptParseError) {
        const validationRes = deps.validateEvaluationOutput(parsedCandidate, {
          retrievedFiles: inspectionResult.trusted_retrieved_paths,
          aiSuppliedFiles: aiSuppliedPaths,
          lineNumbersAvailable: inspectionResult.line_numbers_available,
          allowComputedMetrics: false,
          requireProjectUnderstanding: true,
          allowBackendInspectionMetadata: false,
          maxAllowedConfidence,
        });

        if (validationRes.valid) {
          validatedParsed = parsedCandidate;
          normalizedDimensions = validationRes.normalized_dimensions;
          finalConfidenceEnforcement = lastConfidenceEnforcement;
          break;
        }
        attemptValidationResult = validationRes;
      }

      // If repair attempts are exhausted, stop immediately (never retry indefinitely)
      if (repairAttempts >= MAX_VALIDATION_REPAIR_ATTEMPTS) {
        break;
      }

      repairAttempts += 1;
      repairUsedCompactContext = true;
      const truncatedByLength = currentFinishReason === 'length';
      const missingTopLevelKeys = Array.isArray(attemptValidationResult?.errors)
        ? attemptValidationResult.errors
            .filter((e) => e.code === 'MISSING_TOP_LEVEL_FIELD')
            .map((e) => e.path)
        : [];
      const repairPrompt = attemptParseError
        ? buildRepairInstruction(attemptParseError.code, null, { truncatedByLength })
        : buildRepairInstruction('VALIDATION_FAILED', attemptValidationResult.errors, {
            truncatedByLength,
            missingTopLevelKeys,
          });

      const compactRepairUserMsg = deps.buildCompactRepairUserContext({
        budgetedContext,
        aiSuppliedPaths,
        repairInstruction: '',
        previousCandidate: null,
      });

      let boundedDraftMsg = null;
      if (!attemptParseError && rawParsedDraft && typeof rawParsedDraft === 'object') {
        try {
          const serializedDraft = sanitizeServiceText(JSON.stringify(rawParsedDraft));
          const cappedDraft =
            serializedDraft.length > 4200
              ? `${serializedDraft.slice(0, 4200)}... [truncated]`
              : serializedDraft;
          boundedDraftMsg = { role: 'assistant', content: cappedDraft };
        } catch {
          boundedDraftMsg = null;
        }
      }

      const systemMsg =
        promptResult.messages.find((m) => m.role === 'system') || promptResult.messages[0];
      const repairMessages = boundedDraftMsg
        ? [
            systemMsg,
            { role: 'user', content: compactRepairUserMsg },
            boundedDraftMsg,
            { role: 'user', content: repairPrompt },
          ]
        : [
            systemMsg,
            { role: 'user', content: compactRepairUserMsg },
            { role: 'user', content: repairPrompt },
          ];
      const repairTotalChars = repairMessages.reduce(
        (acc, msg) => acc + (typeof msg?.content === 'string' ? msg.content.length : 0),
        0
      );
      repairEstimatedPromptTokens = estimateTokensFromChars(repairTotalChars);

      try {
        const repairResult = await executeGroqWithTpmRetry({
          messages: repairMessages,
          tier,
          promptResult,
          callType: 'repair',
        });
        currentRaw = repairResult.content;
        currentFinishReason = repairResult.finishReason;
      } catch (repairGroqErr) {
        const limitKind = classifyGroqLimitError(repairGroqErr);
        const rateInfo = extractRateLimitInfo(repairGroqErr);
        const canFallbackTier = limitKind === 'context_window' || limitKind === 'tpm_throttle';
        if (canFallbackTier && tierIdx < tierSequence.length - 1) {
          const hint = extractRetryAfterMs(repairGroqErr, deps.maxRetryDelayMs, limitKind);
          tierFallbackHistory.push({
            tier: tier.name,
            reason_type: limitKind,
            limit_detail: rateInfo.isPayloadTooLarge ? 'tpm_payload_too_large' : limitKind,
            stage: 'repair_retry',
            estimated_prompt_tokens: repairEstimatedPromptTokens,
            retry_after_ms: hint.delayMs,
            message: sanitizeServiceText(repairGroqErr?.message || ''),
          });
          if (limitKind === 'tpm_throttle' && !rateInfo.isPayloadTooLarge) {
            const fallbackDelayMs = hint.delayMs !== null ? hint.delayMs : DEFAULT_TPM_RETRY_BASE_DELAY_MS;
            tpmTotalDelayMs += fallbackDelayMs;
            await deps.sleep(fallbackDelayMs);
          }
          repairAttempts = Math.max(0, repairAttempts - 1);
          attemptParseError = null;
          attemptValidationResult = null;
          break;
        }
        throw mapGroqError(
          repairGroqErr,
          model,
          {
            tpm_retry_attempts: tpmRetryHistory.length,
            tpm_total_delay_ms: tpmTotalDelayMs,
            tier_fallback_history: tierFallbackHistory,
            repair_attempts: repairAttempts,
            token_usage: {
              estimated_prompt_tokens: promptResult.metadata?.estimated_prompt_tokens?.tokens ?? null,
              repair_estimated_prompt_tokens: repairEstimatedPromptTokens,
              actual: tokenUsageTracker,
            },
          },
          deps.logError
        );
      }
    }

    if (validatedParsed) {
      break;
    }

    if (attemptParseError) {
      throw attemptParseError;
    }

    if (attemptValidationResult && !attemptValidationResult.valid) {
      throw createEvaluationServiceError(
        `AI evaluation output failed schema validation after ${repairAttempts} repair attempt(s): ${attemptValidationResult.errors
          .slice(0, 5)
          .map((e) => `[${e.path}] ${e.message}`)
          .join(' | ')}`,
        502,
        'EVALUATION_VALIDATION_FAILED',
        attemptValidationResult.errors.map((e) => ({
          path: e.path,
          code: e.code,
          message: sanitizeServiceText(e.message),
        }))
      );
    }
  }

  if (!validatedParsed) {
    throw createEvaluationServiceError(
      'Evaluation failed across all available payload tiers.',
      413,
      'GROQ_PAYLOAD_TOO_LARGE'
    );
  }

  // 8. Calculate deterministic backend metrics (backend exclusively owns scores and coverage)
  let metrics;
  try {
    metrics = deps.calculateEvaluationMetrics(validatedParsed.dimension_scores);
  } catch (err) {
    throw createEvaluationServiceError(
      `Deterministic score calculation failed: ${sanitizeServiceText(err?.message)}`,
      500,
      'SCORING_FAILED'
    );
  }

  // 9. Assemble final v1 evaluation with canonical weights & backend-owned metadata
  const evaluatedAt = new Date().toISOString();
  const normalizedMap = new Map(
    (normalizedDimensions || []).map((d) => [d.dimension_id, d])
  );

  const finalDimensionScores = validatedParsed.dimension_scores.map((dim) => {
    const canonical = normalizedMap.get(dim.dimension_id);
    return {
      ...dim,
      dimension_name: canonical ? canonical.dimension_name : dim.dimension_name,
      weight: canonical ? canonical.canonical_weight : dim.weight,
    };
  });

  const suppliedAllPaths =
    Array.isArray(usedPrompt?.metadata?.trusted_paths) && usedPrompt.metadata.trusted_paths.length > 0
      ? usedPrompt.metadata.trusted_paths
      : (usedBudget?.ai_context?.source_files || []).map((f) => f.path);

  const aiInspectedEvidencePaths = collectAiInspectedEvidencePaths(validatedParsed, suppliedAllPaths);

  const rawBackendInspectionMetrics =
    usedBudget?.inspection_metrics ?? inspectionResult?.inspection_metrics ?? null;
  const backendInspectionMetrics = buildStageSeparatedInspectionMetrics(
    rawBackendInspectionMetrics,
    usedBudget?.stage_metrics ?? null,
    aiInspectedEvidencePaths
  );
  const backendArchitectureProfile =
    usedBudget?.architecture_profile ?? inspectionResult?.architecture_profile ?? null;
  const backendInspectionCompleteness =
    usedBudget?.inspection_completeness ?? inspectionResult?.inspection_completeness ?? null;
  const backendConfidenceAssessment =
    usedBudget?.confidence_assessment ?? inspectionResult?.confidence_assessment ?? null;
  const backendInspectionLimitations = Array.isArray(usedBudget?.inspection_limitations)
    ? [...usedBudget.inspection_limitations]
    : Array.isArray(inspectionResult?.limitations)
      ? [...inspectionResult.limitations]
      : [];

  const finalEvaluation = {
    ...validatedParsed,
    schema_version: VERSIONS.schemaVersion,
    dimension_scores: finalDimensionScores,
    overall_score: metrics.overall_score,
    evaluation_confidence: {
      ...validatedParsed.evaluation_confidence,
      evaluated_weight_coverage: metrics.evaluated_weight_coverage,
    },
    inspection_metrics: backendInspectionMetrics,
    architecture_profile: backendArchitectureProfile,
    inspection_completeness: backendInspectionCompleteness,
    confidence_assessment: backendConfidenceAssessment,
    inspection_limitations: backendInspectionLimitations,
  };

  return {
    evaluation: finalEvaluation,
    scoring_metrics: metrics,
    metadata: {
      schema_version: VERSIONS.schemaVersion,
      methodology_version: VERSIONS.methodologyVersion,
      rubric_version: VERSIONS.rubricVersion,
      evaluated_at: evaluatedAt,
      commit_sha: inspectionResult.repository?.commit_sha ?? null,
      overall_score: metrics.overall_score,
      overall_score_label: metrics.overall_score_label,
      evaluated_weight_coverage: metrics.evaluated_weight_coverage,
      evaluation_confidence_summary: {
        level: finalEvaluation.evaluation_confidence.level,
        evidence_quality: finalEvaluation.evaluation_confidence.evidence_quality,
        evaluated_weight_coverage: metrics.evaluated_weight_coverage,
        reason: finalEvaluation.evaluation_confidence.reason,
      },
      confidence_enforcement: finalConfidenceEnforcement,
      inspection_metrics: backendInspectionMetrics,
      architecture_profile: backendArchitectureProfile,
      inspection_completeness: backendInspectionCompleteness,
      confidence_assessment: backendConfidenceAssessment,
      inspection_limitations: backendInspectionLimitations,
      role_context: usedPrompt.metadata.role_context,
      experience_context: usedPrompt.metadata.experience_context,
      repository: {
        owner: inspectionResult.repository?.owner ?? null,
        name: inspectionResult.repository?.name ?? null,
        full_name: inspectionResult.repository?.full_name ?? null,
        repository_url: inspectionResult.repository?.repository_url ?? githubUrl,
        default_branch: inspectionResult.repository?.default_branch ?? null,
        commit_sha: inspectionResult.repository?.commit_sha ?? null,
        primary_language: inspectionResult.repository?.primary_language ?? null,
        detected_languages: inspectionResult.repository?.detected_languages || [],
      },
      tier_used: usedTier.name,
      tier_fallback_history: tierFallbackHistory,
      tpm_retry_attempts: tpmRetryHistory.length,
      tpm_total_delay_ms: tpmTotalDelayMs,
      tpm_retry_history: tpmRetryHistory,
      repair_attempted: repairAttempts > 0,
      repair_attempts: repairAttempts,
      repair_used_compact_context: repairUsedCompactContext,
      trusted_retrieved_paths: [...inspectionResult.trusted_retrieved_paths],
      supplied_to_groq_paths: [...suppliedAllPaths],
      line_numbers_available: Boolean(inspectionResult.line_numbers_available),
      budget_utilization: usedBudget.budget.utilization,
      estimated_tokens: usedBudget.budget.estimated_tokens,
      token_usage: {
        estimated_prompt_tokens: usedPrompt?.metadata?.estimated_prompt_tokens?.tokens ?? null,
        repair_estimated_prompt_tokens: repairEstimatedPromptTokens,
        actual: tokenUsageTracker,
      },
    },
  };
}

module.exports = {
  MAX_VALIDATION_REPAIR_ATTEMPTS,
  MAX_TPM_RETRIES,
  isValidGithubRepoUrl,
  extractRetryAfterMs,
  extractGroqErrorDiagnostics,
  mapGroqError,
  classifyGroqLimitError,
  classifyPayloadOrContextError,
  parseAiJsonResponse,
  normalizeEvaluatedDimensionScore,
  normalizeParsedEvaluationPayload,
  enforceConfidencePolicy,
  buildRepairInstruction,
  evaluateGithubRepository,
};
