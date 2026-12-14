const axios = require('axios');
const path = require('path');

const MAX_FILES = 14;
const MAX_FILE_CHARS = 6000;
const MAX_TOTAL_CHARS = 35000;
const MAX_README_CHARS = 3500;
const MAX_FOLDER_PATHS = 60;
const MAX_DEPENDENCIES = 60;
const MAX_TEST_FILES = 2;

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', 'out',
  'coverage', 'vendor', '.vercel', '.turbo', '.cache',
  '__pycache__', '.pytest_cache', '.mypy_cache', '.venv', 'venv',
  'target', 'bin', 'obj', '.idea', '.vscode', '.gradle',
  'pods', 'bower_components', 'public', 'assets', 'static', 'images', 'media',
]);

const SKIP_FILES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml',
  'bun.lockb', 'bun.lock', 'poetry.lock', 'cargo.lock',
  'composer.lock', 'gemfile.lock', 'pipfile.lock', 'shrinkwrap.json',
  '.ds_store', 'thumbs.db', 'tsconfig.tsbuildinfo', 'next-env.d.ts',
  '.gitignore', '.gitattributes', '.eslintcache',
]);

const SOURCE_EXTENSIONS = [
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py', '.java', '.kt', '.scala', '.cpp', '.c', '.h', '.hpp',
  '.cs', '.go', '.rs', '.php', '.rb', '.swift', '.dart', '.sh',
  '.sql', '.prisma', '.graphql', '.gql',
  '.vue', '.svelte', '.html', '.css', '.scss',
  '.json', '.yaml', '.yml', '.toml', '.xml', '.tf',
];

