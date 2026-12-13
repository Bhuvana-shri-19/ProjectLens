/**
 * Canonical ProjectLens Evaluation Types & Rubric Constants
 * Mirrors backend/evaluation-engine/config/rubricConfig.js and
 * backend/evaluation-engine/methodology/evaluation-output-schema.md.
 */

export const V1_SCHEMA_VERSION = "projectlens-evaluation-v1";
export const LEGACY_SCHEMA_VERSION = "legacy-v0";

export const TARGET_ROLES = [
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "Software Engineer",
  "AI/ML Developer",
  "Data Science Developer",
] as const;

export type TargetRole = (typeof TARGET_ROLES)[number];

export const EXPERIENCE_LEVELS = [
  "Student / Beginner",
  "Fresher",
  "Junior Developer",
  "Intermediate Developer",
  "Experienced Developer",
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const CANONICAL_DIMENSIONS = [
  { id: "technical_depth", shortName: "Technical Depth", name: "Technical Depth and Problem-Solving", weight: 12 },
  { id: "code_quality", shortName: "Code Quality", name: "Code Quality and Maintainability", weight: 12 },
  { id: "architecture", shortName: "Architecture", name: "Architecture and System Design", weight: 12 },
  { id: "technology_proficiency", shortName: "Technology Proficiency", name: "Technology and Framework Proficiency", weight: 10 },
  { id: "functionality", shortName: "Functionality", name: "Functionality and Completeness", weight: 10 },
  { id: "testing", shortName: "Testing", name: "Testing and Quality Assurance", weight: 10 },
  { id: "security", shortName: "Security", name: "Security Practices", weight: 10 },
  { id: "reliability", shortName: "Reliability", name: "Reliability and Error Handling", weight: 8 },
  { id: "practical_impact", shortName: "Practical Impact", name: "Practical Applicability and Impact", weight: 8 },
  { id: "documentation", shortName: "Documentation", name: "Documentation and Interview Readiness", weight: 8 },
] as const;

export type DimensionStatus = "evaluated" | "not_verifiable" | "not_applicable";
export type ConfidenceLevel = "high" | "medium" | "low";
export type EvidenceType = "direct" | "inferred" | "documentation";

export interface RepoInfo {
  name?: string;
  description?: string | null;
  language?: string | null;
  stars?: number;
}

export interface V1EvidenceItem {
  file_path?: string;
  line_start?: number | null;
  line_end?: number | null;
  component?: string | null;
  observation?: string;
  evidence_type?: EvidenceType | string;
}

export interface V1DimensionScore {
  dimension_id: string;
  dimension_name?: string;
  status: DimensionStatus | string;
  weight?: number;
  score: number | null;
  score_label: string | null;
  assessment?: string;
  evidence?: V1EvidenceItem[];
  strengths?: string[];
  weaknesses?: string[];
  confidence?: ConfidenceLevel | string;
}

export interface V1StrengthWeaknessItem {
  title?: string;
  description?: string;
  evidence_paths?: string[];
  impact?: string;
  confidence?: ConfidenceLevel | string;
}

export interface V1TechnicalFinding {
  id?: string;
  title?: string;
  category?: string;
  severity?: string;
  finding_type?: "confirmed_issue" | "potential_risk" | "improvement_opportunity" | string;
  description?: string;
  evidence?: V1EvidenceItem[];
  potential_impact?: string;
  recommendation?: string;
  verification_status?: string;
}

export interface V1ImprovementPlanItem {
  priority?: string;
  title?: string;
  problem?: string;
  affected_files?: string[];
  recommended_action?: string;
  expected_outcome?: string;
  related_dimensions?: string[];
  estimated_effort?: string;
}

export interface V1LearningRecommendation {
  topic?: string;
  reason?: string;
  what_to_learn?: string;
  practical_exercise?: string;
  related_dimension?: string;
  priority?: string;
}

export interface V1InterviewQuestion {
  question?: string;
  reason?: string;
  related_files?: string[];
  suggested_answer_points?: string[];
  difficulty?: string;
}

export interface V1ResumePoint {
  statement?: string;
  evidence_paths?: string[];
  verification_status?: string;
}

export interface V1Evaluation {
  schema_version: typeof V1_SCHEMA_VERSION | string;
  evaluation_status?: string;
  project?: {
    name?: string;
    description?: string;
    repository_url?: string;
    primary_languages?: string[];
    verified_technologies?: string[];
    project_category?: string;
    architecture_summary?: string;
  };
  evaluation_context?: {
    target_role?: string;
    role_selection_source?: "user_selected" | "ai_inferred" | string;
    experience_level?: string;
    experience_selection_source?: "user_selected" | "default_assessment" | string;
    role_inference_reason?: string | null;
    evaluation_focus?: string;
  };
  repository_inspection?: {
    inspection_status?: string;
    total_files_discovered?: number | null;
    candidate_files_identified?: number | null;
    files_inspected?: Array<{
      path?: string;
      purpose?: string;
      observations?: string;
      evaluation_dimensions?: string[];
    }>;
    files_excluded?: Array<{ path?: string; reason?: string }>;
    areas_inspected?: string[];
    areas_not_verified?: string[];
    coverage_percentage?: number | null;
    inspection_summary?: string;
    limitations?: string[];
  };
  project_assessment?: {
    overall_summary?: string;
    technical_maturity?: string;
    role_readiness?: string;
    experience_level_alignment?: string;
    main_observation?: string;
  };
  dimension_scores?: V1DimensionScore[];
  overall_score: number | null;
  strengths?: V1StrengthWeaknessItem[];
  weaknesses?: V1StrengthWeaknessItem[];
  technical_findings?: V1TechnicalFinding[];
  improvement_plan?: V1ImprovementPlanItem[];
  learning_recommendations?: V1LearningRecommendation[];
  interview_preparation?: {
    likely_questions?: V1InterviewQuestion[];
    technical_discussion_points?: string[];
    topics_to_revise?: string[];
  };
  resume_readiness?: {
    status?: string;
    summary?: string;
    verified_resume_points?: V1ResumePoint[];
    missing_information?: string[];
    suggested_improvements?: string[];
  };
  evaluation_confidence?: {
    level?: string;
    evaluated_weight_coverage?: number | null;
    evidence_quality?: string;
    reason?: string;
  };
  limitations?: string[];
}

export interface LegacyScoreBreakdown {
  technicalDepth?: number | null;
  codeQuality?: number | null;
  functionality?: number | null;
  architecture?: number | null;
  innovation?: number | null;
  realWorldImpact?: number | null;
  resumeReadiness?: number | null;
}

export interface LegacyInterviewQuestionItem {
  question?: string;
  expectedAnswer?: string | null;
  topic?: string | null;
}

export interface LegacyEvidenceItem {
  file?: string | null;
  observation?: string | null;
  category?: string | null;
}

export interface LegacyEvaluation {
  schema_version?: string;
  impressivenessScore?: number | null;
  complexityLevel?: string | null;
  interviewerVerdict?: string | null;
  projectSummary?: string | null;
  strengths?: string[];
  weaknesses?: string[];
  improvementSuggestions?: string[];
  resumePoints?: string[];
  interviewQuestions?: Array<string | LegacyInterviewQuestionItem>;
  scoreBreakdown?: LegacyScoreBreakdown | null;
  evidence?: LegacyEvidenceItem[];
  evaluationLimitations?: string[];
}

export type AdapterFormat = "v1" | "legacy-v0" | "unsupported";

export interface EvaluationView {
  id?: string | null;
  format: AdapterFormat;
  schema_version?: string | null;
  evaluation_format?: string;
  is_legacy: boolean;
  is_v1: boolean;
  is_unsupported: boolean;
  source_schema_version?: string | null;
  version_status?: string;
  score_summary?: {
    display_score: number | null;
    score_label: string | null;
    score_source: string;
    overall_score: number | null;
    evaluated_weight_coverage: number | null;
    is_v1_weighted_score: boolean;
  };
  legacy_evaluation: LegacyEvaluation | null;
  v1_evaluation: V1Evaluation | null;
  unavailable_fields?: string[];
  compatibility_notes?: string[];
}

export interface AnalyzeResultData {
  id: string;
  githubUrl?: string;
  repoInfo: RepoInfo;
  evaluation: V1Evaluation | LegacyEvaluation;
  evaluationView?: EvaluationView;
  createdAt?: string;
}

export interface HistoryProjectRecord {
  _id: string;
  projectName: string;
  githubUrl: string;
  repositoryOwner?: string;
  repositoryName?: string;
  repoInfo?: RepoInfo;
  evaluation?: V1Evaluation | LegacyEvaluation;
  evaluationView?: EvaluationView;
  overallScore?: number | null;
  schemaVersion?: string | null;
  methodologyVersion?: string | null;
  rubricVersion?: string | null;
  evaluatedWeightCoverage?: number | null;
  targetRole?: string | null;
  experienceLevel?: string | null;
  isProvisionalExperienceLevel?: boolean | null;
  evaluatedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}
