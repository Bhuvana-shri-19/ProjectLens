"use client";

import React, { useState } from "react";
import {
  Sparkles,
  CircleCheck,
  TriangleAlert,
  Lightbulb,
  MessageCircleQuestion,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldAlert,
  FileSearch,
  Award,
  AlertCircle,
} from "lucide-react";
import {
  EvaluationView,
  LegacyEvaluation,
  LegacyScoreBreakdown,
  RepoInfo,
  V1Evaluation,
  V1TechnicalFinding,
} from "../lib/evaluationTypes";
import {
  detectReportFormat,
  getScoreLabelClient,
  normalizeV1Dimensions,
} from "../lib/evaluationHelpers";

export interface EvaluationReportProps {
  repoInfo?: RepoInfo;
  evaluation: unknown;
  evaluationView?: EvaluationView | null;
  githubUrl?: string;
  projectName?: string;
  createdAt?: string;
  headerActionLabel?: string;
  onHeaderAction?: () => void;
}

const LEGACY_BREAKDOWN_LABELS: Array<{ key: keyof LegacyScoreBreakdown; label: string }> = [
  { key: "technicalDepth", label: "Technical Depth" },
  { key: "codeQuality", label: "Code Quality" },
  { key: "functionality", label: "Functionality" },
  { key: "architecture", label: "Architecture" },
  { key: "innovation", label: "Innovation" },
  { key: "realWorldImpact", label: "Real-World Impact" },
  { key: "resumeReadiness", label: "Resume Readiness" },
];

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`pl-glass rounded-2xl p-6 ${className}`}>{children}</div>;
}

function ScoreRing({
  value,
  subtitle = "Overall",
}: {
  value: number | null | undefined;
  subtitle?: string;
}) {
  const numericValue =
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.min(100, Math.round(value)))
      : null;
  const r = 70;
  const c = 2 * Math.PI * r;
  const offset = numericValue !== null ? c - (numericValue / 100) * c : c;
  return (
    <div className="relative flex h-44 w-44 items-center justify-center">
      <div className="pl-gradient-bg absolute inset-0 rounded-full opacity-20 blur-2xl" />
      <svg className="h-full w-full -rotate-90" viewBox="0 0 160 160">
        <circle cx="80" cy="80" r={r} stroke="hsl(var(--pl-border))" strokeWidth="10" fill="none" />
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          stroke="url(#pl-ring-grad-report)"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 1s ease-out" }}
        />
        <defs>
          <linearGradient id="pl-ring-grad-report" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="hsl(var(--pl-primary))" />
            <stop offset="100%" stopColor="hsl(var(--pl-accent))" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="pl-gradient-text text-4xl font-bold">
          {numericValue !== null ? numericValue : "—"}
        </span>
        <span className="text-[11px] uppercase tracking-wider opacity-60">{subtitle}</span>
      </div>
    </div>
  );
}

function Bar({ value }: { value: number | null }) {
  const clamped =
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.min(100, Math.round(value)))
      : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/5">
      {value !== null && (
        <div
          className="pl-gradient-bg h-full rounded-full"
          style={{ width: `${clamped}%`, transition: "width 0.8s ease-out" }}
        />
      )}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const styles =
    status === "evaluated"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
      : status === "not_applicable"
      ? "border-slate-400/30 bg-slate-500/10 text-slate-300"
      : "border-amber-500/30 bg-amber-500/10 text-amber-300";

  const label =
    status === "evaluated"
      ? "Evaluated"
      : status === "not_applicable"
      ? "Not Applicable"
      : "Not Verifiable";

  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${styles}`}>
      {label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity?: string }) {
  const s = (severity || "informational").toLowerCase();
  const cls =
    s === "critical" || s === "high"
      ? "border-red-500/40 bg-red-500/15 text-red-300"
      : s === "medium"
      ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
      : "border-blue-400/30 bg-blue-500/10 text-blue-300";
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${cls}`}>
      {s}
    </span>
  );
}

function formatEvaluationDate(createdAt?: string): string {
  if (!createdAt) return "Unavailable";
  const parsed = Date.parse(createdAt);
  if (Number.isNaN(parsed)) return "Unavailable";
  return new Date(parsed).toLocaleString();
}

