# Evaluation Output Schema

## 1. Purpose

This document defines the mandatory output structure for ProjectLens repository evaluations.

Groq must return a structured evaluation that the backend can validate, process, store, and display consistently.

The output must be:

- Consistent across different repositories.
- Based on actual repository evidence.
- Compatible with all supported developer roles and experience levels.
- Strictly structured.
- Honest about missing evidence and inspection limitations.
- Suitable for calculating scores and generating actionable feedback.

This document defines the AI response contract. It does not replace the scoring rubrics or other methodology documents.

## 2. Output Rules

Groq must follow these rules for every evaluation:

1. Return valid JSON only.
2. Do not include Markdown code fences.
3. Do not include explanations outside the JSON object.
4. Use the exact field names defined in this document.
5. Do not omit required fields.
6. Use `null` for unavailable optional values where specified.
7. Use empty arrays when there are no items to report.
8. Do not invent repository information, implementation details, test results, metrics, or developer experience.
9. Support every defined evaluation dimension.
10. Provide evidence for technical findings and scores.
11. Do not independently calculate the final weighted overall score.
12. Do not treat missing evidence as proof of poor implementation.
13. Do not include secrets, credentials, tokens, or private configuration values.
14. Do not add arbitrary fields to the output.

The backend must validate the response before saving or displaying it.

## 3. Top-Level JSON Structure

Every evaluation must follow this structure:

{
  "schema_version": "projectlens-evaluation-v1",
  "evaluation_status": "completed",
  "project": {},
  "evaluation_context": {},
  "repository_inspection": {},
  "project_assessment": {},
  "dimension_scores": [],
  "overall_score": null,
  "strengths": [],
  "weaknesses": [],
  "technical_findings": [],
  "improvement_plan": [],
  "learning_recommendations": [],
  "interview_preparation": {},
  "resume_readiness": {},
  "evaluation_confidence": {},
  "limitations": []
}

The backend must populate `overall_score` after validating the dimension scores and calculating the weighted result.

Groq must return `overall_score` as `null`.

## 4. Project Information

The `project` object must contain:

{
  "name": "Project name",
  "description": "Short evidence-based project summary",
  "repository_url": "GitHub repository URL",
  "primary_languages": [],
  "verified_technologies": [],
  "project_category": "Web Application",
  "architecture_summary": "Short architecture overview"
}

Rules:

- Use repository information that was actually retrieved.
- Use verified technologies rather than README claims alone.
- Use an empty array when information is unavailable.
- Do not invent a project description.
- Do not claim that a project is deployed or used in production without evidence.

## 5. Evaluation Context

The `evaluation_context` object must contain:

{
  "target_role": "Full Stack Developer",
  "role_selection_source": "user_selected",
  "experience_level": "Fresher",
  "experience_selection_source": "user_selected",
  "role_inference_reason": null,
  "evaluation_focus": "Entry-level full-stack engineering readiness"
}

Allowed `role_selection_source` values:

- `user_selected`
- `ai_inferred`

Allowed `experience_selection_source` values:

- `user_selected`
- `default_assessment`

If the role is inferred, explain the evidence in `role_inference_reason`.

Never infer the developer's actual employment history or years of experience from repository contents.

If experience level is not supplied, use the product's configured default or request user selection where the product flow supports it. Clearly identify a default assessment.

Supported roles:

- Frontend Developer
- Backend Developer
- Full Stack Developer
- Software Engineer
- AI/ML Developer
- Data Science Developer

Supported experience levels:

- Student / Beginner
- Fresher
- Junior Developer
- Intermediate Developer
- Experienced Developer

## 6. Repository Inspection

The `repository_inspection` object must contain:

{
  "inspection_status": "completed",
  "total_files_discovered": null,
  "candidate_files_identified": null,
  "files_inspected": [],
  "files_excluded": [],
  "areas_inspected": [],
  "areas_not_verified": [],
  "coverage_percentage": null,
  "inspection_summary": "Summary of actual inspection",
  "limitations": []
}

Each item in `files_inspected` must follow:

{
  "path": "src/server.js",
  "purpose": "Backend application entry point",
  "observations": "Initializes the Express server and registers routes",
  "evaluation_dimensions": [
    "architecture",
    "reliability"
  ]
}

Each item in `files_excluded` must follow:

{
  "path": "path/to/file",
  "reason": "Generated file, binary file, sensitive file, or context-budget limitation"
}

