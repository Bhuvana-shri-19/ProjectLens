/**
 * ProjectLens Evaluation Engine — Evaluation Output Validator (v1)
 *
 * Strictly validates structured AI evaluation outputs against the canonical
 * schema and rules defined in rubricConfig.js, scoreCalculator.js, and
 * evaluation-output-schema.md.
 *
 * - Reuses canonical enums, roles, experience levels, and dimension rules from
 *   rubricConfig.js and scoreCalculator.js without duplicating definitions.
 * - Does not call Groq or calculate scores.
 * - Rejects AI-supplied overall_score and evaluated_weight_coverage.
 * - Validates evidence structure, meaningful observations, retrieved paths,
 *   and line-number availability without exposing secret-like values.
 */

const {
  VERSIONS,
  DIMENSIONS,
  ROLE_SELECTION_SOURCES,
  EXPERIENCE_SELECTION_SOURCES,
  CONFIDENCE_LEVELS,
  EVIDENCE_TYPES,
  INSPECTION_STATUSES,
  TECHNICAL_MATURITY_LEVELS,
  ROLE_READINESS_LEVELS,
  FINDING_CATEGORIES,
  FINDING_SEVERITIES,
  FINDING_TYPES,
  FINDING_VERIFICATION_STATUSES,
  IMPROVEMENT_PRIORITIES,
  EFFORT_LEVELS,
  DIFFICULTY_LEVELS,
  RESUME_STATUSES,
  EVIDENCE_QUALITY_LEVELS,
  getDimensionsMap,
  isValidTargetRole,
  isValidExperienceLevel,
} = require('../config/rubricConfig');

const { validateDimensionScores } = require('../scoring/scoreCalculator');

const TOP_LEVEL_KEYS = Object.freeze([
  'schema_version',
  'evaluation_status',
  'project',
  'evaluation_context',
  'repository_inspection',
  'project_assessment',
  'dimension_scores',
  'overall_score',
  'strengths',
  'weaknesses',
  'technical_findings',
  'improvement_plan',
  'learning_recommendations',
  'interview_preparation',
  'resume_readiness',
  'evaluation_confidence',
  'limitations',
]);

const AI_EXTENDED_KEYS = Object.freeze(['project_understanding']);

const BACKEND_INSPECTION_METADATA_KEYS = Object.freeze([
  'inspection_metrics',
  'architecture_profile',
  'inspection_completeness',
  'confidence_assessment',
  'inspection_limitations',
]);

const PROJECT_UNDERSTANDING_KEYS = Object.freeze([
  'project_name',
  'project_purpose',
  'problem_solved',
  'intended_users',
  'project_type',
  'architecture_summary',
  'key_features',
  'technologies',
  'component_interactions',
  'implementation_evidence',
  'unverified_claims',
]);

const KEY_FEATURE_STATUSES = Object.freeze([
  'implemented',
  'readme_only',
  'planned',
  'unverified',
]);

const CONFIDENCE_RANK = Object.freeze({
  low: 1,
  medium: 2,
  high: 3,
});

const EVALUATION_STATUSES = Object.freeze([...INSPECTION_STATUSES]);

const RESUME_VERIFICATION_STATUSES = Object.freeze([
  'verified',
  ...FINDING_VERIFICATION_STATUSES,
]);

const MEANINGLESS_OBSERVATIONS = new Set([
  'na',
  'n/a',
  'none',
  'nil',
  'null',
  'undefined',
  'todo',
  'tbd',
  'placeholder',
  'unknown',
  'good',
  'bad',
  'ok',
  'okay',
  'looks good',
  'no observation',
  'not applicable',
  '...',
  '-',
]);

