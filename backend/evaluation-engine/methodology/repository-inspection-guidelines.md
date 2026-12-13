# Repository Inspection Guidelines

## 1. Purpose

This document defines how ProjectLens must retrieve, select, inspect, and analyze GitHub repository contents before sending evidence to the AI evaluator.

The objective is to ensure that evaluations are based on actual implementation rather than repository descriptions, assumptions, or a small number of randomly selected files.

Repository inspection must be systematic, secure, role-aware, and transparent about its limitations.

## 2. Core Inspection Principles

The repository inspection process must follow these principles:

1. Inspect actual source code, not just the README.
2. Identify the project's structure and technologies before selecting files.
3. Prioritize important implementation files and execution paths.
4. Inspect relevant files based on the selected developer role.
5. Preserve file paths and useful code context for evidence.
6. Never expose secrets, credentials, or private configuration values to Groq.
7. Respect model context limits without randomly discarding important code.
8. Record which files were inspected and which were excluded.
9. Never claim that the entire repository was inspected if only selected files were reviewed.
10. Clearly communicate GitHub access problems and inspection limitations.

## 3. Repository Overview Collection

Begin by collecting available repository metadata.

Inspect:

- Repository name and description.
- Default branch.
- Programming languages.
- Directory and file structure.
- Repository size, where available.
- README and project documentation.
- Dependency manifests.
- Framework and runtime configuration.
- Test directory structure.
- Build and deployment configuration.
- CI/CD workflows, if present.

Examples of useful files:

- `README.md`
- `package.json`
- `requirements.txt`
- `pyproject.toml`
- `pom.xml`
- `build.gradle`
- `Cargo.toml`
- `go.mod`
- `composer.json`
- `pubspec.yaml`
- `tsconfig.json`
- `next.config.js`
- `vite.config.js`
- `Dockerfile`
- `docker-compose.yml`
- CI/CD workflow files.

Only inspect files that actually exist. Do not assume that a project uses a particular framework or architecture based on its description.

## 4. File Selection Strategy

File selection must be based on project structure, implementation importance, and evaluation requirements.

### Priority 1: Essential files

Prioritize:

- Application entry points.
- Main application components.
- Backend server entry points.
- API routes and controllers.
- Business logic and service modules.
- Database models and schemas.
- Authentication and authorization implementation.
- Main frontend pages and components.
- State management and data-flow implementation.
- AI or external API integration code.
- Core algorithms and processing logic.

### Priority 2: Supporting files

Inspect when relevant:

- Utility functions.
- Middleware.
- Hooks.
- Shared components.
- Configuration files that do not contain secrets.
- Database connection logic.
- Validation schemas.
- Error-handling modules.
- Test files.
- Integration modules.

### Priority 3: Supporting project evidence

Inspect when useful:

- README documentation.
- API documentation.
- Architecture documentation.
- Deployment configuration.
- CI/CD workflows.
- Contribution guidelines.

Documentation must support code inspection, not replace it.

## 5. Role-Aware File Selection

File selection must consider the target developer role.

### Frontend Developer

Prioritize:

- Pages and components.
- Routing.
- State management.
- Forms and validation.
- API integration.
- Responsive UI implementation.
- Accessibility.
- Frontend testing.
- Performance and rendering practices.

### Backend Developer

Prioritize:

- Server entry points.
- Routes and controllers.
- Services and business logic.
- Database models.
- Authentication and authorization.
- Validation and middleware.
- API design.
- Error handling.
- Backend tests.

### Full Stack Developer

Inspect both frontend and backend.

Trace important user journeys from the frontend through API requests and backend processing to database operations and responses.

### Software Engineer

Prioritize:

- Core logic.
- Data structures and algorithms where relevant.
- Modularity.
- Maintainability.
- Testing.
- Reliability.
- Problem-solving.
- Overall engineering practices.

### AI/ML Developer

Prioritize:

- Model integration.
- Data processing.
- Inference pipelines.
- Prompt and model configuration.
- Evaluation logic.
- Preprocessing and postprocessing.
- AI-specific error handling.
- Reproducibility and testing.

### Data Science Developer

Prioritize:

- Data collection and loading.
- Data cleaning.
- Transformation.
- Analysis.
- Statistical methods.
- Visualization.
- Data validation.
- Reproducibility.
- Reporting and interpretation.

Do not assume that a project contains AI, machine learning, or data science merely because its README uses those terms.

