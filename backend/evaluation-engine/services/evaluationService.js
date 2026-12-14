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
  isValidTargetRole,
  resolveExperienceContext,
} = require('../config/rubricConfig');

const {
  inspectGithubRepository: defaultInspectGithubRepository,
  redactAllSecrets,
} = require('../inspection/repoInspector');

const {
  buildContextBudget: defaultBuildContextBudget,
} = require('../inspection/contextBudgeter');

const {
  buildEvaluationPrompt: defaultBuildEvaluationPrompt,
} = require('../prompts/promptBuilder');

const {
  validateEvaluationOutput: defaultValidateEvaluationOutput,
  redactSecrets,
} = require('../validators/evaluationValidator');

const {
  calculateEvaluationMetrics: defaultCalculateEvaluationMetrics,
} = require('../scoring/scoreCalculator');

const {
  getGroqClient: defaultGetGroqClient,
  getGroqModel: defaultGetGroqModel,
  PAYLOAD_TIERS,
} = require('../../utils/aiHelper');

const MAX_VALIDATION_REPAIR_ATTEMPTS = 1;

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

function isPayloadOrContextError(error) {
  if (!error) return false;
  const status = error.statusCode || error.status || error.response?.status;
  const errorCode = error.code || error.error?.code;
  const msg = sanitizeServiceText(error.message || '');
  return (
    status === 413 ||
    errorCode === 'context_length_exceeded' ||
    errorCode === 'GROQ_PAYLOAD_TOO_LARGE' ||
    /context_length_exceeded|request too large|payload too large|tokens per minute|request entity too large|TPM/i.test(
      msg
    )
  );
}

