/**
 * ProjectLens Evaluation Engine — Context Budgeter
 *
 * Selects, prioritizes, deduplicates, and budgets trusted repository inspection
 * artifacts into a deterministic, security-safe, token-aware AI context
 * without mutating the original inspection result.
 */

const path = require('path');
const { isValidTargetRole } = require('../config/rubricConfig');
const { LIMITS } = require('../../utils/githubHelper');
const {
  normalizeRepoPath,
  isSensitiveFilePath,
  isBinaryContent,
  scanTextForSecrets,
  redactAllSecrets,
} = require('./repoInspector');

const ESTIMATED_CHARS_PER_TOKEN = 3.5;
const MIN_VIABLE_EXCERPT_CHARS = 250;
const DEFAULT_MAX_TEST_FILES = 2;
const DUPLICATE_SIMILARITY_THRESHOLD = 0.9;

const BUDGET_TIERS = Object.freeze({
  'full-sample': Object.freeze({
    name: 'full-sample',
    maxFiles: LIMITS.MAX_FILES,
    maxFileChars: LIMITS.MAX_FILE_CHARS,
    maxTotalChars: LIMITS.MAX_TOTAL_CHARS,
    maxReadmeChars: LIMITS.MAX_README_CHARS,
    maxFolderPaths: LIMITS.MAX_FOLDER_PATHS,
    maxDependencies: LIMITS.MAX_DEPENDENCIES,
    maxTestFiles: DEFAULT_MAX_TEST_FILES,
  }),
  'compact-sample': Object.freeze({
    name: 'compact-sample',
    maxFiles: 6,
    maxFileChars: 1100,
    maxTotalChars: 4600,
    maxReadmeChars: 550,
    maxFolderPaths: 18,
    maxDependencies: 18,
    maxTestFiles: DEFAULT_MAX_TEST_FILES,
  }),
  'focused-sample': Object.freeze({
    name: 'focused-sample',
    maxFiles: 4,
    maxFileChars: 1000,
    maxTotalChars: 3500,
    maxReadmeChars: 450,
    maxFolderPaths: 14,
    maxDependencies: 14,
    maxTestFiles: 1,
  }),
  'minimal-core': Object.freeze({
    name: 'minimal-core',
    maxFiles: 3,
    maxFileChars: 900,
    maxTotalChars: 2400,
    maxReadmeChars: 350,
    maxFolderPaths: 10,
    maxDependencies: 10,
    maxTestFiles: 1,
  }),
});

const CATEGORY_DIVERSITY_TARGETS = new Set([
  'Configuration',
  'Backend',
  'API / integrations',
  'Database',
  'Frontend',
  'Testing',
]);

function createContextBudgetError(message, statusCode = 400, code = 'INVALID_BUDGET_OPTION') {
  const err = new Error(message);
  err.name = 'ContextBudgetError';
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function estimateTokensFromChars(chars) {
  if (!Number.isFinite(chars) || chars <= 0) return 0;
  return Math.ceil(chars / ESTIMATED_CHARS_PER_TOKEN);
}

function validatePositiveIntOption(value, name, { min = 1, max = Infinity } = {}) {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
    throw createContextBudgetError(
      `Budget option "${name}" must be an integer >= ${min} (received ${String(value)}).`
    );
  }
  return Math.min(value, max);
}

