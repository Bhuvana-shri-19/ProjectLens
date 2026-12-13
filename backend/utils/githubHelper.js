const axios = require('axios');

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
  'pods', 'bower_components', 'public', 'assets', 'static', 'images', 'media'
]);

const SKIP_FILES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml',
  'bun.lockb', 'bun.lock', 'poetry.lock', 'cargo.lock',
  'composer.lock', 'gemfile.lock', 'pipfile.lock', 'shrinkwrap.json',
  '.ds_store', 'thumbs.db', 'tsconfig.tsbuildinfo', 'next-env.d.ts',
  '.gitignore', '.gitattributes', '.eslintcache'
]);

const SOURCE_EXTENSIONS = [
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py', '.java', '.kt', '.scala', '.cpp', '.c', '.h', '.hpp',
  '.cs', '.go', '.rs', '.php', '.rb', '.swift',
  '.sql', '.prisma', '.graphql', '.gql',
  '.vue', '.svelte', '.html', '.css', '.scss',
  '.json', '.yaml', '.yml', '.toml', '.xml'
];

const BINARY_OR_GENERATED_PATTERNS = [
  /\.min\.(js|css)$/i,
  /\.bundle\.(js|css)$/i,
  /\.chunk\.(js|css)$/i,
  /\.map$/i,
  /\.d\.ts$/i,
  /\.(png|jpe?g|gif|webp|svg|ico|bmp|tiff)$/i,
  /\.(mp4|mov|avi|mkv|webm|mp3|wav|ogg|flac)$/i,
  /\.(woff2?|ttf|eot|otf)$/i,
  /\.(pdf|zip|tar|gz|rar|7z|exe|dll|so|dylib|wasm|pyc|class|jar)$/i
];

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
      repo: parts[1].replace(/\.git$/i, '')
    };
  } catch {
    return null;
  }
}

function isSecretFile(filename) {
  return (
    filename === '.env' ||
    filename.startsWith('.env.') ||
    filename.includes('.secret') ||
    filename.endsWith('.pem') ||
    filename.endsWith('.key') ||
    filename.endsWith('.p12') ||
    filename.endsWith('.pfx') ||
    filename.endsWith('.crt') ||
    filename.startsWith('id_rsa') ||
    filename.startsWith('id_ed25519') ||
    filename.includes('credentials')
  );
}

function isTestFile(filePath) {
  const lower = filePath.toLowerCase();
  return (
    /(^|\/)(__tests__|tests?|spec)\//.test(lower) ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(lower)
  );
}

function isReadmeFile(filePath) {
  const filename = filePath.split('/').pop().toLowerCase();
  return /^readme(\.[a-z]+)?$/i.test(filename);
}

function shouldSkipPath(filePath, { allowReadme = false } = {}) {
  const parts = filePath.split('/');
  const filename = parts[parts.length - 1].toLowerCase();

  // Exclude hidden directories/files except common config files
  if (parts.slice(0, -1).some(part => SKIP_DIRS.has(part.toLowerCase()))) {
    return true;
  }

  if (SKIP_FILES.has(filename)) return true;
  if (isSecretFile(filename)) return true;
  if (!allowReadme && isReadmeFile(filePath)) return true;
  if (BINARY_OR_GENERATED_PATTERNS.some(pattern => pattern.test(filename))) {
    return true;
  }

  return !SOURCE_EXTENSIONS.some(ext => filename.endsWith(ext));
}

function getFilePriority(filePath) {
  const lower = filePath.toLowerCase();
  const filename = lower.split('/').pop();

  // Deprioritize example/demo/docs directories so core app & lib files come first
  if (/(^|\/)(examples?|demos?|samples?|docs?)\//.test(lower)) {
    return 7;
  }

  // 0: Package & dependency manifests
  if (
    filename === 'package.json' ||
    filename === 'requirements.txt' ||
    filename === 'pyproject.toml' ||
    filename === 'go.mod' ||
    filename === 'cargo.toml' ||
    filename === 'pom.xml' ||
    filename === 'build.gradle' ||
    filename === 'composer.json' ||
    filename === 'gemfile'
  ) {
    return 0;
  }

  // 1: Core entry points
  if (
    /^(src\/|backend\/|server\/|frontend\/src\/)?(index|server|app|main)\.[jt]sx?$/.test(lower) ||
    /^(src\/)?(main|app|manage|wsgi|asgi)\.py$/.test(lower) ||
    /^(src\/)?app\/(layout|page)\.[jt]sx?$/.test(lower) ||
    /^main\.(go|rs|java|c|cpp)$/.test(filename)
  ) {
    return 1;
  }

  // 2: Routes, controllers, services, API handlers
  if (/(^|\/)(routes?|controllers?|services?|handlers?|api|endpoints?)\//.test(lower)) {
    return 2;
  }

  // 3: Models, schemas, database
  if (/(^|\/)(models?|schemas?|entities?|prisma|db|database)\//.test(lower)) {
    return 3;
  }

  // 4: Components, pages, hooks, middleware, utils
  if (/(^|\/)(components?|pages?|views?|context|hooks?|middleware|utils?|lib|helpers?)\//.test(lower)) {
    return 4;
  }

  // 5: Other application code (non-test, non-config/style)
  if (!isTestFile(lower) && !/\.(css|scss|html|json|yaml|yml|toml|xml)$/i.test(filename)) {
    return 5;
  }

  // 6: Representative test files
  if (isTestFile(lower)) {
    return 6;
  }

  // 7: Styles, markup, secondary config files
  return 7;
}