const EXTENSIONLESS_IMPORTANT_FILES = new Set([
  'dockerfile', 'procfile', 'gemfile', 'makefile', 'jenkinsfile',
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

const LAYER_SELECTION_ORDER = Object.freeze([
  'manifests',
  'backend',
  'frontend',
  'api',
  'database',
  'testing',
  'ai_ml',
  'mobile',
  'devops',
  'config',
  'other',
]);

function normalizePath(filePath) {
  if (typeof filePath !== 'string') return '';
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').trim();
}

function parseGithubUrl(url) {
  try {
    const parsed = new URL(url);

    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== 'github.com'
    ) {
      return null;
    }

    const parts = parsed.pathname.split('/').filter(Boolean);

    if (parts.length < 2) return null;

    return {
      owner: parts[0],
      repo: parts[1].replace(/\.git$/i, ''),
    };
  } catch {
    return null;
  }
}

function isSafeEnvTemplate(filenameLower) {
  return (
    filenameLower === '.env.example' ||
    filenameLower === '.env.sample' ||
    filenameLower === '.env.template'
  );
}

function isSecretFile(filePathOrName) {
  const lower = normalizePath(filePathOrName).toLowerCase();
  const filename = path.posix.basename(lower);
  if (!filename || isSafeEnvTemplate(filename)) return false;

  const isSourceCodeExt = /\.(js|jsx|mjs|cjs|ts|tsx|py|go|rs|java|kt|cs|rb|php|swift|dart)$/i.test(
    filename
  );

  return (
    filename === '.env' ||
    filename.startsWith('.env.') ||
    filename.includes('.secret') ||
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
    filename === '.pgpass' ||
    filename === '.dockercfg' ||
    filename === 'serviceaccountkey.json' ||
    /^firebase-adminsdk.*\.json$/i.test(filename) ||
    (!isSourceCodeExt &&
      (/^(?:aws[-_]?|firebase[-_]?|google[-_]?|gcp[-_]?|oauth[-_]?)?credentials(?:\.(?:json|txt|ya?ml|xml|ini|cfg|toml))?$/i.test(
        filename
      ) ||
        /^.*[-_]credentials\.(?:json|txt|ya?ml|xml|ini|cfg|toml)$/i.test(filename))) ||
    filename === '.token' ||
    /^(?:access|auth|refresh|oauth|api|bearer|id|secret|session)[_-]?tokens?\.(json|txt|ya?ml|ini|cfg|toml)$/i.test(
      filename
    ) ||
    /^secrets?\.(json|txt|ya?ml|toml|ini|cfg)$/i.test(filename)
  );
}

function isTestFile(filePath) {
  const lower = normalizePath(filePath).toLowerCase();
  const filename = path.posix.basename(lower);
  return (
    /(^|\/)(__tests__|tests?|specs?|e2e)\//.test(lower) ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(filename) ||
    /^test_.*\.(py|js|ts)$/.test(filename) ||
    /_test\.(go|py|rb)$/.test(filename) ||
    /^(jest|vitest|playwright|cypress)\.config\.[a-z]+$/.test(filename)
  );
}

function isReadmeFile(filePath) {
  const filename = path.posix.basename(normalizePath(filePath)).toLowerCase();
  return /^readme(\.[a-z]+)?$/i.test(filename);
}

function isManifestFile(filenameLower) {
  return /^(package\.json|requirements\.txt|pyproject\.toml|setup\.py|go\.mod|cargo\.toml|pom\.xml|build\.gradle(\.kts)?|composer\.json|gemfile|pipfile|pubspec\.yaml|tsconfig\.json)$/.test(
    filenameLower
  );
}

function shouldSkipPath(filePath, { allowReadme = false } = {}) {
  const normalized = normalizePath(filePath);
  if (!normalized) return true;

  const parts = normalized.split('/');
  const filename = parts[parts.length - 1].toLowerCase();

  if (parts.slice(0, -1).some((part) => SKIP_DIRS.has(part.toLowerCase()))) {
    return true;
  }

  if (SKIP_FILES.has(filename)) return true;
  if (isSecretFile(filename)) return true;
  if (!allowReadme && isReadmeFile(normalized)) return true;
  if (BINARY_OR_GENERATED_PATTERNS.some((pattern) => pattern.test(filename))) {
    return true;
  }

  if (
    EXTENSIONLESS_IMPORTANT_FILES.has(filename) ||
    isManifestFile(filename) ||
    isSafeEnvTemplate(filename) ||
    /^dockerfile(\.[a-z0-9_-]+)?$/i.test(filename)
  ) {
    return false;
  }

  return !SOURCE_EXTENSIONS.some((ext) => filename.endsWith(ext));
}

/**
 * Deterministically assigns a single architectural layer when a path matches
 * multiple patterns using explicit precedence:
 * testing > devops > manifests > ai_ml > mobile > database > api > frontend > backend > config > other.
 */
function classifyDiscoveryLayer(filePath) {
  const normalized = normalizePath(filePath);
  const lower = normalized.toLowerCase();
  const filename = path.posix.basename(lower);
  const ext = path.posix.extname(filename);

  // 1. Testing overrides layer/dir hints (e.g., tests/test_api.py, backend/tests/auth.test.js)
  if (isTestFile(lower)) {
    return 'testing';
  }

  // 2. Infrastructure / DevOps
  if (
    /^dockerfile(\.[a-z0-9_-]+)?$/.test(filename) ||
    /^docker-compose(\.[a-z0-9_-]+)?\.ya?ml$/.test(filename) ||
    /(^|\/)\.github\/workflows\//.test(lower) ||
    /^\.gitlab-ci\.ya?ml$/.test(filename) ||
    /^jenkinsfile$/.test(filename) ||
    /^procfile$/.test(filename) ||
    /^(vercel\.json|netlify\.toml|render\.yaml|fly\.toml|railway\.json|nginx\.conf)$/.test(
      filename
    ) ||
    /(^|\/)(k8s|kubernetes|helm|terraform|deploy|infra|infrastructure)\//.test(lower) ||
    ext === '.tf'
  ) {
    return 'devops';
  }

  // 3. Manifests
  if (isManifestFile(filename)) {
    return 'manifests';
  }

  // 4. AI/ML pipelines (explicit AI directories always qualify; generic filenames exclude API route/controller dirs)
  const hasExplicitApiSubdir = /(^|\/)(routes?|controllers?|handlers?|endpoints?|webhooks?|graphql)\//.test(
    lower
  );
  if (
    /(^|\/)(ai|ml|llm|prompts?|rag|embeddings?|inference|training|mlops|agents?)\//.test(
      lower
    ) ||
    (!hasExplicitApiSubdir &&
      /(^|\/)(aihelper|promptbuilder|train|predict|inference|pipeline)\.[a-z0-9]+$/.test(lower))
  ) {
    return 'ai_ml';
  }

  // 5. Mobile
  if (
    /(^|\/)(android|ios|mobile|flutter|screens)\//.test(lower) ||
    ext === '.dart' ||
    ext === '.swift' ||
    /^(androidmanifest\.xml|info\.plist)$/.test(filename)
  ) {
    return 'mobile';
  }

  // 6. Database schemas / models / migrations
  if (
    /(^|\/)(models?|schemas?|entities?|migrations?|seeders?|seeds?|prisma|db|database)\//.test(
      lower
    ) ||
    ext === '.sql' ||
    ext === '.prisma'
  ) {
    return 'database';
  }

  // 7. API routes / controllers / handlers (takes precedence over generic backend/ or Next.js app/pages/api/)
  const isFrontendClientRoot = /(^|\/)(frontend|client|web|ui)\//.test(lower);
  const isNextApiRoute = /(^|\/)(pages|app)\/api\//.test(lower);
  const hasApiDir = /(^|\/)api\//.test(lower);

  if (
    hasExplicitApiSubdir ||
    isNextApiRoute ||
    (hasApiDir && !isFrontendClientRoot) ||
    /(^|\/)integrations?\//.test(lower) ||
    ext === '.graphql' ||
    ext === '.gql' ||
    /^(openapi|swagger)\.(ya?ml|json)$/.test(filename)
  ) {
    return 'api';
  }

  // 8. Frontend UI / client modules (takes precedence over generic services/ inside frontend/)
  if (
    isFrontendClientRoot ||
    /(^|\/)(components?|pages?|views?|hooks?|context|store|styles?)\//.test(lower) ||
    /(^|\/)(src\/)?app\/.*\.(jsx?|tsx?)$/.test(lower) ||
    ['.jsx', '.tsx', '.vue', '.svelte', '.html', '.css', '.scss'].includes(ext)
  ) {
    return 'frontend';
  }

  // 9. Backend runtime, servers, middleware, services, workers
  if (
    /(^|\/)(backend|server|middleware|middlewares|services?|workers?|jobs?)\//.test(lower) ||
    /^(server|index|app|main|manage|wsgi|asgi)\.(js|mjs|cjs|ts|py|go|rs|java|rb|php|cs)$/.test(
      filename
    ) ||
    ['.py', '.go', '.rs', '.java', '.rb', '.php', '.cs'].includes(ext)
  ) {
    return 'backend';
  }

  // 10. Configuration
  if (
    /^(next|vite|webpack|rollup|tailwind|postcss|babel|eslint)\.config\.[a-z]+$/.test(filename) ||
    /^\.(eslintrc|prettierrc|babelrc)(\.[a-z]+)?$/.test(filename) ||
    isSafeEnvTemplate(filename) ||
    ['.json', '.yaml', '.yml', '.toml', '.xml'].includes(ext)
  ) {
    return 'config';
  }

  return 'other';
}