## 6. Files and Directories to Exclude

Avoid sending unnecessary or unsafe files to Groq.

### Exclude generated and dependency directories

Examples:

- `node_modules/`
- `.next/`
- `dist/`
- `build/`
- `coverage/`
- `vendor/`
- `__pycache__/`
- `.venv/`
- `venv/`
- `target/`

### Exclude binary and unnecessary large files

Examples:

- Images.
- Videos.
- Audio.
- Executable files.
- Compiled binaries.
- Large datasets.
- Archives.
- Database dumps.
- Generated bundles.

A binary file may be noted in the repository overview, but its contents should not be treated as source-code evidence.

### Exclude sensitive files

Never send the contents of:

- `.env`
- `.env.local`
- `.env.production`
- Private keys.
- Certificates.
- Credential files.
- Access tokens.
- Password files.
- Secret configuration files.
- Files containing private authentication material.

Also detect credentials accidentally committed under ordinary filenames.

Secret detection must occur before model submission. Redact sensitive values and do not include them in logs, prompts, or evaluation reports.

Do not assume `.gitignore` is sufficient protection.

## 7. Intelligent File Ranking

When a repository contains many files, rank candidate files using:

1. Importance to application execution.
2. Relevance to the selected developer role.
3. Relevance to the evaluation dimension.
4. Connection to core project functionality.
5. Importance to business logic.
6. Importance to security and reliability.
7. Value for tracing end-to-end execution.
8. Whether the file provides evidence not already available elsewhere.

Avoid selecting many files that contain duplicate or repetitive information.

A small number of highly relevant implementation files is more useful than a large collection of unrelated files.

File selection must be deterministic where possible so that repeated evaluations of the same repository version produce reasonably consistent inspection coverage.

## 8. Multi-Stage Repository Inspection

Use a staged inspection process.

### Stage 1: Repository discovery

- Retrieve repository metadata.
- Identify the default branch.
- Retrieve the file tree.
- Identify programming languages and frameworks.
- Identify major application directories.
- Identify documentation, tests, and configuration files.

### Stage 2: Project understanding

- Read the README.
- Inspect dependency manifests.
- Identify the application entry points.
- Understand the apparent architecture.
- Identify major features and expected user flows.

Treat these as initial claims that must be verified against implementation.

### Stage 3: Core implementation inspection

- Select the most important source files.
- Inspect actual functions, components, classes, and modules.
- Understand business logic.
- Inspect API and database interactions.
- Review authentication and authorization.
- Examine validation and error handling.

### Stage 4: Execution and data-flow tracing

Where possible, trace important flows:

1. User action or application input.
2. Frontend component or entry point.
3. API request.
4. Backend route and controller.
5. Service or business logic.
6. Database operation or external integration.
7. Response and frontend handling.

Record the actual files involved.

Do not invent missing connections when a flow cannot be traced.

### Stage 5: Supporting quality inspection

Inspect relevant:

- Tests.
- Error-handling modules.
- Security-sensitive code.
- Configuration.
- Documentation.
- Deployment and CI/CD files.

### Stage 6: Targeted follow-up

If an important evaluation area remains unclear, inspect additional relevant files when available and within the inspection budget.

Do not make unsupported judgments simply because the first selection did not provide enough evidence.

## 9. Context Budget Management

The repository inspection system must manage the Groq model's input limits.

It must:

- Calculate or estimate the available context budget.
- Reserve sufficient space for methodology instructions, evaluation criteria, and output requirements.
- Prioritize relevant implementation evidence.
- Avoid sending the entire repository blindly.
- Avoid arbitrary truncation that removes important logic.
- Prefer complete functions, classes, or logical code sections.
- Preserve relationships between related files.
- Track files that could not be included.
- Use additional inspection passes when appropriate.

If the repository is too large for one evaluation request, divide inspection into logical stages.

For example:

- Pass 1: Repository overview and architecture.
- Pass 2: Core implementation and business logic.
- Pass 3: Security, testing, and reliability.
- Pass 4: Evidence consolidation and final evaluation.

Combine findings carefully. Do not count the same evidence multiple times or allow contradictory observations to remain unresolved.

If an important file is too large, inspect relevant sections while retaining enough surrounding context to understand the implementation.

## 10. Evidence Preservation

Every important finding should be traceable to repository evidence.

Preserve:

