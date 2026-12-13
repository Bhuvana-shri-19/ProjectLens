import {
  AdapterFormat,
  CANONICAL_DIMENSIONS,
  EvaluationView,
  HistoryProjectRecord,
  LegacyEvaluation,
  V1DimensionScore,
  V1Evaluation,
  V1_SCHEMA_VERSION,
} from "./evaluationTypes";

export function getScoreLabelClient(score: number | null | undefined): string | null {
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) {
    return null;
  }
  const rounded = Math.round(score);
  if (rounded <= 19) return "Very Weak";
  if (rounded <= 39) return "Weak";
  if (rounded <= 59) return "Developing";
  if (rounded <= 74) return "Competent";
  if (rounded <= 89) return "Strong";
  return "Exceptional";
}

export function detectReportFormat(
  evaluation: unknown,
  evaluationView?: EvaluationView | null
): {
  format: AdapterFormat;
  v1Evaluation: V1Evaluation | null;
  legacyEvaluation: LegacyEvaluation | null;
  sourceSchemaVersion: string | null;
  compatibilityNotes: string[];
} {
  if (evaluationView) {
    if (evaluationView.format === "v1" || evaluationView.is_v1) {
      const v1 =
        evaluationView.v1_evaluation ??
        (evaluation && typeof evaluation === "object" ? (evaluation as V1Evaluation) : null);
      return {
        format: "v1",
        v1Evaluation: v1,
        legacyEvaluation: null,
        sourceSchemaVersion: evaluationView.source_schema_version ?? V1_SCHEMA_VERSION,
        compatibilityNotes: evaluationView.compatibility_notes ?? [],
      };
    }
    if (evaluationView.format === "unsupported" || evaluationView.is_unsupported) {
      return {
        format: "unsupported",
        v1Evaluation: null,
        legacyEvaluation: null,
        sourceSchemaVersion: evaluationView.source_schema_version ?? evaluationView.schema_version ?? null,
        compatibilityNotes: evaluationView.compatibility_notes ?? [
          "This evaluation uses an unsupported schema version and cannot be displayed as a valid v1 or legacy-v0 report.",
        ],
      };
    }
    return {
      format: "legacy-v0",
      v1Evaluation: null,
      legacyEvaluation:
        evaluationView.legacy_evaluation ??
        (evaluation && typeof evaluation === "object" ? (evaluation as LegacyEvaluation) : null),
      sourceSchemaVersion: evaluationView.source_schema_version ?? null,
      compatibilityNotes: evaluationView.compatibility_notes ?? [],
    };
  }

  if (!evaluation || typeof evaluation !== "object" || Array.isArray(evaluation)) {
    return {
      format: "legacy-v0",
      v1Evaluation: null,
      legacyEvaluation: null,
      sourceSchemaVersion: null,
      compatibilityNotes: ["Evaluation payload unavailable."],
    };
  }

  const record = evaluation as Record<string, unknown>;
  const rawSchema = record.schema_version;

  if (rawSchema === V1_SCHEMA_VERSION) {
    return {
      format: "v1",
      v1Evaluation: evaluation as V1Evaluation,
      legacyEvaluation: null,
      sourceSchemaVersion: V1_SCHEMA_VERSION,
      compatibilityNotes: [],
    };
  }

  if (typeof rawSchema === "string" && rawSchema.trim() !== "") {
    return {
      format: "unsupported",
      v1Evaluation: null,
      legacyEvaluation: null,
      sourceSchemaVersion: rawSchema.trim(),
      compatibilityNotes: [
        `Evaluation uses unsupported schema_version "${rawSchema.trim()}" and cannot be rendered as a v1 or legacy-v0 report.`,
      ],
    };
  }

  return {
    format: "legacy-v0",
    v1Evaluation: null,
    legacyEvaluation: evaluation as LegacyEvaluation,
    sourceSchemaVersion: null,
    compatibilityNotes: [
      "Legacy-v0 evaluation format preserved; 10-dimension v1 rubric metrics are unavailable.",
    ],
  };
}

export interface NormalizedDimensionDisplay {
  id: string;
  shortName: string;
  name: string;
  weight: number;
  status: string;
  score: number | null;
  scoreLabel: string | null;
  assessment: string;
  evidence: NonNullable<V1DimensionScore["evidence"]>;
  strengths: string[];
  weaknesses: string[];
  confidence: string | null;
}