function getFilePriority(filePath) {
  const lower = normalizePath(filePath).toLowerCase();
  const filename = path.posix.basename(lower);

  // Deprioritize example/demo/docs directories so real implementation comes first
  if (/(^|\/)(examples?|demos?|samples?|mocks?|docs?)\//.test(lower)) {
    return 7;
  }

  // 0: Package & dependency manifests
  if (isManifestFile(filename)) {
    return 0;
  }

  // 1: Core application entry points & auth/security boundaries
  if (
    /^(src\/|backend\/|server\/|frontend\/src\/)?(index|server|app|main)\.[jt]sx?$/.test(lower) ||
    /^(src\/)?(main|app|manage|wsgi|asgi)\.py$/.test(lower) ||
    /^(frontend\/)?(src\/)?app\/(layout|page)\.[jt]sx?$/.test(lower) ||
    /^(main|lib)\.(go|rs|java|c|cpp|dart)$/.test(filename) ||
    /(auth|middleware\/.*auth|login|oauth|jwt|rbac)/.test(lower)
  ) {
    return 1;
  }

  // 2: Routes, controllers, services, API handlers, dashboard pages, AI/business engines
  if (
    /(^|\/)(routes?|controllers?|services?|handlers?|endpoints?|api|evaluation-engine|prompts?|inference|integrations?)\//.test(
      lower
    ) ||
    /^(frontend\/)?(src\/)?app\/.*\/(dashboard\/.*|page)\.[jt]sx?$/.test(lower) ||
    /(^|\/)dashboard(\/|$)/.test(lower)
  ) {
    return 2;
  }

  // 3: Models, schemas, database
  if (
    /(^|\/)(models?|schemas?|entities?|migrations?|prisma|db|database)\//.test(lower) ||
    /\.(prisma|sql)$/i.test(filename)
  ) {
    return 3;
  }

  // 4: Components, pages, hooks, middleware, utils, mobile/AI code
  if (
    /(^|\/)(components?|pages?|views?|context|hooks?|middleware|utils?|lib|helpers?|screens?|ai|ml)\//.test(
      lower
    )
  ) {
    return 4;
  }

  // 5: Infrastructure/deployment configs & representative test files
  if (classifyDiscoveryLayer(lower) === 'devops' || isTestFile(lower)) {
    return 5;
  }

  // 6: Other application code
  if (!/\.(css|scss|html|json|yaml|yml|toml|xml)$/i.test(filename)) {
    return 6;
  }

  // 7: Styles, markup, secondary config files
  return 7;
}

