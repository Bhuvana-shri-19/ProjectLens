# ProjectLens – AI-Powered Project Evaluation Platform

> An evidence-based software project evaluation platform that inspects public GitHub repositories from a senior technical interviewer's perspective.

Live Website: https://project-lens-seven.vercel.app/  
Repository: https://github.com/Bhuvana-shri-19/ProjectLens

---

## 1. Project Overview

**ProjectLens** is an AI-powered technical project evaluation platform that inspects developer repositories on GitHub and produces structured, interviewer-style engineering feedback.

### Problem It Addresses
Students and developers frequently showcase projects on resumes and portfolios without objective feedback on whether their implementation demonstrates real engineering depth, clean architecture, security awareness, testing, and production readiness. Generic chat prompts or README-only summaries miss implementation gaps in actual source files.

### Intended Users
- Students and freshers preparing software projects for campus placements and entry-level interviews
- Developers seeking objective architectural, security, and maintainability feedback on GitHub projects
- Job seekers aligning project evidence with target roles and technical interviews

---

## 2. Key Features

### Implemented Features
- **GitHub Repository Analysis:** Accepts public `https://github.com/<owner>/<repo>` URLs and extracts repository metadata, commit SHA, README, dependency manifests, folder tree, and prioritized source files via the GitHub API.
- **Role-Independent Multi-Layer Inspection:** Recursively classifies repository files across architectural layers (`manifests`, `backend`, `frontend`, `api`, `database`, `testing`, `ai_ml`, `mobile`, `devops`, `config`, `other`) and packs a balanced, token-budgeted context without biasing file selection by target role.
- **AI-Powered Project Understanding:** Generates structured `project_understanding` (`project_name`, `project_purpose`, `problem_solved`, `intended_users`, `project_type`, `architecture_summary`, `key_features` separating `implemented` vs. `readme_only` vs. `planned` vs. `unverified`, `technologies`, `component_interactions`, `implementation_evidence`, and `unverified_claims`).
- **Structured 10-Dimension Weighted Evaluation:** Scores projects across 10 canonical engineering dimensions (`projectlens-evaluation-v1`) with deterministic backend weighted-score calculation (`0–100`) and evaluated weight coverage (`%`).
- **Role-Based & Experience-Level Calibration:** Supports 6 target roles (`Frontend Developer`, `Backend Developer`, `Full Stack Developer`, `Software Engineer`, `AI/ML Developer`, `Data Science Developer`, or AI-inferred when omitted) and 5 experience levels (`Student / Beginner`, `Fresher`, `Junior Developer`, `Intermediate Developer`, `Experienced Developer`, defaulting to provisional `Fresher`).
- **Technical Strengths, Weaknesses & Findings:** Produces categorized findings (`confirmed_issue`, `potential_risk`, `improvement_opportunity`) with severity and verification status.
- **Resume Readiness Feedback:** Evaluates resume readiness (`not_ready`, `developing`, `good`, `strong`) with verified resume points tied directly to retrieved file paths, plus missing context and suggested improvements.
- **Project-Specific Interview Preparation:** Generates implementation-specific interview questions, technical discussion points, and revision topics grounded in inspected files.
- **Evidence-Based Path Validation & Secret Filtering:** Excludes `.env`, private keys, credentials, binaries, lockfiles, and build/dependency folders (`node_modules`, `.next`, `dist`, etc.), redacts secret patterns, and rejects AI outputs referencing unretrieved or fabricated file paths.
- **Evaluation Confidence & Inspection Limitations:** Computes architecture-relative completeness, caps confidence levels (`high`, `medium`, `low`) when important layers are missing or skipped, and separates repository-discovered, repository-inspected, AI-supplied, and omitted metrics.
- **Prioritized Improvement Plan & Learning Recommendations:** Suggests concrete next engineering steps and targeted study topics mapped to rubric dimensions.
- **Authentication & Evaluation History:** Supports email/password JWT login/registration and Google OAuth sign-in, user-scoped evaluation storage in MongoDB (`GET /api/projects`, `GET /api/projects/:id`, `DELETE /api/projects/:id`), and backward compatibility with legacy (`legacy-v0`) reports via `legacyAdapter.js`.

### Partially Implemented / UI-Only Elements
- **ZIP Upload Option (UI Only):** The dashboard submission form displays an optional `.zip` file selector UI, while backend evaluation currently processes public GitHub repository URLs only.
- **Dashboard Settings Preferences (UI State Only):** The dashboard Settings view includes client-side toggles and model display cards, while live evaluations execute with the backend-configured Groq model.

---

## 3. Technology Stack

Verified directly against `frontend/package.json`, `backend/package.json`, and project source files:

