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
    assert.strictEqual(empty.architecture_profile.architecture_type, 'empty');
    assert.strictEqual(empty.inspection_completeness.status, 'insufficient');
    assert.strictEqual(empty.confidence_assessment.max_allowed_confidence, 'low');
    console.log('13. Empty repository handling: PASS');
  }

  // 14. Sensitive-file consistency with githubHelper (tokens.json & credential source modules allowed)
  {
    const result = inspectRepository({
      allFiles: [
        '.env',
        'config/credentials.json',
        'secrets/access_token.json',
        'design/tokens.json',
        'backend/controllers/credentialsController.js',
        'src/auth/verifyCredentials.ts',
      ],
      sourceFiles: [
        { path: '.env', content: 'SECRET=never_show' },
        { path: 'secrets/access_token.json', content: '{"token":"secret"}' },
        { path: 'design/tokens.json', content: '{"colorPrimary":"#6366f1"}' },
        { path: 'backend/controllers/credentialsController.js', content: 'exports.verify = () => true;' },
        { path: 'src/auth/verifyCredentials.ts', content: 'export const check = () => true;' },
      ],
    });

    assert.strictEqual(result.trusted_retrieved_paths.includes('.env'), false);
    assert.strictEqual(result.trusted_retrieved_paths.includes('config/credentials.json'), false);
    assert.strictEqual(result.trusted_retrieved_paths.includes('secrets/access_token.json'), false);
    assert(result.trusted_retrieved_paths.includes('design/tokens.json'));
    assert(result.trusted_retrieved_paths.includes('backend/controllers/credentialsController.js'));
    assert(result.trusted_retrieved_paths.includes('src/auth/verifyCredentials.ts'));
    console.log('14. Consistent sensitive-file detection (design tokens & source kept): PASS');
  }

  // 15. Architecture-relative completeness: frontend-only & backend-only achieve high confidence without false penalties
  {
    const frontendOnly = inspectRepository({
      githubUrl: 'https://github.com/example-org/fe-only',
      defaultBranch: 'main',
      allFiles: [
        'package.json',
        'src/app/page.tsx',
        'src/components/Card.tsx',
        'src/components/Card.test.tsx',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"fe-only","dependencies":{"next":"16.0.0"}}' },
        { path: 'src/app/page.tsx', content: 'export default function Page() { return <main />; }' },
        { path: 'src/components/Card.tsx', content: 'export const Card = () => <div />;' },
        { path: 'src/components/Card.test.tsx', content: 'test("renders", () => {});' },
      ],
    });

    assert.strictEqual(frontendOnly.architecture_profile.architecture_type, 'frontend_only');
    assert(frontendOnly.architecture_profile.not_applicable_layers.includes('backend'));
    assert(frontendOnly.architecture_profile.not_applicable_layers.includes('api'));
    assert(frontendOnly.architecture_profile.not_applicable_layers.includes('database'));
    assert.deepStrictEqual(frontendOnly.architecture_profile.missing_evidence_layers, []);
    assert.strictEqual(frontendOnly.inspection_completeness.status, 'complete');
    assert.strictEqual(frontendOnly.inspection_completeness.layer_coverage_percentage, 100);
    assert.strictEqual(frontendOnly.inspection_completeness.eligible_file_coverage_percentage, 100);
    assert.strictEqual(frontendOnly.inspection_completeness.rubric_coverage_independent, true);
    assert.strictEqual(frontendOnly.confidence_assessment.max_allowed_confidence, 'high');
    assert.strictEqual(frontendOnly.confidence_assessment.evidence_quality, 'strong');

    const backendOnly = inspectRepository({
      githubUrl: 'https://github.com/example-org/be-only',
      defaultBranch: 'main',
      allFiles: [
        'package.json',
        'server.js',
        'routes/items.js',
        'models/Item.js',
        'tests/items.test.js',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"be-only","dependencies":{"express":"4.19.0"}}' },
        { path: 'server.js', content: 'const express = require("express"); module.exports = express();' },
        { path: 'routes/items.js', content: 'exports.list = () => [];' },
        { path: 'models/Item.js', content: 'exports.Item = {};' },
        { path: 'tests/items.test.js', content: 'test("api", () => {});' },
      ],
    });

    assert.strictEqual(backendOnly.architecture_profile.architecture_type, 'backend_only');
    assert(backendOnly.architecture_profile.not_applicable_layers.includes('frontend'));
    assert.deepStrictEqual(backendOnly.architecture_profile.missing_evidence_layers, []);
    assert.strictEqual(backendOnly.inspection_completeness.status, 'complete');
    assert.strictEqual(backendOnly.inspection_completeness.layer_coverage_percentage, 100);
    assert.strictEqual(backendOnly.confidence_assessment.max_allowed_confidence, 'high');
    console.log('15. Architecture-relative completeness (frontend-only & backend-only): PASS');
  }

  // 16. Multi-area & Full-stack completeness + per-layer metrics (discovered/eligible/inspected/skipped/truncated)
  {
    const multiArea = inspectRepository({
      githubUrl: 'https://github.com/example-org/multi-area',
      defaultBranch: 'main',
      allFiles: [
        'package.json',
        'backend/index.js',
        'backend/routes/predict.js',
        'backend/models/Prediction.js',
        'frontend/src/App.tsx',
        'ai/pipeline.py',
        'mobile/lib/main.dart',
        'Dockerfile',
        'tests/e2e.spec.js',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"multi-area"}' },
        { path: 'backend/index.js', content: 'const app = {};' },
        { path: 'backend/routes/predict.js', content: 'exports.predict = () => {};' },
        { path: 'backend/models/Prediction.js', content: 'exports.Prediction = {};' },
        { path: 'frontend/src/App.tsx', content: 'export default function App() { return <div />; }' },
        { path: 'ai/pipeline.py', content: 'def run(): return 1' },
        { path: 'mobile/lib/main.dart', content: 'void main() {}' },
        { path: 'Dockerfile', content: 'FROM node:20-alpine' },
        { path: 'tests/e2e.spec.js', content: 'test("e2e", () => {});' },
      ],
    });

    assert.strictEqual(multiArea.architecture_profile.architecture_type, 'multi_area');
    assert.strictEqual(multiArea.inspection_metrics.total_discovered_files, 9);
    assert.strictEqual(multiArea.inspection_metrics.eligible_files, 9);
    assert.strictEqual(multiArea.inspection_metrics.inspected_files, 9);
    assert.strictEqual(multiArea.inspection_metrics.skipped_files, 0);
    assert.strictEqual(multiArea.inspection_metrics.per_layer.ai_ml.inspected, 1);
    assert.strictEqual(multiArea.inspection_metrics.per_layer.mobile.inspected, 1);
    assert.strictEqual(multiArea.inspection_metrics.per_layer.devops.inspected, 1);
    assert.strictEqual(multiArea.confidence_assessment.max_allowed_confidence, 'high');

    // Full-stack where database & testing were discovered but NOT inspected -> missing_expected_evidence & ceiling
    const partialFullStack = inspectRepository({
      githubUrl: 'https://github.com/example-org/partial-fs',
      defaultBranch: 'main',
      allFiles: [
        'package.json',
        'backend/index.js',
        'backend/routes/items.js',
        'backend/models/Item.js',
        'frontend/src/App.tsx',
        'tests/items.test.js',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"partial-fs"}' },
        { path: 'backend/index.js', content: 'const app = {};' },
        { path: 'backend/routes/items.js', content: 'exports.list = () => [];' },
        { path: 'frontend/src/App.tsx', content: 'export default function App() { return <div />; }' },
      ],
    });

    assert.strictEqual(partialFullStack.architecture_profile.architecture_type, 'full_stack');
    assert(partialFullStack.architecture_profile.missing_evidence_layers.includes('database'));
    assert(partialFullStack.architecture_profile.missing_evidence_layers.includes('testing'));
    assert.strictEqual(partialFullStack.inspection_metrics.per_layer.database.status, 'missing_expected_evidence');
    assert.strictEqual(partialFullStack.inspection_metrics.per_layer.database.eligible, 1);
    assert.strictEqual(partialFullStack.inspection_metrics.per_layer.database.inspected, 0);
    assert.strictEqual(partialFullStack.inspection_metrics.per_layer.database.skipped, 1);
    assert(partialFullStack.architecture_profile.omitted_important_files.some((f) => f.path === 'backend/models/Item.js'));
    assert.notStrictEqual(partialFullStack.confidence_assessment.max_allowed_confidence, 'high');
    assert(partialFullStack.inspection_limitations.some((l) => /database/i.test(l)));
    console.log('16. Multi-area & full-stack per-layer metrics and missing vs not_applicable: PASS');
  }

  // 17. Large repo inspection limits, important files skipped, and heavy truncation confidence ceilings
  {
    const manyFiles = [
      'package.json',
      'backend/index.js',
      ...Array.from({ length: 18 }, (_, i) => `backend/controllers/c${i}.js`),
      'backend/models/Order.js',
      'frontend/src/App.tsx',
      'node_modules/pkg/index.js',
    ];
    const largePartial = inspectRepository({
      githubUrl: 'https://github.com/example-org/large-repo',
      defaultBranch: 'main',
      allFiles: manyFiles,
      sourceFiles: [
        { path: 'package.json', content: '{"name":"large-repo"}' },
        { path: 'backend/index.js', content: 'const express = require("express");' },
        { path: 'frontend/src/App.tsx', content: 'export default function App() { return <div />; }' },
      ],
    });

    assert.strictEqual(largePartial.inspection_metrics.total_discovered_files, 23);
    assert.strictEqual(largePartial.inspection_metrics.eligible_files, 22);
    assert.strictEqual(largePartial.inspection_metrics.inspected_files, 3);
    assert.strictEqual(largePartial.inspection_metrics.skipped_breakdown.budget_limit, 19);
    assert.strictEqual(largePartial.inspection_metrics.skipped_breakdown.artifacts_or_unsupported, 1);
    assert.strictEqual(largePartial.inspection_completeness.status, 'partial');
    assert.strictEqual(largePartial.confidence_assessment.max_allowed_confidence, 'low');
    assert.strictEqual(largePartial.confidence_assessment.evidence_quality, 'limited');

    // Heavily truncated inspected files (>=75% truncated) cap confidence at low
    const heavilyTruncated = inspectRepository({
      githubUrl: 'https://github.com/example-org/trunc-repo',
      defaultBranch: 'main',
      allFiles: ['backend/a.js', 'backend/b.js', 'backend/c.js', 'backend/d.js'],
      sourceFiles: [
        { path: 'backend/a.js', content: 'const a=1;\n/* ... [truncated middle section to fit analysis budget] ... */\nconst z=2;' },
        { path: 'backend/b.js', content: 'const a=1;\n/* ... [truncated middle section to fit analysis budget] ... */\nconst z=2;' },
        { path: 'backend/c.js', content: 'const a=1;\n/* ... [truncated middle section to fit analysis budget] ... */\nconst z=2;' },
        { path: 'backend/d.js', content: 'const ok = true;' },
      ],
    });

    assert.strictEqual(heavilyTruncated.inspection_metrics.truncated_files, 3);
    assert.strictEqual(heavilyTruncated.inspection_metrics.per_layer.backend.truncated, 3);
    assert.strictEqual(heavilyTruncated.confidence_assessment.max_allowed_confidence, 'low');
    console.log('17. Large repo limits, skipped important files, and truncation ceilings: PASS');
  }

  // 18. Regression: secret exclusions alone do not cap High confidence; small complete utility vs incomplete small repo
  {
    // 18a. Repo with properly excluded .env, credentials.json, and private key but otherwise complete inspection
    const cleanWithSecrets = inspectRepository({
      githubUrl: 'https://github.com/example-org/secret-hygiene-app',
      defaultBranch: 'main',
      allFiles: [
        '.env',
        'config/credentials.json',
        'certs/server.key',
        'package.json',
        'backend/index.js',
        'backend/routes/health.js',
      ],
      sourceFiles: [
        { path: '.env', content: 'API_KEY=secret_placeholder_never_expose' },
        { path: 'certs/server.key', content: 'PRIVATE_KEY_MATERIAL_STUB' },
        { path: 'package.json', content: '{"name":"secret-hygiene-app"}' },
        { path: 'backend/index.js', content: 'const express = require("express"); module.exports = express();' },
        { path: 'backend/routes/health.js', content: 'exports.health = (req, res) => res.json({ ok: true });' },
      ],
    });

    assert.strictEqual(cleanWithSecrets.inspection.inspection_status, 'completed');
    assert.strictEqual(cleanWithSecrets.inspection_completeness.status, 'complete');
    assert.strictEqual(cleanWithSecrets.inspection_metrics.skipped_breakdown.sensitive_file_excluded, 3);
    assert.strictEqual(cleanWithSecrets.inspection_metrics.skipped_breakdown.secret_content_excluded, 0);
    assert.strictEqual(cleanWithSecrets.confidence_assessment.max_allowed_confidence, 'high');
    assert(cleanWithSecrets.inspection_limitations.some((l) => /sensitive/i.test(l)));

    // 18b. If an eligible implementation file has embedded secret content and is withheld, confidence caps below high
    const secretInCode = inspectRepository({
      githubUrl: 'https://github.com/example-org/leaky-code-app',
      defaultBranch: 'main',
      allFiles: ['package.json', 'backend/index.js', 'backend/routes/auth.js'],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"leaky-code-app"}' },
        { path: 'backend/index.js', content: 'const app = {};' },
        { path: 'backend/routes/auth.js', content: 'const key = "gsk_syntheticSecretInSource1234567890ab";' },
      ],
    });
    assert.strictEqual(secretInCode.inspection_metrics.skipped_breakdown.secret_content_excluded, 1);
    assert.strictEqual(secretInCode.confidence_assessment.max_allowed_confidence, 'medium');

    // 18c. Small single-file utility/library with complete inspection qualifies for High confidence
    const smallUtility = inspectRepository({
      githubUrl: 'https://github.com/example-org/slugify-util',
      defaultBranch: 'main',
      readme: '# Slugify Utility\nConverts strings into URL-safe slugs.',
      allFiles: ['README.md', 'package.json', 'src/slugify.js'],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"slugify-util","version":"1.0.0"}' },
        { path: 'src/slugify.js', content: 'exports.slugify = (s) => String(s).toLowerCase().trim().replace(/\\s+/g, "-");' },
      ],
    });

    assert.strictEqual(smallUtility.architecture_profile.architecture_type, 'general_or_library');
    assert.strictEqual(smallUtility.inspection_completeness.status, 'complete');
    assert.strictEqual(smallUtility.inspection_completeness.eligible_file_coverage_percentage, 100);
    assert.strictEqual(smallUtility.confidence_assessment.max_allowed_confidence, 'high');

    // 18d. Genuinely incomplete small repository (missing implementation files / layers) receives Low confidence
    const incompleteSmall = inspectRepository({
      githubUrl: 'https://github.com/example-org/incomplete-small-app',
      defaultBranch: 'main',
      readme: '# Small App',
      allFiles: ['README.md', 'package.json', 'src/index.js', 'src/routes/api.js'],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"incomplete-small-app"}' },
      ],
    });

    assert.strictEqual(incompleteSmall.inspection_metrics.inspected_implementation_files, 0);
    assert.strictEqual(incompleteSmall.inspection_completeness.status, 'partial');
    assert.strictEqual(incompleteSmall.confidence_assessment.max_allowed_confidence, 'low');
    assert.strictEqual(incompleteSmall.confidence_assessment.evidence_quality, 'limited');
    console.log('18. Regression (secret exclusions without false cap, small complete utility, genuinely incomplete small repo): PASS');
  }

  console.log('ALL REPO INSPECTOR TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