function compareFilesByPriority(a, b) {
  const priorityDiff = getFilePriority(a) - getFilePriority(b);
  if (priorityDiff !== 0) return priorityDiff;

  const depthDiff = a.split('/').length - b.split('/').length;
  if (depthDiff !== 0) return depthDiff;

  return a.localeCompare(b);
}

/**
 * Summarizes all discovered candidate layers independently of user role.
 */
function detectRepositoryLayers(allFiles) {
  const layers = {};
  for (const layer of LAYER_SELECTION_ORDER) {
    layers[layer] = [];
  }

  const seen = new Set();
  for (const rawPath of Array.isArray(allFiles) ? allFiles : []) {
    const normalized = normalizePath(rawPath);
    if (!normalized || seen.has(normalized) || shouldSkipPath(normalized)) continue;
    seen.add(normalized);
    const layer = classifyDiscoveryLayer(normalized);
    layers[layer].push(normalized);
  }

  const counts = {};
  let totalCandidates = 0;
  for (const layer of LAYER_SELECTION_ORDER) {
    layers[layer].sort(compareFilesByPriority);
    counts[layer] = layers[layer].length;
    totalCandidates += layers[layer].length;
  }

  return {
    layers,
    counts,
    totalCandidates,
  };
}

/**
 * Selects a bounded, role-independent, cross-layer sample of repository files.
 * Pass 1 guarantees top representation from each present architectural layer;
 * Pass 2 fills remaining slots by global structural importance.
 */