Rules:

- Do not invent file counts.
- Use `null` when counts cannot be established.
- Coverage must be based on a documented inspection method, not a guess.
- Never expose sensitive file contents.
- Do not claim complete repository inspection unless it actually occurred.
- Keep inspection limitations visible.

Allowed `inspection_status` values:

- `completed`
- `partial`
- `failed`

## 7. Evaluation Dimensions

The `dimension_scores` array must contain all ten dimensions defined in `scoring-rubrics.md`.

Each dimension must follow this structure:

{
  "dimension_id": "technical_depth",
  "dimension_name": "Technical Depth and Problem-Solving",
  "status": "evaluated",
  "weight": 12,
  "score": 75,
  "score_label": "Strong",
  "assessment": "Evidence-based assessment of the implementation",
  "evidence": [],
  "strengths": [],
  "weaknesses": [],
  "confidence": "high"
}

### Required dimensions and default weights

| Dimension ID | Dimension | Weight |
|---|---|---:|
| `technical_depth` | Technical Depth and Problem-Solving | 12 |
| `code_quality` | Code Quality and Maintainability | 12 |
| `architecture` | Architecture and System Design | 12 |
| `technology_proficiency` | Technology and Framework Proficiency | 10 |
| `functionality` | Functionality and Completeness | 10 |
| `testing` | Testing and Quality Assurance | 10 |
| `security` | Security Practices | 10 |
| `reliability` | Reliability and Error Handling | 8 |
| `practical_impact` | Practical Applicability and Impact | 8 |
| `documentation` | Documentation and Interview Readiness | 8 |

Total default weight: 100%.

### Allowed dimension statuses

- `evaluated`
- `not_verifiable`
- `not_applicable`

Rules:

**When status is `evaluated`:**

- `score` must be an integer from 0 to 100.
- `score_label` must match the scoring scale.
- Evidence must support the assessment.
- Confidence must reflect evidence quality.

**When status is `not_verifiable`:**

- `score` must be `null`.
- `score_label` must be `null`.
- Explain why the dimension could not be verified.
- Do not assign zero merely because evidence is unavailable.

**When status is `not_applicable`:**

- `score` must be `null`.
- `score_label` must be `null`.
- Explain why the dimension is not relevant to the project.

Allowed score labels:

- `Very Weak` — 0–19
- `Weak` — 20–39
- `Developing` — 40–59
- `Competent` — 60–74
- `Strong` — 75–89
- `Exceptional` — 90–100

Allowed confidence values:

- `high`
- `medium`
- `low`

### Evidence structure

Each evidence item must follow:

{
  "file_path": "src/controllers/userController.js",
  "line_start": 15,
  "line_end": 35,
  "component": "createUser",
  "observation": "Validates incoming user data before creating a database record",
  "evidence_type": "direct"
}

Allowed `evidence_type` values:

- `direct`
- `inferred`
- `documentation`

Rules:

- File paths must refer to retrieved repository files.
- Line numbers must only be included when available.
- Use `null` for unavailable line numbers.
- Do not invent function names or code excerpts.
- Documentation evidence must not be presented as direct implementation evidence.
- Inferences must be explicitly identified as inferences.

## 8. Overall Score

Groq must never independently generate the final weighted score.

It must always return:

"overall_score": null

The backend must calculate the score using the validated dimension scores and configured weights.

Default formula:

Weighted score = Sum of (dimension score × dimension weight) / Sum of applicable evaluated dimension weights.

Only dimensions with status `evaluated` are included.

Dimensions marked `not_verifiable` or `not_applicable` are excluded from the calculation.

The backend must:

1. Validate each dimension ID.
2. Validate each score and status.
3. Validate the configured weights.
4. Ensure the weights match the active rubric version.
5. Calculate the weighted score.
6. Calculate evaluated weight coverage.
7. Apply the agreed rounding rule.
8. Store the calculated score and rubric version.

Evaluated weight coverage:

Evaluated weight coverage = Sum of evaluated dimension weights / Sum of applicable configured dimension weights × 100.

If no dimensions can be evaluated, do not calculate an overall score.

The frontend should display coverage alongside the overall score so users understand how much evidence supports the result.

The overall score is a project assessment, not a hiring probability or guarantee of employment.

## 9. Project Assessment

The `project_assessment` object must contain:

