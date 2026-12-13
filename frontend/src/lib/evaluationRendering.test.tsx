import assert from "node:assert";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CANONICAL_DIMENSIONS,
  EXPERIENCE_LEVELS,
  TARGET_ROLES,
  V1Evaluation,
  V1_SCHEMA_VERSION,
} from "./evaluationTypes";
import {
  buildAnalyzeRequestBody,
  detectReportFormat,
  getScoreLabelClient,
  normalizeHistoryCardState,
  normalizeV1Dimensions,
} from "./evaluationHelpers";
import { EvaluationReport } from "../components/EvaluationReport";

function makeSyntheticV1Evaluation(overrides: Partial<V1Evaluation> = {}): V1Evaluation {
  return {
    schema_version: V1_SCHEMA_VERSION,
    evaluation_status: "completed",
    project: {
      name: "lens-demo-app",
      description: "Full-stack React and Express project.",
      repository_url: "https://github.com/example-org/lens-demo-app",
      primary_languages: ["TypeScript", "JavaScript"],
      verified_technologies: ["Next.js", "Express", "MongoDB"],
      project_category: "Web Application",
      architecture_summary: "Next.js UI calling Express API routes.",
    },
    evaluation_context: {
      target_role: "Full Stack Developer",
      role_selection_source: "ai_inferred",
      experience_level: "Fresher",
      experience_selection_source: "default_assessment",
      role_inference_reason: "Both React components and Express routes were inspected.",
      evaluation_focus: "Full-stack engineering fundamentals",
    },
    repository_inspection: {
      inspection_status: "partial",
      total_files_discovered: 16,
      candidate_files_identified: 10,
      files_inspected: [
        {
          path: "backend/server.js",
          purpose: "Express server bootstrap",
          observations: "Configures JSON parsing and project routes.",
          evaluation_dimensions: ["architecture"],
        },
      ],
      files_excluded: [{ path: "backend/.env", reason: "Sensitive file excluded" }],
      areas_inspected: ["Backend routes"],
      areas_not_verified: ["Automated tests"],
      coverage_percentage: 50,
      inspection_summary: "Inspected core server and UI entry files.",
      limitations: ["Automated tests were not executed."],
    },
    project_assessment: {
      overall_summary: "Solid structure across backend and frontend with missing automated tests.",
      technical_maturity: "Strong",
      role_readiness: "Promising",
      experience_level_alignment: "Appropriate for Fresher baseline.",
      main_observation: "Clear API separation; testing coverage needs improvement.",
    },
    dimension_scores: CANONICAL_DIMENSIONS.map((dim) => {
      if (dim.id === "testing") {
        return {
          dimension_id: dim.id,
          dimension_name: dim.name,
          status: "not_verifiable",
          weight: dim.weight,
          score: null,
          score_label: null,
          assessment: "No automated test files were present in retrieved paths.",
          evidence: [],
          strengths: [],
          weaknesses: [],
          confidence: "low",
        };
      }
      if (dim.id === "practical_impact") {
        return {
          dimension_id: dim.id,
          dimension_name: dim.name,
          status: "not_applicable",
          weight: dim.weight,
          score: null,
          score_label: null,
          assessment: "Real-world user adoption is outside static inspection scope.",
          evidence: [],
          strengths: [],
          weaknesses: [],
          confidence: "low",
        };
      }
      return {
        dimension_id: dim.id,
        dimension_name: dim.name,
        status: "evaluated",
        weight: dim.weight,
        score: 82,
        score_label: "Strong",
        assessment: `Consistent engineering quality for ${dim.shortName}.`,
        evidence: [
          {
            file_path: "backend/server.js",
            line_start: 1,
            line_end: 15,
            component: "app",
            observation: "Registers Express routes and error handlers cleanly.",
            evidence_type: "direct",
          },
        ],
        strengths: ["Readable module separation."],
        weaknesses: ["Could expand boundary validation."],
        confidence: "medium",
      };
    }),
    overall_score: 82,
    strengths: [
      {
        title: "Clean server structure",
        description: "Routes and controllers are modularly separated.",
        evidence_paths: ["backend/server.js"],
        impact: "Easier long-term maintenance.",
        confidence: "high",
      },
    ],
    weaknesses: [
      {
        title: "Missing automated tests",
        description: "No unit or integration test suite discovered.",
        evidence_paths: ["backend/server.js"],
        impact: "Changes cannot be regression-tested automatically.",
        confidence: "high",
      },
    ],
    technical_findings: [
      {
        id: "FIND-001",
        title: "Missing input schema check",
        category: "security",
        severity: "high",
        finding_type: "confirmed_issue",
        description: "Request body fields are read directly without schema validation.",
        evidence: [
          {
            file_path: "backend/server.js",
            line_start: null,
            line_end: null,
            component: "handler",
            observation: "Direct property access on req.body.",
            evidence_type: "direct",
          },
        ],
        potential_impact: "Unexpected input types may reach persistence layer.",
        recommendation: "Validate fields explicitly before DB writes.",
        verification_status: "verified_in_source",
      },
      {
        id: "FIND-002",
        title: "Rate limiting not observed",
        category: "reliability",
        severity: "medium",
        finding_type: "potential_risk",
        description: "No throttling middleware observed on public routes.",
        evidence: [],
        potential_impact: "Burst traffic could strain server resources.",
        recommendation: "Add request rate limiting.",
        verification_status: "partially_verified",
      },
    ],
    improvement_plan: [
      {
        priority: "important",
        title: "Add Express route validation and tests",
        problem: "Endpoints lack automated test and validation coverage.",
        affected_files: ["backend/server.js"],
        recommended_action: "Add request validation helpers and Supertest specs.",
        expected_outcome: "Safer input handling and regression protection.",
        related_dimensions: ["security", "testing"],
        estimated_effort: "medium",
      },
    ],
    learning_recommendations: [],
    interview_preparation: {
      likely_questions: [
        {
          question: "How does your backend separate route registration and business logic?",
          reason: "Inspected server entry file.",
          related_files: ["backend/server.js"],
          suggested_answer_points: ["Explain router and controller boundaries."],
          difficulty: "beginner",
        },
      ],
      technical_discussion_points: [],
      topics_to_revise: [],
    },
    resume_readiness: {
      status: "good",
      summary: "Well-scoped full-stack repository once tests are added.",
      verified_resume_points: [
        {
          statement: "Built a full-stack application with Next.js and Express.",
          evidence_paths: ["backend/server.js"],
          verification_status: "verified",
        },
      ],
      missing_information: [],
      suggested_improvements: [],
    },
    evaluation_confidence: {
      level: "medium",
      evaluated_weight_coverage: 82,
      evidence_quality: "moderate",
      reason: "Core server entry was verified while tests remain absent.",
    },
    limitations: ["Automated tests were not executed."],
    ...overrides,
  };
}