function selectRelevantFiles(allFiles, options = {}) {
  const maxFiles =
    Number.isInteger(options.maxFiles) && options.maxFiles > 0 ? options.maxFiles : MAX_FILES;
  const maxTestFiles =
    Number.isInteger(options.maxTestFiles) && options.maxTestFiles >= 0
      ? options.maxTestFiles
      : MAX_TEST_FILES;

  const { layers } = detectRepositoryLayers(allFiles);
  const candidates = LAYER_SELECTION_ORDER.flatMap((layer) => layers[layer]).sort(
    compareFilesByPriority
  );

  const selected = [];
  const selectedSet = new Set();
  let testFilesIncluded = 0;

  function tryAdd(filePath) {
    if (selected.length >= maxFiles || selectedSet.has(filePath)) return false;
    if (isTestFile(filePath)) {
      if (testFilesIncluded >= maxTestFiles) return false;
      testFilesIncluded += 1;
    }
    selectedSet.add(filePath);
    selected.push(filePath);
    return true;
  }

  // Pass 1: Cross-layer representation (never let one layer starve others)
  for (const layer of LAYER_SELECTION_ORDER) {
    if (selected.length >= maxFiles) break;
    const layerCandidates = layers[layer];
    if (!layerCandidates || layerCandidates.length === 0) continue;

    for (const candidate of layerCandidates) {
      if (tryAdd(candidate)) {
        break;
      }
    }
  }

  // Pass 2: Deepen coverage in priority order across all candidates
  for (const candidate of candidates) {
    if (selected.length >= maxFiles) break;
    tryAdd(candidate);
  }

  return selected;
}

function trimCodePreservingSections(content, maxChars) {
  if (!content || content.length <= maxChars) {
    return content;
  }

  const marker = '\n\n/* ... [truncated middle section to fit analysis budget] ... */\n\n';
  const available = Math.max(0, maxChars - marker.length);
  const headChars = Math.floor(available * 0.75);
  const tailChars = available - headChars;

  const head = content.slice(0, headChars);
  const tail = tailChars > 100 ? content.slice(content.length - tailChars) : '';

  return tail ? `${head}${marker}${tail}` : content.slice(0, maxChars);
}

function buildFolderStructureSample(allFiles) {
  const cleanPaths = (Array.isArray(allFiles) ? allFiles : [])
    .map(normalizePath)
    .filter((filePath) => {
      if (!filePath) return false;
      const parts = filePath.split('/');
      const filename = parts[parts.length - 1].toLowerCase();
      if (parts.slice(0, -1).some((part) => SKIP_DIRS.has(part.toLowerCase()))) return false;
      if (isSecretFile(filename)) return false;
      if (BINARY_OR_GENERATED_PATTERNS.some((pattern) => pattern.test(filename))) return false;
      return true;
    })
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

  return cleanPaths.slice(0, MAX_FOLDER_PATHS);
}