function selectRelevantFiles(allFiles) {
  const candidates = allFiles
    .filter(filePath => !shouldSkipPath(filePath))
    .sort((a, b) => {
      const priorityDiff = getFilePriority(a) - getFilePriority(b);
      if (priorityDiff !== 0) return priorityDiff;

      // Prefer shallower paths within the same priority tier
      const depthDiff = a.split('/').length - b.split('/').length;
      if (depthDiff !== 0) return depthDiff;

      return a.localeCompare(b);
    });

  const selected = [];
  let testFilesIncluded = 0;

  for (const filePath of candidates) {
    if (selected.length >= MAX_FILES) break;

    if (isTestFile(filePath)) {
      if (testFilesIncluded >= MAX_TEST_FILES) continue;
      testFilesIncluded += 1;
    }

    selected.push(filePath);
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
  const cleanPaths = allFiles
    .filter(filePath => {
      const parts = filePath.split('/');
      const filename = parts[parts.length - 1].toLowerCase();
      if (parts.slice(0, -1).some(part => SKIP_DIRS.has(part.toLowerCase()))) return false;
      if (isSecretFile(filename)) return false;
      if (BINARY_OR_GENERATED_PATTERNS.some(pattern => pattern.test(filename))) return false;
      return true;
    })
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

  return cleanPaths.slice(0, MAX_FOLDER_PATHS);
}

function extractDependenciesSummary(sourceFiles) {
  const pkgFiles = sourceFiles.filter(file => /(^|\/)package\.json$/i.test(file.path));
  const combined = {};

  for (const pkgFile of pkgFiles) {
    try {
      const pkg = JSON.parse(pkgFile.content);
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const [name, version] of Object.entries(deps)) {
        if (Object.keys(combined).length >= MAX_DEPENDENCIES) break;
        combined[name] = version;
      }
    } catch {
      // Ignore invalid or truncated package.json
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
    'User-Agent': 'ProjectLens'
  };

  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const baseUrl = `https://api.github.com/repos/${owner}/${repo}`;

    // 1. Fetch repository metadata
    const repoResponse = await axios.get(baseUrl, {
      headers,
      timeout: 15000
    });

    const repoDetails = repoResponse.data;
    const branch = repoDetails.default_branch;

    // 2. Fetch README separately with strict character limit
    let readme = '';
    try {
      const response = await axios.get(`${baseUrl}/readme`, {
        headers,
        timeout: 15000
      });

      const fullReadme = Buffer.from(response.data.content, 'base64').toString('utf8');
      readme = fullReadme.slice(0, MAX_README_CHARS);
    } catch {
      readme = 'README not available.';
    }

    // 3. Fetch repository file tree
    const treeResponse = await axios.get(
      `${baseUrl}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers, timeout: 20000 }
    );

    const tree = treeResponse.data.tree || [];

    if (treeResponse.data.truncated) {
      console.warn('GitHub tree was truncated. Some files may be missing.');
    }

    const allFiles = tree
      .filter(item => item.type === 'blob')
      .map(item => item.path);

    // 4. Intelligent source-file selection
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
            'User-Agent': 'ProjectLens'
          },
          timeout: 15000,
          responseType: 'text',
          transformResponse: [(data) => data],
          maxContentLength: 200000
        });

        if (typeof response.data !== 'string') continue;

        const remaining = MAX_TOTAL_CHARS - totalChars;
        const maxAllowedForFile = Math.min(MAX_FILE_CHARS, remaining);
        if (maxAllowedForFile < 150) break;

        const content = trimCodePreservingSections(response.data, maxAllowedForFile);

        if (!content.trim()) continue;

        sourceFiles.push({
          path: filePath,
          content
        });

        totalChars += content.length;
      } catch (error) {
        console.warn(`Could not fetch ${filePath}:`, error.message);
      }
    }

    // 6. Extract package dependencies cleanly
    let dependencies = extractDependenciesSummary(sourceFiles);

    // Fallback: if package.json wasn't in sourceFiles, try root package.json explicitly
    if (Object.keys(dependencies).length === 0 && allFiles.includes('package.json')) {
      try {
        const pkgRes = await axios.get(`${baseUrl}/contents/package.json`, {
          headers,
          timeout: 10000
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
      `[GitHub Extraction] repo=${owner}/${repo} | totalRepoFiles=${allFiles.length} | selectedFiles=${sourceFiles.length} | sourceChars=${totalChars} | readmeChars=${readme.length} | files=${JSON.stringify(sourceFiles.map(f => f.path))}`
    );

    return {
      name: repoDetails.name,
      description: repoDetails.description,
      language: repoDetails.language,
      stars: repoDetails.stargazers_count,
      defaultBranch: branch,
      readme,
      dependencies,
      folderStructure,
      sourceFiles,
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
  selectRelevantFiles,
  shouldSkipPath,
  trimCodePreservingSections,
  LIMITS: {
    MAX_FILES,
    MAX_FILE_CHARS,
    MAX_TOTAL_CHARS,
    MAX_README_CHARS,
    MAX_FOLDER_PATHS,
    MAX_DEPENDENCIES,
  },
};
