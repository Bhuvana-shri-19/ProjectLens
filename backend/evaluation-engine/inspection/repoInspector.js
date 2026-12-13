/**
 * ProjectLens Evaluation Engine — Repository Inspection Engine
 *
 * Performs security-aware inspection, classification, secret scanning,
 * coverage accounting, and trusted path extraction over repository data
 * without exposing credentials or excluded file contents.
 *
 * Reuses retrieval limits and helpers from backend/utils/githubHelper.js and
 * secret-detection primitives from evaluationValidator.js without modifying them.
 */

const path = require('path');
const {
  fetchRepoData,
  selectRelevantFiles,
  shouldSkipPath,
  LIMITS,
} = require('../../utils/githubHelper');
const {
  containsSecretLikeValue,
  redactSecrets,
} = require('../validators/evaluationValidator');

const FILE_CATEGORIES = Object.freeze([
  'Frontend',
  'Backend',
  'Database',
  'API / integrations',
  'Testing',
  'Configuration',
  'Documentation',
  'Infrastructure / deployment',
  'Other',
]);

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  '.vercel',
  '.turbo',
  '.cache',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.venv',
  'venv',
  'target',
  'bin',
  'obj',
  '.idea',
  '.vscode',
  '.gradle',
  'pods',
  'bower_components',
  'public',
  'assets',
  'static',
  'images',
  'media',
]);

const LOCK_OR_META_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'bun.lock',
  'poetry.lock',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  'pipfile.lock',
  'shrinkwrap.json',
  '.ds_store',
  'thumbs.db',
  'tsconfig.tsbuildinfo',
  'next-env.d.ts',
  '.gitignore',
  '.gitattributes',
  '.eslintcache',
]);

const BINARY_OR_GENERATED_PATTERNS = [
  /\.min\.(js|css)$/i,
  /\.bundle\.(js|css)$/i,
  /\.chunk\.(js|css)$/i,
  /\.map$/i,
  /\.d\.ts$/i,
  /\.(png|jpe?g|gif|webp|svg|ico|bmp|tiff)$/i,
  /\.(mp4|mov|avi|mkv|webm|mp3|wav|ogg|flac)$/i,
  /\.(woff2?|ttf|eot|otf)$/i,
  /\.(pdf|zip|tar|gz|rar|7z|exe|dll|so|dylib|wasm|pyc|class|jar|sqlite|sqlite3|db)$/i,
];