const MIN_OBSERVATION_LENGTH = 10;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const SECRET_PATTERNS = [
  /\bgsk_[A-Za-z0-9_-]{12,}\b/,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/,
  /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{16,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b/,
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^:\s"'`]+:[^@\s"'`]+@/i,
  /\bBearer\s+[A-Za-z0-9\-_.]{20,}\b/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\b(?:GROQ_API_KEY|OPENAI_API_KEY|GITHUB_TOKEN|JWT_SECRET|MONGODB_URI|MONGO_URI|DATABASE_URL|AWS_SECRET_ACCESS_KEY|AUTH_SECRET|PRIVATE_KEY|SECRET_KEY)\s*[:=]\s*["']?[A-Za-z0-9_+/=-]{6,}/i,
];

const SENSITIVE_FILE_BASENAMES = new Set([
  '.env',
  '.env.local',
  '.env.development',
  '.env.production',
  '.env.test',
  '.env.staging',
  'id_rsa',
  'id_ed25519',
  'credentials.json',
  'serviceaccountkey.json',
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizePath(filePath) {
  return String(filePath).trim().replace(/\\/g, '/').replace(/^\.\//, '');
}

function containsSecretLikeValue(text) {
  if (typeof text !== 'string' || !text) return false;
  return SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

function redactSecrets(text) {
  if (typeof text !== 'string') return String(text);
  let sanitized = text;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(new RegExp(pattern.source, pattern.flags.includes('i') ? 'gi' : 'g'), '[REDACTED_SECRET]');
  }
  return sanitized;
}

function formatSafeValue(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') {
    if (containsSecretLikeValue(value)) {
      return '[REDACTED_SECRET]';
    }
    const trimmed = value.trim();
    if (trimmed.length > 60) {
      return `"${trimmed.slice(0, 57)}..."`;
    }
    return `"${trimmed}"`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }
  return typeof value;
}

function isSensitiveFilePath(filePath) {
  const normalized = normalizePath(filePath).toLowerCase();
  const base = normalized.split('/').pop() || '';
  if (base.endsWith('.env.example') || base.endsWith('.env.sample') || base.endsWith('.env.template')) {
    return false;
  }
  if (SENSITIVE_FILE_BASENAMES.has(base) || base.startsWith('.env.')) {
    return true;
  }
  if (base.endsWith('.pem') || base.endsWith('.p12') || base.endsWith('.pfx') || base.endsWith('.key')) {
    return true;
  }
  return false;
}

function addError(errors, path, code, message) {
  errors.push({
    path,
    code,
    message: redactSecrets(message),
  });
}

function checkUnsafeKeysAndSecrets(value, path, errors, seen = new Set()) {
  if (value === null || value === undefined) return;

  if (typeof value === 'string') {
    if (containsSecretLikeValue(value)) {
      addError(
        errors,
        path,
        'SECRET_CONTENT_DETECTED',
        'Field contains secret-like or credential-like content, which is not permitted in evaluation outputs.'
      );
    }
    return;
  }

  if (typeof value !== 'object') return;
  if (seen.has(value)) {
    addError(errors, path, 'CIRCULAR_REFERENCE', 'Evaluation object contains a circular reference.');
    return;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      checkUnsafeKeysAndSecrets(value[i], `${path}[${i}]`, errors, seen);
    }
    seen.delete(value);
    return;
  }

  // Check own keys including prototype-pollution keys
  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      addError(
        errors,
        path ? `${path}.${key}` : key,
        'UNSAFE_OBJECT_KEY',
        `Unsafe property key "${key}" is not allowed.`
      );
      continue;
    }
    checkUnsafeKeysAndSecrets(value[key], path ? `${path}.${key}` : key, errors, seen);
  }
  seen.delete(value);
}

function validateNonEmptyString(value, path, errors, label = 'Value') {
  if (typeof value !== 'string' || !value.trim()) {
    addError(
      errors,
      path,
      'INVALID_NON_EMPTY_STRING',
      `${label} must be a non-empty string (received ${formatSafeValue(value)}).`
    );
    return false;
  }
  return true;
}

function validateEnum(value, allowedValues, path, errors, label = 'Value') {
  if (typeof value !== 'string' || !allowedValues.includes(value)) {
    addError(
      errors,
      path,
      'INVALID_ENUM_VALUE',
      `${label} has invalid value ${formatSafeValue(value)}. Allowed: ${allowedValues.join(', ')}.`
    );
    return false;
  }
  return true;
}

function validateStringArray(value, path, errors, { requiredNonEmpty = false, itemLabel = 'Item' } = {}) {
  if (!Array.isArray(value)) {
    addError(errors, path, 'INVALID_ARRAY', `${path} must be an array (received ${formatSafeValue(value)}).`);
    return false;
  }
  if (requiredNonEmpty && value.length === 0) {
    addError(errors, path, 'EMPTY_ARRAY_NOT_ALLOWED', `${path} must contain at least one entry.`);
    return false;
  }
  let ok = true;
  for (let i = 0; i < value.length; i++) {
    if (!validateNonEmptyString(value[i], `${path}[${i}]`, errors, itemLabel)) {
      ok = false;
    }
  }
  return ok;
}

function validateFilePath(
  filePath,
  path,
  errors,
  {
    retrievedFilesSet = null,
    inspectedFilesSet = null,
    aiSuppliedFilesSet = null,
    allowSensitive = false,
    requireInInspectedSet = false,
  } = {}
) {
  if (!validateNonEmptyString(filePath, path, errors, 'File path')) {
    return false;
  }

  const trimmed = filePath.trim();
  if (
    trimmed.includes('\0') ||
    trimmed.includes('\n') ||
    trimmed.includes('\r') ||
    trimmed.startsWith('/') ||
    /^[A-Za-z]:[\\/]/.test(trimmed) ||
    trimmed.split(/[\\/]/).includes('..')
  ) {
    addError(
      errors,
      path,
      'INVALID_FILE_PATH',
      `File path ${formatSafeValue(trimmed)} must be a safe repository-relative path.`
    );
    return false;
  }

  if (trimmed.toLowerCase() === 'path/to/file') {
    addError(
      errors,
      path,
      'PLACEHOLDER_FILE_PATH',
      'File path appears to be an unreplaced placeholder.'
    );
    return false;
  }

  if (!allowSensitive && isSensitiveFilePath(trimmed)) {
    addError(
      errors,
      path,
      'SENSITIVE_FILE_PATH_NOT_ALLOWED',
      `Sensitive file path ${formatSafeValue(trimmed)} cannot be cited as inspected or verified evidence.`
    );
    return false;
  }

  const normalized = normalizePath(trimmed);

  if (retrievedFilesSet) {
    if (!retrievedFilesSet.has(normalized)) {
      addError(
        errors,
        path,
        'UNRETRIEVED_FILE_PATH',
        `File path ${formatSafeValue(normalized)} does not match any file retrieved during repository inspection.`
      );
      return false;
    }
  } else if (requireInInspectedSet && inspectedFilesSet && inspectedFilesSet.size > 0) {
    if (!inspectedFilesSet.has(normalized)) {
      addError(
        errors,
        path,
        'UNINSPECTED_FILE_PATH',
        `File path ${formatSafeValue(normalized)} is not listed in repository_inspection.files_inspected.`
      );
      return false;
    }
  }

  if (aiSuppliedFilesSet && !aiSuppliedFilesSet.has(normalized)) {
    addError(
      errors,
      path,
      'OMITTED_FILE_PATH_NOT_INSPECTED',
      `File path ${formatSafeValue(normalized)} was omitted from the AI inspection context and cannot be cited as inspected evidence.`
    );
    return false;
  }

  return true;
}

function validateEvidenceItem(
  item,
  path,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null, lineNumbersAvailable = true } = {}
) {
  if (!isPlainObject(item)) {
    addError(errors, path, 'INVALID_EVIDENCE_OBJECT', 'Evidence item must be an object.');
    return;
  }

  validateFilePath(item.file_path, `${path}.file_path`, errors, {
    retrievedFilesSet,
    inspectedFilesSet,
    aiSuppliedFilesSet,
    requireInInspectedSet: true,
  });

  // Validate line_start and line_end
  const hasStart = item.line_start !== null && item.line_start !== undefined;
  const hasEnd = item.line_end !== null && item.line_end !== undefined;

  if (!('line_start' in item)) {
    addError(errors, `${path}.line_start`, 'MISSING_REQUIRED_FIELD', 'Evidence item must include line_start (integer or null).');
  } else if (item.line_start !== null) {
    if (!lineNumbersAvailable) {
      addError(
        errors,
        `${path}.line_start`,
        'FABRICATED_LINE_NUMBER',
        'line_start must be null when source line numbers are unavailable.'
      );
    } else if (!Number.isInteger(item.line_start) || item.line_start < 1) {
      addError(
        errors,
        `${path}.line_start`,
        'INVALID_LINE_NUMBER',
        `line_start must be a positive integer or null (received ${formatSafeValue(item.line_start)}).`
      );
    }
  }

  if (!('line_end' in item)) {
    addError(errors, `${path}.line_end`, 'MISSING_REQUIRED_FIELD', 'Evidence item must include line_end (integer or null).');
  } else if (item.line_end !== null) {
    if (!lineNumbersAvailable) {
      addError(
        errors,
        `${path}.line_end`,
        'FABRICATED_LINE_NUMBER',
        'line_end must be null when source line numbers are unavailable.'
      );
    } else if (!Number.isInteger(item.line_end) || item.line_end < 1) {
      addError(
        errors,
        `${path}.line_end`,
        'INVALID_LINE_NUMBER',
        `line_end must be a positive integer or null (received ${formatSafeValue(item.line_end)}).`
      );
    }
  }

  if (!hasStart && hasEnd && item.line_end !== null) {
    addError(
      errors,
      `${path}.line_end`,
      'INVALID_LINE_RANGE',
      'line_end cannot be non-null when line_start is null.'
    );
  } else if (
    Number.isInteger(item.line_start) &&
    Number.isInteger(item.line_end) &&
    item.line_end < item.line_start
  ) {
    addError(
      errors,
      `${path}.line_end`,
      'INVALID_LINE_RANGE',
      `line_end (${item.line_end}) must be greater than or equal to line_start (${item.line_start}).`
    );
  }

  // Validate component (string or null; if string, must be non-empty)
  if (!('component' in item)) {
    addError(errors, `${path}.component`, 'MISSING_REQUIRED_FIELD', 'Evidence item must include component (non-empty string or null).');
  } else if (item.component !== null) {
    validateNonEmptyString(item.component, `${path}.component`, errors, 'component');
  }

  // Validate observation is meaningful
  if (validateNonEmptyString(item.observation, `${path}.observation`, errors, 'observation')) {
    const trimmedObs = item.observation.trim();
    const loweredObs = trimmedObs.toLowerCase();
    if (trimmedObs.length < MIN_OBSERVATION_LENGTH || MEANINGLESS_OBSERVATIONS.has(loweredObs)) {
      addError(
        errors,
        `${path}.observation`,
        'MEANINGLESS_OBSERVATION',
        `Evidence observation must be specific and meaningful (at least ${MIN_OBSERVATION_LENGTH} characters and not a generic placeholder).`
      );
    }
  }

  // Validate evidence_type
  validateEnum(item.evidence_type, EVIDENCE_TYPES, `${path}.evidence_type`, errors, 'evidence_type');
}

