const assert = require('assert');
const { inspectRepository } = require('./repoInspector');
const {
  ESTIMATED_CHARS_PER_TOKEN,
  buildContextBudget,
} = require('./contextBudgeter');

function makeSyntheticInspection(overrides = {}) {
  const base = inspectRepository({
    githubUrl: 'https://github.com/example-org/projectlens-sample',
    description: 'Synthetic full-stack repository',
    language: 'JavaScript',
    defaultBranch: 'main',
    commitSha: 'deadbeef1234',
    readme: '# Sample Project\n' + 'Documentation overview line.\n'.repeat(20),
    dependencies: { express: '^4.19.0', react: '^18.2.0', mongoose: '^8.0.0' },
    allFiles: [
      'README.md',
      'package.json',
      'backend/server.js',
      'backend/routes/authRoutes.js',
      'backend/controllers/authController.js',
      'backend/models/User.js',
      'backend/tests/auth.test.js',
      'frontend/src/App.jsx',
      'frontend/src/components/Dashboard.jsx',
      'frontend/src/components/MetricsCard.jsx',
    ],
    sourceFiles: [
      {
        path: 'package.json',
        content: '{"name":"sample","dependencies":{"express":"^4.19.0","react":"^18.2.0"}}',
      },
      {
        path: 'backend/server.js',
        content: 'const express = require("express");\nconst app = express();\napp.listen(5000);',
      },
      {
        path: 'backend/routes/authRoutes.js',
        content: 'const router = require("express").Router();\nrouter.post("/login", login);\nmodule.exports = router;',
      },
      {
        path: 'backend/controllers/authController.js',
        content: 'exports.login = async (req, res) => { return res.json({ ok: true }); };',
      },
      {
        path: 'backend/models/User.js',
        content: 'const mongoose = require("mongoose");\nmodule.exports = mongoose.model("User", {});',
      },
      {
        path: 'backend/tests/auth.test.js',
        content: 'test("auth login returns 200", () => { expect(true).toBe(true); });',
      },
      {
        path: 'frontend/src/App.jsx',
        content: 'import Dashboard from "./components/Dashboard";\nexport default function App() { return <Dashboard />; }',
      },
      {
        path: 'frontend/src/components/Dashboard.jsx',
        content: 'export default function Dashboard() { return <section><h1>Dashboard</h1></section>; }',
      },
      {
        path: 'frontend/src/components/MetricsCard.jsx',
        content: 'export function MetricsCard({ score }) { return <div>{score}</div>; }',
      },
    ],
  });

  return { ...base, ...overrides };
}