const EXTRA_SECRET_PATTERNS = [
  {
    type: 'credential_url',
    regex: /\b(?:amqp|https?|ftp|mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^:\s"'`<>]+:[^@\s"'`<>]+@/i,
  },
  {
    type: 'password_assignment',
    regex: /\b(?:password|passwd|pwd|db_password|db_pass|api_secret|client_secret|signing_secret|secret_token|access_token)\b\s*[:=]\s*["'`](?!your[_-]|example|placeholder|changeme|<|\$\{)([^\s"'`]{6,})["'`]/i,
  },
  {
    type: 'private_key_material',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
];

const EXTENSION_LANGUAGE_MAP = Object.freeze({
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.py': 'Python',
  '.java': 'Java',
  '.kt': 'Kotlin',
  '.scala': 'Scala',
  '.go': 'Go',
  '.rs': 'Rust',
  '.php': 'PHP',
  '.rb': 'Ruby',
  '.swift': 'Swift',
  '.cs': 'C#',
  '.cpp': 'C++',
  '.c': 'C',
  '.h': 'C/C++',
  '.hpp': 'C++',
  '.sql': 'SQL',
  '.html': 'HTML',
  '.css': 'CSS',
  '.scss': 'SCSS',
  '.vue': 'Vue',
  '.svelte': 'Svelte',
});

const TRUNCATION_MARKER = '/* ... [truncated middle section to fit analysis budget] ... */';

function normalizeRepoPath(filePath) {
  if (typeof filePath !== 'string') return '';
  return filePath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function getFileExtension(filePath) {
  const base = path.posix.basename(normalizeRepoPath(filePath));
  if (!base) return '';
  if (base.startsWith('.') && base.indexOf('.', 1) === -1) {
    return base.toLowerCase();
  }
  return path.posix.extname(base).toLowerCase();
}

function isReadmePath(filePath) {
  const filename = path.posix.basename(normalizeRepoPath(filePath)).toLowerCase();
  return /^readme(\.[a-z0-9]+)?$/i.test(filename);
}

function isSafeEnvTemplate(filenameLower) {
  return (
    filenameLower === '.env.example' ||
    filenameLower === '.env.sample' ||
    filenameLower === '.env.template'
  );
}

function isSensitiveFilePath(filePath) {
  const normalized = normalizeRepoPath(filePath).toLowerCase();
  const filename = path.posix.basename(normalized);
  if (!filename || isSafeEnvTemplate(filename)) return false;

  if (
    filename === '.env' ||
    filename.startsWith('.env.') ||
    filename.includes('.secret') ||
    filename === 'secrets.json' ||
    filename === 'secrets.yaml' ||
    filename === 'secrets.yml' ||
    filename.endsWith('.pem') ||
    filename.endsWith('.key') ||
    filename.endsWith('.p12') ||
    filename.endsWith('.pfx') ||
    filename.endsWith('.crt') ||
    filename.endsWith('.cer') ||
    filename.endsWith('.der') ||
    filename.endsWith('.jks') ||
    filename.startsWith('id_rsa') ||
    filename.startsWith('id_ed25519') ||
    filename.startsWith('id_ecdsa') ||
    filename.startsWith('id_dsa') ||
    filename === '.htpasswd' ||
    filename === '.netrc' ||
    filename === '.npmrc' ||
    filename === '.pypirc' ||
    filename === 'serviceaccountkey.json' ||
    filename.includes('credentials')
  ) {
    return true;
  }

  // Non-code credential/token data files (e.g., token.json, access_token.txt)
  if (
    /^(?:access_)?tokens?\.(json|txt|ya?ml|ini|cfg)$/i.test(filename) ||
    /^secrets?\.(json|txt|ya?ml|toml|ini|cfg)$/i.test(filename)
  ) {
    return true;
  }

  return false;
}

function isDependencyOrBuildPath(filePath) {
  const parts = normalizeRepoPath(filePath).split('/');
  return parts.slice(0, -1).some((part) => SKIP_DIRS.has(part.toLowerCase()));
}

function isBinaryOrGeneratedPath(filePath) {
  const filename = path.posix.basename(normalizeRepoPath(filePath)).toLowerCase();
  return BINARY_OR_GENERATED_PATTERNS.some((pattern) => pattern.test(filename));
}

function isBinaryContent(content) {
  if (typeof content !== 'string' || content.length === 0) return false;
  if (content.includes('\u0000')) return true;

  let suspiciousCount = 0;
  const sampleLen = Math.min(content.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    const code = content.charCodeAt(i);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 65533) {
      suspiciousCount += 1;
    }
  }
  return suspiciousCount / sampleLen > 0.1;
}

function classifyExclusion(filePath, { isRetrieved = false } = {}) {
  const normalized = normalizeRepoPath(filePath);
  const filename = path.posix.basename(normalized).toLowerCase();

  if (isSensitiveFilePath(normalized)) {
    return {
      exclusion_type: 'sensitive_file',
      reason: 'Sensitive environment, private key, certificate, token, or credential file excluded by security policy.',
    };
  }
  if (isDependencyOrBuildPath(normalized)) {
    return {
      exclusion_type: 'dependency_or_build',
      reason: 'Dependency, version-control, static asset, or generated build directory excluded from inspection.',
    };
  }
  if (LOCK_OR_META_FILES.has(filename)) {
    return {
      exclusion_type: 'lock_or_metadata',
      reason: 'Lockfile, cache, or repository metadata file excluded from source inspection.',
    };
  }
  if (isBinaryOrGeneratedPath(normalized)) {
    return {
      exclusion_type: 'binary_or_generated',
      reason: 'Binary, media, archive, compiled artifact, or generated bundle file excluded from inspection.',
    };
  }
  if (!isRetrieved && shouldSkipPath(normalized)) {
    return {
      exclusion_type: 'unsupported_extension',
      reason: 'File type outside supported source and configuration inspection extensions.',
    };
  }
  return null;
}

function scanTextForSecrets(text) {
  if (typeof text !== 'string' || !text) {
    return { hasSecret: false, categories: [] };
  }

  const categories = new Set();

  if (containsSecretLikeValue(text)) {
    if (/-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/.test(text)) {
      categories.add('private_key_material');
    }
    if (/\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^:\s"'`]+:[^@\s"'`]+@/i.test(text)) {
      categories.add('credential_url');
    }
    if (/\bBearer\s+[A-Za-z0-9\-_.]{20,}\b/i.test(text) || /\beyJ[A-Za-z0-9_-]{10,}\./.test(text)) {
      categories.add('access_token');
    }
    if (
      /\b(?:gsk_|sk-(?:proj-)?|ghp_|gho_|ghu_|ghs_|github_pat_|AKIA|AIza|xox[baprs]-|[sr]k_(?:live|test)_)/.test(
        text
      )
    ) {
      categories.add('api_key_or_token');
    }
    if (
      /\b(?:GROQ_API_KEY|OPENAI_API_KEY|GITHUB_TOKEN|JWT_SECRET|MONGODB_URI|MONGO_URI|DATABASE_URL|AWS_SECRET_ACCESS_KEY|AUTH_SECRET|PRIVATE_KEY|SECRET_KEY)\s*[:=]/i.test(
        text
      )
    ) {
      categories.add('hardcoded_secret_assignment');
    }
    if (categories.size === 0) {
      categories.add('suspected_secret');
    }
  }

  for (const rule of EXTRA_SECRET_PATTERNS) {
    if (rule.regex.test(text)) {
      categories.add(rule.type);
    }
  }

  return {
    hasSecret: categories.size > 0,
    categories: Array.from(categories),
  };
}

function redactAllSecrets(text) {
  if (typeof text !== 'string') return '';
  let sanitized = redactSecrets(text);
  for (const rule of EXTRA_SECRET_PATTERNS) {
    const flags = rule.regex.flags.includes('g')
      ? rule.regex.flags
      : `${rule.regex.flags}g`;
    if (rule.type === 'password_assignment') {
      sanitized = sanitized.replace(
        new RegExp(rule.regex.source, flags),
        (match, capturedSecret) =>
          capturedSecret ? match.replace(capturedSecret, '[REDACTED_SECRET]') : '[REDACTED_SECRET]'
      );
    } else {
      sanitized = sanitized.replace(new RegExp(rule.regex.source, flags), '[REDACTED_SECRET]');
    }
  }
  return sanitized;
}

function classifyFilePath(filePath) {
  const normalized = normalizeRepoPath(filePath);
  const lower = normalized.toLowerCase();
  const filename = path.posix.basename(lower);
  const ext = getFileExtension(lower);

  // 1. Testing
  if (
    /(^|\/)(__tests__|tests?|specs?|e2e)\//.test(lower) ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(filename) ||
    /^test_.*\.(py|js|ts)$/.test(filename) ||
    /_test\.(go|py|rb)$/.test(filename) ||
    /^(jest|vitest|playwright|cypress)\.config\.[a-z]+$/.test(filename)
  ) {
    return {
      category: 'Testing',
      reason: 'Classified by test directory or test/spec filename convention.',
    };
  }

  // 2. Documentation
  if (
    isReadmePath(normalized) ||
    ext === '.md' ||
    ext === '.mdx' ||
    ext === '.rst' ||
    /(^|\/)(docs?|documentation)\//.test(lower) ||
    /^(changelog|contributing|license|authors|code_of_conduct)(\.[a-z]+)?$/.test(filename)
  ) {
    return {
      category: 'Documentation',
      reason: 'Classified by documentation filename, directory, or markdown extension.',
    };
  }

  // 3. Infrastructure / deployment
  if (
    /^dockerfile(\.[a-z0-9_-]+)?$/.test(filename) ||
    /^docker-compose(\.[a-z0-9_-]+)?\.ya?ml$/.test(filename) ||
    /(^|\/)\.github\/workflows\//.test(lower) ||
    /^\.gitlab-ci\.ya?ml$/.test(filename) ||
    /^jenkinsfile$/.test(filename) ||
    /^procfile$/.test(filename) ||
    /^(vercel\.json|netlify\.toml|render\.yaml|fly\.toml|railway\.json|nginx\.conf)$/.test(filename) ||
    /(^|\/)(k8s|kubernetes|helm|terraform|deploy|infra|infrastructure)\//.test(lower) ||
    ext === '.tf'
  ) {
    return {
      category: 'Infrastructure / deployment',
      reason: 'Classified by container, CI/CD, or deployment configuration path.',
    };
  }

  // 4. Database
  if (
    /(^|\/)(models?|schemas?|entities|migrations?|seeders?|seeds?|prisma|db|database)\//.test(lower) ||
    ext === '.sql' ||
    ext === '.prisma'
  ) {
    return {
      category: 'Database',
      reason: 'Classified by database/schema directory or query/schema file extension.',
    };
  }

  // 5. API / integrations
  if (
    /(^|\/)(routes?|controllers?|handlers?|endpoints?|api|integrations?|webhooks?|graphql)\//.test(lower) ||
    ext === '.graphql' ||
    ext === '.gql' ||
    /^(openapi|swagger)\.(ya?ml|json)$/.test(filename)
  ) {
    return {
      category: 'API / integrations',
      reason: 'Classified by API/route/controller/integration path or API schema extension.',
    };
  }

  // 6. Configuration (manifests and project config files)
  if (
    /^(package\.json|tsconfig\.json|jsconfig\.json|requirements\.txt|pyproject\.toml|setup\.py|go\.mod|cargo\.toml|pom\.xml|build\.gradle|composer\.json|gemfile|pipfile|\.env\.example|\.env\.sample|\.env\.template)$/.test(
      filename
    ) ||
    /^(next|vite|webpack|rollup|tailwind|postcss|babel|eslint)\.config\.[a-z]+$/.test(filename) ||
    /^\.(eslintrc|prettierrc|babelrc)(\.[a-z]+)?$/.test(filename) ||
    ['.json', '.yaml', '.yml', '.toml', '.ini', '.cfg'].includes(ext)
  ) {
    return {
      category: 'Configuration',
      reason: 'Classified by manifest or structured configuration file path/extension.',
    };
  }

  // 7. Frontend
  if (
    /(^|\/)(frontend|client|web|ui|components?|pages?|views?|hooks?|styles?)\//.test(lower) ||
    /(^|\/)(src\/)?app\/.*\.(jsx?|tsx?)$/.test(lower) ||
    ['.jsx', '.tsx', '.vue', '.svelte', '.html', '.css', '.scss', '.sass', '.less'].includes(ext)
  ) {
    return {
      category: 'Frontend',
      reason: 'Classified by frontend directory structure or UI/stylesheet file extension.',
    };
  }

  // 8. Backend
  if (
    /(^|\/)(backend|server|middleware|middlewares|services?|workers?|jobs?)\//.test(lower) ||
    /^(server|index|app)\.(js|ts|py|go|rs|rb|php|cs|java)$/.test(filename) ||
    /^(main|manage|wsgi|asgi)\.(py|go|rs|java)$/.test(filename) ||
    ['.py', '.go', '.rs', '.java', '.rb', '.php', '.cs'].includes(ext)
  ) {
    return {
      category: 'Backend',
      reason: 'Classified by server-side directory or backend runtime file extension.',
    };
  }

  return {
    category: 'Other',
    reason: 'General source or utility file not tied to a single specialized layer by path alone.',
  };
}

function getPriorityTier(filePath) {
  const lower = normalizeRepoPath(filePath).toLowerCase();
  const filename = path.posix.basename(lower);

  if (
    filename === 'package.json' ||
    filename === 'requirements.txt' ||
    filename === 'pyproject.toml' ||
    filename === 'go.mod' ||
    filename === 'cargo.toml'
  ) {
    return 0;
  }
  if (/^(src\/|backend\/|server\/|frontend\/src\/)?(index|server|app|main)\.[jt]sx?$/.test(lower)) {
    return 1;
  }
  if (/(^|\/)(routes?|controllers?|services?|handlers?|api|endpoints?)\//.test(lower)) {
    return 2;
  }
  if (/(^|\/)(models?|schemas?|entities?|prisma|db|database)\//.test(lower)) {
    return 3;
  }
  if (/(^|\/)(components?|pages?|views?|context|hooks?|middleware|utils?|lib|helpers?)\//.test(lower)) {
    return 4;
  }
  return 5;
}

function parseOwnerAndRepo(repoInput) {
  let owner =
    typeof repoInput.owner === 'string' && repoInput.owner.trim()
      ? repoInput.owner.trim()
      : null;
  let name =
    typeof repoInput.name === 'string' && repoInput.name.trim()
      ? repoInput.name.trim()
      : typeof repoInput.repo === 'string' && repoInput.repo.trim()
      ? repoInput.repo.trim()
      : null;

  const urlStr = repoInput.githubUrl || repoInput.repository_url || null;
  if ((!owner || !name) && typeof urlStr === 'string') {
    try {
      const parsed = new URL(urlStr);
      if (parsed.hostname.toLowerCase() === 'github.com') {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          if (!owner) owner = parts[0];
          if (!name) name = parts[1].replace(/\.git$/i, '');
        }
      }
    } catch {
      // Leave unavailable metadata as null
    }
  }

  return {
    owner,
    name,
    full_name: owner && name ? `${owner}/${name}` : null,
    repository_url: typeof urlStr === 'string' && urlStr.trim() ? urlStr.trim() : null,
  };
}