function validateProjectSection(project, errors) {
  const basePath = 'project';
  if (!isPlainObject(project)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'project must be an object.');
    return;
  }

  validateNonEmptyString(project.name, `${basePath}.name`, errors, 'project.name');
  validateNonEmptyString(project.description, `${basePath}.description`, errors, 'project.description');
  validateNonEmptyString(project.repository_url, `${basePath}.repository_url`, errors, 'project.repository_url');
  validateStringArray(project.primary_languages, `${basePath}.primary_languages`, errors, {
    itemLabel: 'primary_language',
  });
  validateStringArray(project.verified_technologies, `${basePath}.verified_technologies`, errors, {
    itemLabel: 'verified_technology',
  });
  validateNonEmptyString(project.project_category, `${basePath}.project_category`, errors, 'project.project_category');
  validateNonEmptyString(project.architecture_summary, `${basePath}.architecture_summary`, errors, 'project.architecture_summary');
}

function validateEvaluationContext(context, errors) {
  const basePath = 'evaluation_context';
  if (!isPlainObject(context)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'evaluation_context must be an object.');
    return;
  }

  if (!isValidTargetRole(context.target_role)) {
    addError(
      errors,
      `${basePath}.target_role`,
      'INVALID_TARGET_ROLE',
      `Invalid target_role ${formatSafeValue(context.target_role)}.`
    );
  }

  validateEnum(
    context.role_selection_source,
    ROLE_SELECTION_SOURCES,
    `${basePath}.role_selection_source`,
    errors,
    'role_selection_source'
  );

  if (!isValidExperienceLevel(context.experience_level)) {
    addError(
      errors,
      `${basePath}.experience_level`,
      'INVALID_EXPERIENCE_LEVEL',
      `Invalid experience_level ${formatSafeValue(context.experience_level)}.`
    );
  }

  validateEnum(
    context.experience_selection_source,
    EXPERIENCE_SELECTION_SOURCES,
    `${basePath}.experience_selection_source`,
    errors,
    'experience_selection_source'
  );

  if (!('role_inference_reason' in context)) {
    addError(
      errors,
      `${basePath}.role_inference_reason`,
      'MISSING_REQUIRED_FIELD',
      'evaluation_context.role_inference_reason is required (string or null).'
    );
  } else if (context.role_selection_source === 'ai_inferred') {
    validateNonEmptyString(
      context.role_inference_reason,
      `${basePath}.role_inference_reason`,
      errors,
      'role_inference_reason'
    );
  } else if (context.role_inference_reason !== null && typeof context.role_inference_reason !== 'string') {
    addError(
      errors,
      `${basePath}.role_inference_reason`,
      'INVALID_TYPE',
      'role_inference_reason must be a string or null.'
    );
  }

  validateNonEmptyString(
    context.evaluation_focus,
    `${basePath}.evaluation_focus`,
    errors,
    'evaluation_focus'
  );
}

function validateRepositoryInspection(
  inspection,
  errors,
  { retrievedFilesSet = null, aiSuppliedFilesSet = null } = {}
) {
  const basePath = 'repository_inspection';
  const inspectedFilesSet = new Set();

  if (!isPlainObject(inspection)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'repository_inspection must be an object.');
    return inspectedFilesSet;
  }

  validateEnum(
    inspection.inspection_status,
    INSPECTION_STATUSES,
    `${basePath}.inspection_status`,
    errors,
    'inspection_status'
  );

  for (const countField of ['total_files_discovered', 'candidate_files_identified']) {
    if (!(countField in inspection)) {
      addError(
        errors,
        `${basePath}.${countField}`,
        'MISSING_REQUIRED_FIELD',
        `${basePath}.${countField} is required (non-negative integer or null).`
      );
    } else if (
      inspection[countField] !== null &&
      (!Number.isInteger(inspection[countField]) || inspection[countField] < 0)
    ) {
      addError(
        errors,
        `${basePath}.${countField}`,
        'INVALID_COUNT',
        `${basePath}.${countField} must be a non-negative integer or null (received ${formatSafeValue(inspection[countField])}).`
      );
    }
  }

  const dimensionsMap = getDimensionsMap();

  if (!Array.isArray(inspection.files_inspected)) {
    addError(errors, `${basePath}.files_inspected`, 'INVALID_ARRAY', 'files_inspected must be an array.');
  } else {
    for (let i = 0; i < inspection.files_inspected.length; i++) {
      const entry = inspection.files_inspected[i];
      const itemPath = `${basePath}.files_inspected[${i}]`;
      if (!isPlainObject(entry)) {
        addError(errors, itemPath, 'INVALID_OBJECT', 'files_inspected entry must be an object.');
        continue;
      }

      if (
        validateFilePath(entry.path, `${itemPath}.path`, errors, {
          retrievedFilesSet,
          aiSuppliedFilesSet,
          allowSensitive: false,
          requireInInspectedSet: false,
        })
      ) {
        inspectedFilesSet.add(normalizePath(entry.path));
      }

      validateNonEmptyString(entry.purpose, `${itemPath}.purpose`, errors, 'purpose');
      validateNonEmptyString(entry.observations, `${itemPath}.observations`, errors, 'observations');

      if (!Array.isArray(entry.evaluation_dimensions)) {
        addError(
          errors,
          `${itemPath}.evaluation_dimensions`,
          'INVALID_ARRAY',
          'evaluation_dimensions must be an array of canonical dimension IDs.'
        );
      } else {
        for (let j = 0; j < entry.evaluation_dimensions.length; j++) {
          const dimId = entry.evaluation_dimensions[j];
          if (typeof dimId !== 'string' || !dimensionsMap[dimId]) {
            addError(
              errors,
              `${itemPath}.evaluation_dimensions[${j}]`,
              'INVALID_DIMENSION_ID',
              `Unknown dimension ID ${formatSafeValue(dimId)} in evaluation_dimensions.`
            );
          }
        }
      }
    }
  }

  if (!Array.isArray(inspection.files_excluded)) {
    addError(errors, `${basePath}.files_excluded`, 'INVALID_ARRAY', 'files_excluded must be an array.');
  } else {
    for (let i = 0; i < inspection.files_excluded.length; i++) {
      const entry = inspection.files_excluded[i];
      const itemPath = `${basePath}.files_excluded[${i}]`;
      if (!isPlainObject(entry)) {
        addError(errors, itemPath, 'INVALID_OBJECT', 'files_excluded entry must be an object.');
        continue;
      }
      validateFilePath(entry.path, `${itemPath}.path`, errors, {
        allowSensitive: true,
        requireInInspectedSet: false,
      });
      validateNonEmptyString(entry.reason, `${itemPath}.reason`, errors, 'reason');
    }
  }

  validateStringArray(inspection.areas_inspected, `${basePath}.areas_inspected`, errors, {
    itemLabel: 'area_inspected',
  });
  validateStringArray(inspection.areas_not_verified, `${basePath}.areas_not_verified`, errors, {
    itemLabel: 'area_not_verified',
  });

  if (!('coverage_percentage' in inspection)) {
    addError(
      errors,
      `${basePath}.coverage_percentage`,
      'MISSING_REQUIRED_FIELD',
      'coverage_percentage is required (0-100 number or null).'
    );
  } else if (
    inspection.coverage_percentage !== null &&
    (typeof inspection.coverage_percentage !== 'number' ||
      !Number.isFinite(inspection.coverage_percentage) ||
      inspection.coverage_percentage < 0 ||
      inspection.coverage_percentage > 100)
  ) {
    addError(
      errors,
      `${basePath}.coverage_percentage`,
      'INVALID_COVERAGE_PERCENTAGE',
      `coverage_percentage must be a finite number from 0 to 100 or null (received ${formatSafeValue(inspection.coverage_percentage)}).`
    );
  }

  validateNonEmptyString(
    inspection.inspection_summary,
    `${basePath}.inspection_summary`,
    errors,
    'inspection_summary'
  );
  validateStringArray(inspection.limitations, `${basePath}.limitations`, errors, {
    itemLabel: 'limitation',
  });

  return inspectedFilesSet;
}