export function runFrontendVerificationTests() {
  // 1. Canonical options and request builder
  assert.strictEqual(CANONICAL_DIMENSIONS.length, 10);
  assert.strictEqual(TARGET_ROLES.length, 6);
  assert.strictEqual(EXPERIENCE_LEVELS.length, 5);
  assert.deepStrictEqual(
    buildAnalyzeRequestBody({ githubUrl: " https://github.com/a/b ", targetRole: "", experienceLevel: "" }),
    { githubUrl: "https://github.com/a/b" }
  );
  assert.deepStrictEqual(
    buildAnalyzeRequestBody({
      githubUrl: "https://github.com/a/b",
      targetRole: "Backend Developer",
      experienceLevel: "Junior Developer",
    }),
    {
      githubUrl: "https://github.com/a/b",
      targetRole: "Backend Developer",
      experienceLevel: "Junior Developer",
    }
  );

  // 2. Render v1 report with all overview fields, 10 dimensions, findings, resume, interview, limitations
  const v1 = makeSyntheticV1Evaluation();
  const v1Html = renderToStaticMarkup(
    React.createElement(EvaluationReport, {
      evaluation: v1,
      repoInfo: { name: "lens-demo-app", language: "TypeScript" },
      githubUrl: "https://github.com/example-org/lens-demo-app",
      createdAt: "2026-12-10T10:00:00.000Z",
      headerActionLabel: "Analyze another",
      onHeaderAction: () => {},
    })
  );
  assert(v1Html.includes("82"));
  assert(v1Html.includes("Strong"));
  assert(v1Html.includes("82%"));
  assert(v1Html.includes("Full Stack Developer"));
  assert(v1Html.includes("AI Inferred"));
  assert(v1Html.includes("Fresher"));
  assert(v1Html.includes("Provisional Default"));
  assert(v1Html.includes("Technical Depth — 12%"));
  assert(v1Html.includes("Testing — 10%"));
  assert(v1Html.includes("Not Verifiable"));
  assert(v1Html.includes("Not Applicable"));
  assert(v1Html.includes("Confirmed Issues (1)"));
  assert(v1Html.includes("Potential Risks (1)"));
  assert(v1Html.includes("Missing input schema check"));
  assert(v1Html.includes("Verified") || v1Html.includes("verified"));
  assert(v1Html.includes("How does your backend separate route registration"));
  assert(v1Html.includes("Automated tests were not executed."));
  assert(!v1Html.includes("0/100"), "Excluded dimensions must never render 0/100");

  // 3. Render null overall_score & all not_verifiable dimensions (never displays 0!)
  assert.strictEqual(getScoreLabelClient(null), null);
  const nullV1 = makeSyntheticV1Evaluation({
    overall_score: null,
    dimension_scores: CANONICAL_DIMENSIONS.map((d) => ({
      dimension_id: d.id,
      dimension_name: d.name,
      status: "not_verifiable",
      weight: d.weight,
      score: null,
      score_label: null,
      assessment: "Missing evidence.",
      evidence: [],
      strengths: [],
      weaknesses: [],
      confidence: "low",
    })),
    evaluation_confidence: {
      level: "low",
      evaluated_weight_coverage: 0,
      evidence_quality: "limited",
      reason: "Insufficient code retrieved.",
    },
  });
  const nullNorm = normalizeV1Dimensions(nullV1.dimension_scores);
  assert(nullNorm.every((d) => d.score === null));
  const nullHtml = renderToStaticMarkup(
    React.createElement(EvaluationReport, {
      evaluation: nullV1,
      githubUrl: "https://github.com/example-org/empty-ish",
    })
  );
  assert(nullHtml.includes("Not Scored (Insufficient Evidence)"));
  assert(!nullHtml.includes("0/100"), "Null overall/dimension scores must never display 0/100");

  // 4. Render legacy-v0 evaluation cleanly
  const legacyEval = {
    impressivenessScore: 76,
    complexityLevel: "Intermediate",
    interviewerVerdict: "Good Express API foundation.",
    projectSummary: "Legacy summary",
    strengths: ["Modular controllers"],
    weaknesses: ["Missing tests"],
    scoreBreakdown: { technicalDepth: 78, codeQuality: 75 },
  };
  const legacyHtml = renderToStaticMarkup(
    React.createElement(EvaluationReport, {
      evaluation: legacyEval,
      evaluationView: {
        format: "legacy-v0",
        is_legacy: true,
        is_v1: false,
        is_unsupported: false,
        legacy_evaluation: legacyEval,
        v1_evaluation: null,
      },
      projectName: "legacy-repo",
      githubUrl: "https://github.com/example-org/legacy-repo",
      createdAt: "2026-06-01T10:00:00.000Z",
    })
  );
  assert(legacyHtml.includes("Legacy Format (v0)"));
  assert(legacyHtml.includes("76"));
  assert(legacyHtml.includes("Good Express API foundation."));

  // 5. Render unsupported future schema version with zero fabricated scores
  const unsupportedHtml = renderToStaticMarkup(
    React.createElement(EvaluationReport, {
      evaluation: { schema_version: "projectlens-evaluation-v9", overall_score: 99 },
      evaluationView: {
        format: "unsupported",
        is_legacy: false,
        is_v1: false,
        is_unsupported: true,
        source_schema_version: "projectlens-evaluation-v9",
        legacy_evaluation: null,
        v1_evaluation: null,
        compatibility_notes: ["Unsupported future version v9."],
      },
      projectName: "future-repo",
      githubUrl: "https://github.com/example-org/future-repo",
    })
  );
  assert(unsupportedHtml.includes("Unsupported Evaluation Schema Version"));
  assert(unsupportedHtml.includes("projectlens-evaluation-v9"));
  assert(!unsupportedHtml.includes("99/100"), "Unsupported format must not display fabricated score");

  // 6. History card states across v1, legacy-v0, unsupported
  const v1Card = normalizeHistoryCardState({
    _id: "1",
    projectName: "v1-proj",
    githubUrl: "https://github.com/a/b",
    createdAt: "2026-12-10T10:00:00.000Z",
    evaluationView: {
      format: "v1",
      is_legacy: false,
      is_v1: true,
      is_unsupported: false,
      score_summary: {
        display_score: 82,
        score_label: "Strong",
        score_source: "v1_weighted_rubric",
        overall_score: 82,
        evaluated_weight_coverage: 82,
        is_v1_weighted_score: true,
      },
      legacy_evaluation: null,
      v1_evaluation: v1,
    },
  });
  assert.strictEqual(v1Card.badgeLabel, "v1 Rubric");
  assert.strictEqual(v1Card.scoreText, "82/100");
  assert.strictEqual(v1Card.coverageText, "82% weight coverage");

  const legacyCard = normalizeHistoryCardState({
    _id: "2",
    projectName: "legacy-proj",
    githubUrl: "https://github.com/a/c",
    createdAt: "2026-06-01T10:00:00.000Z",
    evaluationView: {
      format: "legacy-v0",
      is_legacy: true,
      is_v1: false,
      is_unsupported: false,
      score_summary: {
        display_score: 76,
        score_label: "Intermediate",
        score_source: "legacy_impressiveness_score",
        overall_score: null,
        evaluated_weight_coverage: null,
        is_v1_weighted_score: false,
      },
      legacy_evaluation: legacyEval,
      v1_evaluation: null,
    },
  });
  assert.strictEqual(legacyCard.badgeLabel, "Legacy (v0)");
  assert.strictEqual(legacyCard.scoreText, "76/100");
  assert.strictEqual(legacyCard.scoreSubtitle, "Legacy score (not comparable to v1)");

  const unsupportedCard = normalizeHistoryCardState({
    _id: "3",
    projectName: "future-proj",
    githubUrl: "https://github.com/a/d",
    createdAt: "2026-12-10T10:00:00.000Z",
    evaluationView: {
      format: "unsupported",
      is_legacy: false,
      is_v1: false,
      is_unsupported: true,
      compatibility_notes: ["Unsupported schema_version projectlens-evaluation-v9."],
      legacy_evaluation: null,
      v1_evaluation: null,
    },
  });
  assert.strictEqual(unsupportedCard.badgeLabel, "Unsupported Format");
  assert.strictEqual(unsupportedCard.scoreText, "—");
  assert.strictEqual(unsupportedCard.scoreSubtitle, "Score unavailable");

  // 7. Standalone format detection check
  assert.strictEqual(detectReportFormat(v1).format, "v1");
  assert.strictEqual(detectReportFormat(legacyEval).format, "legacy-v0");
  assert.strictEqual(detectReportFormat({ schema_version: "v99" }).format, "unsupported");
}
