const assert = require('assert');
const {
  FILE_CATEGORIES,
  LIMITS,
  redactAllSecrets,
  inspectRepository,
  inspectGithubRepository,
} = require('./repoInspector');

async function runTests() {
  // 1. Valid repository metadata
  {
    const result = inspectRepository({
      githubUrl: 'https://github.com/example-org/sample-app.git',
      description: 'Sample web project for evaluation',
      language: 'JavaScript',
      defaultBranch: 'main',
      commitSha: 'abc123def4567890',
      readme: '# Sample App\nRuns an API server and React UI.',
      dependencies: { express: '^4.19.0', react: '^18.2.0' },
      allFiles: ['README.md', 'package.json', 'backend/server.js', 'frontend/App.jsx'],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"sample-app","dependencies":{"express":"^4.19.0"}}' },
        { path: 'backend/server.js', content: 'const express = require("express");\nmodule.exports = express();' },
        { path: 'frontend/App.jsx', content: 'export default function App() {\n  return <main>Hello</main>;\n}' },
      ],
    });

    assert.strictEqual(result.repository.owner, 'example-org');
    assert.strictEqual(result.repository.name, 'sample-app');
    assert.strictEqual(result.repository.full_name, 'example-org/sample-app');
    assert.strictEqual(result.repository.default_branch, 'main');
    assert.strictEqual(result.repository.commit_sha, 'abc123def4567890');
    assert.strictEqual(result.repository.has_readme, true);
    assert.strictEqual(result.repository.primary_language, 'JavaScript');
    assert(result.repository.detected_languages.includes('JavaScript'));
    assert.strictEqual(result.repository.file_extensions['.js'], 1);
    assert.strictEqual(result.repository.file_extensions['.jsx'], 1);
    assert.strictEqual(result.repository.file_extensions['.json'], 1);
    assert.strictEqual(result.repository.dependencies_count, 2);
    assert(typeof result.inspection.inspected_at === 'string' && !Number.isNaN(Date.parse(result.inspection.inspected_at)));
    assert.strictEqual(result.inspection.inspection_status, 'completed');
    assert.strictEqual(result.inspection.is_complete, true);
    assert.deepStrictEqual(result.inspection.budget_limits, LIMITS);
    console.log('1. Valid repository metadata: PASS');
  }

  // 2. File categorization across all 9 categories
  {
    const result = inspectRepository({
      githubUrl: 'https://github.com/example-org/full-stack',
      defaultBranch: 'main',
      readme: '# Full Stack Repo',
      sourceFiles: [
        { path: 'frontend/components/Button.tsx', content: 'export const Button = () => <button />;' },
        { path: 'backend/services/authService.js', content: 'exports.verify = () => true;' },
        { path: 'backend/models/User.js', content: 'const schema = { name: String };' },
        { path: 'backend/routes/userRoutes.js', content: 'router.get("/users", handler);' },
        { path: 'backend/tests/user.test.js', content: 'test("works", () => {});' },
        { path: 'package.json', content: '{"name":"full-stack"}' },
        { path: 'docs/ARCHITECTURE.md', content: '# Architecture Overview' },
        { path: 'Dockerfile', content: 'FROM node:20-alpine\nWORKDIR /app' },
        { path: 'src/utils/formatters.js', content: 'exports.trim = (s) => s.trim();' },
      ],
    });

    for (const cat of FILE_CATEGORIES) {
      assert(Array.isArray(result.file_categories[cat]), `Missing category ${cat}`);
    }
    assert(result.file_categories.Frontend.includes('frontend/components/Button.tsx'));
    assert(result.file_categories.Backend.includes('backend/services/authService.js'));
    assert(result.file_categories.Database.includes('backend/models/User.js'));
    assert(result.file_categories['API / integrations'].includes('backend/routes/userRoutes.js'));
    assert(result.file_categories.Testing.includes('backend/tests/user.test.js'));
    assert(result.file_categories.Configuration.includes('package.json'));
    assert(result.file_categories.Documentation.includes('docs/ARCHITECTURE.md'));
    assert(result.file_categories['Infrastructure / deployment'].includes('Dockerfile'));
    assert(result.file_categories.Other.includes('src/utils/formatters.js'));
    // Ensure file contents are NOT mixed into files_inspected metadata
    for (const item of result.files_inspected) {
      assert.strictEqual('content' in item, false);
    }
    console.log('2. File categorization across all 9 categories: PASS');
  }

  // 3. Sensitive filename exclusion (while permitting .env.example)
  {
    const syntheticEnvSecret = 'SYNTHETIC_VAR=never_leak_this_value_123';
    const result = inspectRepository({
      allFiles: [
        '.env',
        'backend/.env.production',
        '.env.example',
        'certs/private.key',
        'certs/server.pem',
        'config/credentials.json',
        'secrets.yml',
        'keys/id_rsa',
        'src/index.js',
      ],
      sourceFiles: [
        { path: '.env', content: syntheticEnvSecret },
        { path: '.env.example', content: 'PORT=5000\nDB_URI=' },
        { path: 'certs/private.key', content: 'PRIVATE_KEY_STUB' },
        { path: 'src/index.js', content: 'console.log("app");' },
      ],
    });

    assert(!result.trusted_retrieved_paths.includes('.env'));
    assert(!result.trusted_retrieved_paths.includes('backend/.env.production'));
    assert(!result.trusted_retrieved_paths.includes('certs/private.key'));
    assert(!result.trusted_retrieved_paths.includes('config/credentials.json'));
    assert(result.trusted_retrieved_paths.includes('.env.example'));
    assert(result.trusted_retrieved_paths.includes('src/index.js'));
    assert(!JSON.stringify(result).includes(syntheticEnvSecret));
    assert(result.files_excluded.some((e) => e.path === '.env' && e.exclusion_type === 'sensitive_file'));
    assert(result.security_findings.some((f) => f.file_path === '.env' && f.finding_type === 'sensitive_filename'));
    console.log('3. Sensitive filename exclusion: PASS');
  }

  // 4. Generated and dependency folder exclusion
  {
    const result = inspectRepository({
      allFiles: [
        'node_modules/express/index.js',
        '.next/server/app.js',
        'dist/bundle.js',
        'coverage/lcov-report/index.html',
        '__pycache__/app.cpython-311.pyc',
        'package-lock.json',
        'public/app.min.js',
        'src/app.js',
      ],
      sourceFiles: [
        { path: 'node_modules/express/index.js', content: 'module.exports = {};' },
        { path: 'src/app.js', content: 'export const ok = true;' },
      ],
    });

    assert.deepStrictEqual(result.trusted_retrieved_paths, ['src/app.js']);
    assert(result.files_excluded.some((e) => e.path === 'node_modules/express/index.js' && e.exclusion_type === 'dependency_or_build'));
    assert(result.files_excluded.some((e) => e.path === '.next/server/app.js' && e.exclusion_type === 'dependency_or_build'));
    assert(result.files_excluded.some((e) => e.path === 'package-lock.json' && e.exclusion_type === 'lock_or_metadata'));
    assert(result.files_excluded.some((e) => e.path === 'public/app.min.js'));
    console.log('4. Generated and dependency folder exclusion: PASS');
  }

  // 5. Binary file exclusion (extension & disguised binary content)
  {
    const result = inspectRepository({
      allFiles: ['assets/logo.png', 'docs/manual.pdf', 'bin/module.wasm', 'src/blob.js', 'src/main.js'],
      sourceFiles: [
        { path: 'assets/logo.png', content: 'PNG...' },
        { path: 'src/blob.js', content: 'const data = "\u0000\u0001\u0002";' },
        { path: 'src/main.js', content: 'console.log("clean");' },
      ],
    });

    assert.deepStrictEqual(result.trusted_retrieved_paths, ['src/main.js']);
    assert(result.files_excluded.some((e) => e.path === 'assets/logo.png'));
    assert(result.files_excluded.some((e) => e.path === 'docs/manual.pdf' && e.exclusion_type === 'binary_or_generated'));
    assert(result.files_excluded.some((e) => e.path === 'src/blob.js' && e.exclusion_type === 'binary_content'));
    console.log('5. Binary file exclusion: PASS');
  }

  // 6 & 7. Secret detection, credential-bearing URLs, redaction, and no leaked secret values
  {
    const syntheticGroq = 'gsk_syntheticTestTokenValue1234567890abcd';
    const syntheticGithub = 'ghp_SyntheticGitHubTokenValue123456789012';
    const syntheticDbUrl = 'mongodb+srv://syntheticUser:SyntheticPass99@cluster0.example.invalid/mydb';
    const syntheticPwd = 'S3cretPass_Synthetic99';
    const syntheticPrivateKey = '-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBALeFakeKeyMaterial\n-----END RSA PRIVATE KEY-----';

    const result = inspectRepository({
      githubUrl: 'https://github.com/example-org/leaky-repo',
      readme: `# Docs\nConnecting with ${syntheticDbUrl}`,
      sourceFiles: [
        { path: 'src/ai.js', content: `const key = "${syntheticGroq}";` },
        { path: 'src/gh.js', content: `const gh = "${syntheticGithub}";` },
        { path: 'src/db.js', content: `const db_password = "${syntheticPwd}";` },
        { path: 'src/keyHolder.js', content: `const pem = \`${syntheticPrivateKey}\`;` },
        { path: 'src/safe.js', content: 'exports.health = () => ({ ok: true });' },
      ],
    });

    // Safe file stays; tainted files and README are excluded from payload and trusted paths
    assert.deepStrictEqual(result.trusted_retrieved_paths, ['src/safe.js']);
    assert.strictEqual(result.content_payload.source_files.length, 1);
    assert.strictEqual(result.content_payload.source_files[0].path, 'src/safe.js');
    assert.strictEqual(result.content_payload.readme, null);

    // Findings recorded for README + 4 source files
    assert.strictEqual(result.security_findings.length, 5);
    assert(result.security_findings.some((f) => f.file_path === 'README.md' && f.categories.includes('credential_url')));
    assert(result.security_findings.some((f) => f.file_path === 'src/ai.js' && f.categories.includes('api_key_or_token')));
    assert(result.security_findings.some((f) => f.file_path === 'src/db.js' && f.categories.includes('password_assignment')));
    assert(result.security_findings.some((f) => f.file_path === 'src/keyHolder.js' && f.categories.includes('private_key_material')));

    // Verify zero secret leakage anywhere in returned structure
    const serialized = JSON.stringify(result);
    for (const secret of [syntheticGroq, syntheticGithub, syntheticDbUrl, syntheticPwd, 'MIIBOgIBAAJBALeFakeKeyMaterial']) {
      assert.strictEqual(serialized.includes(secret), false, `Secret leaked in inspection output!`);
    }

    // Verify redaction helper
    const redacted = redactAllSecrets(`url=${syntheticDbUrl} pwd="${syntheticPwd}"`);
    assert.strictEqual(redacted.includes(syntheticDbUrl), false);
    assert.strictEqual(redacted.includes(syntheticPwd), false);
    assert(redacted.includes('[REDACTED_SECRET]'));
    console.log('6 & 7 & 12a. Secret scanning, credential URLs, and zero secret leakage: PASS');
  }

  // 8 & 9. Trusted retrieved paths & discovered vs retrieved file counts
  {
    const result = inspectRepository({
      githubUrl: 'https://github.com/example-org/medium-repo',
      defaultBranch: 'main',
      readme: '# Medium Repo',
      allFiles: [
        'README.md',
        'package.json',
        'src/index.js',
        'src/routes/users.js',
        'src/services/extraService.js',
        'node_modules/pkg/index.js',
        'assets/hero.png',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"medium-repo"}' },
        { path: 'src/index.js', content: 'require("./routes/users");' },
      ],
    });

    assert.deepStrictEqual(
      result.trusted_retrieved_paths.sort(),
      ['README.md', 'package.json', 'src/index.js'].sort()
    );
    assert.strictEqual(result.inspection.total_files_discovered, 7);
    assert.strictEqual(result.inspection.candidate_files_identified, 4); // package.json, index.js, users.js, extraService.js
    assert.strictEqual(result.inspection.retrieved_file_count, 3); // README + 2 sourceFiles
    assert.strictEqual(result.inspection.inspected_file_count, 3);
    assert.strictEqual(result.inspection.excluded_file_count, 4); // users.js & extraService.js (budget), node_modules, hero.png
    assert.strictEqual(result.inspection.is_complete, false);
    assert.strictEqual(result.inspection.inspection_status, 'partial');
    assert.strictEqual(result.inspection.coverage_percentage, 42.9); // 3 / 7 * 100 = 42.857 -> 42.9
    console.log('8 & 9. Trusted retrieved paths and discovered vs retrieved counts: PASS');
  }

  // 10. Partial inspection & missing metadata (never fabricated)
  {
    const result = inspectRepository({
      treeTruncated: true,
      sourceFiles: [{ path: 'src/app.js', content: 'const x = 1;' }],
    });

    assert.strictEqual(result.repository.owner, null);
    assert.strictEqual(result.repository.name, null);
    assert.strictEqual(result.repository.default_branch, null);
    assert.strictEqual(result.repository.commit_sha, null);
    assert.strictEqual(result.inspection.total_files_discovered, null);
    assert.strictEqual(result.inspection.candidate_files_identified, null);
    assert.strictEqual(result.inspection.coverage_percentage, null);
    assert.strictEqual(result.inspection.tree_truncated, true);
    assert.strictEqual(result.inspection.inspection_status, 'partial');
    assert.strictEqual(result.inspection.is_complete, false);
    assert(result.inspection_limitations.some((l) => /tree was truncated/i.test(l)));
    console.log('10. Partial inspection and missing metadata: PASS');
  }

  // 11. Missing line-number support (both explicit option and truncated file)
  {
    const resUnavailable = inspectRepository(
      {
        sourceFiles: [{ path: 'src/index.js', content: 'line1\nline2\nline3' }],
      },
      { lineNumbersAvailable: false }
    );
    assert.strictEqual(resUnavailable.line_numbers_available, false);
    assert.strictEqual(resUnavailable.files_inspected[0].line_count, null);
    assert.strictEqual(resUnavailable.files_inspected[0].line_numbers_available, false);
    assert(resUnavailable.inspection_limitations.some((l) => /line numbers were unavailable/i.test(l)));

    const resTruncated = inspectRepository({
      sourceFiles: [
        {
          path: 'src/big.js',
          content: 'const a = 1;\n/* ... [truncated middle section to fit analysis budget] ... */\nconst z = 2;',
        },
      ],
    });
    assert.strictEqual(resTruncated.line_numbers_available, false);
    assert.strictEqual(resTruncated.files_inspected[0].truncated, true);
    assert.strictEqual(resTruncated.files_inspected[0].line_count, null);
    console.log('11. Missing line-number support: PASS');
  }

  // 12b. No secret values in inspectGithubRepository error messages
  {
    const syntheticToken = 'ghp_ErrorLeakTestSecret1234567890abcdef';
    let caught = null;
    try {
      await inspectGithubRepository('https://github.com/example/private', {
        fetcher: async () => {
          throw new Error(`Request failed with header Authorization: Bearer ${syntheticToken}`);
        },
      });
    } catch (err) {
      caught = err;
    }
    assert(caught !== null);
    assert.strictEqual(caught.message.includes(syntheticToken), false);
    console.log('12b. No secret values in thrown errors: PASS');
  }

  // 13. Empty repository handling
  {
    const empty = inspectRepository({
      githubUrl: 'https://github.com/example-org/empty-repo',
      defaultBranch: 'main',
      readme: 'README not available.',
      allFiles: [],
      sourceFiles: [],
    });

    assert.strictEqual(empty.inspection.inspection_status, 'failed');
    assert.strictEqual(empty.inspection.is_complete, false);
    assert.strictEqual(empty.inspection.total_files_discovered, 0);
    assert.strictEqual(empty.inspection.retrieved_file_count, 0);
    assert.strictEqual(empty.inspection.inspected_file_count, 0);
    assert.strictEqual(empty.inspection.coverage_percentage, null);
    assert.deepStrictEqual(empty.trusted_retrieved_paths, []);
    assert.strictEqual(empty.line_numbers_available, false);
    assert(empty.inspection_limitations.some((l) => /empty/i.test(l)));
    console.log('13. Empty repository handling: PASS');
  }

  console.log('ALL REPO INSPECTOR TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