function validateProjectAssessment(assessment, errors) {
  const basePath = 'project_assessment';
  if (!isPlainObject(assessment)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'project_assessment must be an object.');
    return;
  }

  validateNonEmptyString(assessment.overall_summary, `${basePath}.overall_summary`, errors, 'overall_summary');
  validateEnum(
    assessment.technical_maturity,
    TECHNICAL_MATURITY_LEVELS,
    `${basePath}.technical_maturity`,
    errors,
    'technical_maturity'
  );
  validateEnum(
    assessment.role_readiness,
    ROLE_READINESS_LEVELS,
    `${basePath}.role_readiness`,
    errors,
    'role_readiness'
  );
  validateNonEmptyString(
    assessment.experience_level_alignment,
    `${basePath}.experience_level_alignment`,
    errors,
    'experience_level_alignment'
  );
  validateNonEmptyString(assessment.main_observation, `${basePath}.main_observation`, errors, 'main_observation');
}

function validateDimensionsSection(
  dimensionScores,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null, lineNumbersAvailable = true } = {}
) {
  const basePath = 'dimension_scores';
  let normalizedDimensions = null;

  // Reuse scoreCalculator.validateDimensionScores for dimension IDs, uniqueness, completeness,
  // allowed statuses, integer score bounds, score_label match, and null score on excluded statuses.
  try {
    normalizedDimensions = validateDimensionScores(dimensionScores);
  } catch (err) {
    const details = Array.isArray(err.details) && err.details.length > 0 ? err.details : [err.message];
    for (const detail of details) {
      addError(errors, basePath, 'DIMENSION_SCORE_VALIDATION_FAILED', detail);
    }
  }

  if (!Array.isArray(dimensionScores)) {
    return normalizedDimensions;
  }

  const dimensionsMap = getDimensionsMap();

  for (let i = 0; i < dimensionScores.length; i++) {
    const item = dimensionScores[i];
    const itemPath = `${basePath}[${i}]`;
    if (!isPlainObject(item)) {
      continue;
    }

    const canonical = typeof item.dimension_id === 'string' ? dimensionsMap[item.dimension_id] : null;
    if (canonical) {
      if (item.dimension_name !== canonical.name) {
        addError(
          errors,
          `${itemPath}.dimension_name`,
          'DIMENSION_NAME_MISMATCH',
          `dimension_name for "${canonical.id}" must match "${canonical.name}" (received ${formatSafeValue(item.dimension_name)}).`
        );
      }

      if (item.weight !== canonical.weight) {
        addError(
          errors,
          `${itemPath}.weight`,
          'DIMENSION_WEIGHT_MISMATCH',
          `weight for "${canonical.id}" must match configured rubric weight ${canonical.weight} (received ${formatSafeValue(item.weight)}).`
        );
      }
    }

    // Schema explicitly requires score_label === null when status is not_verifiable or not_applicable
    if (
      (item.status === 'not_verifiable' || item.status === 'not_applicable') &&
      (!('score_label' in item) || item.score_label !== null)
    ) {
      addError(
        errors,
        `${itemPath}.score_label`,
        'EXCLUDED_DIMENSION_LABEL_NOT_NULL',
        `Dimension with status "${item.status}" must explicitly set score_label to null.`
      );
    }

    validateNonEmptyString(item.assessment, `${itemPath}.assessment`, errors, 'assessment');

    if (!Array.isArray(item.evidence)) {
      addError(errors, `${itemPath}.evidence`, 'INVALID_ARRAY', 'evidence must be an array.');
    } else {
      if (item.status === 'evaluated' && item.evidence.length === 0) {
        addError(
          errors,
          `${itemPath}.evidence`,
          'MISSING_DIMENSION_EVIDENCE',
          `Evaluated dimension "${item.dimension_id || i}" must include at least one evidence item.`
        );
      }
      for (let j = 0; j < item.evidence.length; j++) {
        validateEvidenceItem(item.evidence[j], `${itemPath}.evidence[${j}]`, errors, {
          retrievedFilesSet,
          inspectedFilesSet,
          aiSuppliedFilesSet,
          lineNumbersAvailable,
        });
      }
    }

    validateStringArray(item.strengths, `${itemPath}.strengths`, errors, { itemLabel: 'strength' });
    validateStringArray(item.weaknesses, `${itemPath}.weaknesses`, errors, { itemLabel: 'weakness' });
    validateEnum(item.confidence, CONFIDENCE_LEVELS, `${itemPath}.confidence`, errors, 'confidence');
  }

  return normalizedDimensions;
}

function validateStrengthsOrWeaknesses(
  items,
  basePath,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null } = {}
) {
  if (!Array.isArray(items)) {
    addError(errors, basePath, 'INVALID_ARRAY', `${basePath} must be an array.`);
    return;
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const itemPath = `${basePath}[${i}]`;
    if (!isPlainObject(item)) {
      addError(errors, itemPath, 'INVALID_OBJECT', `${basePath} entry must be an object.`);
      continue;
    }

    validateNonEmptyString(item.title, `${itemPath}.title`, errors, 'title');
    validateNonEmptyString(item.description, `${itemPath}.description`, errors, 'description');

    if (!Array.isArray(item.evidence_paths) || item.evidence_paths.length === 0) {
      addError(
        errors,
        `${itemPath}.evidence_paths`,
        'MISSING_EVIDENCE_PATHS',
        `${itemPath}.evidence_paths must be a non-empty array of repository file paths.`
      );
    } else {
      for (let j = 0; j < item.evidence_paths.length; j++) {
        validateFilePath(item.evidence_paths[j], `${itemPath}.evidence_paths[${j}]`, errors, {
          retrievedFilesSet,
          inspectedFilesSet,
          aiSuppliedFilesSet,
          requireInInspectedSet: true,
        });
      }
    }

    validateNonEmptyString(item.impact, `${itemPath}.impact`, errors, 'impact');
    validateEnum(item.confidence, CONFIDENCE_LEVELS, `${itemPath}.confidence`, errors, 'confidence');
  }
}