function extractDependenciesSummary(sourceFiles) {
  const combined = {};
  const addDep = (name, version) => {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName || Object.keys(combined).length >= MAX_DEPENDENCIES) return;
    if (!(cleanName in combined)) {
      combined[cleanName] = typeof version === 'string' && version.trim() ? version.trim() : '*';
    }
  };

  for (const file of Array.isArray(sourceFiles) ? sourceFiles : []) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string') continue;
    const filename = path.posix.basename(normalizePath(file.path)).toLowerCase();

    if (filename === 'package.json') {
      try {
        const pkg = JSON.parse(file.content);
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        for (const [name, version] of Object.entries(deps)) {
          addDep(name, version);
        }
      } catch {
        // Ignore invalid or truncated package.json
      }
    } else if (filename === 'requirements.txt') {
      for (const rawLine of file.content.split(/\r?\n/)) {
        const line = rawLine.replace(/#.*$/, '').trim();
        if (!line || line.startsWith('-')) continue;
        const match = line.match(/^([A-Za-z0-9_.-]+(?:\[[^\]]+\])?)\s*([=<>!~].+)?$/);
        if (match) {
          addDep(match[1], match[2] || '*');
        }
      }
    } else if (filename === 'go.mod') {
      let inRequireBlock = false;
      for (const rawLine of file.content.split(/\r?\n/)) {
        const line = rawLine.replace(/\/\/.*$/, '').trim();
        if (!line) continue;
        if (/^require\s*\($/.test(line)) {
          inRequireBlock = true;
          continue;
        }
        if (inRequireBlock && line === ')') {
          inRequireBlock = false;
          continue;
        }
        const reqMatch = inRequireBlock
          ? line.match(/^([^\s]+)\s+([^\s]+)$/)
          : line.match(/^require\s+([^\s]+)\s+([^\s]+)$/);
        if (reqMatch) {
          addDep(reqMatch[1], reqMatch[2]);
        }
      }
    } else if (filename === 'pyproject.toml' || filename === 'cargo.toml') {
      for (const rawLine of file.content.split(/\r?\n/)) {
        const line = rawLine.replace(/#.*$/, '').trim();
        const quotedPkg = line.match(/^["']([A-Za-z0-9_.-]+)([=<>!~][^"']*)?["'],?$/);
        if (quotedPkg) {
          addDep(quotedPkg[1], quotedPkg[2] || '*');
          continue;
        }
        const tomlKv = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*["']([^"']+)["']$/);
        if (
          tomlKv &&
          !['name', 'version', 'edition', 'description', 'requires-python', 'license'].includes(
            tomlKv[1].toLowerCase()
          )
        ) {
          addDep(tomlKv[1], tomlKv[2]);
        }
      }
    } else if (filename === 'pubspec.yaml') {
      let inDeps = false;
      for (const rawLine of file.content.split(/\r?\n/)) {
        if (/^(dependencies|dev_dependencies)\s*:/.test(rawLine)) {
          inDeps = true;
          continue;
        }
        if (inDeps && /^[A-Za-z0-9_-]+\s*:/.test(rawLine)) {
          inDeps = false;
          continue;
        }
        if (inDeps) {
          const match = rawLine.match(/^\s{2}([A-Za-z0-9_-]+)\s*:\s*([^\s#]+)?/);
          if (match && match[1] !== 'sdk') {
            addDep(match[1], match[2] || '*');
          }
        }
      }
    }
  }

  return combined;
}

async function fetchRepoData(githubUrl) {
  const repoInfo = parseGithubUrl(githubUrl);

  if (!repoInfo) {
    const err = new Error('Invalid GitHub repository URL.');
    err.statusCode = 400;
    throw err;
  }

  const { owner, repo } = repoInfo;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ProjectLens',
  };

  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const baseUrl = `https://api.github.com/repos/${owner}/${repo}`;

    // 1. Fetch repository metadata
    const repoResponse = await axios.get(baseUrl, {
      headers,
      timeout: 15000,
    });

    const repoDetails = repoResponse.data;
    const branch = repoDetails.default_branch;

    // 2. Fetch README separately with strict character limit
    let readme = '';
    try {
      const response = await axios.get(`${baseUrl}/readme`, {
        headers,
        timeout: 15000,
      });

      const fullReadme = Buffer.from(response.data.content, 'base64').toString('utf8');
      readme = fullReadme.slice(0, MAX_README_CHARS);
    } catch {
      readme = 'README not available.';
    }

    // 3. Fetch latest commit SHA on default branch (distinct from Git tree SHA)
    let commitSha = null;
    try {
      const commitRes = await axios.get(`${baseUrl}/commits/${encodeURIComponent(branch)}`, {
        headers,
        timeout: 10000,
      });
      if (typeof commitRes.data?.sha === 'string' && commitRes.data.sha.trim()) {
        commitSha = commitRes.data.sha.trim();
      }
    } catch {
      commitSha = null;
    }

    // 4. Fetch repository file tree
    const treeResponse = await axios.get(
      `${baseUrl}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers, timeout: 20000 }
    );

    const tree = treeResponse.data.tree || [];
    const treeTruncated = Boolean(treeResponse.data.truncated);
    const treeSha =
      typeof treeResponse.data.sha === 'string' && treeResponse.data.sha.trim()
        ? treeResponse.data.sha.trim()
        : null;

    if (treeTruncated) {
      console.warn('GitHub tree was truncated. Some files may be missing.');
    }

    const allFiles = tree
      .filter((item) => item.type === 'blob')
      .map((item) => item.path);

    // 4. Broad, role-independent, layer-balanced source-file selection
    const discoveredLayers = detectRepositoryLayers(allFiles);
    const selectedFiles = selectRelevantFiles(allFiles);

    // 5. Fetch selected source files within strict size limits
    const sourceFiles = [];
    let totalChars = 0;

    for (const filePath of selectedFiles) {
      if (totalChars >= MAX_TOTAL_CHARS) break;

      try {
        const rawUrl =
          `https://raw.githubusercontent.com/${owner}/${repo}/` +
          `${encodeURIComponent(branch)}/${filePath.split('/').map(encodeURIComponent).join('/')}`;

        const response = await axios.get(rawUrl, {
          headers: {
            'User-Agent': 'ProjectLens',
          },
          timeout: 15000,
          responseType: 'text',
          transformResponse: [(data) => data],
          maxContentLength: 200000,
        });

        if (typeof response.data !== 'string') continue;

        const remaining = MAX_TOTAL_CHARS - totalChars;
        const maxAllowedForFile = Math.min(MAX_FILE_CHARS, remaining);
        if (maxAllowedForFile < 150) break;

        const content = trimCodePreservingSections(response.data, maxAllowedForFile);

        if (!content.trim()) continue;

        sourceFiles.push({
          path: filePath,
          content,
        });

        totalChars += content.length;
      } catch (error) {
        console.warn(`Could not fetch ${filePath}:`, error.message);
      }
    }

    // 6. Extract package dependencies cleanly across supported manifests
    let dependencies = extractDependenciesSummary(sourceFiles);

    // Fallback: if no manifest dependencies extracted yet and root package.json exists
    if (Object.keys(dependencies).length === 0 && allFiles.includes('package.json')) {
      try {
        const pkgRes = await axios.get(`${baseUrl}/contents/package.json`, {
          headers,
          timeout: 10000,
        });
        const pkgContent = Buffer.from(pkgRes.data.content, 'base64').toString('utf8');
        const pkgData = JSON.parse(pkgContent);
        const merged = { ...pkgData.dependencies, ...pkgData.devDependencies };
        for (const [name, version] of Object.entries(merged).slice(0, MAX_DEPENDENCIES)) {
          dependencies[name] = version;
        }
      } catch {
        // Ignore if unreadable
      }
    }

    const folderStructure = buildFolderStructureSample(allFiles);

    console.log(
      `[GitHub Extraction] repo=${owner}/${repo} | totalRepoFiles=${allFiles.length} | selectedFiles=${sourceFiles.length} | sourceChars=${totalChars} | readmeChars=${readme.length} | files=${JSON.stringify(sourceFiles.map((f) => f.path))}`
    );

    return {
      name: repoDetails.name,
      description: repoDetails.description,
      language: repoDetails.language,
      stars: repoDetails.stargazers_count,
      defaultBranch: branch,
      commitSha,
      treeSha,
      readme,
      dependencies,
      folderStructure,
      sourceFiles,
      allFiles,
      treeTruncated,
      discoveredLayers: discoveredLayers.counts,
      totalFiles: allFiles.length,
      analyzedFiles: sourceFiles.length,
      totalSourceChars: totalChars,
    };
  } catch (error) {
    console.error('GitHub fetch error:', error.response?.data || error.message);

    if (error.response?.status === 404) {
      const err = new Error('Repository not found or not publicly accessible.');
      err.statusCode = 404;
      throw err;
    }

    if (error.response?.status === 403) {
      const err = new Error('GitHub API rate limit exceeded. Configure GITHUB_TOKEN.');
      err.statusCode = 429;
      throw err;
    }

    const err = new Error('Failed to fetch repository data.');
    err.statusCode = 502;
    throw err;
  }
}

module.exports = {
  fetchRepoData,
  parseGithubUrl,
  selectRelevantFiles,
  detectRepositoryLayers,
  classifyDiscoveryLayer,
  extractDependenciesSummary,
  shouldSkipPath,
  isSecretFile,
  isSafeEnvTemplate,
  isReadmeFile,
  getFilePriority,
  trimCodePreservingSections,
  LAYER_SELECTION_ORDER,
  LIMITS: {
    MAX_FILES,
    MAX_FILE_CHARS,
    MAX_TOTAL_CHARS,
    MAX_README_CHARS,
    MAX_FOLDER_PATHS,
    MAX_DEPENDENCIES,
    MAX_TEST_FILES,
  },
};