function resolveBudgetConfig(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw createContextBudgetError('Budget options must be a plain object when provided.');
  }

  const tierName = options.tier === undefined ? 'full-sample' : options.tier;
  if (typeof tierName !== 'string' || !BUDGET_TIERS[tierName]) {
    throw createContextBudgetError(
      `Unsupported budget tier "${String(tierName)}". Allowed tiers: ${Object.keys(BUDGET_TIERS).join(', ')}.`
    );
  }

  const baseTier = BUDGET_TIERS[tierName];

  let targetRole = null;
  const rawRole = options.targetRole !== undefined ? options.targetRole : options.target_role;
  if (rawRole !== undefined && rawRole !== null && String(rawRole).trim() !== '') {
    const trimmedRole = String(rawRole).trim();
    if (!isValidTargetRole(trimmedRole)) {
      throw createContextBudgetError(`Unsupported target role "${trimmedRole}".`);
    }
    targetRole = trimmedRole;
  }

  const maxFiles = validatePositiveIntOption(options.maxFiles, 'maxFiles', {
    min: 1,
    max: LIMITS.MAX_FILES,
  }) ?? baseTier.maxFiles;

  const maxFileChars = validatePositiveIntOption(options.maxFileChars, 'maxFileChars', {
    min: MIN_VIABLE_EXCERPT_CHARS,
    max: LIMITS.MAX_FILE_CHARS,
  }) ?? baseTier.maxFileChars;

  let maxTotalChars = validatePositiveIntOption(options.maxTotalChars, 'maxTotalChars', {
    min: MIN_VIABLE_EXCERPT_CHARS,
    max: LIMITS.MAX_TOTAL_CHARS,
  }) ?? baseTier.maxTotalChars;

  const maxTokenEstimate = validatePositiveIntOption(
    options.maxTokenEstimate,
    'maxTokenEstimate',
    { min: 100 }
  );

  if (maxTokenEstimate !== undefined) {
    const tokenCharCap = Math.floor(maxTokenEstimate * ESTIMATED_CHARS_PER_TOKEN);
    if (tokenCharCap < MIN_VIABLE_EXCERPT_CHARS) {
      throw createContextBudgetError(
        `Budget option "maxTokenEstimate" (${maxTokenEstimate}) yields fewer than ${MIN_VIABLE_EXCERPT_CHARS} estimated characters.`
      );
    }
    maxTotalChars = Math.min(maxTotalChars, tokenCharCap);
  }

  const requestedReadmeChars =
    validatePositiveIntOption(options.maxReadmeChars, 'maxReadmeChars', {
      min: 0,
      max: LIMITS.MAX_README_CHARS,
    }) ?? baseTier.maxReadmeChars;

  // Prevent README from consuming the entire total character budget
  const readmeReserveCap = Math.max(
    150,
    Math.floor(maxTotalChars * 0.35)
  );
  const maxReadmeChars = requestedReadmeChars === 0
    ? 0
    : Math.min(requestedReadmeChars, readmeReserveCap);

  const maxFolderPaths =
    validatePositiveIntOption(options.maxFolderPaths, 'maxFolderPaths', {
      min: 1,
      max: LIMITS.MAX_FOLDER_PATHS,
    }) ?? baseTier.maxFolderPaths;

  const maxDependencies =
    validatePositiveIntOption(options.maxDependencies, 'maxDependencies', {
      min: 1,
      max: LIMITS.MAX_DEPENDENCIES,
    }) ?? baseTier.maxDependencies;

  const maxTestFiles =
    validatePositiveIntOption(options.maxTestFiles, 'maxTestFiles', {
      min: 0,
      max: maxFiles,
    }) ?? baseTier.maxTestFiles;

  return {
    tierName: baseTier.name,
    targetRole,
    roleSelectionMode: targetRole ? 'role_aware' : 'balanced',
    maxFiles,
    maxFileChars: Math.min(maxFileChars, maxTotalChars),
    maxTotalChars,
    maxReadmeChars,
    maxFolderPaths,
    maxDependencies,
    maxTestFiles,
    maxTokenEstimate:
      maxTokenEstimate !== undefined
        ? maxTokenEstimate
        : estimateTokensFromChars(maxTotalChars + maxReadmeChars),
  };
}

function createBoundedExcerpt(content, maxChars) {
  if (typeof content !== 'string') return { text: '', truncated: false };
  if (content.length <= maxChars) {
    return { text: content, truncated: false };
  }

  const omittedEstimate = Math.max(1, content.length - maxChars);
  const marker = `\n\n/* ... [truncated ~${omittedEstimate} chars by contextBudgeter to fit budget] ... */\n\n`;
  const available = maxChars - marker.length;

  if (available < 120) {
    return {
      text: content.slice(0, maxChars),
      truncated: true,
    };
  }

  const headChars = Math.floor(available * 0.7);
  const tailChars = available - headChars;
  const head = content.slice(0, headChars);
  const tail = tailChars > 60 ? content.slice(content.length - tailChars) : '';

  return {
    text: tail ? `${head}${marker}${tail}` : content.slice(0, maxChars),
    truncated: true,
  };
}