function mapGroqError(error, model) {
  if (error && error.name === 'EvaluationServiceError') {
    return error;
  }

  const safeMessage = sanitizeServiceText(error?.message || 'Groq API request failed.');
  const status = error?.statusCode || error?.status || error?.response?.status;
  const errorCode = error?.code || error?.error?.code;
  const errorType = error?.type || error?.error?.type;

  if (status === 401 || errorCode === 'GROQ_INVALID_KEY') {
    return createEvaluationServiceError(
      'Groq API authentication failed (401). Please verify backend GROQ_API_KEY configuration.',
      502,
      'GROQ_INVALID_KEY'
    );
  }

  if (isPayloadOrContextError(error)) {
    return createEvaluationServiceError(
      'Repository evaluation prompt exceeded Groq context or payload size limits.',
      413,
      'GROQ_PAYLOAD_TOO_LARGE'
    );
  }

  if (status === 429 || errorCode === 'GROQ_RATE_LIMIT' || errorCode === 'GROQ_QUOTA_EXCEEDED') {
    const isQuota =
      errorCode === 'insufficient_quota' ||
      errorCode === 'GROQ_QUOTA_EXCEEDED' ||
      errorType === 'insufficient_quota' ||
      /quota|credit|billing/i.test(safeMessage);

    return createEvaluationServiceError(
      isQuota
        ? 'Groq API quota exceeded (429). Check account usage limits.'
        : 'Groq API rate limit exceeded (429). Please retry later.',
      429,
      isQuota ? 'GROQ_QUOTA_EXCEEDED' : 'GROQ_RATE_LIMIT'
    );
  }

  if (
    status === 404 ||
    errorCode === 'model_not_found' ||
    errorCode === 'model_decommissioned' ||
    errorCode === 'GROQ_MODEL_UNAVAILABLE' ||
    /decommissioned|model.*not found/i.test(safeMessage)
  ) {
    return createEvaluationServiceError(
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
    return createEvaluationServiceError(
      'Network error while communicating with Groq API.',
      503,
      'GROQ_NETWORK_ERROR'
    );
  }

  if (errorCode === 'GROQ_KEY_MISSING' || errorCode === 'GROQ_KEY_PLACEHOLDER') {
    return createEvaluationServiceError(safeMessage, 500, errorCode);
  }

  return createEvaluationServiceError(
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

function buildRepairInstruction(failureKind, details, { truncatedByLength = false } = {}) {
  const truncationNotice = truncatedByLength
    ? [
        'Your previous response was truncated because it reached the output token limit (finish_reason="length").',
        'To fit within the output budget while preserving ALL 17 required top-level keys:',
        '- Keep every assessment, description, and summary to 1 concise sentence.',
        '- Include 1 key evidence item per evaluated dimension and limit arrays (strengths, weaknesses, findings, improvement_plan, learning_recommendations, interview_questions, resume_points) to at most 2-3 concise items.',
      ]
    : [];

  if (failureKind === 'INVALID_AI_JSON') {
    return [
      'Your previous response could not be parsed as valid JSON.',
      ...truncationNotice,
      'Return ONLY a single strictly valid JSON object matching the projectlens-evaluation-v1 schema.',
      'Do NOT include Markdown code fences, comments, or any text outside the JSON object.',
      'Include ALL 17 required top-level keys and ensure overall_score is null and evaluation_confidence.evaluated_weight_coverage is null.',
    ].join('\n');
  }

  const issueLines = Array.isArray(details)
    ? details
        .slice(0, 8)
        .map((e) => `- [${e.path}] ${sanitizeServiceText(e.message)}`)
    : ['- Schema validation failed.'];

  return [
    'Your previous JSON response failed ProjectLens v1 schema validation with these errors:',
    ...issueLines,
    ...(truncationNotice.length ? ['', ...truncationNotice] : []),
    '',
    'Fix ALL reported issues and return ONLY the corrected valid JSON object matching projectlens-evaluation-v1.',
    'Rules reminder:',
    '- Include ALL 17 top-level keys (including overall_score, strengths, weaknesses, technical_findings, improvement_plan, learning_recommendations, interview_preparation, resume_readiness, evaluation_confidence, limitations).',
    '- overall_score MUST be null and evaluation_confidence.evaluated_weight_coverage MUST be null.',
    '- Only cite file paths from Trusted Inspected File Paths.',
    '- Use null line numbers when unavailable.',
    '- Dimension score MUST be an unquoted JSON integer from 0 to 100 (NEVER a string or number word) or null when not_verifiable/not_applicable. Valid JSON example: {"dimension_id":"reliability","status":"evaluated","weight":8,"score":50,"score_label":"Developing"}.',
    '- Match exact inclusive score_label bands: 0-19="Very Weak", 20-39="Weak", 40-59="Developing", 60-74="Competent", 75-89="Strong", 90-100="Exceptional".',
    '- Every evidence item (in dimension_scores and technical_findings) MUST be an object { file_path, line_start, line_end, component, observation, evidence_type }.',
    '- Every strengths[], weaknesses[], and resume_readiness.verified_resume_points[] item MUST have a non-empty evidence_paths array citing only retrieved file paths from Trusted Inspected File Paths (never invent paths).',
    '- If a resume claim lacks support from any retrieved file path, remove it from verified_resume_points and place it in resume_readiness.missing_information (set verified_resume_points: [] if none can be verified).',
    '- Never include secrets or credentials.',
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
    validateEvaluationOutput:
      dependencies.validateEvaluationOutput || defaultValidateEvaluationOutput,
    calculateEvaluationMetrics:
      dependencies.calculateEvaluationMetrics || defaultCalculateEvaluationMetrics,
    getGroqClient: dependencies.getGroqClient || defaultGetGroqClient,
    getGroqModel: dependencies.getGroqModel || defaultGetGroqModel,
    callGroq: dependencies.callGroq || null,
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
      };
    }
    return {
      content: rawOrEnvelope,
      finishReason: null,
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
    };
  }

  // 4-7. Context budgeting -> Prompt building -> Groq call (adaptive payload tiers + max 1 repair retry)
  let validatedParsed = null;
  let normalizedDimensions = null;
  let usedTier = null;
  let usedBudget = null;
  let usedPrompt = null;
  let repairAttempts = 0;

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

    // Step 6: Groq invocation (with adaptive payload-tier fallback on context/TPM errors)
    let groqResult;
    try {
      groqResult = await executeGroq({
        messages: promptResult.messages,
        tier,
        promptResult,
      });
    } catch (groqErr) {
      if (isPayloadOrContextError(groqErr) && tierIdx < tierSequence.length - 1) {
        continue;
      }
      throw mapGroqError(groqErr, model);
    }

    // Step 7: Parse and validate against trusted inspection paths (max 1 controlled repair retry)
    let currentRaw = groqResult.content;
    let currentFinishReason = groqResult.finishReason;
    let attemptParseError = null;
    let attemptValidationResult = null;

    for (let attempt = 0; attempt <= MAX_VALIDATION_REPAIR_ATTEMPTS; attempt++) {
      attemptParseError = null;
      attemptValidationResult = null;

      let parsedCandidate = null;
      try {
        parsedCandidate = normalizeParsedEvaluationPayload(parseAiJsonResponse(currentRaw));
      } catch (parseErr) {
        attemptParseError = parseErr;
      }

      if (!attemptParseError) {
        const validationRes = deps.validateEvaluationOutput(parsedCandidate, {
          retrievedFiles: inspectionResult.trusted_retrieved_paths,
          lineNumbersAvailable: inspectionResult.line_numbers_available,
          allowComputedMetrics: false,
        });

        if (validationRes.valid) {
          validatedParsed = parsedCandidate;
          normalizedDimensions = validationRes.normalized_dimensions;
          break;
        }
        attemptValidationResult = validationRes;
      }

      // If repair attempts are exhausted, stop immediately (never retry indefinitely)
      if (repairAttempts >= MAX_VALIDATION_REPAIR_ATTEMPTS) {
        break;
      }

      repairAttempts += 1;
      const truncatedByLength = currentFinishReason === 'length';
      const repairPrompt = attemptParseError
        ? buildRepairInstruction(attemptParseError.code, null, { truncatedByLength })
        : buildRepairInstruction('VALIDATION_FAILED', attemptValidationResult.errors, {
            truncatedByLength,
          });

      const repairMessages = [
        ...promptResult.messages,
        { role: 'user', content: repairPrompt },
      ];

      try {
        const repairResult = await executeGroq({
          messages: repairMessages,
          tier,
          promptResult,
        });
        currentRaw = repairResult.content;
        currentFinishReason = repairResult.finishReason;
      } catch (repairGroqErr) {
        if (isPayloadOrContextError(repairGroqErr) && tierIdx < tierSequence.length - 1) {
          repairAttempts = Math.max(0, repairAttempts - 1);
          attemptParseError = null;
          attemptValidationResult = null;
          break;
        }
        throw mapGroqError(repairGroqErr, model);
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

  const finalEvaluation = {
    ...validatedParsed,
    schema_version: VERSIONS.schemaVersion,
    dimension_scores: finalDimensionScores,
    overall_score: metrics.overall_score,
    evaluation_confidence: {
      ...validatedParsed.evaluation_confidence,
      evaluated_weight_coverage: metrics.evaluated_weight_coverage,
    },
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
      repair_attempted: repairAttempts > 0,
      repair_attempts: repairAttempts,
      trusted_retrieved_paths: [...inspectionResult.trusted_retrieved_paths],
      line_numbers_available: Boolean(inspectionResult.line_numbers_available),
      budget_utilization: usedBudget.budget.utilization,
      estimated_tokens: usedBudget.budget.estimated_tokens,
    },
  };
}

module.exports = {
  MAX_VALIDATION_REPAIR_ATTEMPTS,
  isValidGithubRepoUrl,
  parseAiJsonResponse,
  normalizeEvaluatedDimensionScore,
  normalizeParsedEvaluationPayload,
  buildRepairInstruction,
  evaluateGithubRepository,
};