function validateTechnicalFindings(
  findings,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null, lineNumbersAvailable = true } = {}
) {
  const basePath = 'technical_findings';
  if (!Array.isArray(findings)) {
    addError(errors, basePath, 'INVALID_ARRAY', 'technical_findings must be an array.');
    return;
  }

  for (let i = 0; i < findings.length; i++) {
    const finding = findings[i];
    const itemPath = `${basePath}[${i}]`;
    if (!isPlainObject(finding)) {
      addError(errors, itemPath, 'INVALID_OBJECT', 'technical_findings entry must be an object.');
      continue;
    }

    validateNonEmptyString(finding.id, `${itemPath}.id`, errors, 'id');
    validateNonEmptyString(finding.title, `${itemPath}.title`, errors, 'title');
    validateEnum(finding.category, FINDING_CATEGORIES, `${itemPath}.category`, errors, 'category');
    validateEnum(finding.severity, FINDING_SEVERITIES, `${itemPath}.severity`, errors, 'severity');
    validateEnum(finding.finding_type, FINDING_TYPES, `${itemPath}.finding_type`, errors, 'finding_type');
    validateNonEmptyString(finding.description, `${itemPath}.description`, errors, 'description');

    if (!Array.isArray(finding.evidence) || finding.evidence.length === 0) {
      addError(
        errors,
        `${itemPath}.evidence`,
        'MISSING_FINDING_EVIDENCE',
        `${itemPath}.evidence must contain at least one supporting evidence item.`
      );
    } else {
      for (let j = 0; j < finding.evidence.length; j++) {
        validateEvidenceItem(finding.evidence[j], `${itemPath}.evidence[${j}]`, errors, {
          retrievedFilesSet,
          inspectedFilesSet,
          aiSuppliedFilesSet,
          lineNumbersAvailable,
        });
      }
    }

    validateNonEmptyString(finding.potential_impact, `${itemPath}.potential_impact`, errors, 'potential_impact');
    validateNonEmptyString(finding.recommendation, `${itemPath}.recommendation`, errors, 'recommendation');
    validateEnum(
      finding.verification_status,
      FINDING_VERIFICATION_STATUSES,
      `${itemPath}.verification_status`,
      errors,
      'verification_status'
    );
  }
}

function validateImprovementPlan(plan, errors, { retrievedFilesSet = null, aiSuppliedFilesSet = null } = {}) {
  const basePath = 'improvement_plan';
  if (!Array.isArray(plan)) {
    addError(errors, basePath, 'INVALID_ARRAY', 'improvement_plan must be an array.');
    return;
  }

  const dimensionsMap = getDimensionsMap();

  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    const itemPath = `${basePath}[${i}]`;
    if (!isPlainObject(item)) {
      addError(errors, itemPath, 'INVALID_OBJECT', 'improvement_plan entry must be an object.');
      continue;
    }

    validateEnum(item.priority, IMPROVEMENT_PRIORITIES, `${itemPath}.priority`, errors, 'priority');
    validateNonEmptyString(item.title, `${itemPath}.title`, errors, 'title');
    validateNonEmptyString(item.problem, `${itemPath}.problem`, errors, 'problem');

    if (!Array.isArray(item.affected_files)) {
      addError(errors, `${itemPath}.affected_files`, 'INVALID_ARRAY', 'affected_files must be an array.');
    } else {
      for (let j = 0; j < item.affected_files.length; j++) {
        validateFilePath(item.affected_files[j], `${itemPath}.affected_files[${j}]`, errors, {
          retrievedFilesSet,
          aiSuppliedFilesSet,
          requireInInspectedSet: false,
        });
      }
    }

    validateNonEmptyString(item.recommended_action, `${itemPath}.recommended_action`, errors, 'recommended_action');
    validateNonEmptyString(item.expected_outcome, `${itemPath}.expected_outcome`, errors, 'expected_outcome');

    if (!Array.isArray(item.related_dimensions) || item.related_dimensions.length === 0) {
      addError(
        errors,
        `${itemPath}.related_dimensions`,
        'INVALID_RELATED_DIMENSIONS',
        'related_dimensions must be a non-empty array of canonical dimension IDs.'
      );
    } else {
      for (let j = 0; j < item.related_dimensions.length; j++) {
        const dimId = item.related_dimensions[j];
        if (typeof dimId !== 'string' || !dimensionsMap[dimId]) {
          addError(
            errors,
            `${itemPath}.related_dimensions[${j}]`,
            'INVALID_DIMENSION_ID',
            `Unknown dimension ID ${formatSafeValue(dimId)} in related_dimensions.`
          );
        }
      }
    }

    validateEnum(item.estimated_effort, EFFORT_LEVELS, `${itemPath}.estimated_effort`, errors, 'estimated_effort');
  }
}

function validateLearningRecommendations(recommendations, errors) {
  const basePath = 'learning_recommendations';
  if (!Array.isArray(recommendations)) {
    addError(errors, basePath, 'INVALID_ARRAY', 'learning_recommendations must be an array.');
    return;
  }

  const dimensionsMap = getDimensionsMap();

  for (let i = 0; i < recommendations.length; i++) {
    const item = recommendations[i];
    const itemPath = `${basePath}[${i}]`;
    if (!isPlainObject(item)) {
      addError(errors, itemPath, 'INVALID_OBJECT', 'learning_recommendations entry must be an object.');
      continue;
    }

    validateNonEmptyString(item.topic, `${itemPath}.topic`, errors, 'topic');
    validateNonEmptyString(item.reason, `${itemPath}.reason`, errors, 'reason');
    validateNonEmptyString(item.what_to_learn, `${itemPath}.what_to_learn`, errors, 'what_to_learn');
    validateNonEmptyString(item.practical_exercise, `${itemPath}.practical_exercise`, errors, 'practical_exercise');

    if (typeof item.related_dimension !== 'string' || !dimensionsMap[item.related_dimension]) {
      addError(
        errors,
        `${itemPath}.related_dimension`,
        'INVALID_DIMENSION_ID',
        `Unknown related_dimension ${formatSafeValue(item.related_dimension)}.`
      );
    }

    validateEnum(item.priority, IMPROVEMENT_PRIORITIES, `${itemPath}.priority`, errors, 'priority');
  }
}