function tokenizeNormalizedContent(content) {
  const cleaned = content
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/#.*$/gm, ' ')
    .replace(/["'`][^"'`\r\n]*["'`]/g, ' STR ')
    .replace(/\b\d+(?:\.\d+)?\b/g, ' NUM ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  return {
    cleaned,
    tokenSet: new Set(tokens),
  };
}

function computeContentSimilarity(sigA, sigB) {
  if (!sigA || !sigB) return 0;
  if (sigA.cleaned === sigB.cleaned && sigA.cleaned.length > 0) return 1;
  if (sigA.tokenSet.size === 0 || sigB.tokenSet.size === 0) return 0;

  // Avoid flagging very short stub files with generic tokens as duplicates unless identical
  if (sigA.tokenSet.size < 8 || sigB.tokenSet.size < 8) return 0;

  let intersection = 0;
  for (const tok of sigA.tokenSet) {
    if (sigB.tokenSet.has(tok)) intersection += 1;
  }
  const union = sigA.tokenSet.size + sigB.tokenSet.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function scoreFileForRole(filePath, category, content, targetRole) {
  const lower = filePath.toLowerCase();
  const filename = path.posix.basename(lower);
  const contentLower = content.toLowerCase();
  const reasons = [];
  let score = 10;

  // Base structural relevance
  if (
    /^(package\.json|requirements\.txt|pyproject\.toml|go\.mod|cargo\.toml|pom\.xml|build\.gradle)$/.test(
      filename
    )
  ) {
    score += 38;
    reasons.push('dependency manifest');
  }

  if (/^(src\/|backend\/|server\/|frontend\/src\/)?(index|server|app|main)\.[jt]sx?$/.test(lower) ||
      /^(src\/)?app\/(layout|page)\.[jt]sx?$/.test(lower) ||
      /^(main|app|manage|wsgi|asgi)\.(py|go|rs|java)$/.test(filename)) {
    score += 35;
    reasons.push('application entry point');
  }

  if (/(auth|login|register|jwt|session|oauth|rbac|permission)/.test(lower)) {
    score += 24;
    reasons.push('authentication/authorization logic');
  }

  if (/(^|\/)(routes?|controllers?|services?|handlers?|endpoints?|api)\//.test(lower)) {
    score += 24;
    reasons.push('API route/controller/service logic');
  }

  if (/(^|\/)(models?|schemas?|entities|prisma|db|database)\//.test(lower)) {
    score += 20;
    reasons.push('database model/schema');
  }

  if (/(^|\/)(components?|pages?|views?|hooks?|context|store)\//.test(lower)) {
    score += 18;
    reasons.push('UI component/state module');
  }

  if (/(^|\/)(examples?|demos?|samples?|mocks?)\//.test(lower)) {
    score -= 22;
    reasons.push('example/demo path deprioritized');
  }

  // Role-specific calibration
  if (targetRole === 'Frontend Developer') {
    if (category === 'Frontend') {
      score += 28;
      reasons.push('high Frontend Developer relevance');
    } else if (category === 'API / integrations') {
      score += 12;
      reasons.push('API integration relevance');
    } else if (category === 'Testing') {
      score += 10;
    } else if (category === 'Configuration') {
      score += 8;
    } else if (category === 'Database') {
      score -= 6;
    }
  } else if (targetRole === 'Backend Developer') {
    if (category === 'Backend') {
      score += 28;
      reasons.push('high Backend Developer relevance');
    } else if (category === 'API / integrations') {
      score += 24;
      reasons.push('backend API relevance');
    } else if (category === 'Database') {
      score += 22;
      reasons.push('database design relevance');
    } else if (category === 'Testing' || category === 'Infrastructure / deployment') {
      score += 10;
    } else if (category === 'Frontend') {
      score -= 10;
    }
  } else if (targetRole === 'Full Stack Developer') {
    if (category === 'Backend' || category === 'Frontend' || category === 'API / integrations') {
      score += 20;
      reasons.push('core Full Stack layer');
    } else if (category === 'Database') {
      score += 16;
    } else if (category === 'Testing') {
      score += 10;
    }
  } else if (targetRole === 'Software Engineer') {
    if (category === 'Backend' || category === 'API / integrations' || category === 'Other') {
      score += 18;
      reasons.push('core engineering logic');
    } else if (category === 'Testing') {
      score += 16;
      reasons.push('test verification evidence');
    } else if (category === 'Frontend' || category === 'Database') {
      score += 10;
    }
  } else if (targetRole === 'AI/ML Developer') {
    const hasAiSignal =
      /(ai|ml|llm|model|prompt|groq|openai|anthropic|langchain|torch|tensorflow|transformers|embedding|rag|vector|inference)/.test(
        `${lower} ${contentLower.slice(0, 1200)}`
      );
    if (hasAiSignal) {
      score += 32;
      reasons.push('AI/ML model or pipeline implementation');
    }
    if (category === 'Backend' || category === 'API / integrations') {
      score += 12;
    } else if (category === 'Testing') {
      score += 10;
    } else if (category === 'Frontend') {
      score -= 6;
    }
  } else if (targetRole === 'Data Science Developer') {
    const hasDataSignal =
      /(data|clean|preprocess|feature|eda|stats|statistic|visual|plot|chart|pandas|numpy|sklearn|scipy|matplotlib|seaborn|notebook|\.py$|\.sql$)/.test(
        `${lower} ${contentLower.slice(0, 1200)}`
      );
    if (hasDataSignal) {
      score += 32;
      reasons.push('data analysis/pipeline implementation');
    }
    if (category === 'Database') {
      score += 14;
    } else if (category === 'Documentation') {
      score += 8;
    } else if (category === 'Frontend') {
      score -= 6;
    }
  } else {
    // Balanced mode (no target role provided)
    if (['Backend', 'Frontend', 'API / integrations'].includes(category)) {
      score += 15;
    } else if (['Database', 'Testing', 'Configuration'].includes(category)) {
      score += 12;
    } else {
      score += 6;
    }
    reasons.push('balanced architectural coverage');
  }

  return {
    score,
    reasonSummary: reasons.length > 0 ? reasons.join('; ') : 'general repository source evidence',
  };
}

function compareCandidates(a, b) {
  if (b.priority_score !== a.priority_score) {
    return b.priority_score - a.priority_score;
  }
  const depthDiff = a.path.split('/').length - b.path.split('/').length;
  if (depthDiff !== 0) return depthDiff;
  return a.path.localeCompare(b.path);
}

/**
 * Selects and budgets inspection content into a deterministic, security-safe,
 * token-aware AI evaluation context without mutating inspectionResult.
 */
function buildContextBudget(inspectionResult, options = {}) {
  if (!inspectionResult || typeof inspectionResult !== 'object' || Array.isArray(inspectionResult)) {
    throw createContextBudgetError('inspectionResult must be a structured inspection object.');
  }

  const budget = resolveBudgetConfig(options);

  const trustedList = Array.isArray(inspectionResult.trusted_retrieved_paths)
    ? inspectionResult.trusted_retrieved_paths.map(normalizeRepoPath).filter(Boolean)
    : [];
  const trustedSet = new Set(trustedList);

  const excludedMap = new Map();
  if (Array.isArray(inspectionResult.files_excluded)) {
    for (const ex of inspectionResult.files_excluded) {
      if (ex && typeof ex.path === 'string') {
        excludedMap.set(normalizeRepoPath(ex.path), ex);
      }
    }
  }

  const securityFindingPaths = new Set();
  if (Array.isArray(inspectionResult.security_findings)) {
    for (const f of inspectionResult.security_findings) {
      if (f && typeof f.file_path === 'string') {
        securityFindingPaths.add(normalizeRepoPath(f.file_path));
      }
    }
  }

  const inspectedMetaMap = new Map();
  if (Array.isArray(inspectionResult.files_inspected)) {
    for (const meta of inspectionResult.files_inspected) {
      if (meta && typeof meta.path === 'string') {
        inspectedMetaMap.set(normalizeRepoPath(meta.path), meta);
      }
    }
  }

  const payload = inspectionResult.content_payload && typeof inspectionResult.content_payload === 'object'
    ? inspectionResult.content_payload
    : {};

  // 1. Handle README safely within bounded README budget
  const rawReadme = typeof payload.readme === 'string' ? payload.readme : null;
  const originalReadmeChars = rawReadme ? rawReadme.length : 0;
  let readmeOutput = {
    included: false,
    path: null,
    content: null,
    original_chars: originalReadmeChars,
    selected_chars: 0,
    truncated: false,
    omission_reason: rawReadme === null ? 'README unavailable or excluded during repository inspection.' : null,
  };

  const readmeMeta = Array.from(inspectedMetaMap.values()).find((m) =>
    /^readme(\.[a-z0-9]+)?$/i.test(path.posix.basename(normalizeRepoPath(m.path)))
  );
  const readmePath = readmeMeta ? normalizeRepoPath(readmeMeta.path) : 'README.md';

  if (rawReadme && rawReadme.trim()) {
    if (
      excludedMap.has(readmePath) ||
      securityFindingPaths.has(readmePath) ||
      scanTextForSecrets(rawReadme).hasSecret
    ) {
      readmeOutput.omission_reason = 'README excluded for security due to detected sensitive content.';
    } else if (!trustedSet.has(readmePath)) {
      readmeOutput.omission_reason = 'README path is not present in trusted_retrieved_paths.';
    } else if (budget.maxReadmeChars <= 0) {
      readmeOutput.omission_reason = 'README omitted because maxReadmeChars is 0.';
    } else {
      const excerpt = createBoundedExcerpt(rawReadme, budget.maxReadmeChars);
      readmeOutput = {
        included: true,
        path: readmePath,
        content: excerpt.text,
        original_chars: originalReadmeChars,
        selected_chars: excerpt.text.length,
        truncated: excerpt.truncated,
        omission_reason: null,
      };
    }
  }

  // 2. Screen, validate, deduplicate-prep, and score source files
  const rawSourceFiles = Array.isArray(payload.source_files) ? payload.source_files : [];
  const omittedFiles = [];
  const omittedSet = new Set();
  const candidates = [];
  let originalSourceChars = 0;

  function recordOmission(filePath, category, originalChars, reasonCode, reason) {
    const norm = normalizeRepoPath(filePath);
    if (!norm || omittedSet.has(norm)) return;
    omittedSet.add(norm);
    omittedFiles.push({
      path: norm,
      category: category || 'Other',
      original_chars: originalChars || 0,
      reason_code: reasonCode,
      reason,
    });
  }

  // Include security/inspection-excluded files in omitted visibility cleanly (without secret contents)
  for (const [exPath, exRecord] of excludedMap.entries()) {
    if (exRecord.exclusion_type === 'sensitive_file' || exRecord.exclusion_type === 'secret_detected') {
      recordOmission(
        exPath,
        'Configuration',
        0,
        'excluded_for_security',
        exRecord.reason || 'Excluded by security policy during repository inspection.'
      );
    }
  }

  for (const file of rawSourceFiles) {
    if (!file || typeof file !== 'object') continue;
    const normPath = normalizeRepoPath(file.path);
    if (!normPath) continue;

    const meta = inspectedMetaMap.get(normPath);
    const category = (meta && meta.category) || file.category || 'Other';
    const content = typeof file.content === 'string' ? file.content : '';
    originalSourceChars += content.length;

    if (
      excludedMap.has(normPath) ||
      securityFindingPaths.has(normPath) ||
      isSensitiveFilePath(normPath)
    ) {
      recordOmission(
        normPath,
        category,
        content.length,
        'excluded_for_security',
        'File rejected due to security exclusion or security finding.'
      );
      continue;
    }

    if (!trustedSet.has(normPath)) {
      recordOmission(
        normPath,
        category,
        content.length,
        'untrusted_path',
        'File path is not listed in trusted_retrieved_paths.'
      );
      continue;
    }

    if (!content.trim()) {
      recordOmission(
        normPath,
        category,
        content.length,
        'empty_content',
        'File content is empty.'
      );
      continue;
    }

    if (isBinaryContent(content) || scanTextForSecrets(content).hasSecret) {
      recordOmission(
        normPath,
        category,
        content.length,
        'excluded_for_security',
        'Binary or suspected secret content detected during budget screening; excluded from AI context.'
      );
      continue;
    }

    const scored = scoreFileForRole(normPath, category, content, budget.targetRole);
    const existingIdx = candidates.findIndex((c) => c.path === normPath);
    if (existingIdx !== -1) {
      candidates.splice(existingIdx, 1);
    }
    candidates.push({
      path: normPath,
      category,
      ext: path.posix.extname(normPath).toLowerCase(),
      content,
      original_chars: content.length,
      priority_score: scored.score,
      reasonSummary: scored.reasonSummary,
      signature: tokenizeNormalizedContent(content),
      alreadyTruncatedInInspection: Boolean(meta && meta.truncated),
    });
  }

  // Ensure no candidate path matches anything omitted for security
  const safeCandidates = candidates.filter((c) => !omittedSet.has(c.path));
  safeCandidates.sort(compareCandidates);

  // 3. Deduplicate & order with category diversity first, then score
  const uniqueCandidates = [];
  const acceptedSignatures = [];

  for (const cand of safeCandidates) {
    let dupTarget = null;
    for (const accepted of acceptedSignatures) {
      if (accepted.category === cand.category && accepted.ext === cand.ext) {
        const sim = computeContentSimilarity(cand.signature, accepted.signature);
        if (sim >= DUPLICATE_SIMILARITY_THRESHOLD) {
          dupTarget = accepted.path;
          break;
        }
      }
    }

    if (dupTarget) {
      recordOmission(
        cand.path,
        cand.category,
        cand.original_chars,
        'duplicate_evidence',
        `Provides essentially duplicate evidence to higher-priority file "${dupTarget}".`
      );
      continue;
    }

    acceptedSignatures.push(cand);
    uniqueCandidates.push(cand);
  }

  // First pick up to 1 top representative from each key architectural category (within test limits),
  // then fill remaining budget in deterministic priority order.
  const diversityPicks = [];
  const remainingPicks = [];
  const seenDiversityCategories = new Set();

  for (const cand of uniqueCandidates) {
    if (
      CATEGORY_DIVERSITY_TARGETS.has(cand.category) &&
      !seenDiversityCategories.has(cand.category) &&
      !(cand.category === 'Testing' && budget.maxTestFiles === 0)
    ) {
      seenDiversityCategories.add(cand.category);
      diversityPicks.push(cand);
    } else {
      remainingPicks.push(cand);
    }
  }

  const orderedCandidates = [...diversityPicks, ...remainingPicks];

  // 4. Allocate character & file count budget
  const selectedFiles = [];
  const fileSelectionReasons = {};
  const truncatedFiles = [];
  let selectedSourceChars = 0;
  let testFilesSelected = 0;

  // Reserve effective remaining total budget after README (though source budget stays bounded)
  const effectiveSourceBudget = Math.max(
    0,
    budget.maxTotalChars - (readmeOutput.included ? readmeOutput.selected_chars : 0)
  );

  for (const cand of orderedCandidates) {
    if (selectedFiles.length >= budget.maxFiles) {
      recordOmission(
        cand.path,
        cand.category,
        cand.original_chars,
        'lower_relevance',
        `Omitted after selecting top ${budget.maxFiles} files within file-count limit.`
      );
      continue;
    }

    if (cand.category === 'Testing' && testFilesSelected >= budget.maxTestFiles) {
      recordOmission(
        cand.path,
        cand.category,
        cand.original_chars,
        'lower_relevance',
        `Omitted after reaching maximum test-file quota (${budget.maxTestFiles}) to preserve application code budget.`
      );
      continue;
    }

    const remainingChars = effectiveSourceBudget - selectedSourceChars;
    if (remainingChars < MIN_VIABLE_EXCERPT_CHARS) {
      recordOmission(
        cand.path,
        cand.category,
        cand.original_chars,
        'budget_exceeded',
        `Remaining character budget (${remainingChars} chars) is below minimum viable excerpt threshold (${MIN_VIABLE_EXCERPT_CHARS} chars).`
      );
      continue;
    }

    const perFileCap = Math.min(budget.maxFileChars, remainingChars);
    const excerpt = createBoundedExcerpt(cand.content, perFileCap);
    if (!excerpt.text.trim()) {
      recordOmission(cand.path, cand.category, cand.original_chars, 'empty_content', 'Excerpt produced empty content.');
      continue;
    }

    const isTruncated = excerpt.truncated || cand.alreadyTruncatedInInspection;
    if (isTruncated) {
      truncatedFiles.push(cand.path);
    }

    const selectionReason = isTruncated
      ? `Selected for ${cand.reasonSummary} (category: ${cand.category}); bounded excerpt applied (${excerpt.text.length}/${cand.original_chars} chars).`
      : `Selected for ${cand.reasonSummary} (category: ${cand.category}).`;

    selectedFiles.push({
      path: cand.path,
      category: cand.category,
      content: excerpt.text,
      original_chars: cand.original_chars,
      selected_chars: excerpt.text.length,
      truncated: isTruncated,
      priority_score: cand.priority_score,
      selection_reason: selectionReason,
    });

    fileSelectionReasons[cand.path] = selectionReason;
    selectedSourceChars += excerpt.text.length;
    if (cand.category === 'Testing') {
      testFilesSelected += 1;
    }
  }

  // Sort selectedFiles deterministically for readable AI presentation while preserving priority info
  const categoriesRepresented = Array.from(new Set(selectedFiles.map((f) => f.category))).sort();

  const originalTotalChars = originalReadmeChars + originalSourceChars;
  const selectedTotalChars = (readmeOutput.included ? readmeOutput.selected_chars : 0) + selectedSourceChars;

  const baseLimitations = Array.isArray(inspectionResult.inspection_limitations)
    ? inspectionResult.inspection_limitations.map((l) => redactAllSecrets(String(l)))
    : [];
  const mergedLimitations = [...baseLimitations];

  if (readmeOutput.truncated) {
    mergedLimitations.push(
      `README content was excerpted from ${readmeOutput.original_chars} to ${readmeOutput.selected_chars} characters to fit context budget.`
    );
  }
  if (truncatedFiles.length > 0) {
    mergedLimitations.push(
      `Source files were excerpted to fit character budget: ${truncatedFiles.join(', ')}.`
    );
  }
  if (omittedFiles.some((f) => f.reason_code === 'budget_exceeded' || f.reason_code === 'lower_relevance')) {
    mergedLimitations.push(
      'Some inspected files were omitted to stay within context budget and file-count limits.'
    );
  }

  const uniqueLimitations = Array.from(new Set(mergedLimitations));

  const repoMeta = inspectionResult.repository && typeof inspectionResult.repository === 'object'
    ? inspectionResult.repository
    : {};
  const inspMeta = inspectionResult.inspection && typeof inspectionResult.inspection === 'object'
    ? inspectionResult.inspection
    : {};

  // Build safe dependencies and folder structure samples within tier limits
  const safeDeps = {};
  if (repoMeta.dependencies && typeof repoMeta.dependencies === 'object') {
    for (const [k, v] of Object.entries(repoMeta.dependencies).slice(0, budget.maxDependencies)) {
      safeDeps[k] = v;
    }
  }

  const safeFolderSample = Array.isArray(repoMeta.folder_structure_sample)
    ? repoMeta.folder_structure_sample
        .map(normalizeRepoPath)
        .filter((p) => p && !isSensitiveFilePath(p))
        .slice(0, budget.maxFolderPaths)
    : [];

  const estimatedTokens = {
    is_estimate: true,
    estimation_method: 'heuristic_chars_per_token_3.5',
    note: 'Token counts are conservative character-based estimates (~3.5 chars/token), not exact tokenizer output.',
    original_estimated_tokens: estimateTokensFromChars(originalTotalChars),
    selected_estimated_tokens: estimateTokensFromChars(selectedTotalChars),
    max_estimated_tokens: budget.maxTokenEstimate,
  };

  const totalBudgetDenominator = budget.maxTotalChars;
  const totalRatio = totalBudgetDenominator > 0
    ? Math.round(((selectedTotalChars / totalBudgetDenominator) + Number.EPSILON) * 1000) / 1000
    : 0;

  return {
    readme: readmeOutput,
    selected_files: selectedFiles,
    file_selection_reasons: fileSelectionReasons,
    omitted_files: omittedFiles,
    character_counts: {
      original_readme_chars: originalReadmeChars,
      selected_readme_chars: readmeOutput.selected_chars,
      original_source_chars: originalSourceChars,
      selected_source_chars: selectedSourceChars,
      original_total_chars: originalTotalChars,
      selected_total_chars: selectedTotalChars,
    },
    budget: {
      tier_name: budget.tierName,
      limits: {
        max_files: budget.maxFiles,
        max_file_chars: budget.maxFileChars,
        max_total_chars: budget.maxTotalChars,
        max_readme_chars: budget.maxReadmeChars,
        max_folder_paths: budget.maxFolderPaths,
        max_dependencies: budget.maxDependencies,
        max_test_files: budget.maxTestFiles,
        max_token_estimate: budget.maxTokenEstimate,
      },
      utilization: {
        files_ratio:
          budget.maxFiles > 0
            ? Math.round(((selectedFiles.length / budget.maxFiles) + Number.EPSILON) * 1000) / 1000
            : 0,
        source_chars_ratio:
          effectiveSourceBudget > 0
            ? Math.round(((selectedSourceChars / effectiveSourceBudget) + Number.EPSILON) * 1000) / 1000
            : 0,
        readme_chars_ratio:
          budget.maxReadmeChars > 0
            ? Math.round(((readmeOutput.selected_chars / budget.maxReadmeChars) + Number.EPSILON) * 1000) / 1000
            : 0,
        total_chars_ratio: totalRatio,
        total_chars_percent: Math.round((totalRatio * 100 + Number.EPSILON) * 10) / 10,
      },
      estimated_tokens: estimatedTokens,
      truncation_recorded: readmeOutput.truncated || truncatedFiles.length > 0,
      truncated_files: truncatedFiles,
    },
    coverage_and_limitations: {
      target_role: budget.targetRole,
      role_selection_mode: budget.roleSelectionMode,
      total_files_discovered:
        inspMeta.total_files_discovered !== undefined ? inspMeta.total_files_discovered : null,
      trusted_retrieved_count: trustedSet.size,
      selected_file_count: selectedFiles.length,
      omitted_file_count: omittedFiles.length,
      categories_represented: categoriesRepresented,
      inspection_limitations: uniqueLimitations,
    },
    // Structured compact AI context (excludes secret findings and untrusted/excluded paths)
    ai_context: {
      repository: {
        owner: repoMeta.owner ?? null,
        name: repoMeta.name ?? null,
        full_name: repoMeta.full_name ?? null,
        description: repoMeta.description ?? null,
        repository_url: repoMeta.repository_url ?? null,
        default_branch: repoMeta.default_branch ?? null,
        commit_sha: repoMeta.commit_sha ?? null,
        primary_language: repoMeta.primary_language ?? null,
        detected_languages: Array.isArray(repoMeta.detected_languages)
          ? [...repoMeta.detected_languages]
          : [],
        has_readme: Boolean(repoMeta.has_readme),
        dependencies: safeDeps,
        folder_structure_sample: safeFolderSample,
      },
      role_context: {
        target_role: budget.targetRole,
        role_selection_mode: budget.roleSelectionMode,
      },
      readme_excerpt: readmeOutput.included ? readmeOutput.content : null,
      source_files: selectedFiles.map((f) => ({
        path: f.path,
        category: f.category,
        content: f.content,
        truncated: f.truncated,
      })),
      budget_summary: {
        tier_name: budget.tierName,
        selected_files_count: selectedFiles.length,
        selected_source_chars: selectedSourceChars,
        selected_readme_chars: readmeOutput.selected_chars,
        estimated_tokens: estimatedTokens.selected_estimated_tokens,
        is_token_estimate: true,
      },
      inspection_summary: {
        inspection_status: inspMeta.inspection_status ?? 'partial',
        total_files_discovered:
          inspMeta.total_files_discovered !== undefined ? inspMeta.total_files_discovered : null,
        inspected_file_count: inspMeta.inspected_file_count ?? trustedSet.size,
        omitted_file_count: omittedFiles.length,
        line_numbers_available: Boolean(inspectionResult.line_numbers_available),
      },
      limitations: uniqueLimitations,
    },
  };
}

module.exports = {
  BUDGET_TIERS,
  ESTIMATED_CHARS_PER_TOKEN,
  MIN_VIABLE_EXCERPT_CHARS,
  estimateTokensFromChars,
  createBoundedExcerpt,
  buildContextBudget,
};