export function normalizeV1Dimensions(
  dimensionScores?: V1DimensionScore[] | null
): NormalizedDimensionDisplay[] {
  const byId = new Map<string, V1DimensionScore>();
  if (Array.isArray(dimensionScores)) {
    for (const item of dimensionScores) {
      if (item && typeof item.dimension_id === "string") {
        byId.set(item.dimension_id, item);
      }
    }
  }

  return CANONICAL_DIMENSIONS.map((canonical) => {
    const found = byId.get(canonical.id);
    if (!found) {
      return {
        id: canonical.id,
        shortName: canonical.shortName,
        name: canonical.name,
        weight: canonical.weight,
        status: "not_verifiable",
        score: null,
        scoreLabel: null,
        assessment: "Dimension was not included in the returned evaluation output.",
        evidence: [],
        strengths: [],
        weaknesses: [],
        confidence: null,
      };
    }

    const isEvaluated = found.status === "evaluated";
    const validScore =
      isEvaluated &&
      typeof found.score === "number" &&
      Number.isFinite(found.score) &&
      found.score >= 0 &&
      found.score <= 100
        ? Math.round(found.score)
        : null;

    return {
      id: canonical.id,
      shortName: canonical.shortName,
      name: found.dimension_name || canonical.name,
      weight:
        typeof found.weight === "number" && Number.isFinite(found.weight)
          ? found.weight
          : canonical.weight,
      status: found.status || "not_verifiable",
      score: validScore,
      scoreLabel:
        validScore !== null
          ? found.score_label || getScoreLabelClient(validScore)
          : null,
      assessment:
        typeof found.assessment === "string" && found.assessment.trim()
          ? found.assessment.trim()
          : found.status === "not_verifiable"
          ? "Insufficient repository evidence to evaluate this dimension."
          : found.status === "not_applicable"
          ? "This dimension is outside the project's applicable scope."
          : "No detailed assessment provided.",
      evidence: Array.isArray(found.evidence) ? found.evidence : [],
      strengths: Array.isArray(found.strengths) ? found.strengths : [],
      weaknesses: Array.isArray(found.weaknesses) ? found.weaknesses : [],
      confidence: typeof found.confidence === "string" ? found.confidence : null,
    };
  });
}

export interface HistoryCardDisplayState {
  format: AdapterFormat;
  badgeLabel: string;
  scoreText: string;
  scoreSubtitle: string;
  scoreLabel: string | null;
  coverageText: string | null;
  compatibilityNote: string | null;
}

export function normalizeHistoryCardState(
  project: HistoryProjectRecord
): HistoryCardDisplayState {
  const view = project.evaluationView;

  if (view?.format === "unsupported" || view?.is_unsupported) {
    return {
      format: "unsupported",
      badgeLabel: "Unsupported Format",
      scoreText: "—",
      scoreSubtitle: "Score unavailable",
      scoreLabel: null,
      coverageText: null,
      compatibilityNote:
        view.compatibility_notes?.[0] ||
        "Evaluation uses an unsupported schema version.",
    };
  }

  if (view?.format === "v1" || view?.is_v1 || project.schemaVersion === V1_SCHEMA_VERSION) {
    const score =
      typeof view?.score_summary?.display_score === "number"
        ? view.score_summary.display_score
        : typeof project.overallScore === "number"
        ? project.overallScore
        : null;
    const coverage =
      typeof view?.score_summary?.evaluated_weight_coverage === "number"
        ? view.score_summary.evaluated_weight_coverage
        : typeof project.evaluatedWeightCoverage === "number"
        ? project.evaluatedWeightCoverage
        : null;
    const scoreLabel =
      view?.score_summary?.score_label ?? getScoreLabelClient(score);

    return {
      format: "v1",
      badgeLabel: "v1 Rubric",
      scoreText: score !== null ? `${Math.round(score)}/100` : "—",
      scoreSubtitle: score !== null ? "Weighted v1 score" : "Not scored",
      scoreLabel,
      coverageText: coverage !== null ? `${coverage}% weight coverage` : null,
      compatibilityNote: null,
    };
  }

  // Legacy-v0
  const legacyScore =
    typeof view?.score_summary?.display_score === "number"
      ? view.score_summary.display_score
      : typeof project.overallScore === "number"
      ? project.overallScore
      : null;

  return {
    format: "legacy-v0",
    badgeLabel: "Legacy (v0)",
    scoreText: legacyScore !== null ? `${Math.round(legacyScore)}/100` : "—",
    scoreSubtitle: "Legacy score (not comparable to v1)",
    scoreLabel: view?.score_summary?.score_label ?? null,
    coverageText: null,
    compatibilityNote: null,
  };
}

export function buildAnalyzeRequestBody(input: {
  githubUrl: string;
  targetRole?: string;
  experienceLevel?: string;
}): {
  githubUrl: string;
  targetRole?: string;
  experienceLevel?: string;
} {
  const payload: {
    githubUrl: string;
    targetRole?: string;
    experienceLevel?: string;
  } = {
    githubUrl: input.githubUrl.trim(),
  };

  if (input.targetRole && input.targetRole.trim()) {
    payload.targetRole = input.targetRole.trim();
  }

  if (input.experienceLevel && input.experienceLevel.trim()) {
    payload.experienceLevel = input.experienceLevel.trim();
  }

  return payload;
}