- File path.
- Relevant function, component, class, or module name.
- Line numbers when available.
- Short relevant code excerpts or structured evidence summaries.
- Explanation of why the evidence supports the finding.

Do not create line numbers if the retrieval method does not provide them.

The evaluator should be able to distinguish:

- Directly observed implementation.
- Repository documentation claims.
- Reasonable technical inferences.
- Unverified assumptions.

README statements must not be presented as proof that a feature is implemented.

## 11. Repository Types and Special Cases

### Monorepositories

Identify individual applications and packages.

Inspect the relevant frontend, backend, shared modules, and configuration separately.

Avoid treating unrelated packages as one application.

### Multiple programming languages

Identify the purpose of each language and inspect files relevant to the selected role.

Do not penalize a project simply for using multiple languages.

### Missing README

Continue with source-code inspection when possible.

Report that documentation is missing or insufficient.

Do not automatically treat missing documentation as proof of poor implementation.

### Empty or very small repository

Explain that insufficient implementation evidence is available.

Do not generate a detailed evaluation based on assumptions.

### Private or inaccessible repository

Clearly report the access limitation.

Do not claim that repository files were reviewed.

### GitHub API errors or rate limits

Report the retrieval problem and identify what information remains unavailable.

Do not silently replace missing repository data with fabricated content.

### Missing default branch or unavailable files

Report the issue and use only a valid branch or file reference that can actually be retrieved.

### Large repositories

Use prioritized and staged inspection.

Report coverage and important exclusions.

## 12. Static Inspection and Execution Safety

Static code inspection is the default.

Do not automatically execute repository scripts, install dependencies, run unknown binaries, or execute untrusted code.

Running tests or applications requires a separate controlled and isolated execution environment with appropriate safety controls.

If tests are not executed, state that they were inspected but not executed, where applicable.

Never claim:

- Tests passed without running them.
- The application works without verifying it.
- Performance was measured without benchmarking.
- Deployment succeeded without checking it.
- Security testing was performed when only source inspection occurred.

## 13. Inspection Coverage

Maintain an inspection record containing:

- Total repository files discovered, if available.
- Candidate source files identified.
- Files successfully inspected.
- Files excluded.
- Reasons for exclusion.
- Important directories inspected.
- Relevant evaluation areas covered.
- Areas with insufficient evidence.
- GitHub retrieval limitations.
- Context-budget limitations.

Coverage must be reported honestly.

Do not describe a selected sample as a complete repository audit.

Coverage should help determine confidence in the final evaluation, but file count alone must not determine evaluation quality.

## 14. Expected Inspection Output

Before final evaluation, produce a structured repository inspection summary containing:

### A. Repository overview

- Project name.
- Main languages.
- Frameworks and technologies verified from files.
- Project type.
- Main application structure.
- Identified entry points.

### B. Architecture understanding

- Frontend structure.
- Backend structure.
- Database and integrations.
- Important application flows.
- Major modules and their responsibilities.

Include only areas relevant to the repository.

### C. Inspected evidence

For each important inspected file:

- File path.
- Purpose.
- Important implementation observed.
- Relevant functions or components.
- Evaluation dimensions supported.

### D. Inspection coverage

- Inspected areas.
- Excluded areas.
- Missing evidence.
- Retrieval limitations.
- Context limitations.

### E. Initial technical observations

Summarize observed strengths, concerns, and areas requiring further inspection.

These are preliminary observations, not final scores.

## 15. Integration with Other Methodology Documents

Repository inspection must work together with:

- `interviewer-standards.md`
- `scoring-rubrics.md`
- `role-requirements.md`
- `experience-levels.md`
- `code-review-guidelines.md`
- `architecture-standards.md`
- `security-standards.md`
- `feedback-guidelines.md`

The inspection stage collects evidence.

The evaluation stage applies the scoring rubrics and interviewer standards.

The feedback stage converts verified findings into practical recommendations.

Do not allow repository inspection to independently invent final scores.

## 16. Final Rules

1. Inspect implementation before evaluating claims.
2. Prioritize relevant files over file quantity.
3. Preserve source paths and evidence.
4. Protect credentials and private data.
5. Manage context limits intelligently.
6. Use additional inspection passes when necessary.
7. Disclose missing or incomplete evidence.
8. Never fabricate repository contents or test results.
9. Do not claim complete inspection without complete inspection.
10. Provide the evaluator with sufficient evidence to make a fair, explainable assessment.