{
  "overall_summary": "Short technical summary",
  "technical_maturity": "Developing",
  "role_readiness": "Developing",
  "experience_level_alignment": "Appropriate for a fresher",
  "main_observation": "Most important evidence-based conclusion"
}

Allowed `technical_maturity` values:

- `Very Weak`
- `Weak`
- `Developing`
- `Competent`
- `Strong`
- `Exceptional`

Allowed `role_readiness` values:

- `Not Yet Demonstrated`
- `Developing`
- `Promising`
- `Demonstrated`

Do not interpret role readiness as a hiring decision.

## 10. Strengths and Weaknesses

Both `strengths` and `weaknesses` must be arrays.

Each item must follow:

{
  "title": "Clear finding title",
  "description": "Explanation of the observation",
  "evidence_paths": [
    "src/components/Dashboard.jsx"
  ],
  "impact": "Why this matters",
  "confidence": "high"
}

Rules:

- Include only findings supported by evidence.
- Avoid generic praise such as "good project" or "excellent coding".
- Avoid repeating the same observation under multiple titles.
- Distinguish actual strengths from potential improvements.
- Use empty arrays when there are no verified items.

## 11. Technical Findings

The `technical_findings` array contains code-review, architecture, security, and reliability observations.

Each finding must follow:

{
  "id": "FIND-001",
  "title": "Missing input validation",
  "category": "security",
  "severity": "high",
  "finding_type": "confirmed_issue",
  "description": "Explanation of the observed issue",
  "evidence": [],
  "potential_impact": "Possible consequence",
  "recommendation": "Practical correction",
  "verification_status": "verified_in_source"
}

Allowed categories:

- `code_quality`
- `architecture`
- `security`
- `performance`
- `reliability`
- `testing`
- `functionality`
- `documentation`
- `other`

Allowed severity values:

- `critical`
- `high`
- `medium`
- `low`
- `informational`

Allowed `finding_type` values:

- `confirmed_issue`
- `potential_risk`
- `improvement_opportunity`

Allowed `verification_status` values:

- `verified_in_source`
- `partially_verified`
- `not_fully_verified`

Rules:

- Do not report potential risks as confirmed defects.
- Do not invent vulnerabilities.
- Do not report a test failure without actual test execution or reliable evidence.
- Explain the practical impact of important findings.
- Keep evidence connected to actual repository paths.
- Use an empty array when no findings can be verified.

## 12. Improvement Plan

The `improvement_plan` array must contain actionable recommendations.

Each item must follow:

{
  "priority": "important",
  "title": "Improve backend input validation",
  "problem": "Current validation is incomplete",
  "affected_files": [
    "src/controllers/userController.js"
  ],
  "recommended_action": "Add appropriate request validation and reject invalid input",
  "expected_outcome": "More reliable and secure API behavior",
  "related_dimensions": [
    "security",
    "reliability"
  ],
  "estimated_effort": "medium"
}

Allowed priority values:

- `critical`
- `important`
- `enhancement`

Allowed estimated effort values:

- `small`
- `medium`
- `large`
- `unknown`

Recommendations must be ordered by importance.

Do not recommend unnecessary enterprise architecture or technologies merely to make a project more complex.

## 13. Learning Recommendations

The `learning_recommendations` array must contain:

{
  "topic": "API security and validation",
  "reason": "The inspected API implementation needs stronger validation",
  "what_to_learn": "Request validation, authorization, and secure API design",
  "practical_exercise": "Add validation to an existing API endpoint",
  "related_dimension": "security",
  "priority": "important"
}

Recommendations must connect directly to identified weaknesses or learning opportunities.

Avoid generic learning lists unrelated to the actual project.

## 14. Interview Preparation

The `interview_preparation` object must contain:

{
  "likely_questions": [],
  "technical_discussion_points": [],
  "topics_to_revise": []
}

Each interview question must follow:

{
  "question": "How does the authentication flow work in this project?",
  "reason": "Authentication implementation was identified during inspection",
  "related_files": [
    "src/auth/authController.js"
  ],
  "suggested_answer_points": [
    "Explain the actual authentication flow",
    "Discuss token validation if implemented",
    "Explain relevant security decisions"
  ],
  "difficulty": "medium"
}

Allowed difficulty values:

- `beginner`
- `medium`
- `advanced`

Rules:

- Questions must be relevant to the actual project.
- Do not assume that the developer personally implemented every repository feature.
- Suggested answer points must not invent personal contributions.
- Encourage the developer to explain design decisions and trade-offs honestly.
- Include questions appropriate to the selected experience level.

## 15. Resume Readiness

The `resume_readiness` object must contain:

{
  "status": "developing",
  "summary": "Short explanation of project presentation readiness",
  "verified_resume_points": [],
  "missing_information": [],
  "suggested_improvements": []
}

Allowed status values:

- `not_ready`
- `developing`
- `good`
- `strong`

Each verified resume point must follow:

{
  "statement": "Built a web application using React and Node.js",
  "evidence_paths": [
    "frontend/src/App.jsx",
    "backend/server.js"
  ],
  "verification_status": "verified"
}

Rules:

- Do not invent impact metrics.
- Do not invent user counts or revenue.
- Do not claim production deployment without evidence.
- Do not assume team leadership or individual ownership.
- Do not claim that the developer personally implemented all repository features.
- Mark claims requiring developer confirmation in `missing_information`.
- Recommend concise, technically accurate resume statements.

## 16. Evaluation Confidence

The `evaluation_confidence` object must contain:

{
  "level": "medium",
  "evaluated_weight_coverage": null,
  "evidence_quality": "moderate",
  "reason": "Core implementation was inspected, but some testing and deployment evidence was unavailable"
}

Allowed confidence levels:

- `high`
- `medium`
- `low`

Allowed evidence quality values:

- `strong`
- `moderate`
- `limited`

Rules:

- Confidence must reflect actual evidence and inspection coverage.
- A high score with limited evidence must not be presented as highly reliable.
- Low coverage must be clearly disclosed.
- Do not confuse repository size with evidence quality.
- The backend must calculate `evaluated_weight_coverage` using the validated scores and weights.

Groq must return `evaluated_weight_coverage` as `null`. The backend fills it after validation.

## 17. Limitations

The `limitations` field must be an array of strings.

Examples:

- "Only selected source files were inspected."
- "Automated tests were not executed."
- "Deployment configuration was unavailable."
- "Some repository files could not be retrieved."
- "Production usage could not be verified."
- "The developer's personal contribution could not be established."

Only report limitations that actually apply.

## 18. Backend Validation Requirements

The backend must validate the AI response before storing it.

Validation must include:

### Structure validation

- Check that the response is valid JSON.
- Check required top-level fields.
- Check field types.
- Check allowed enum values.
- Reject unexpected or malformed structures where appropriate.

### Scoring validation

- Verify that all ten dimension IDs are present exactly once.
- Validate score ranges.
- Validate score labels against scores.
- Validate status and score combinations.
- Validate rubric weights against the active configuration.
- Calculate the weighted score in backend code.
- Calculate evaluated weight coverage in backend code.
- Do not trust an AI-generated overall score.

### Evidence validation

- Verify that evidence paths refer to files retrieved during inspection.
- Reject fabricated line references when source line information is unavailable.
- Preserve the distinction between direct evidence and inference.
- Do not allow secrets to enter stored evaluation results.

### Content validation

- Ensure that recommendations are actionable.
- Ensure that interview questions are relevant.
- Ensure that resume claims do not invent achievements.
- Ensure that missing evidence is disclosed.

### Failure handling

If Groq returns invalid JSON or an invalid structure:

1. Attempt a controlled repair or regeneration request when appropriate.
2. Validate the corrected response again.
3. If validation still fails, return a clear evaluation error.
4. Do not save a fabricated or incomplete successful evaluation.
5. Do not silently switch to mock data.

## 19. Versioning

Every evaluation must record:

- Schema version.
- Methodology version.
- Scoring rubric version.
- Evaluation timestamp.
- Repository commit SHA, when available.

Use version identifiers so that future methodology changes do not silently alter the meaning of older evaluations.

An evaluation should remain interpretable using the rubric and methodology versions that were active when it was created.

## 20. Final Output Requirements

The final evaluation must be:

- Structured.
- Validatable.
- Evidence-based.
- Role-aware.
- Experience-calibrated.
- Consistent.
- Transparent about limitations.
- Useful for improving the actual project.

Groq provides technical analysis and dimension assessments.

The backend validates the response and calculates derived values.

The frontend presents the validated evaluation to the developer.

No layer should fabricate missing information or misrepresent the reliability of the result.