- **Frontend:** Next.js (`16.2.4`), React (`19.2.4`), TypeScript (`^5`), Tailwind CSS (`^4`), Framer Motion (`^12.38.0`), Lucide React (`^1.14.0`), Axios (`^1.15.2`)
- **Backend:** Node.js, Express.js (`^4.19.2`), CORS, dotenv, bcryptjs, `jsonwebtoken`, `google-auth-library`, Axios
- **Database:** MongoDB, Mongoose (`^8.6.1`)
- **AI Integration:** Groq API (`groq-sdk` `^1.6.0`, configured default model `openai/gpt-oss-120b`)
- **Repository Integration:** GitHub REST API (`api.github.com` via Axios, optional `GITHUB_TOKEN`)
- **Deployment Targets:** Vercel frontend (`frontend/`) and Vercel serverless Express backend (`backend/api/index.js` + `backend/vercel.json`)

---

## 4. System Architecture

```text
Next.js Frontend (frontend/)
  ├── Landing Page (src/app/page.tsx)
  ├── Auth Pages (src/app/login, src/app/signin, Google OAuth + JWT AuthContext)
  └── Dashboard & Report UI (src/app/dashboard, src/components/EvaluationReport.tsx)
          │
          │ HTTPS / REST (NEXT_PUBLIC_API_URL + Bearer JWT)
          ▼
Express Backend (backend/)
  ├── /api/auth/* (register, login, Google OAuth, /me + authMiddleware)
  ├── /api/projects/* (analyze, list history, get detail, delete)
  └── evaluation-engine/
        ├── inspection/ (repoInspector, completenessAssessor, contextBudgeter)
        ├── prompts/ (promptBuilder using methodology/ rules)
        ├── services/ (evaluationService: Groq orchestration, retry, repair, diagnostics)
        ├── validators/ (evaluationValidator: schema & trusted-path verification)
        ├── scoring/ (scoreCalculator: deterministic weighted overall score & coverage)
        └── adapters/ (legacyAdapter: legacy-v0 / v1 / unsupported normalization)
          │                                 │
          ▼                                 ▼
   GitHub REST API                      Groq API (groq-sdk)
          │
          ▼
   MongoDB / Mongoose (User, ProjectResult + cached dbHelper connection)
```

---

## 5. How It Works

1. **Authenticate & Submit:** A signed-in user submits a public GitHub URL (with optional target role and experience level) from `/dashboard` to `POST /api/projects/analyze`.
2. **Inspect Repository:** `repoInspector.js` and `githubHelper.js` retrieve repository metadata, commit SHA, README (`<= 3,500` chars), dependency manifests, folder overview (`<= 60` paths), and up to `14` prioritized source files (`<= 6,000` chars per file, `<= 35,000` source chars total) across detected architectural layers while excluding secrets, binaries, lockfiles, and build folders.
3. **Assess Completeness & Budget Context:** `completenessAssessor.js` evaluates layer coverage relative to the detected project type (without penalizing frontend-only apps for lacking a backend or vice versa). `contextBudgeter.js` packs role-independent source slices across adaptive payload tiers (`full-sample`, `compact-sample`, `focused-sample`, `minimal-core`).
4. **Prompt & Evaluate via Groq:** `promptBuilder.js` constructs structured system/user messages referencing only trusted inspected paths. `evaluationService.js` calls Groq in JSON mode with bounded rolling-TPM retries, adaptive tier fallback on payload/context overflow, classified rate-limit handling (`tpm_throttle`, `tpd_limit`, `rpd_limit`, `billing_quota`, `unknown_429`, `context_window`), secret-redacted error diagnostics, and at most one compact schema-repair call if needed.
5. **Validate Strictly:** `evaluationValidator.js` verifies all required `projectlens-evaluation-v1` fields, enums, score-label consistency, non-empty `evidence_paths`, and ensures no cited path was omitted or fabricated.
6. **Compute Deterministic Score & Save:** `scoreCalculator.js` computes the weighted integer `overall_score` (`0–100`) and `evaluated_weight_coverage` on the backend (`not_verifiable` and `not_applicable` dimensions are excluded rather than scored as `0`). `projectController.js` stores the `ProjectResult` in MongoDB and returns it to the dashboard.

---

## 6. Evaluation Methodology

ProjectLens evaluates repositories using `projectlens-methodology-v1` and `projectlens-rubrics-v1` across **10 weighted dimensions** (total `100%`):

| Dimension | ID | Weight |
|---|---|---:|
| Technical Depth and Problem-Solving | `technical_depth` | 12% |
| Code Quality and Maintainability | `code_quality` | 12% |
| Architecture and System Design | `architecture` | 12% |
| Technology and Framework Proficiency | `technology_proficiency` | 10% |
| Functionality and Completeness | `functionality` | 10% |
| Testing and Quality Assurance | `testing` | 10% |
| Security Practices | `security` | 10% |
| Reliability and Error Handling | `reliability` | 8% |
| Practical Applicability and Impact | `practical_impact` | 8% |
| Documentation and Interview Readiness | `documentation` | 8% |
| **Total** | | **100%** |