function validateInterviewPreparation(
  prep,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null } = {}
) {
  const basePath = 'interview_preparation';
  if (!isPlainObject(prep)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'interview_preparation must be an object.');
    return;
  }

  if (!Array.isArray(prep.likely_questions)) {
    addError(errors, `${basePath}.likely_questions`, 'INVALID_ARRAY', 'likely_questions must be an array.');
  } else {
    for (let i = 0; i < prep.likely_questions.length; i++) {
      const q = prep.likely_questions[i];
      const itemPath = `${basePath}.likely_questions[${i}]`;
      if (!isPlainObject(q)) {
        addError(errors, itemPath, 'INVALID_OBJECT', 'likely_questions entry must be an object.');
        continue;
      }

      validateNonEmptyString(q.question, `${itemPath}.question`, errors, 'question');
      validateNonEmptyString(q.reason, `${itemPath}.reason`, errors, 'reason');

      if (!Array.isArray(q.related_files)) {
        addError(errors, `${itemPath}.related_files`, 'INVALID_ARRAY', 'related_files must be an array.');
      } else {
        for (let j = 0; j < q.related_files.length; j++) {
          validateFilePath(q.related_files[j], `${itemPath}.related_files[${j}]`, errors, {
            retrievedFilesSet,
            inspectedFilesSet,
            aiSuppliedFilesSet,
            requireInInspectedSet: true,
          });
        }
      }

      validateStringArray(q.suggested_answer_points, `${itemPath}.suggested_answer_points`, errors, {
        requiredNonEmpty: true,
        itemLabel: 'suggested_answer_point',
      });
      validateEnum(q.difficulty, DIFFICULTY_LEVELS, `${itemPath}.difficulty`, errors, 'difficulty');
    }
  }

  validateStringArray(prep.technical_discussion_points, `${basePath}.technical_discussion_points`, errors, {
    itemLabel: 'technical_discussion_point',
  });
  validateStringArray(prep.topics_to_revise, `${basePath}.topics_to_revise`, errors, {
    itemLabel: 'topic_to_revise',
  });
}

function validateResumeReadiness(
  resume,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null } = {}
) {
  const basePath = 'resume_readiness';
  if (!isPlainObject(resume)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'resume_readiness must be an object.');
    return;
  }

  validateEnum(resume.status, RESUME_STATUSES, `${basePath}.status`, errors, 'status');
  validateNonEmptyString(resume.summary, `${basePath}.summary`, errors, 'summary');

  if (!Array.isArray(resume.verified_resume_points)) {
    addError(
      errors,
      `${basePath}.verified_resume_points`,
      'INVALID_ARRAY',
      'verified_resume_points must be an array.'
    );
  } else {
    for (let i = 0; i < resume.verified_resume_points.length; i++) {
      const point = resume.verified_resume_points[i];
      const itemPath = `${basePath}.verified_resume_points[${i}]`;
      if (!isPlainObject(point)) {
        addError(errors, itemPath, 'INVALID_OBJECT', 'verified_resume_points entry must be an object.');
        continue;
      }

      validateNonEmptyString(point.statement, `${itemPath}.statement`, errors, 'statement');

      if (!Array.isArray(point.evidence_paths) || point.evidence_paths.length === 0) {
        addError(
          errors,
          `${itemPath}.evidence_paths`,
          'MISSING_EVIDENCE_PATHS',
          'verified_resume_points entry must include at least one evidence path.'
        );
      } else {
        for (let j = 0; j < point.evidence_paths.length; j++) {
          validateFilePath(point.evidence_paths[j], `${itemPath}.evidence_paths[${j}]`, errors, {
            retrievedFilesSet,
            inspectedFilesSet,
            aiSuppliedFilesSet,
            requireInInspectedSet: true,
          });
        }
      }

      validateEnum(
        point.verification_status,
        RESUME_VERIFICATION_STATUSES,
        `${itemPath}.verification_status`,
        errors,
        'verification_status'
      );
    }
  }

  validateStringArray(resume.missing_information, `${basePath}.missing_information`, errors, {
    itemLabel: 'missing_information',
  });
  validateStringArray(resume.suggested_improvements, `${basePath}.suggested_improvements`, errors, {
    itemLabel: 'suggested_improvement',
  });
}

function validateProjectUnderstanding(
  pu,
  errors,
  { retrievedFilesSet = null, inspectedFilesSet = null, aiSuppliedFilesSet = null } = {}
) {
  const basePath = 'project_understanding';
  if (!isPlainObject(pu)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'project_understanding must be an object.');
    return;
  }

  const allowedKeys = new Set(PROJECT_UNDERSTANDING_KEYS);
  for (const requiredKey of PROJECT_UNDERSTANDING_KEYS) {
    if (!(requiredKey in pu)) {
      addError(
        errors,
        `${basePath}.${requiredKey}`,
        'MISSING_REQUIRED_FIELD',
        `Missing required field "${basePath}.${requiredKey}".`
      );
    }
  }
  for (const actualKey of Object.keys(pu)) {
    if (!allowedKeys.has(actualKey)) {
      addError(
        errors,
        `${basePath}.${actualKey}`,
        'UNEXPECTED_PROJECT_UNDERSTANDING_FIELD',
        `Unexpected field "${basePath}.${actualKey}" is not part of project_understanding.`
      );
    }
  }

  for (const strKey of [
    'project_name',
    'project_purpose',
    'problem_solved',
    'intended_users',
    'project_type',
    'architecture_summary',
  ]) {
    if (strKey in pu) {
      validateNonEmptyString(pu[strKey], `${basePath}.${strKey}`, errors, strKey);
    }
  }

  const pathOpts = { retrievedFilesSet, inspectedFilesSet, aiSuppliedFilesSet };

  if ('key_features' in pu) {
    if (!Array.isArray(pu.key_features)) {
      addError(errors, `${basePath}.key_features`, 'INVALID_ARRAY', 'project_understanding.key_features must be an array.');
    } else {
      pu.key_features.forEach((item, idx) => {
        const itemPath = `${basePath}.key_features[${idx}]`;
        if (!isPlainObject(item)) {
          addError(errors, itemPath, 'INVALID_OBJECT', `${itemPath} must be an object.`);
          return;
        }
        validateNonEmptyString(item.name, `${itemPath}.name`, errors, 'feature name');
        const validStatus = validateEnum(
          item.status,
          KEY_FEATURE_STATUSES,
          `${itemPath}.status`,
          errors,
          'feature status'
        );
        validateNonEmptyString(item.summary, `${itemPath}.summary`, errors, 'feature summary');
        if (!Array.isArray(item.evidence_paths)) {
          addError(
            errors,
            `${itemPath}.evidence_paths`,
            'INVALID_ARRAY',
            `${itemPath}.evidence_paths must be an array of file paths.`
          );
        } else {
          if (validStatus && item.status === 'implemented' && item.evidence_paths.length === 0) {
            addError(
              errors,
              `${itemPath}.evidence_paths`,
              'MISSING_IMPLEMENTATION_EVIDENCE_PATH',
              `Implemented feature "${item.name || idx}" must cite at least one inspected evidence file path.`
            );
          }
          item.evidence_paths.forEach((ep, epIdx) => {
            validateFilePath(ep, `${itemPath}.evidence_paths[${epIdx}]`, errors, pathOpts);
          });
        }
      });
    }
  }

  if ('technologies' in pu) {
    if (!Array.isArray(pu.technologies)) {
      addError(errors, `${basePath}.technologies`, 'INVALID_ARRAY', 'project_understanding.technologies must be an array.');
    } else {
      pu.technologies.forEach((item, idx) => {
        const itemPath = `${basePath}.technologies[${idx}]`;
        if (!isPlainObject(item)) {
          addError(errors, itemPath, 'INVALID_OBJECT', `${itemPath} must be an object.`);
          return;
        }
        validateNonEmptyString(item.name, `${itemPath}.name`, errors, 'technology name');
        validateNonEmptyString(item.category, `${itemPath}.category`, errors, 'technology category');
        if (typeof item.verified_in_code !== 'boolean') {
          addError(
            errors,
            `${itemPath}.verified_in_code`,
            'INVALID_BOOLEAN',
            `${itemPath}.verified_in_code must be a boolean.`
          );
        }
        if (!Array.isArray(item.evidence_paths)) {
          addError(
            errors,
            `${itemPath}.evidence_paths`,
            'INVALID_ARRAY',
            `${itemPath}.evidence_paths must be an array of file paths.`
          );
        } else {
          if (item.verified_in_code === true && item.evidence_paths.length === 0) {
            addError(
              errors,
              `${itemPath}.evidence_paths`,
              'MISSING_TECHNOLOGY_EVIDENCE_PATH',
              `Verified technology "${item.name || idx}" must cite at least one inspected evidence file path.`
            );
          }
          item.evidence_paths.forEach((ep, epIdx) => {
            validateFilePath(ep, `${itemPath}.evidence_paths[${epIdx}]`, errors, pathOpts);
          });
        }
      });
    }
  }

  if ('component_interactions' in pu) {
    validateStringArray(pu.component_interactions, `${basePath}.component_interactions`, errors, {
      itemLabel: 'component interaction',
    });
  }

  if ('implementation_evidence' in pu) {
    if (!Array.isArray(pu.implementation_evidence)) {
      addError(
        errors,
        `${basePath}.implementation_evidence`,
        'INVALID_ARRAY',
        'project_understanding.implementation_evidence must be an array.'
      );
    } else {
      pu.implementation_evidence.forEach((item, idx) => {
        const itemPath = `${basePath}.implementation_evidence[${idx}]`;
        if (!isPlainObject(item)) {
          addError(errors, itemPath, 'INVALID_OBJECT', `${itemPath} must be an object.`);
          return;
        }
        validateNonEmptyString(item.area, `${itemPath}.area`, errors, 'implementation area');
        validateNonEmptyString(item.summary, `${itemPath}.summary`, errors, 'implementation summary');
        if (!Array.isArray(item.evidence_paths) || item.evidence_paths.length === 0) {
          addError(
            errors,
            `${itemPath}.evidence_paths`,
            'MISSING_IMPLEMENTATION_EVIDENCE_PATH',
            `${itemPath}.evidence_paths must contain at least one inspected evidence file path.`
          );
        } else {
          item.evidence_paths.forEach((ep, epIdx) => {
            validateFilePath(ep, `${itemPath}.evidence_paths[${epIdx}]`, errors, pathOpts);
          });
        }
      });
    }
  }

  if ('unverified_claims' in pu) {
    validateStringArray(pu.unverified_claims, `${basePath}.unverified_claims`, errors, {
      itemLabel: 'unverified claim',
    });
  }
}