function UnsupportedReportView({
  repoName,
  githubUrl,
  createdAt,
  sourceSchemaVersion,
  compatibilityNotes,
  headerActionLabel,
  onHeaderAction,
}: {
  repoName: string;
  githubUrl?: string;
  createdAt?: string;
  sourceSchemaVersion: string | null;
  compatibilityNotes: string[];
  headerActionLabel?: string;
  onHeaderAction?: () => void;
}) {
  return (
    <div className="pl-fade-in space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider opacity-60">
            Unsupported Format{createdAt ? ` • ${formatEvaluationDate(createdAt)}` : ""}
          </p>
          <h2 className="text-2xl font-bold">{repoName} — Evaluation Report</h2>
          {githubUrl && (
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1.5 text-sm text-purple-300 hover:underline"
            >
              {githubUrl}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
        {onHeaderAction && headerActionLabel && (
          <button onClick={onHeaderAction} className="pl-btn-outline">
            {headerActionLabel}
          </button>
        )}
      </div>

      <Card className="border-amber-500/30 bg-amber-500/5">
        <div className="flex items-start gap-4">
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-amber-300" />
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-amber-200">
              Unsupported Evaluation Schema Version
            </h3>
            <p className="text-sm opacity-85">
              This saved evaluation uses schema version{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">
                {sourceSchemaVersion || "unknown"}
              </code>
              , which is not supported by the current v1 or legacy-v0 viewer. No score has been
              fabricated for display.
            </p>
            {compatibilityNotes.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs opacity-75">
                {compatibilityNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function LegacyReportView({
  repoInfo,
  legacy,
  repoName,
  githubUrl,
  createdAt,
  compatibilityNotes,
  headerActionLabel,
  onHeaderAction,
}: {
  repoInfo?: RepoInfo;
  legacy: LegacyEvaluation | null;
  repoName: string;
  githubUrl?: string;
  createdAt?: string;
  compatibilityNotes: string[];
  headerActionLabel?: string;
  onHeaderAction?: () => void;
}) {
  const overallScore =
    typeof legacy?.impressivenessScore === "number" && Number.isFinite(legacy.impressivenessScore)
      ? legacy.impressivenessScore
      : null;

  const categories = LEGACY_BREAKDOWN_LABELS.map(({ key, label }) => {
    const score = legacy?.scoreBreakdown?.[key];
    return typeof score === "number" && Number.isFinite(score) ? { name: label, score } : null;
  }).filter((item): item is { name: string; score: number } => item !== null);

  const strengths = Array.isArray(legacy?.strengths) ? legacy.strengths : [];
  const weaknesses = Array.isArray(legacy?.weaknesses) ? legacy.weaknesses : [];
  const improvements = Array.isArray(legacy?.improvementSuggestions)
    ? legacy.improvementSuggestions
    : [];
  const resumePoints = Array.isArray(legacy?.resumePoints) ? legacy.resumePoints : [];
  const questions = Array.isArray(legacy?.interviewQuestions) ? legacy.interviewQuestions : [];
  const evidence = Array.isArray(legacy?.evidence) ? legacy.evidence : [];
  const limitations = Array.isArray(legacy?.evaluationLimitations)
    ? legacy.evaluationLimitations
    : [];

  return (
    <div className="pl-fade-in space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider opacity-60">
            Legacy Evaluation (v0){createdAt ? ` • ${formatEvaluationDate(createdAt)}` : ""}
          </p>
          <h2 className="text-2xl font-bold">{repoName} — Evaluation Report</h2>
          {repoInfo?.description && (
            <p className="mt-1 text-sm opacity-70">{repoInfo.description}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-amber-200">
              Legacy Format (v0)
            </span>
            {repoInfo?.language && (
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 opacity-80">
                {repoInfo.language}
              </span>
            )}
            {legacy?.complexityLevel && (
              <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-purple-300">
                {legacy.complexityLevel}
              </span>
            )}
            {githubUrl && (
              <a
                href={githubUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-purple-300 hover:underline"
              >
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
        {onHeaderAction && headerActionLabel && (
          <button onClick={onHeaderAction} className="pl-btn-outline">
            {headerActionLabel}
          </button>
        )}
      </div>

      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
        This report was generated under the legacy v0 rubric. Its original scores are preserved and
        are not directly comparable to v1 10-dimension weighted scores.
        {compatibilityNotes.length > 0 && ` ${compatibilityNotes[0]}`}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center text-center">
          <ScoreRing value={overallScore} subtitle="Legacy Score" />
          <p className="mt-3 text-sm opacity-80">
            {legacy?.interviewerVerdict || "No interviewer verdict returned."}
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="mb-5 text-sm font-semibold uppercase tracking-wider opacity-60">
            Legacy Category Scores
          </h3>
          {categories.length > 0 ? (
            <div className="space-y-4">
              {categories.map((c) => (
                <div key={c.name}>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="font-medium">{c.name}</span>
                    <span className="opacity-60">{Math.round(c.score)}/100</span>
                  </div>
                  <Bar value={c.score} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm opacity-60">No legacy category breakdown available.</p>
          )}
        </Card>
      </div>

      <Card>
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-4 w-4" style={{ color: "hsl(var(--pl-primary))" }} />
          <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Summary</h3>
        </div>
        <p className="text-sm leading-relaxed opacity-90">
          {legacy?.projectSummary || legacy?.interviewerVerdict || "No project summary available."}
        </p>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <CircleCheck className="h-4 w-4" style={{ color: "hsl(var(--pl-success))" }} />
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Strengths</h3>
          </div>
          {strengths.length > 0 ? (
            <ul className="space-y-2 text-sm opacity-90 list-disc pl-5">
              {strengths.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm opacity-60">No strengths listed.</p>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center gap-2">
            <TriangleAlert className="h-4 w-4" style={{ color: "hsl(var(--pl-warning))" }} />
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Weaknesses</h3>
          </div>
          {weaknesses.length > 0 ? (
            <ul className="space-y-2 text-sm opacity-90 list-disc pl-5">
              {weaknesses.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm opacity-60">No weaknesses listed.</p>
          )}
        </Card>
      </div>

      {improvements.length > 0 && (
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Lightbulb className="h-4 w-4" style={{ color: "hsl(var(--pl-accent))" }} />
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
              Improvement Suggestions
            </h3>
          </div>
          <ul className="space-y-2 list-disc pl-5 text-sm opacity-90">
            {improvements.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </Card>
      )}

      {resumePoints.length > 0 && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider opacity-60">
            Resume Points
          </h3>
          <ul className="space-y-2 list-disc pl-5 text-sm opacity-90">
            {resumePoints.map((pt, idx) => (
              <li key={idx}>{pt}</li>
            ))}
          </ul>
        </Card>
      )}

      {questions.length > 0 && (
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <MessageCircleQuestion className="h-4 w-4" style={{ color: "hsl(var(--pl-primary))" }} />
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
              Interview Preparation
            </h3>
          </div>
          <div className="space-y-3">
            {questions.map((item, idx) => {
              const qText = typeof item === "string" ? item : item?.question || "";
              const ans = typeof item === "string" ? "" : item?.expectedAnswer || "";
              return (
                <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-sm font-medium">{qText}</p>
                  {ans && <p className="mt-1 text-xs opacity-70">{ans}</p>}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {evidence.length > 0 && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider opacity-60">
            Repository Evidence
          </h3>
          <div className="space-y-2">
            {evidence.map((ev, idx) => (
              <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                <span className="font-mono text-purple-300">{ev.file || "Unknown file"}</span>
                {ev.observation && <p className="mt-1 opacity-80">{ev.observation}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {limitations.length > 0 && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider opacity-60">
            Evaluation Limitations
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-xs opacity-75">
            {limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function FindingGroup({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: V1TechnicalFinding[];
  emptyText: string;
}) {
  const [expandedMap, setExpandedMap] = useState<Record<number, boolean>>({});
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider opacity-65">{title}</h4>
      {items.length === 0 ? (
        <p className="rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3 text-xs opacity-60">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((finding, idx) => {
            const expanded = Boolean(expandedMap[idx]);
            const evidenceList = Array.isArray(finding.evidence) ? finding.evidence : [];
            return (
              <div
                key={finding.id || idx}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <span className="text-sm font-semibold">{finding.title || "Technical Finding"}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] opacity-70">
                    {finding.category && (
                      <span className="rounded bg-white/10 px-2 py-0.5">{finding.category}</span>
                    )}
                    {finding.verification_status && (
                      <span className="rounded bg-white/10 px-2 py-0.5">
                        {finding.verification_status.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>
                </div>
                {finding.description && (
                  <p className="text-xs leading-relaxed opacity-85">{finding.description}</p>
                )}
                {finding.potential_impact && (
                  <p className="text-xs opacity-75">
                    <span className="font-semibold opacity-95">Impact: </span>
                    {finding.potential_impact}
                  </p>
                )}
                {finding.recommendation && (
                  <p className="text-xs opacity-80">
                    <span className="font-semibold text-emerald-300">Recommendation: </span>
                    {finding.recommendation}
                  </p>
                )}
                {evidenceList.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMap((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-purple-300 hover:underline"
                    >
                      {expanded ? "Hide evidence" : `Show evidence (${evidenceList.length})`}
                      {expanded ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                    {expanded && (
                      <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
                        {evidenceList.map((ev, evIdx) => (
                          <div key={evIdx} className="rounded-lg bg-black/25 p-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-purple-300">
                                {ev.file_path || "Unknown path"}
                                {typeof ev.line_start === "number"
                                  ? `:${ev.line_start}${
                                      typeof ev.line_end === "number" &&
                                      ev.line_end !== ev.line_start
                                        ? `-${ev.line_end}`
                                        : ""
                                    }`
                                  : ""}
                              </span>
                              {ev.evidence_type && (
                                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">
                                  {ev.evidence_type}
                                </span>
                              )}
                            </div>
                            {ev.observation && <p className="mt-1 opacity-80">{ev.observation}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function V1ReportView({
  v1,
  repoInfo,
  githubUrl,
  projectName,
  createdAt,
  headerActionLabel,
  onHeaderAction,
}: {
  v1: V1Evaluation;
  repoInfo?: RepoInfo;
  githubUrl?: string;
  projectName?: string;
  createdAt?: string;
  headerActionLabel?: string;
  onHeaderAction?: () => void;
}) {
  const [expandedDims, setExpandedDims] = useState<Record<string, boolean>>({});
  const [inspectionExpanded, setInspectionExpanded] = useState(false);
  const [expandedQuestions, setExpandedQuestions] = useState<Record<number, boolean>>({});

  const displayName = v1.project?.name || repoInfo?.name || projectName || "Project";
  const repoUrl = v1.project?.repository_url || githubUrl;
  const overallScore =
    typeof v1.overall_score === "number" && Number.isFinite(v1.overall_score)
      ? Math.round(v1.overall_score)
      : null;
  const overallLabel = getScoreLabelClient(overallScore);
  const weightCoverage =
    typeof v1.evaluation_confidence?.evaluated_weight_coverage === "number" &&
    Number.isFinite(v1.evaluation_confidence.evaluated_weight_coverage)
      ? v1.evaluation_confidence.evaluated_weight_coverage
      : null;

  const evalContext = v1.evaluation_context || {};
  const isProvisional = evalContext.experience_selection_source === "default_assessment";
  const isAiInferredRole = evalContext.role_selection_source === "ai_inferred";

  const dimensions = normalizeV1Dimensions(v1.dimension_scores);
  const inspection = v1.repository_inspection;
  const assessment = v1.project_assessment;
  const strengths = Array.isArray(v1.strengths) ? v1.strengths : [];
  const weaknesses = Array.isArray(v1.weaknesses) ? v1.weaknesses : [];
  const findings = Array.isArray(v1.technical_findings) ? v1.technical_findings : [];
  const confirmedIssues = findings.filter((f) => f.finding_type === "confirmed_issue");
  const potentialRisks = findings.filter((f) => f.finding_type === "potential_risk");
  const findingOpportunities = findings.filter(
    (f) => f.finding_type === "improvement_opportunity"
  );
  const improvementPlan = Array.isArray(v1.improvement_plan) ? v1.improvement_plan : [];
  const resumeReadiness = v1.resume_readiness;
  const interviewQuestions = Array.isArray(v1.interview_preparation?.likely_questions)
    ? v1.interview_preparation.likely_questions
    : [];
  const limitations = Array.isArray(v1.limitations) ? v1.limitations : [];

  return (
    <div className="pl-fade-in space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider opacity-65">
            <span>v1 Evaluation</span>
            <span>•</span>
            <span>{formatEvaluationDate(createdAt)}</span>
          </div>
          <h2 className="text-2xl font-bold">{displayName} — Evaluation Report</h2>
          {repoUrl && (
            <a
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-purple-300 hover:underline"
            >
              {repoUrl}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {(v1.project?.description || repoInfo?.description) && (
            <p className="max-w-3xl text-sm opacity-75">
              {v1.project?.description || repoInfo?.description}
            </p>
          )}
        </div>
        {onHeaderAction && headerActionLabel && (
          <button onClick={onHeaderAction} className="pl-btn-outline">
            {headerActionLabel}
          </button>
        )}
      </div>

      {/* Overview Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center text-center">
          <ScoreRing value={overallScore} subtitle="Weighted v1" />
          <div className="mt-3 space-y-1">
            <div className="text-sm font-semibold">
              {overallLabel || (overallScore === null ? "Not Scored (Insufficient Evidence)" : "Scored")}
            </div>
            <div className="text-xs opacity-70">
              Evaluated Weight Coverage:{" "}
              <span className="font-semibold text-white">
                {weightCoverage !== null ? `${weightCoverage}%` : "Unavailable"}
              </span>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2 flex flex-col justify-between space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="text-[11px] uppercase tracking-wider opacity-55">Target Role</div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">
                  {evalContext.target_role || "Not specified"}
                </span>
                {evalContext.role_selection_source && (
                  <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] text-purple-200">
                    {isAiInferredRole ? "AI Inferred" : "User Selected"}
                  </span>
                )}
              </div>
              {isAiInferredRole && evalContext.role_inference_reason && (
                <p className="mt-1 text-[11px] opacity-70">{evalContext.role_inference_reason}</p>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="text-[11px] uppercase tracking-wider opacity-55">
                Experience Level
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">
                  {evalContext.experience_level || "Fresher"}
                </span>
                {isProvisional && (
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                    Provisional Default
                  </span>
                )}
              </div>
              {assessment?.experience_level_alignment && (
                <p className="mt-1 text-[11px] opacity-70">
                  {assessment.experience_level_alignment}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-2 text-xs">
              {assessment?.technical_maturity && (
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5">
                  Maturity: <strong>{assessment.technical_maturity}</strong>
                </span>
              )}
              {assessment?.role_readiness && (
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5">
                  Role Readiness: <strong>{assessment.role_readiness}</strong>
                </span>
              )}
              {v1.project?.project_category && (
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 opacity-80">
                  {v1.project.project_category}
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed opacity-90">
              {assessment?.overall_summary ||
                assessment?.main_observation ||
                "No overall technical assessment provided."}
            </p>
            {Array.isArray(v1.project?.verified_technologies) &&
              v1.project.verified_technologies.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {v1.project.verified_technologies.map((tech) => (
                    <span
                      key={tech}
                      className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] opacity-80"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              )}
          </div>
        </Card>
      </div>

      {/* 10 Canonical Evaluation Dimensions */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
              Evaluation Dimensions (10-Dimension Rubric)
            </h3>
            <p className="text-xs opacity-60">
              Expand any dimension to inspect supporting evidence and detailed observations.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {dimensions.map((dim) => {
            const isExpanded = Boolean(expandedDims[dim.id]);
            const isEvaluated = dim.status === "evaluated" && dim.score !== null;
            return (
              <div
                key={dim.id}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">
                      {dim.shortName} — {dim.weight}%
                    </span>
                    <StatusPill status={dim.status} />
                    {dim.confidence && (
                      <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] uppercase opacity-70">
                        {dim.confidence} confidence
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-sm font-bold">
                        {isEvaluated ? `${dim.score}/100` : "—"}
                      </span>
                      {dim.scoreLabel && (
                        <span className="ml-2 text-xs opacity-70">({dim.scoreLabel})</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDims((prev) => ({ ...prev, [dim.id]: !prev[dim.id] }))
                      }
                      aria-expanded={isExpanded}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10"
                    >
                      <span className="inline-flex items-center gap-1">
                        {isExpanded ? "Hide" : `Details (${dim.evidence.length})`}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </button>
                  </div>
                </div>

                {isEvaluated ? (
                  <div className="mt-2.5">
                    <Bar value={dim.score} />
                  </div>
                ) : (
                  <p className="mt-2 text-xs opacity-75">{dim.assessment}</p>
                )}

                {isExpanded && (
                  <div className="mt-3 space-y-3 border-t border-white/10 pt-3 text-xs">
                    {isEvaluated && <p className="leading-relaxed opacity-85">{dim.assessment}</p>}
                    {(dim.strengths.length > 0 || dim.weaknesses.length > 0) && (
                      <div className="grid gap-3 md:grid-cols-2">
                        {dim.strengths.length > 0 && (
                          <div className="rounded-lg bg-emerald-500/5 p-3">
                            <div className="mb-1 font-semibold text-emerald-300">Strengths</div>
                            <ul className="list-disc space-y-1 pl-4 opacity-85">
                              {dim.strengths.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {dim.weaknesses.length > 0 && (
                          <div className="rounded-lg bg-amber-500/5 p-3">
                            <div className="mb-1 font-semibold text-amber-300">Weaknesses</div>
                            <ul className="list-disc space-y-1 pl-4 opacity-85">
                              {dim.weaknesses.map((w, idx) => (
                                <li key={idx}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                    <div>
                      <div className="mb-1.5 font-semibold opacity-75">Supporting Evidence</div>
                      {dim.evidence.length > 0 ? (
                        <div className="space-y-1.5">
                          {dim.evidence.map((ev, evIdx) => (
                            <div
                              key={evIdx}
                              className="rounded-lg border border-white/10 bg-black/25 p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-purple-300">
                                  {ev.file_path || "Unknown file"}
                                  {typeof ev.line_start === "number"
                                    ? `:${ev.line_start}${
                                        typeof ev.line_end === "number" &&
                                        ev.line_end !== ev.line_start
                                          ? `-${ev.line_end}`
                                          : ""
                                      }`
                                    : ""}
                                  {ev.component ? ` (${ev.component})` : ""}
                                </span>
                                {ev.evidence_type && (
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">
                                    {ev.evidence_type}
                                  </span>
                                )}
                              </div>
                              {ev.observation && <p className="mt-1 opacity-85">{ev.observation}</p>}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="opacity-60">No evidence items recorded for this dimension.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Repository Inspection Summary */}
      {inspection && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileSearch className="h-4 w-4" style={{ color: "hsl(var(--pl-accent))" }} />
              <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
                Repository Inspection Summary
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setInspectionExpanded((v) => !v)}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs hover:bg-white/10"
            >
              {inspectionExpanded ? "Hide inspected files" : "Show inspected files"}
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl bg-white/[0.03] p-3">
              <div className="opacity-55">Inspection Status</div>
              <div className="mt-1 font-semibold capitalize">
                {inspection.inspection_status || "partial"}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] p-3">
              <div className="opacity-55">Files Inspected</div>
              <div className="mt-1 font-semibold">
                {Array.isArray(inspection.files_inspected) ? inspection.files_inspected.length : 0}
                {typeof inspection.total_files_discovered === "number"
                  ? ` of ${inspection.total_files_discovered} discovered`
                  : ""}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] p-3">
              <div className="opacity-55">Files Excluded</div>
              <div className="mt-1 font-semibold">
                {Array.isArray(inspection.files_excluded) ? inspection.files_excluded.length : 0}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] p-3">
              <div className="opacity-55">File Coverage</div>
              <div className="mt-1 font-semibold">
                {typeof inspection.coverage_percentage === "number"
                  ? `${inspection.coverage_percentage}%`
                  : "Unavailable"}
              </div>
            </div>
          </div>

          {inspection.inspection_summary && (
            <p className="mt-3 text-xs leading-relaxed opacity-80">{inspection.inspection_summary}</p>
          )}

          {inspectionExpanded && (
            <div className="mt-4 space-y-3 border-t border-white/10 pt-3 text-xs">
              {Array.isArray(inspection.files_inspected) && inspection.files_inspected.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold opacity-75">Inspected Files</div>
                  {inspection.files_inspected.map((file, idx) => (
                    <div key={idx} className="rounded-lg bg-white/[0.03] p-2.5">
                      <div className="font-mono text-purple-300">{file.path}</div>
                      {file.purpose && <div className="mt-0.5 opacity-80">{file.purpose}</div>}
                    </div>
                  ))}
                </div>
              )}
              {Array.isArray(inspection.files_excluded) && inspection.files_excluded.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold opacity-75">Excluded Files</div>
                  {inspection.files_excluded.map((file, idx) => (
                    <div key={idx} className="rounded-lg bg-white/[0.02] p-2 opacity-75">
                      <span className="font-mono">{file.path}</span> — {file.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Strengths & Weaknesses */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <CircleCheck className="h-4 w-4" style={{ color: "hsl(var(--pl-success))" }} />
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Strengths</h3>
          </div>
          {strengths.length > 0 ? (
            <div className="space-y-3">
              {strengths.map((s, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{s.title || "Strength"}</span>
                    {s.confidence && <span className="opacity-60 uppercase">{s.confidence}</span>}
                  </div>
                  {s.description && <p className="opacity-85">{s.description}</p>}
                  {s.impact && <p className="opacity-70">Impact: {s.impact}</p>}
                  {Array.isArray(s.evidence_paths) && s.evidence_paths.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {s.evidence_paths.map((p) => (
                        <span key={p} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-purple-200">
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm opacity-60">No verified strengths recorded.</p>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center gap-2">
            <TriangleAlert className="h-4 w-4" style={{ color: "hsl(var(--pl-warning))" }} />
            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Weaknesses</h3>
          </div>
          {weaknesses.length > 0 ? (
            <div className="space-y-3">
              {weaknesses.map((w, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{w.title || "Weakness"}</span>
                    {w.confidence && <span className="opacity-60 uppercase">{w.confidence}</span>}
                  </div>
                  {w.description && <p className="opacity-85">{w.description}</p>}
                  {w.impact && <p className="opacity-70">Impact: {w.impact}</p>}
                  {Array.isArray(w.evidence_paths) && w.evidence_paths.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {w.evidence_paths.map((p) => (
                        <span key={p} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm opacity-60">No verified weaknesses recorded.</p>
          )}
        </Card>
      </div>

      {/* Technical Findings: Confirmed Issues, Potential Risks, and Improvement Opportunities */}
      <Card className="space-y-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" style={{ color: "hsl(var(--pl-warning))" }} />
          <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
            Confirmed Issues & Potential Risks
          </h3>
        </div>
        <FindingGroup
          title={`Confirmed Issues (${confirmedIssues.length})`}
          items={confirmedIssues}
          emptyText="No confirmed issues verified in inspected files."
        />
        <FindingGroup
          title={`Potential Risks (${potentialRisks.length})`}
          items={potentialRisks}
          emptyText="No potential risks identified."
        />
        {findingOpportunities.length > 0 && (
          <FindingGroup
            title={`Code Improvement Opportunities (${findingOpportunities.length})`}
            items={findingOpportunities}
            emptyText="No additional code improvement opportunities recorded."
          />
        )}
      </Card>

      {/* Prioritized Improvement Plan */}
      <Card>
        <div className="mb-4 flex items-center gap-2">
          <Lightbulb className="h-4 w-4" style={{ color: "hsl(var(--pl-accent))" }} />
          <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
            Improvement Opportunities
          </h3>
        </div>
        {improvementPlan.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">
            {improvementPlan.map((item, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{item.title || "Improvement"}</span>
                  <div className="flex items-center gap-1.5">
                    {item.priority && (
                      <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] uppercase text-purple-200">
                        {item.priority}
                      </span>
                    )}
                    {item.estimated_effort && (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase opacity-75">
                        effort: {item.estimated_effort}
                      </span>
                    )}
                  </div>
                </div>
                {item.problem && <p className="opacity-75">{item.problem}</p>}
                {item.recommended_action && (
                  <p className="opacity-90">
                    <span className="font-semibold text-emerald-300">Action: </span>
                    {item.recommended_action}
                  </p>
                )}
                {item.expected_outcome && (
                  <p className="opacity-70">Outcome: {item.expected_outcome}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm opacity-60">No improvement plan items returned.</p>
        )}
      </Card>

      {/* Resume Readiness */}
      {resumeReadiness && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4" style={{ color: "hsl(var(--pl-accent))" }} />
              <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
                Resume Readiness
              </h3>
            </div>
            {resumeReadiness.status && (
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-0.5 text-xs font-medium capitalize">
                Status: {resumeReadiness.status.replace(/_/g, " ")}
              </span>
            )}
          </div>
          {resumeReadiness.summary && (
            <p className="text-sm opacity-85">{resumeReadiness.summary}</p>
          )}
          {Array.isArray(resumeReadiness.verified_resume_points) &&
          resumeReadiness.verified_resume_points.length > 0 ? (
            <div className="space-y-2.5">
              {resumeReadiness.verified_resume_points.map((pt, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{pt.statement}</p>
                    {pt.verification_status && (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase text-emerald-300">
                        {pt.verification_status.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>
                  {Array.isArray(pt.evidence_paths) && pt.evidence_paths.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {pt.evidence_paths.map((path) => (
                        <span
                          key={path}
                          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-purple-200"
                        >
                          {path}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs opacity-60">No verified resume bullet points recorded.</p>
          )}
        </Card>
      )}

      {/* Interview Preparation */}
      <Card>
        <div className="mb-4 flex items-center gap-2">
          <MessageCircleQuestion className="h-4 w-4" style={{ color: "hsl(var(--pl-primary))" }} />
          <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
            Interview Questions
          </h3>
        </div>
        {interviewQuestions.length > 0 ? (
          <div className="space-y-3">
            {interviewQuestions.map((q, idx) => {
              const isOpen = Boolean(expandedQuestions[idx]);
              return (
                <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold" style={{ color: "hsl(var(--pl-accent))" }}>
                          Q{idx + 1}
                        </span>
                        {q.difficulty && (
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] uppercase opacity-75">
                            {q.difficulty}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium">{q.question}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedQuestions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10"
                    >
                      {isOpen ? "Hide guide" : "Answer guide"}
                    </button>
                  </div>
                  {isOpen && (
                    <div className="mt-3 space-y-2 border-t border-white/10 pt-2.5 text-xs">
                      {q.reason && <p className="opacity-75">Why asked: {q.reason}</p>}
                      {Array.isArray(q.suggested_answer_points) &&
                        q.suggested_answer_points.length > 0 && (
                          <ul className="list-disc space-y-1 pl-4 opacity-85">
                            {q.suggested_answer_points.map((pt, pIdx) => (
                              <li key={pIdx}>{pt}</li>
                            ))}
                          </ul>
                        )}
                      {Array.isArray(q.related_files) && q.related_files.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {q.related_files.map((rf) => (
                            <span
                              key={rf}
                              className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-purple-200"
                            >
                              {rf}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm opacity-60">No interview questions generated.</p>
        )}
      </Card>

      {/* Limitations & Confidence */}
      <Card>
        <div className="mb-3 flex items-center gap-2">
          <TriangleAlert className="h-4 w-4 opacity-70" />
          <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">
            Evaluation Limitations & Confidence
          </h3>
        </div>
        {v1.evaluation_confidence && (
          <p className="mb-3 text-xs opacity-80">
            Confidence:{" "}
            <strong className="uppercase">{v1.evaluation_confidence.level || "unknown"}</strong> •{" "}
            Evidence Quality:{" "}
            <strong className="uppercase">
              {v1.evaluation_confidence.evidence_quality || "unknown"}
            </strong>
            {v1.evaluation_confidence.reason ? ` — ${v1.evaluation_confidence.reason}` : ""}
          </p>
        )}
        {limitations.length > 0 ? (
          <ul className="list-disc space-y-1.5 pl-5 text-xs opacity-75">
            {limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        ) : (
          <p className="text-xs opacity-60">No additional limitations reported.</p>
        )}
      </Card>
    </div>
  );
}

export function EvaluationReport(props: EvaluationReportProps) {
  const {
    repoInfo,
    evaluation,
    evaluationView,
    githubUrl,
    projectName,
    createdAt,
    headerActionLabel,
    onHeaderAction,
  } = props;

  const detected = detectReportFormat(evaluation, evaluationView);
  const resolvedName =
    detected.v1Evaluation?.project?.name ||
    repoInfo?.name ||
    projectName ||
    "Project";

  if (detected.format === "unsupported") {
    return (
      <UnsupportedReportView
        repoName={resolvedName}
        githubUrl={githubUrl}
        createdAt={createdAt}
        sourceSchemaVersion={detected.sourceSchemaVersion}
        compatibilityNotes={detected.compatibilityNotes}
        headerActionLabel={headerActionLabel}
        onHeaderAction={onHeaderAction}
      />
    );
  }

  if (detected.format === "v1" && detected.v1Evaluation) {
    return (
      <V1ReportView
        v1={detected.v1Evaluation}
        repoInfo={repoInfo}
        githubUrl={githubUrl}
        projectName={resolvedName}
        createdAt={createdAt}
        headerActionLabel={headerActionLabel}
        onHeaderAction={onHeaderAction}
      />
    );
  }

  return (
    <LegacyReportView
      repoInfo={repoInfo}
      legacy={detected.legacyEvaluation}
      repoName={resolvedName}
      githubUrl={githubUrl}
      createdAt={createdAt}
      compatibilityNotes={detected.compatibilityNotes}
      headerActionLabel={headerActionLabel}
      onHeaderAction={onHeaderAction}
    />
  );
}
