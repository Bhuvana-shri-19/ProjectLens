const assert = require('assert');
const axios = require('axios');
const {
  fetchRepoData,
  parseGithubUrl,
  selectRelevantFiles,
  detectRepositoryLayers,
  classifyDiscoveryLayer,
  extractDependenciesSummary,
  shouldSkipPath,
  trimCodePreservingSections,
  LIMITS,
} = require('./githubHelper');

async function runTests() {
  // 1. URL parsing and path filtering / security exclusions
  {
    assert.deepStrictEqual(parseGithubUrl('https://github.com/owner-1/repo-name.git'), {
      owner: 'owner-1',
      repo: 'repo-name',
    });
    assert.strictEqual(parseGithubUrl('http://github.com/owner/repo'), null);
    assert.strictEqual(parseGithubUrl('https://gitlab.com/owner/repo'), null);

    // Exclusions: dependencies, build outputs, lockfiles, binaries, and secrets
    const excludedPaths = [
      'node_modules/express/index.js',
      'frontend/.next/server/app.js',
      'backend/dist/server.js',
      'package-lock.json',
      'yarn.lock',
      'public/logo.png',
      'assets/banner.jpg',
      '.env',
      '.env.local',
      'backend/.env.production',
      'config/secrets.json',
      'certs/server.key',
      'keys/id_rsa',
      'firebase-credentials.json',
      'credentials.json',
      'access_token.json',
      'auth_token.txt',
      'refresh_tokens.yaml',
      '.token',
      'bundle.min.js',
      'README.md', // README handled separately via allowReadme
    ];
    for (const p of excludedPaths) {
      assert.strictEqual(shouldSkipPath(p), true, `Expected path to be skipped: ${p}`);
    }

    // Safe templates, design/source token files, credential handlers, and DevOps/Docker files are allowed
    const allowedPaths = [
      'backend/index.js',
      'frontend/src/App.tsx',
      'design/tokens.json',
      'styles/tokens.yaml',
      'backend/controllers/credentialsController.js',
      'src/auth/verifyCredentials.ts',
      'src/utils/tokenHelper.js',
      'src/auth/jwtToken.ts',
      '.env.example',
      'Dockerfile',
      'docker-compose.yml',
      '.github/workflows/ci.yml',
      'lib/main.dart',
      'scripts/deploy.sh',
    ];
    for (const p of allowedPaths) {
      assert.strictEqual(shouldSkipPath(p), false, `Expected path to be allowed: ${p}`);
    }
    console.log('1. URL parsing, security exclusions (safe token/credential code kept), and DevOps support: PASS');
  }

  // 2. Full-stack repository: broad layer-balanced selection across both frontend and backend
  {
    const fullStackTree = [
      'README.md',
      '.env',
      'package.json',
      'backend/package.json',
      'frontend/package.json',
      'backend/index.js',
      'backend/middleware/authMiddleware.js',
      ...Array.from({ length: 12 }, (_, i) => `backend/routes/route${i}.js`),
      ...Array.from({ length: 10 }, (_, i) => `backend/controllers/ctrl${i}.js`),
      'backend/models/User.js',
      'backend/models/Project.js',
      'backend/tests/auth.test.js',
      'frontend/src/app/page.tsx',
      'frontend/src/components/Dashboard.tsx',
      'frontend/src/components/ReportView.tsx',
      'Dockerfile',
    ];

    const selected = selectRelevantFiles(fullStackTree);
    assert(selected.length <= LIMITS.MAX_FILES, `Selected ${selected.length} > MAX_FILES`);
    const layersSelected = new Set(selected.map(classifyDiscoveryLayer));

    assert(layersSelected.has('manifests'), 'Full-stack selection must include manifests');
    assert(layersSelected.has('backend'), 'Full-stack selection must include backend');
    assert(layersSelected.has('frontend'), 'Full-stack selection must include frontend');
    assert(layersSelected.has('api'), 'Full-stack selection must include API routes/controllers');
    assert(layersSelected.has('database'), 'Full-stack selection must include database models');
    assert(layersSelected.has('testing'), 'Full-stack selection must include test files');
    assert(layersSelected.has('devops'), 'Full-stack selection must include DevOps/Docker files');
    assert.strictEqual(selected.includes('.env'), false);
    console.log('2. Full-stack layer-balanced selection (no backend crowding out frontend): PASS');
  }

  // 3. Frontend-only and Backend-only repositories
  {
    const frontendOnly = [
      'README.md',
      'package.json',
      'next.config.ts',
      'src/app/layout.tsx',
      'src/app/page.tsx',
      'src/components/Header.tsx',
      'src/hooks/useProjects.ts',
      'src/components/Header.test.tsx',
    ];
    const feSelected = selectRelevantFiles(frontendOnly);
    const feDetected = detectRepositoryLayers(frontendOnly);
    assert.strictEqual(feDetected.counts.backend, 0);
    assert.strictEqual(feDetected.counts.database, 0);
    assert(feSelected.includes('package.json'));
    assert(feSelected.includes('src/app/page.tsx'));
    assert(feSelected.includes('src/components/Header.test.tsx'));

    const backendOnly = [
      'README.md',
      'requirements.txt',
      'app/main.py',
      'app/api/routes.py',
      'app/models/item.py',
      'tests/test_routes.py',
      'Dockerfile',
    ];
    const beSelected = selectRelevantFiles(backendOnly);
    const beDetected = detectRepositoryLayers(backendOnly);
    assert.strictEqual(beDetected.counts.frontend, 0);
    assert(beSelected.includes('requirements.txt'));
    assert(beSelected.includes('app/main.py'));
    assert(beSelected.includes('app/api/routes.py'));
    assert(beSelected.includes('tests/test_routes.py'));
    assert(beSelected.includes('Dockerfile'));
    console.log('3. Frontend-only and backend-only repository discovery: PASS');
  }

  // 4. Multi-area repository (Web + AI/ML + Mobile + DevOps + DB + Tests)
  {
    const multiArea = [
      'package.json',
      'backend/index.js',
      'backend/routes/apiRoutes.js',
      'backend/models/Session.js',
      'frontend/src/App.tsx',
      'ai/inference.py',
      'ai/prompts/systemPrompt.py',
      'mobile/lib/main.dart',
      'mobile/pubspec.yaml',
      '.github/workflows/deploy.yml',
      'tests/integration.spec.js',
    ];

    const selected = selectRelevantFiles(multiArea);
    const layersSelected = new Set(selected.map(classifyDiscoveryLayer));
    for (const expectedLayer of [
      'manifests',
      'backend',
      'frontend',
      'api',
      'database',
      'testing',
      'ai_ml',
      'mobile',
      'devops',
    ]) {
      assert(layersSelected.has(expectedLayer), `Missing layer "${expectedLayer}" in multi-area selection`);
    }
    console.log('4. Multi-area repository discovery (Web + AI/ML + Mobile + DevOps): PASS');
  }

  // 5. Large repository bounded selection + test quota enforcement
  {
    const largeRepo = [
      'package.json',
      'src/index.js',
      ...Array.from({ length: 40 }, (_, i) => `src/controllers/c${i}.js`),
      ...Array.from({ length: 20 }, (_, i) => `src/components/Comp${i}.tsx`),
      ...Array.from({ length: 15 }, (_, i) => `tests/unit${i}.test.js`),
      'Dockerfile',
    ];

    const discoverySummary = detectRepositoryLayers(largeRepo);
    assert.strictEqual(discoverySummary.totalCandidates, largeRepo.length);

    const selected = selectRelevantFiles(largeRepo);
    assert.strictEqual(selected.length, LIMITS.MAX_FILES);

    const testCount = selected.filter((p) => classifyDiscoveryLayer(p) === 'testing').length;
    assert(testCount >= 1 && testCount <= LIMITS.MAX_TEST_FILES, `Unexpected test count: ${testCount}`);
    assert(selected.includes('package.json'));
    assert(selected.includes('src/index.js'));
    assert(selected.some((p) => p.startsWith('src/components/')));
    assert(selected.includes('Dockerfile'));
    console.log('5. Large repository bounded selection and test quota: PASS');
  }

  // 6. Multi-stack dependency extraction
  {
    const deps = extractDependenciesSummary([
      {
        path: 'package.json',
        content: JSON.stringify({ dependencies: { express: '^4.19.0' }, devDependencies: { eslint: '^9.0.0' } }),
      },
      {
        path: 'requirements.txt',
        content: '# core\nfastapi>=0.110.0\nuvicorn==0.29.0\n-r base.txt\n',
      },
      {
        path: 'go.mod',
        content: 'module example.com/app\nrequire (\n\tgithub.com/gin-gonic/gin v1.9.1\n)\n',
      },
      {
        path: 'mobile/pubspec.yaml',
        content: 'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n  http: ^1.2.0\n',
      },
    ]);

    assert.strictEqual(deps.express, '^4.19.0');
    assert.strictEqual(deps.eslint, '^9.0.0');
    assert.strictEqual(deps.fastapi, '>=0.110.0');
    assert.strictEqual(deps.uvicorn, '==0.29.0');
    assert.strictEqual(deps['github.com/gin-gonic/gin'], 'v1.9.1');
    assert.strictEqual(deps.http, '^1.2.0');
    console.log('6. Multi-stack dependency manifest extraction: PASS');
  }

  // 7. Code trimming preserves head and tail sections cleanly
  {
    const longText = 'A'.repeat(4000) + 'B'.repeat(4000);
    const trimmed = trimCodePreservingSections(longText, 1000);
    assert(trimmed.length <= 1000);
    assert(trimmed.startsWith('AAAA'));
    assert(trimmed.endsWith('BBBB'));
    assert(trimmed.includes('truncated middle section'));
    console.log('7. Bounded code trimming preserves head and tail: PASS');
  }

  // 8. fetchRepoData separates commitSha (commit metadata) from treeSha (Git Trees API) & omits secrets
  {
    const origGet = axios.get;
    const requestedUrls = [];
    axios.get = async (url) => {
      requestedUrls.push(url);
      if (url === 'https://api.github.com/repos/example-org/fullstack-app') {
        return {
          data: {
            name: 'fullstack-app',
            description: 'Test repo',
            language: 'TypeScript',
            stargazers_count: 12,
            default_branch: 'main',
          },
        };
      }
      if (url === 'https://api.github.com/repos/example-org/fullstack-app/readme') {
        return {
          data: {
            content: Buffer.from('# Fullstack App\nDetails here.', 'utf8').toString('base64'),
          },
        };
      }
      if (url === 'https://api.github.com/repos/example-org/fullstack-app/commits/main') {
        return {
          data: {
            sha: 'commitsha999realcommit',
          },
        };
      }
      if (url === 'https://api.github.com/repos/example-org/fullstack-app/git/trees/main?recursive=1') {
        return {
          data: {
            sha: 'treesha111fromtreesapi',
            truncated: true,
            tree: [
              { type: 'blob', path: '.env' },
              { type: 'blob', path: 'package.json' },
              { type: 'blob', path: 'backend/server.js' },
              { type: 'blob', path: 'frontend/App.tsx' },
              { type: 'blob', path: 'tests/app.test.js' },
              { type: 'tree', path: 'backend' },
            ],
          },
        };
      }
      if (url.endsWith('/package.json')) {
        return { data: '{"name":"fullstack-app","dependencies":{"express":"^4.19.0"}}' };
      }
      if (url.endsWith('/backend/server.js')) {
        return { data: 'const express = require("express");\nmodule.exports = express();' };
      }
      if (url.endsWith('/frontend/App.tsx')) {
        return { data: 'export default function App() { return <main />; }' };
      }
      if (url.endsWith('/tests/app.test.js')) {
        return { data: 'test("works", () => {});' };
      }
      throw new Error(`Unexpected URL requested: ${url}`);
    };

    try {
      const repoData = await fetchRepoData('https://github.com/example-org/fullstack-app');
      assert.strictEqual(repoData.commitSha, 'commitsha999realcommit');
      assert.strictEqual(repoData.treeSha, 'treesha111fromtreesapi');
      assert.notStrictEqual(repoData.commitSha, repoData.treeSha);
      assert.strictEqual(repoData.treeTruncated, true);
      assert(Array.isArray(repoData.allFiles) && repoData.allFiles.includes('.env'));
      assert.strictEqual(repoData.discoveredLayers.frontend, 1);
      assert.strictEqual(repoData.discoveredLayers.backend, 1);
      assert.strictEqual(repoData.discoveredLayers.testing, 1);
      assert.strictEqual(repoData.dependencies.express, '^4.19.0');
      assert.strictEqual(
        requestedUrls.some((u) => u.includes('.env')),
        false,
        'Secret file .env must NEVER be fetched'
      );

      // Verify fallback when commit endpoint fails: commitSha stays null (never conflated with treeSha)
      const origWithNoCommit = axios.get;
      axios.get = async (url) => {
        if (url.endsWith('/commits/main')) {
          throw new Error('Commit lookup failed');
        }
        return origWithNoCommit(url);
      };
      const noCommitData = await fetchRepoData('https://github.com/example-org/fullstack-app');
      assert.strictEqual(noCommitData.commitSha, null);
      assert.strictEqual(noCommitData.treeSha, 'treesha111fromtreesapi');
    } finally {
      axios.get = origGet;
    }
    console.log('8. fetchRepoData separates commitSha from treeSha & omits secrets: PASS');
  }

  // 9. Deterministic multi-layer classification (especially api vs backend vs frontend vs testing)
  {
    const cases = [
      ['backend/routes/authRoutes.js', 'api'],
      ['backend/controllers/projectController.js', 'api'],
      ['backend/api/index.js', 'api'],
      ['frontend/src/app/api/health/route.ts', 'api'],
      ['backend/index.js', 'backend'],
      ['backend/services/userService.js', 'backend'],
      ['backend/middleware/authMiddleware.js', 'backend'],
      ['frontend/src/services/apiClient.ts', 'frontend'],
      ['frontend/src/components/ApiStatus.tsx', 'frontend'],
      ['backend/tests/api.test.js', 'testing'],
      ['tests/test_api_routes.py', 'testing'],
      ['ai/prompts/system.py', 'ai_ml'],
      ['backend/models/User.js', 'database'],
      ['Dockerfile', 'devops'],
    ];

    for (const [filePath, expectedLayer] of cases) {
      assert.strictEqual(
        classifyDiscoveryLayer(filePath),
        expectedLayer,
        `Expected ${filePath} -> ${expectedLayer}, got ${classifyDiscoveryLayer(filePath)}`
      );
    }
    console.log('9. Deterministic multi-layer classification (api vs backend vs frontend): PASS');
  }

  console.log('ALL GITHUB HELPER TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