function validateEvaluationConfidence(
  confidence,
  errors,
  { allowComputedMetrics = false, maxAllowedConfidence = null } = {}
) {
  const basePath = 'evaluation_confidence';
  if (!isPlainObject(confidence)) {
    addError(errors, basePath, 'INVALID_OBJECT', 'evaluation_confidence must be an object.');
    return;
  }

  const levelValid = validateEnum(confidence.level, CONFIDENCE_LEVELS, `${basePath}.level`, errors, 'level');
  if (
    levelValid &&
    maxAllowedConfidence &&
    CONFIDENCE_RANK[maxAllowedConfidence] &&
    CONFIDENCE_RANK[confidence.level] > CONFIDENCE_RANK[maxAllowedConfidence]
  ) {
    addError(
      errors,
      `${basePath}.level`,
      'CONFIDENCE_EXCEEDS_MAX_ALLOWED',
      `evaluation_confidence.level "${confidence.level}" exceeds maximum allowed confidence "${maxAllowedConfidence}" based on repository inspection completeness.`
    );
  }

  if (!('evaluated_weight_coverage' in confidence)) {
    addError(
      errors,
      `${basePath}.evaluated_weight_coverage`,
      'MISSING_REQUIRED_FIELD',
      'evaluation_confidence.evaluated_weight_coverage must be present and set to null by AI.'
    );
  } else if (!allowComputedMetrics && confidence.evaluated_weight_coverage !== null) {
    addError(
      errors,
      `${basePath}.evaluated_weight_coverage`,
      'AI_COMPUTED_COVERAGE_FORBIDDEN',
      'evaluation_confidence.evaluated_weight_coverage must be null in AI output; the backend scoring engine computes coverage.'
    );
  } else if (
    allowComputedMetrics &&
    confidence.evaluated_weight_coverage !== null &&
    (typeof confidence.evaluated_weight_coverage !== 'number' ||
      !Number.isFinite(confidence.evaluated_weight_coverage) ||
      confidence.evaluated_weight_coverage < 0 ||
      confidence.evaluated_weight_coverage > 100)
  ) {
    addError(
      errors,
      `${basePath}.evaluated_weight_coverage`,
      'INVALID_COVERAGE',
      'evaluated_weight_coverage must be a finite number from 0 to 100 or null.'
    );
  }

  validateEnum(
    confidence.evidence_quality,
    EVIDENCE_QUALITY_LEVELS,
    `${basePath}.evidence_quality`,
    errors,
    'evidence_quality'
  );
  validateNonEmptyString(confidence.reason, `${basePath}.reason`, errors, 'reason');
}

/**
 * Validates a complete v1 evaluation output object.
 *
 * @param {object} evaluation - Parsed evaluation object to validate.
 * @param {object} [options]
 * @param {string[]|Set<string>} [options.retrievedFiles] - Actual retrieved repository file paths.
 * @param {boolean} [options.lineNumbersAvailable=true] - Whether source line numbers were available.
 * @param {boolean} [options.allowComputedMetrics=false] - Whether backend-computed overall_score / coverage are allowed.
 * @returns {{
 *   valid: boolean,
 *   errors: Array<{path: string, code: string, message: string}>,
 *   normalized_dimensions: Array<object>|null,
 *   summary: { error_count: number, schema_version: string|null, checked_dimension_count: number }
 * }}
 */