- **Dimension Statuses:** `evaluated`, `not_verifiable`, `not_applicable`.
- **Weighted Score Calculation:** `Math.round(Sum(score * weight) / Sum(evaluated weights))` computed exclusively by the backend.
- **Score Labels:** `0–19` Very Weak, `20–39` Weak, `40–59` Developing, `60–74` Competent, `75–89` Strong, `90–100` Exceptional.

---

## 7. Evaluation Limitations

- **Bounded Inspection Sample:** Due to API and LLM token ceilings, ProjectLens inspects selected files (`<= 14` source files, `<= 35,000` source characters at full sample, smaller under fallback tiers) rather than the full codebase of large repositories. Files omitted or skipped are tracked explicitly in inspection metrics.
- **Static Code Review Only:** ProjectLens does not execute build scripts, run test suites, or deploy submitted projects; runtime behavior and execution pass/fail claims cannot be verified unless directly evidenced in source/tests.
- **Missing Evidence & Confidence Caps:** Dimensions lacking evidence are marked `not_verifiable` or `not_applicable` rather than penalized as `0`, and overall evaluation confidence (`high`, `medium`, `low`) is capped by the completeness of inspected architectural layers.
- **Sensitive Files & Secrets Excluded:** `.env` files, keys, credentials, lockfiles, and binary assets are intentionally excluded from inspection and never sent to Groq.
- **External API Constraints:** Evaluations require accessible public GitHub repositories and active GitHub/Groq API quota; unauthenticated GitHub requests are subject to GitHub hourly limits unless `GITHUB_TOKEN` is configured.

---

## 8. Setup Instructions

### Prerequisites
- Node.js (v18+ recommended)
- MongoDB Atlas cluster or local MongoDB instance
- Groq API key (`GROQ_API_KEY`)
- Google OAuth Client ID (for Google Sign-In)
- Optional GitHub Personal Access Token (`GITHUB_TOKEN`) for higher GitHub API rate limits

### Backend Setup

```bash
cd ProjectLens-main/backend
npm install
```

Create `ProjectLens-main/backend/.env` based on `backend/.env.example`:

```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/<database>?retryWrites=true&w=majority
GROQ_API_KEY=<your_groq_api_key>
JWT_SECRET=<your_random_jwt_secret>
GOOGLE_CLIENT_ID=<your_google_oauth_client_id>
FRONTEND_URL=http://localhost:3000
# Optional:
# GITHUB_TOKEN=<your_github_pat>
# GROQ_MODEL=openai/gpt-oss-120b
```

Start the backend server:

```bash
npm run dev   # development with nodemon
# or
npm start     # production / node index.js
```

### Frontend Setup

```bash
cd ProjectLens-main/frontend
npm install
```

Create `ProjectLens-main/frontend/.env.local` based on `frontend/.env.example`:

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_GOOGLE_CLIENT_ID=<your_google_oauth_client_id>
```

Start the frontend app:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Verification Commands

- **Backend unit/integration tests:** Run `node <file>.test.js` on the `*.test.js` files under `backend/` (excluding `node_modules`).
- **Frontend checks:** Run `npx tsc --noEmit` and `npm run lint` inside `ProjectLens-main/frontend`.

---

## 9. Current Development Status

| Area | Status | Notes |
|---|---|---|
| Public GitHub Repository Analysis | Implemented | Recursive discovery, layer classification, secret/binary filtering |
| 10-Dimension Evaluation Engine | Implemented | Role-independent context budgeting, prompt builder, schema validator, deterministic scoring |
| Groq API Integration & Rate-Limit Handling | Implemented | `groq-sdk`, adaptive tiers, TPD/RPD/TPM/billing classification, sanitized diagnostics |
| Authentication (Email/Password + Google) | Implemented | JWT auth, password hashing, MongoDB readiness guards (`503` when disconnected) |
| MongoDB Persistence & History Adapter | Implemented | `ProjectResult` schema + `legacy-v0` / `v1` / `unsupported` compatibility adapter |
| Frontend Landing, Auth & Evaluation UI | Implemented | Next.js App Router, dashboard history, structured `EvaluationReport` view |
| Vercel Serverless Backend Support | Implemented | `backend/api/index.js`, `backend/vercel.json`, cached DB connection |
| ZIP File Project Upload | Partially Implemented | Optional UI input present in dashboard; backend ZIP extraction not implemented |
| Settings Model Switching | Partially Implemented | Frontend UI controls only; backend uses configured `GROQ_MODEL` |
| Multi-Project Comparison & Analytics | Planned | Not yet implemented |

---

## 10. Future Improvements

- Backend ZIP archive ingestion and safe source extraction as an alternative to public GitHub URLs
- Side-by-side comparison across evaluated repositories or historical snapshots
- Analytics dashboard tracking score trends across dimensions over time
- Configurable company-specific or team-specific evaluation profiles

---

**Author:** Bhuvana Shri A