function createEmptyCategoryMap() {
  const map = {};
  for (const category of FILE_CATEGORIES) {
    map[category] = [];
  }
  return map;
}

function countLines(text) {
  if (typeof text !== 'string' || !text.length) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

/**
 * Inspects repository data deterministically and returns metadata,
 * file classifications, security exclusions, secret findings,
 * trusted retrieved paths, and sanitized content payload.
 *
 * @param {object} repoInput - Repository metadata and retrieved files.
 * @param {object} [options]
 * @param {boolean} [options.lineNumbersAvailable=true] - Whether source retrieval preserves exact line numbers.
 * @param {boolean} [options.allowReadmeInPayload=true] - Include sanitized README when safe.
 * @returns {object} Structured inspection report.
 */
function inspectRepository(repoInput = {}, options = {}) {
  const input = repoInput && typeof repoInput === 'object' ? repoInput : {};
  const lineNumbersOption = options.lineNumbersAvailable !== false;

  const identity = parseOwnerAndRepo(input);
  const defaultBranch =
    typeof input.defaultBranch === 'string' && input.defaultBranch.trim()
      ? input.defaultBranch.trim()
      : typeof input.default_branch === 'string' && input.default_branch.trim()
      ? input.default_branch.trim()
      : null;

  const commitSha =
    typeof input.commitSha === 'string' && input.commitSha.trim()
      ? input.commitSha.trim()
      : typeof input.commit_sha === 'string' && input.commit_sha.trim()
      ? input.commit_sha.trim()
      : null;

  const primaryLanguage =
    typeof input.language === 'string' && input.language.trim()
      ? input.language.trim()
      : null;

  // Discovered files from tree (if available)
  const rawAllFiles = Array.isArray(input.allFiles)
    ? input.allFiles
    : Array.isArray(input.tree)
    ? input.tree.filter((t) => !t || t.type === 'blob').map((t) => (typeof t === 'string' ? t : t.path))
    : null;

  const discoveredPaths = rawAllFiles
    ? Array.from(new Set(rawAllFiles.map(normalizeRepoPath).filter(Boolean)))
    : null;

  const totalFilesDiscovered = discoveredPaths
    ? discoveredPaths.length
    : Number.isInteger(input.totalFiles) && input.totalFiles >= 0
    ? input.totalFiles
    : null;

  // Retrieved source files
  const rawSourceFiles = Array.isArray(input.sourceFiles) ? input.sourceFiles : [];

  const filesInspected = [];
  const filesExcluded = [];
  const excludedPathSet = new Set();
  const inspectedPathSet = new Set();
  const fileCategories = createEmptyCategoryMap();
  const securityFindings = [];
  const payloadSourceFiles = [];
  const limitations = [];
  const extensionCounts = {};
  const detectedLanguageSet = new Set();
  const trackedExtPathSet = new Set();

  if (primaryLanguage) {
    detectedLanguageSet.add(primaryLanguage);
  }

  function recordExclusion(filePath, exclusionType, reason) {
    const normalized = normalizeRepoPath(filePath);
    if (!normalized || excludedPathSet.has(normalized)) return;
    excludedPathSet.add(normalized);
    filesExcluded.push({
      path: normalized,
      exclusion_type: exclusionType,
      reason: redactAllSecrets(reason),
    });
  }

  function trackExtensionAndLanguage(filePath) {
    const normalized = normalizeRepoPath(filePath);
    if (!normalized || trackedExtPathSet.has(normalized)) return;
    trackedExtPathSet.add(normalized);
    const ext = getFileExtension(normalized);
    if (ext) {
      extensionCounts[ext] = (extensionCounts[ext] || 0) + 1;
      if (EXTENSION_LANGUAGE_MAP[ext]) {
        detectedLanguageSet.add(EXTENSION_LANGUAGE_MAP[ext]);
      }
    }
  }

  // Track extensions/languages across discovered paths (excluding sensitive/dependency paths)
  if (discoveredPaths) {
    for (const p of discoveredPaths) {
      if (!isDependencyOrBuildPath(p) && !isBinaryOrGeneratedPath(p)) {
        trackExtensionAndLanguage(p);
      }
    }
  }

  // Screen README safely
  const rawReadme = typeof input.readme === 'string' ? input.readme : '';
  const hasReadme =
    Boolean(rawReadme.trim()) &&
    rawReadme.trim() !== 'README not available.';

  let sanitizedReadme = hasReadme ? rawReadme : '';
  let readmeIncluded = false;
  const readmePath =
    (discoveredPaths && discoveredPaths.find((p) => isReadmePath(p))) || 'README.md';

  if (hasReadme) {
    const readmeSecretCheck = scanTextForSecrets(rawReadme);
    if (readmeSecretCheck.hasSecret) {
      securityFindings.push({
        file_path: readmePath,
        finding_type: 'suspected_secret_in_readme',
        categories: readmeSecretCheck.categories,
        severity: 'high',
        action_taken: 'redacted_and_excluded',
        reason: `Detected suspected secret pattern(s) (${readmeSecretCheck.categories.join(', ')}) in README; raw secret values redacted and excluded from AI payload.`,
      });
      sanitizedReadme = redactAllSecrets(rawReadme);
      recordExclusion(
        readmePath,
        'secret_detected',
        'Suspected credential or secret detected in README content; excluded from trusted inspected files.'
      );
    } else if (options.allowReadmeInPayload !== false) {
      readmeIncluded = true;
      const readmeTruncated = rawReadme.length >= LIMITS.MAX_README_CHARS;
      const lineAvailable = lineNumbersOption && !readmeTruncated;
      filesInspected.push({
        path: readmePath,
        extension: getFileExtension(readmePath),
        category: 'Documentation',
        classification_reason: 'Repository README documentation.',
        priority_tier: 3,
        char_count: rawReadme.length,
        line_count: lineAvailable ? countLines(rawReadme) : null,
        truncated: readmeTruncated,
        line_numbers_available: lineAvailable,
      });
      inspectedPathSet.add(readmePath);
      fileCategories.Documentation.push(readmePath);
      trackExtensionAndLanguage(readmePath);
    }
  } else {
    limitations.push('README documentation was unavailable or empty.');
  }

  // Evaluate candidate files from discovered tree
  const candidateFiles = discoveredPaths
    ? discoveredPaths.filter((p) => !shouldSkipPath(p, { allowReadme: false }))
    : null;

  const retrievedPathSet = new Set();
  if (hasReadme) {
    retrievedPathSet.add(readmePath);
  }
  let totalSourceChars = 0;
  let anyFileTruncated = false;

  for (const fileEntry of rawSourceFiles) {
    if (!fileEntry || typeof fileEntry !== 'object') continue;
    const normalizedPath = normalizeRepoPath(fileEntry.path);
    if (!normalizedPath) continue;

    // Respect MAX_TOTAL_CHARS budget compatibility
    const content = typeof fileEntry.content === 'string' ? fileEntry.content : '';
    retrievedPathSet.add(normalizedPath);

    // 1. Security & exclusion checks even if caller passed path in sourceFiles
    const exclusion = classifyExclusion(normalizedPath, { isRetrieved: true });
    if (exclusion && !isReadmePath(normalizedPath)) {
      recordExclusion(normalizedPath, exclusion.exclusion_type, exclusion.reason);
      if (exclusion.exclusion_type === 'sensitive_file') {
        securityFindings.push({
          file_path: normalizedPath,
          finding_type: 'sensitive_filename',
          categories: ['sensitive_file'],
          severity: 'high',
          action_taken: 'excluded_from_ai_payload',
          reason: exclusion.reason,
        });
      }
      continue;
    }

    // Skip duplicate README if already accounted for above
    if (isReadmePath(normalizedPath)) {
      continue;
    }

    // 2. Empty or binary content check
    if (!content.trim()) {
      recordExclusion(normalizedPath, 'empty_file', 'Retrieved file was empty and excluded.');
      continue;
    }

    if (isBinaryContent(content)) {
      recordExclusion(
        normalizedPath,
        'binary_content',
        'Binary or non-UTF8 control bytes detected in file content; excluded from AI payload.'
      );
      continue;
    }

    // 3. Secret scan before entering AI payload
    const secretScan = scanTextForSecrets(content);
    if (secretScan.hasSecret) {
      securityFindings.push({
        file_path: normalizedPath,
        finding_type: 'suspected_secret',
        categories: secretScan.categories,
        severity: 'high',
        action_taken: 'excluded_from_ai_payload',
        reason: `Suspected secret pattern(s) detected (${secretScan.categories.join(', ')}); file contents excluded from AI payload without exposing secret values.`,
      });
      recordExclusion(
        normalizedPath,
        'secret_detected',
        `Suspected secret or credential pattern (${secretScan.categories.join(', ')}) detected; excluded from AI payload.`
      );
      continue;
    }

    // 4. Budget check (never exceed githubHelper LIMITS without justification)
    if (
      payloadSourceFiles.length >= LIMITS.MAX_FILES ||
      totalSourceChars + content.length > LIMITS.MAX_TOTAL_CHARS
    ) {
      recordExclusion(
        normalizedPath,
        'context_budget_limit',
        'File omitted to stay within existing inspection file count and character budget limits.'
      );
      continue;
    }

    const classification = classifyFilePath(normalizedPath);
    const isTruncated =
      Boolean(fileEntry.truncated) ||
      content.includes(TRUNCATION_MARKER) ||
      content.length >= LIMITS.MAX_FILE_CHARS;
    if (isTruncated) {
      anyFileTruncated = true;
    }

    const fileLineNumbersAvailable = lineNumbersOption && !isTruncated;
    const ext = getFileExtension(normalizedPath);

    trackExtensionAndLanguage(normalizedPath);

    filesInspected.push({
      path: normalizedPath,
      extension: ext,
      category: classification.category,
      classification_reason: classification.reason,
      priority_tier: getPriorityTier(normalizedPath),
      char_count: content.length,
      line_count: fileLineNumbersAvailable ? countLines(content) : null,
      truncated: isTruncated,
      line_numbers_available: fileLineNumbersAvailable,
    });

    inspectedPathSet.add(normalizedPath);
    fileCategories[classification.category].push(normalizedPath);

    payloadSourceFiles.push({
      path: normalizedPath,
      category: classification.category,
      priority_tier: getPriorityTier(normalizedPath),
      char_count: content.length,
      content,
    });

    totalSourceChars += content.length;
  }

  // Account for unretrieved discovered files in files_excluded
  if (discoveredPaths) {
    for (const discoveredPath of discoveredPaths) {
      if (inspectedPathSet.has(discoveredPath) || excludedPathSet.has(discoveredPath)) {
        continue;
      }
      if (isReadmePath(discoveredPath) && readmeIncluded) {
        continue;
      }
      const exclusion = classifyExclusion(discoveredPath);
      if (exclusion) {
        recordExclusion(discoveredPath, exclusion.exclusion_type, exclusion.reason);
        if (exclusion.exclusion_type === 'sensitive_file') {
          securityFindings.push({
            file_path: discoveredPath,
            finding_type: 'sensitive_filename',
            categories: ['sensitive_file'],
            severity: 'high',
            action_taken: 'excluded_from_ai_payload',
            reason: exclusion.reason,
          });
        }
      } else {
        recordExclusion(
          discoveredPath,
          'context_budget_limit',
          'Candidate source file was not retrieved due to repository selection and payload budget limits.'
        );
      }
    }
  }

  const trustedRetrievedPaths = Array.from(inspectedPathSet);
  const overallLineNumbersAvailable =
    lineNumbersOption && trustedRetrievedPaths.length > 0 && !anyFileTruncated;

  // Determine completeness and status honestly
  const treeTruncated = Boolean(input.treeTruncated || input.tree_truncated);
  const candidateCount = candidateFiles ? candidateFiles.length : null;
  const inspectedCodeCount = payloadSourceFiles.length;

  let inspectionStatus = 'completed';
  let isComplete = true;

  if (totalFilesDiscovered === 0 && trustedRetrievedPaths.length === 0) {
    inspectionStatus = 'failed';
    isComplete = false;
    limitations.push('Repository is empty or contains no inspectable source or documentation files.');
  } else if (trustedRetrievedPaths.length === 0) {
    inspectionStatus = 'failed';
    isComplete = false;
    limitations.push('No safe inspectable source or documentation files could be retrieved.');
  } else if (
    treeTruncated ||
    totalFilesDiscovered === null ||
    (candidateCount !== null && inspectedCodeCount < candidateCount) ||
    filesExcluded.some((e) => e.exclusion_type === 'context_budget_limit' || e.exclusion_type === 'secret_detected') ||
    anyFileTruncated
  ) {
    inspectionStatus = 'partial';
    isComplete = false;
  }

  if (treeTruncated) {
    limitations.push('GitHub file tree was truncated; not all repository paths were discovered.');
  }
  if (totalFilesDiscovered === null) {
    limitations.push('Total discovered repository file count was unavailable; full coverage percentage cannot be computed.');
  }
  if (!lineNumbersOption) {
    limitations.push('Source line numbers were unavailable from the retrieval source and are reported as null.');
  } else if (anyFileTruncated) {
    limitations.push('One or more large files were truncated to fit budget limits, so exact full-file line numbers are unavailable for truncated sections.');
  }
  if (filesExcluded.some((e) => e.exclusion_type === 'context_budget_limit')) {
    limitations.push('Only prioritized candidate files within the context budget were inspected.');
  }
  if (filesExcluded.some((e) => e.exclusion_type === 'binary_or_generated' || e.exclusion_type === 'dependency_or_build')) {
    limitations.push('Dependency, build, and binary files were excluded from source code inspection.');
  }
  if (securityFindings.length > 0) {
    limitations.push('Files matching sensitive filenames or suspected secret patterns were excluded from the AI evaluation payload.');
  }
  limitations.push('Automated static pattern checks do not execute code or guarantee that all secrets or vulnerabilities were detected.');

  const coveragePercentage =
    totalFilesDiscovered && totalFilesDiscovered > 0
      ? Math.round(((trustedRetrievedPaths.length / totalFilesDiscovered) * 100 + Number.EPSILON) * 10) / 10
      : null;

  // Sanitize folder structure sample so sensitive paths never appear
  const rawFolderSample = Array.isArray(input.folderStructure) ? input.folderStructure : [];
  const folderStructureSample = rawFolderSample
    .map(normalizeRepoPath)
    .filter((p) => p && !isSensitiveFilePath(p) && !isDependencyOrBuildPath(p) && !isBinaryOrGeneratedPath(p))
    .slice(0, LIMITS.MAX_FOLDER_PATHS);

  // Sanitize dependencies
  const dependencies = {};
  if (input.dependencies && typeof input.dependencies === 'object' && !Array.isArray(input.dependencies)) {
    for (const [depName, depVersion] of Object.entries(input.dependencies).slice(0, LIMITS.MAX_DEPENDENCIES)) {
      if (typeof depName === 'string' && typeof depVersion === 'string') {
        dependencies[depName] = redactAllSecrets(depVersion);
      }
    }
  }

  return {
    repository: {
      owner: identity.owner,
      name: identity.name,
      full_name: identity.full_name,
      description:
        typeof input.description === 'string' && input.description.trim()
          ? redactAllSecrets(input.description.trim())
          : null,
      repository_url: identity.repository_url,
      default_branch: defaultBranch,
      commit_sha: commitSha,
      primary_language: primaryLanguage,
      detected_languages: Array.from(detectedLanguageSet).sort(),
      file_extensions: extensionCounts,
      has_readme: hasReadme,
      readme_chars: hasReadme ? rawReadme.length : 0,
      dependencies_count: Object.keys(dependencies).length,
      dependencies,
      folder_structure_sample: folderStructureSample,
    },
    inspection: {
      inspection_status: inspectionStatus,
      is_complete: isComplete,
      total_files_discovered: totalFilesDiscovered,
      candidate_files_identified: candidateCount,
      retrieved_file_count: retrievedPathSet.size,
      inspected_file_count: filesInspected.length,
      excluded_file_count: filesExcluded.length,
      coverage_percentage: coveragePercentage,
      total_source_chars: totalSourceChars,
      budget_limits: { ...LIMITS },
      tree_truncated: treeTruncated,
      inspected_at: new Date().toISOString(),
    },
    files_inspected: filesInspected,
    files_excluded: filesExcluded,
    file_categories: fileCategories,
    security_findings: securityFindings,
    inspection_limitations: Array.from(new Set(limitations)),
    trusted_retrieved_paths: trustedRetrievedPaths,
    line_numbers_available: overallLineNumbersAvailable,
    // File contents kept strictly separate from inspection metadata
    content_payload: {
      readme: readmeIncluded ? sanitizedReadme : null,
      source_files: payloadSourceFiles,
    },
  };
}

/**
 * Fetches a GitHub repository via existing githubHelper.js and produces a
 * structured inspection report.
 */
async function inspectGithubRepository(githubUrl, options = {}) {
  const fetcher = typeof options.fetcher === 'function' ? options.fetcher : fetchRepoData;
  try {
    const repoData = await fetcher(githubUrl);
    return inspectRepository(
      {
        ...repoData,
        githubUrl,
      },
      options
    );
  } catch (err) {
    const safeError = new Error(redactAllSecrets(err?.message || 'Failed to inspect GitHub repository.'));
    safeError.statusCode = err?.statusCode || 502;
    throw safeError;
  }
}

module.exports = {
  FILE_CATEGORIES,
  LIMITS,
  selectRelevantFiles,
  normalizeRepoPath,
  isSensitiveFilePath,
  isDependencyOrBuildPath,
  isBinaryOrGeneratedPath,
  isBinaryContent,
  scanTextForSecrets,
  redactAllSecrets,
  classifyFilePath,
  inspectRepository,
  inspectGithubRepository,
};