function validateEvaluationOutput(evaluation, options = {}) {
  const {
    retrievedFiles = null,
    aiSuppliedFiles = null,
    lineNumbersAvailable = true,
    allowComputedMetrics = false,
    requireProjectUnderstanding = false,
    allowBackendInspectionMetadata = true,
    maxAllowedConfidence = null,
  } = options || {};

  const errors = [];

  if (!isPlainObject(evaluation)) {
    addError(
      errors,
      '$',
      'INVALID_ROOT_TYPE',
      `Evaluation output must be a plain JSON object (received ${formatSafeValue(evaluation)}).`
    );
    return {
      valid: false,
      errors,
      normalized_dimensions: null,
      summary: {
        error_count: errors.length,
        schema_version: null,
        checked_dimension_count: 0,
      },
    };
  }

  // Reject unsafe keys and secret-like content before deeper inspection
  checkUnsafeKeysAndSecrets(evaluation, '$', errors);

  // Check required and unexpected top-level keys
  const allowedBaseTopLevelSet = new Set(TOP_LEVEL_KEYS);
  const aiExtendedSet = new Set(AI_EXTENDED_KEYS);
  const backendMetadataSet = new Set(BACKEND_INSPECTION_METADATA_KEYS);

  for (const requiredKey of TOP_LEVEL_KEYS) {
    if (!(requiredKey in evaluation)) {
      addError(
        errors,
        requiredKey,
        'MISSING_TOP_LEVEL_FIELD',
        `Missing required top-level field "${requiredKey}".`
      );
    }
  }

  if (requireProjectUnderstanding && !('project_understanding' in evaluation)) {
    addError(
      errors,
      'project_understanding',
      'MISSING_TOP_LEVEL_FIELD',
      'Missing required top-level field "project_understanding".'
    );
  }

  for (const actualKey of Object.keys(evaluation)) {
    if (allowedBaseTopLevelSet.has(actualKey) || aiExtendedSet.has(actualKey)) {
      continue;
    }
    if (backendMetadataSet.has(actualKey)) {
      if (!allowBackendInspectionMetadata) {
        addError(
          errors,
          actualKey,
          'AI_INSPECTION_METADATA_FORBIDDEN',
          `Field "${actualKey}" is computed by the backend inspection engine and must not be returned by AI.`
        );
      }
      continue;
    }
    addError(
      errors,
      actualKey,
      'UNEXPECTED_TOP_LEVEL_FIELD',
      `Unexpected top-level field "${actualKey}" is not part of ${VERSIONS.schemaVersion}.`
    );
  }

  // Validate schema_version & evaluation_status
  if (evaluation.schema_version !== VERSIONS.schemaVersion) {
    addError(
      errors,
      'schema_version',
      'INVALID_SCHEMA_VERSION',
      `schema_version must equal "${VERSIONS.schemaVersion}" (received ${formatSafeValue(evaluation.schema_version)}).`
    );
  }

  if ('evaluation_status' in evaluation) {
    validateEnum(
      evaluation.evaluation_status,
      EVALUATION_STATUSES,
      'evaluation_status',
      errors,
      'evaluation_status'
    );
  }

  // Validate overall_score ownership (backend owns overall_score unless allowComputedMetrics is true)
  if ('overall_score' in evaluation) {
    if (!allowComputedMetrics && evaluation.overall_score !== null) {
      addError(
        errors,
        'overall_score',
        'AI_COMPUTED_OVERALL_SCORE_FORBIDDEN',
        'overall_score must be null in AI output; the backend scoring engine owns this metric.'
      );
    } else if (
      allowComputedMetrics &&
      evaluation.overall_score !== null &&
      (!Number.isInteger(evaluation.overall_score) ||
        evaluation.overall_score < 0 ||
        evaluation.overall_score > 100)
    ) {
      addError(
        errors,
        'overall_score',
        'INVALID_OVERALL_SCORE',
        'overall_score must be an integer from 0 to 100 or null.'
      );
    }
  }

  const retrievedFilesSet = retrievedFiles
    ? new Set(Array.from(retrievedFiles).map(normalizePath))
    : null;
  const aiSuppliedFilesSet = aiSuppliedFiles
    ? new Set(Array.from(aiSuppliedFiles).map(normalizePath))
    : null;

  // Validate sections
  if ('project' in evaluation) {
    validateProjectSection(evaluation.project, errors);
  }

  if ('evaluation_context' in evaluation) {
    validateEvaluationContext(evaluation.evaluation_context, errors);
  }

  let inspectedFilesSet = new Set();
  if ('repository_inspection' in evaluation) {
    inspectedFilesSet = validateRepositoryInspection(evaluation.repository_inspection, errors, {
      retrievedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('project_assessment' in evaluation) {
    validateProjectAssessment(evaluation.project_assessment, errors);
  }

  let normalizedDimensions = null;
  if ('dimension_scores' in evaluation) {
    normalizedDimensions = validateDimensionsSection(evaluation.dimension_scores, errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
      lineNumbersAvailable,
    });
  }

  if ('strengths' in evaluation) {
    validateStrengthsOrWeaknesses(evaluation.strengths, 'strengths', errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('weaknesses' in evaluation) {
    validateStrengthsOrWeaknesses(evaluation.weaknesses, 'weaknesses', errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('technical_findings' in evaluation) {
    validateTechnicalFindings(evaluation.technical_findings, errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
      lineNumbersAvailable,
    });
  }

  if ('improvement_plan' in evaluation) {
    validateImprovementPlan(evaluation.improvement_plan, errors, {
      retrievedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('learning_recommendations' in evaluation) {
    validateLearningRecommendations(evaluation.learning_recommendations, errors);
  }

  if ('interview_preparation' in evaluation) {
    validateInterviewPreparation(evaluation.interview_preparation, errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('resume_readiness' in evaluation) {
    validateResumeReadiness(evaluation.resume_readiness, errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('project_understanding' in evaluation) {
    validateProjectUnderstanding(evaluation.project_understanding, errors, {
      retrievedFilesSet,
      inspectedFilesSet,
      aiSuppliedFilesSet,
    });
  }

  if ('evaluation_confidence' in evaluation) {
    validateEvaluationConfidence(evaluation.evaluation_confidence, errors, {
      allowComputedMetrics,
      maxAllowedConfidence,
    });
  }

  if ('limitations' in evaluation) {
    validateStringArray(evaluation.limitations, 'limitations', errors, {
      itemLabel: 'limitation',
    });
  }

  if (allowBackendInspectionMetadata) {
    for (const metaObjKey of [
      'inspection_metrics',
      'architecture_profile',
      'inspection_completeness',
      'confidence_assessment',
    ]) {
      if (metaObjKey in evaluation && evaluation[metaObjKey] !== null && !isPlainObject(evaluation[metaObjKey])) {
        addError(
          errors,
          metaObjKey,
          'INVALID_OBJECT',
          `${metaObjKey} must be an object or null.`
        );
      }
    }
    if ('inspection_limitations' in evaluation && evaluation.inspection_limitations !== null) {
      validateStringArray(evaluation.inspection_limitations, 'inspection_limitations', errors, {
        itemLabel: 'inspection limitation',
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized_dimensions: errors.length === 0 ? normalizedDimensions : null,
    summary: {
      error_count: errors.length,
      schema_version: typeof evaluation.schema_version === 'string' ? evaluation.schema_version : null,
      checked_dimension_count: Array.isArray(evaluation.dimension_scores)
        ? evaluation.dimension_scores.length
        : 0,
    },
  };
}

/**
 * Throws a structured EvaluationValidationError if validation fails.
 */
function assertValidEvaluationOutput(evaluation, options = {}) {
  const result = validateEvaluationOutput(evaluation, options);
  if (!result.valid) {
    const error = new Error(
      `Evaluation output validation failed with ${result.errors.length} error(s): ${result.errors
        .slice(0, 5)
        .map((e) => `[${e.path}] ${e.message}`)
        .join(' | ')}`
    );
    error.name = 'EvaluationValidationError';
    error.code = 'EVALUATION_VALIDATION_ERROR';
    error.statusCode = 502;
    error.errors = result.errors;
    throw error;
  }
  return result;
}

module.exports = {
  TOP_LEVEL_KEYS,
  AI_EXTENDED_KEYS,
  BACKEND_INSPECTION_METADATA_KEYS,
  PROJECT_UNDERSTANDING_KEYS,
  KEY_FEATURE_STATUSES,
  CONFIDENCE_RANK,
  EVALUATION_STATUSES,
  RESUME_VERIFICATION_STATUSES,
  MIN_OBSERVATION_LENGTH,
  containsSecretLikeValue,
  redactSecrets,
  validateEvidenceItem,
  validateProjectUnderstanding,
  validateEvaluationOutput,
  assertValidEvaluationOutput,
};