function runTests() {
  // 1. Empty repository
  {
    const emptyInsp = inspectRepository({
      githubUrl: 'https://github.com/example-org/empty',
      allFiles: [],
      sourceFiles: [],
      readme: '',
    });
    const res = buildContextBudget(emptyInsp);
    assert.strictEqual(res.readme.included, false);
    assert.deepStrictEqual(res.selected_files, []);
    assert.strictEqual(res.character_counts.selected_total_chars, 0);
    assert.strictEqual(res.ai_context.source_files.length, 0);
    assert.strictEqual(res.budget.estimated_tokens.is_estimate, true);
    console.log('1. Empty repository: PASS');
  }

  // 2. README prioritization (cannot consume the entire budget)
  {
    const hugeReadme = 'README section content line for project overview.\n'.repeat(100); // ~5000 chars
    const insp = inspectRepository({
      readme: hugeReadme,
      sourceFiles: [
        { path: 'src/index.js', content: 'console.log("entry point logic stays within budget");' },
      ],
    });
    const res = buildContextBudget(insp, { maxTotalChars: 1000 });
    assert.strictEqual(res.readme.included, true);
    assert(res.readme.selected_chars <= 350, `README took ${res.readme.selected_chars} of 1000 total budget`);
    assert.strictEqual(res.readme.truncated, true);
    assert.strictEqual(res.selected_files.length, 1);
    assert.strictEqual(res.selected_files[0].path, 'src/index.js');
    console.log('2. README prioritization without starving source files: PASS');
  }

  // 3. Role-independent file selection across different target roles (metadata preserved cleanly)
  {
    const insp = makeSyntheticInspection();

    const noRole = buildContextBudget(insp);
    const fe = buildContextBudget(insp, { targetRole: 'Frontend Developer', tier: 'compact-sample' });
    const be = buildContextBudget(insp, { targetRole: 'Backend Developer', tier: 'compact-sample' });
    const ai = buildContextBudget(insp, { targetRole: 'AI/ML Developer', tier: 'compact-sample' });
    const fs = buildContextBudget(insp, { targetRole: 'Full Stack Developer', tier: 'compact-sample' });

    // Identical repository + budget tier produces identical selected files regardless of targetRole
    assert.deepStrictEqual(fe.selected_files, be.selected_files);
    assert.deepStrictEqual(be.selected_files, ai.selected_files);
    assert.deepStrictEqual(ai.selected_files, fs.selected_files);
    assert.deepStrictEqual(fe.omitted_files, be.omitted_files);

    // targetRole stays preserved as evaluation metadata without controlling file selection
    assert.strictEqual(noRole.coverage_and_limitations.target_role, null);
    assert.strictEqual(fe.coverage_and_limitations.target_role, 'Frontend Developer');
    assert.strictEqual(be.ai_context.role_context.target_role, 'Backend Developer');
    assert.strictEqual(fe.coverage_and_limitations.role_selection_mode, 'role_independent');
    console.log('3. Role-independent file selection across target roles: PASS');
  }

  // 4. Default null role metadata preserved cleanly
  {
    const insp = makeSyntheticInspection();
    const res = buildContextBudget(insp);
    assert.strictEqual(res.coverage_and_limitations.target_role, null);
    assert.strictEqual(res.coverage_and_limitations.role_selection_mode, 'role_independent');
    assert.strictEqual(res.ai_context.role_context.target_role, null);
    assert.strictEqual(res.ai_context.role_context.role_selection_mode, 'role_independent');
    console.log('4. Null target role metadata preserved: PASS');
  }

  // 5 & 6. Trusted-path enforcement & excluded file rejection
  {
    const syntheticLeak = 'gsk_syntheticSecretNeverPassToAiContext1234567';
    const insp = makeSyntheticInspection();
    // Tamper copy by injecting untrusted path and secret-bearing content into content_payload
    const tampered = JSON.parse(JSON.stringify(insp));
    tampered.content_payload.source_files.push(
      { path: 'src/untrustedFabricated.js', category: 'Backend', content: 'const x = 1;' },
      { path: 'backend/.env', category: 'Configuration', content: 'PORT=5000' },
      { path: 'backend/routes/authRoutes.js', category: 'API / integrations', content: 'const k = "' + syntheticLeak + '";' }
    );
    // Simulate .env being in files_excluded
    tampered.files_excluded.push({
      path: 'backend/.env',
      exclusion_type: 'sensitive_file',
      reason: 'Sensitive file excluded.',
    });

    const res = buildContextBudget(tampered);
    const selectedPaths = res.selected_files.map((f) => f.path);
    assert(!selectedPaths.includes('src/untrustedFabricated.js'));
    assert(!selectedPaths.includes('backend/.env'));
    assert(!selectedPaths.includes('backend/routes/authRoutes.js'));

    assert(res.omitted_files.some((o) => o.path === 'src/untrustedFabricated.js' && o.reason_code === 'untrusted_path'));
    assert(res.omitted_files.some((o) => o.path === 'backend/.env' && o.reason_code === 'excluded_for_security'));
    assert(res.omitted_files.some((o) => o.path === 'backend/routes/authRoutes.js' && o.reason_code === 'excluded_for_security'));
    assert.strictEqual(JSON.stringify(res.ai_context).includes(syntheticLeak), false);
    console.log('5 & 6. Trusted-path enforcement & excluded file rejection: PASS');
  }

  // 7 & 8 & 9. Oversized file handling, character/token budget enforcement, and no silent truncation
  {
    const longLine = 'function processStep(value) { return value + 1; }\n';
    const oversizedCode = longLine.repeat(80); // ~4000 chars
    const insp = inspectRepository({
      readme: '# Budget Test\nShort README.',
      sourceFiles: [
        { path: 'src/bigService.js', content: oversizedCode },
        { path: 'src/secondary.js', content: 'exports.run = () => "runs";' },
        { path: 'src/third.js', content: 'exports.extra = () => "extra module content that may exceed small total cap";'.repeat(5) },
      ],
    });

    const res = buildContextBudget(insp, {
      maxFileChars: 700,
      maxTotalChars: 1100,
      maxTokenEstimate: 400, // 400 * 3.5 = 1400 > 1100, so 1100 wins; with 250 tokens -> 875 wins
    });

    const big = res.selected_files.find((f) => f.path === 'src/bigService.js');
    assert(big, 'Expected bigService.js to be selected as bounded excerpt');
    assert(big.selected_chars <= 700);
    assert.strictEqual(big.truncated, true);
    assert(big.content.includes('contextBudgeter'));
    assert(big.selection_reason.includes('bounded excerpt applied'));
    assert.strictEqual(res.budget.truncation_recorded, true);
    assert(res.budget.truncated_files.includes('src/bigService.js'));
    assert(res.character_counts.selected_total_chars <= 1100);
    assert(res.coverage_and_limitations.inspection_limitations.some((l) => /excerpted/i.test(l)));

    // Verify token estimation never treats chars === tokens
    assert.strictEqual(res.budget.estimated_tokens.is_estimate, true);
    assert.strictEqual(ESTIMATED_CHARS_PER_TOKEN, 3.5);
    assert.notStrictEqual(
      res.budget.estimated_tokens.selected_estimated_tokens,
      res.character_counts.selected_total_chars
    );
    console.log('7 & 8 & 9. Oversized handling, budget enforcement, and transparent truncation: PASS');
  }

  // 10. Duplicate evidence reduction
  {
    const boiler = [
      'import React from "react";',
      'export function ItemRow({ id, title, status, onSelect }) {',
      '  if (!id) return null;',
      '  const label = status ? status.toUpperCase() : "PENDING";',
      '  return <li onClick={() => onSelect(id)}><span>{title}</span><em>{label}</em></li>;',
      '}',
    ].join('\n');

    const insp = inspectRepository({
      readme: '# Duplicate Components',
      sourceFiles: [
        { path: 'frontend/components/AlphaRow.jsx', content: boiler },
        { path: 'frontend/components/BetaRow.jsx', content: boiler.replace('ItemRow', 'BetaItemRow') },
        { path: 'backend/server.js', content: 'console.log("server");' },
      ],
    });

    const res = buildContextBudget(insp);
    const dupOmission = res.omitted_files.find((o) => o.reason_code === 'duplicate_evidence');
    assert(dupOmission, 'Expected near-duplicate component to be omitted as duplicate_evidence');
    assert.strictEqual(res.selected_files.filter((f) => f.path.endsWith('Row.jsx')).length, 1);
    console.log('10. Duplicate evidence reduction: PASS');
  }

  // 11. Missing and invalid budget options
  {
    const insp = makeSyntheticInspection();
    const defaultsRes = buildContextBudget(insp, undefined);
    assert.strictEqual(defaultsRes.budget.tier_name, 'full-sample');

    const invalidCases = [
      { tier: 'nonexistent-tier' },
      { maxFiles: 0 },
      { maxFiles: -3 },
      { maxFiles: 2.5 },
      { maxTotalChars: 10 },
      { maxFileChars: '500' },
      { maxTokenEstimate: 10 },
      { targetRole: 'Chief Astronaut' },
    ];
    for (const badOpts of invalidCases) {
      assert.throws(
        () => buildContextBudget(insp, badOpts),
        (err) => err.name === 'ContextBudgetError' && err.code === 'INVALID_BUDGET_OPTION'
      );
    }
    assert.throws(() => buildContextBudget(null), (err) => err.name === 'ContextBudgetError');
    console.log('11. Missing and invalid budget options: PASS');
  }

  // 12. Security-safe output & immutability of original inspectionResult
  {
    const insp = makeSyntheticInspection({
      security_findings: [
        {
          file_path: 'config/leaked.js',
          finding_type: 'suspected_secret',
          categories: ['api_key_or_token'],
          severity: 'high',
          action_taken: 'excluded_from_ai_payload',
          reason: 'Suspected secret excluded.',
        },
      ],
    });
    const beforeSnapshot = JSON.stringify(insp);
    const res = buildContextBudget(insp, { targetRole: 'Full Stack Developer' });
    const afterSnapshot = JSON.stringify(insp);

    assert.strictEqual(afterSnapshot, beforeSnapshot, 'Original inspectionResult was mutated!');
    assert.strictEqual('security_findings' in res.ai_context, false);
    assert.strictEqual(JSON.stringify(res.ai_context).includes('config/leaked.js'), false);
    console.log('12. Security-safe output and input immutability: PASS');
  }

  // 13. Preservation of important file categories under constrained file limits
  {
    const insp = inspectRepository({
      readme: '# Layered App',
      sourceFiles: [
        { path: 'backend/controllers/aController.js', content: 'exports.a = (req, res) => res.send("a");' },
        { path: 'backend/controllers/bController.js', content: 'exports.b = (req, res) => res.send("b");' },
        { path: 'backend/controllers/cController.js', content: 'exports.c = (req, res) => res.send("c");' },
        { path: 'backend/models/Item.js', content: 'module.exports = { schema: { name: String } };' },
        { path: 'frontend/src/App.jsx', content: 'export default function App() { return <div />; }' },
        { path: 'backend/tests/api.test.js', content: 'test("api", () => expect(1).toBe(1));' },
        { path: 'package.json', content: '{"name":"layered-app","dependencies":{"express":"^4.19.0"}}' },
      ],
    });

    const res = buildContextBudget(insp, { targetRole: 'Full Stack Developer', maxFiles: 5 });
    const cats = res.coverage_and_limitations.categories_represented;
    assert(cats.includes('Configuration'));
    assert(cats.includes('Database'));
    assert(cats.includes('Frontend'));
    assert(cats.includes('Testing'));
    assert(cats.includes('API / integrations'));
    console.log('13. Preservation of important file categories: PASS');
  }

  // 14. Deterministic selection for identical inputs
  {
    const insp = makeSyntheticInspection();
    const runA = buildContextBudget(insp, { targetRole: 'Full Stack Developer', tier: 'compact-sample' });
    const runB = buildContextBudget(insp, { targetRole: 'Full Stack Developer', tier: 'compact-sample' });
    assert.deepStrictEqual(runA, runB);
    console.log('14. Deterministic selection for identical inputs: PASS');
  }

  // 15. Cross-layer preservation (frontend, backend, database, testing, AI/ML, mobile, DevOps) & anti-crowding
  {
    const multiLayerInsp = inspectRepository({
      githubUrl: 'https://github.com/example-org/polyglot-platform',
      defaultBranch: 'main',
      readme: '# Polyglot Platform\nWeb + AI + Mobile + Docker.',
      allFiles: [
        'package.json',
        'backend/index.js',
        'backend/middleware/authMiddleware.js',
        ...Array.from({ length: 5 }, (_, i) => `backend/routes/r${i}.js`),
        'backend/models/User.js',
        'frontend/src/App.tsx',
        'ai/pipeline.py',
        'mobile/lib/main.dart',
        'Dockerfile',
        'tests/e2e.test.js',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"polyglot-platform"}' },
        { path: 'backend/index.js', content: 'const express = require("express"); module.exports = express();' },
        { path: 'backend/middleware/authMiddleware.js', content: 'exports.protect = (req, res, next) => next();' },
        ...Array.from({ length: 5 }, (_, i) => ({
          path: `backend/routes/r${i}.js`,
          content: `exports.handler${i} = (req, res) => res.json({ route: ${i} });`,
        })),
        { path: 'backend/models/User.js', content: 'module.exports = { schema: "User" };' },
        { path: 'frontend/src/App.tsx', content: 'export default function App() { return <main />; }' },
        { path: 'ai/pipeline.py', content: 'def infer(x): return x' },
        { path: 'mobile/lib/main.dart', content: 'void main() {}' },
        { path: 'Dockerfile', content: 'FROM node:20-alpine' },
        { path: 'tests/e2e.test.js', content: 'test("e2e", () => {});' },
      ],
    });

    // Even when restricted to 10 files (fewer than 14 total source files) under Frontend Developer role,
    // all key layers remain represented and important files are preserved
    const budgeted = buildContextBudget(multiLayerInsp, {
      targetRole: 'Frontend Developer',
      maxFiles: 10,
    });

    const layers = new Set(budgeted.coverage_and_limitations.layers_represented);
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
      assert(layers.has(expectedLayer), `Expected layer "${expectedLayer}" to be preserved`);
    }

    // Important entry & auth files retained while extra excess routes are transparently omitted by layer
    assert(budgeted.selected_file_paths.includes('backend/index.js'));
    assert(budgeted.selected_file_paths.includes('backend/middleware/authMiddleware.js'));
    assert(budgeted.omitted_files_by_layer.api.length >= 1);
    assert(budgeted.omitted_files.some((o) => o.reason_code === 'lower_relevance'));
    assert.strictEqual(
      budgeted.ai_context.source_files.some((f) =>
        budgeted.coverage_and_limitations.omitted_files_not_ai_inspected.includes(f.path)
      ),
      false,
      'Omitted files must never appear inside ai_context.source_files'
    );
    console.log('15. Cross-layer preservation, anti-crowding, and transparent per-layer omissions: PASS');
  }

  // 16. Inspection metadata forwarding and Groq budget tier limits respected
  {
    const insp = makeSyntheticInspection();
    const res = buildContextBudget(insp, {
      targetRole: 'Backend Developer',
      tier: 'focused-sample',
    });

    assert.deepStrictEqual(res.inspection_metrics, insp.inspection_metrics);
    assert.deepStrictEqual(res.architecture_profile, insp.architecture_profile);
    assert.deepStrictEqual(res.inspection_completeness, insp.inspection_completeness);
    assert.deepStrictEqual(res.confidence_assessment, insp.confidence_assessment);
    assert(Array.isArray(res.inspection_limitations) && res.inspection_limitations.length > 0);
    assert(res.selected_files.length <= res.budget.limits.max_files);
    assert(res.character_counts.selected_total_chars <= 3500);
    assert.strictEqual(res.budget.limits.max_total_chars, 3500);
    assert(res.budget.estimated_tokens.selected_estimated_tokens <= res.budget.estimated_tokens.max_estimated_tokens);
    console.log('16. Inspection metadata forwarding and Groq tier limits preserved: PASS');
  }

  // 17. Task 1 & 2: optimized focused-sample packing across all layers within unchanged 3500-char limit + stage metrics
  {
    const hugeBody = (label) =>
      `// ${label}\n` + `function work_${label}(x) { return x; }\n`.repeat(55) + `\nmodule.exports = { work_${label} };`;

    const multiAreaHugeInsp = inspectRepository({
      githubUrl: 'https://github.com/example-org/projectlens-style',
      defaultBranch: 'main',
      readme: '# ProjectLens\n' + 'README claim that dashboard analytics exist.\n'.repeat(30),
      allFiles: [
        'README.md',
        'package.json',
        'backend/index.js',
        'backend/controllers/projectController.js',
        'backend/models/ProjectResult.js',
        'backend/middleware/authMiddleware.js',
        'backend/evaluation-engine/prompts/promptBuilder.js',
        'backend/controllers/projectController.test.js',
        'frontend/src/app/dashboard/page.tsx',
        'Dockerfile',
        'backend/routes/extraRoute.js',
      ],
      sourceFiles: [
        { path: 'package.json', content: '{"name":"projectlens","dependencies":{"express":"^4.19.0","next":"16.2.4"}}' },
        { path: 'backend/index.js', content: hugeBody('backend_index') },
        { path: 'backend/controllers/projectController.js', content: hugeBody('project_controller') },
        { path: 'backend/models/ProjectResult.js', content: hugeBody('project_model') },
        { path: 'backend/middleware/authMiddleware.js', content: hugeBody('auth_middleware') },
        { path: 'backend/evaluation-engine/prompts/promptBuilder.js', content: hugeBody('prompt_builder') },
        { path: 'backend/controllers/projectController.test.js', content: hugeBody('controller_test') },
        { path: 'frontend/src/app/dashboard/page.tsx', content: hugeBody('dashboard_page') },
        { path: 'Dockerfile', content: 'FROM node:20-alpine\nWORKDIR /app\nCMD ["node","index.js"]' },
        { path: 'backend/routes/extraRoute.js', content: hugeBody('extra_route') },
      ],
    });

    const feFocused = buildContextBudget(multiAreaHugeInsp, {
      targetRole: 'Frontend Developer',
      tier: 'focused-sample',
    });
    const beFocused = buildContextBudget(multiAreaHugeInsp, {
      targetRole: 'Backend Developer',
      tier: 'focused-sample',
    });
    const nullFocused = buildContextBudget(multiAreaHugeInsp, {
      targetRole: null,
      tier: 'focused-sample',
    });

    // Role-independent deterministic selection
    assert.deepStrictEqual(feFocused.selected_file_paths, beFocused.selected_file_paths);
    assert.deepStrictEqual(beFocused.selected_file_paths, nullFocused.selected_file_paths);

    // Unchanged Groq character & token ceilings
    assert.strictEqual(feFocused.budget.limits.max_total_chars, 3500);
    assert(feFocused.character_counts.selected_total_chars <= 3500);
    assert(feFocused.readme.selected_chars <= 450);

    // Preserves every detected implementation layer instead of starving after 4 large files
    const layers = new Set(feFocused.coverage_and_limitations.layers_represented);
    for (const expectedLayer of [
      'manifests',
      'backend',
      'frontend',
      'api',
      'database',
      'testing',
      'ai_ml',
      'devops',
    ]) {
      assert(layers.has(expectedLayer), `Expected layer "${expectedLayer}" in focused-sample`);
    }
    assert(feFocused.selected_file_paths.length >= 8);
    assert.strictEqual(feFocused.coverage_and_limitations.readme_claims_kept_separate_from_code_evidence, true);

    // Large core files were excerpted usefully with truncation reasons recorded
    const truncatedEntry = feFocused.selected_files.find(
      (f) => f.path === 'backend/controllers/projectController.js'
    );
    if (truncatedEntry) {
      assert.strictEqual(truncatedEntry.truncated, true);
      assert(truncatedEntry.selected_chars >= 250);
      assert(truncatedEntry.truncation_reason);
    }

    // Stage metrics separate repository-inspected from supplied-to-Groq and omitted-before-AI
    assert.strictEqual(
      feFocused.stage_metrics.repository_inspected_files,
      multiAreaHugeInsp.inspection_metrics.inspected_files
    );
    assert.strictEqual(
      feFocused.stage_metrics.files_supplied_to_groq,
      feFocused.selected_files.length + (feFocused.readme.included ? 1 : 0)
    );
    assert.strictEqual(
      feFocused.stage_metrics.files_omitted_before_ai,
      feFocused.omitted_files.length
    );
    assert.strictEqual(feFocused.stage_metrics.ai_inspected_evidence_files, null);
    console.log('17. Task 1 & 2 focused-sample multi-layer packing, excerpts, and stage metrics: PASS');
  }

  console.log('ALL CONTEXT BUDGETER TESTS PASSED');
}

runTests();
