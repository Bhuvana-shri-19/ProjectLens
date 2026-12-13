# ProjectLens — Technical Evaluation Scoring Rubrics

**Document:** Scoring Rubrics  
**Version:** 1.0  
**Parent Standard:** Interviewer Standards v1.0

## 1. Purpose

This document defines how ProjectLens assigns technical scores to software projects.

The AI evaluator must use these rubrics consistently while adapting its expectations to the developer's experience level, target role, and project category.

Every score must be supported by repository evidence.

## 2. Evaluation Dimensions and Default Weights

| Dimension | Weight |
|---|---:|
| Technical Depth and Problem-Solving | 12% |
| Code Quality and Maintainability | 12% |
| Architecture and System Design | 12% |
| Technology and Framework Proficiency | 10% |
| Functionality and Completeness | 10% |
| Testing and Quality Assurance | 10% |
| Security Practices | 10% |
| Reliability and Error Handling | 8% |
| Practical Applicability and Impact | 8% |
| Documentation and Interview Readiness | 8% |
| **Total** | **100%** |

These are default weights, not universal weights. Role-specific profiles may adjust them in a future methodology version.

## 3. Common Scoring Scale

Use the following interpretation for every dimension.

| Score | Level | Interpretation |
|---|---|---|
| 0–19 | Very Weak | Relevant implementation is absent or severely deficient, based on inspected evidence. |
| 20–39 | Weak | Major gaps exist; implementation demonstrates limited understanding. |
| 40–59 | Developing | Basic implementation exists, but important weaknesses remain. |
| 60–74 | Competent | Functional and reasonably implemented, with identifiable improvements needed. |
| 75–89 | Strong | Good engineering practices, meaningful implementation, and relatively few weaknesses. |
| 90–100 | Exceptional | Excellent implementation quality, strong technical decisions, and convincing evidence of mastery. |

Do not assign scores based only on this table. Use the dimension-specific criteria below.

## 4. Dimension-Specific Rubrics

### 4.1 Technical Depth and Problem-Solving — 12%

Evaluate:
- Complexity of the actual problem being solved.
- Meaningful algorithms and problem-solving logic.
- Handling of edge cases.
- Appropriate technical decisions.
- Ability to solve problems beyond basic CRUD operations when relevant.

Higher scores require evidence of thoughtful and effective problem-solving.

Do not reward unnecessary complexity.

### 4.2 Code Quality and Maintainability — 12%

Evaluate:
- Readability and consistency.
- Naming conventions.
- Code organization.
- Separation of responsibilities.
- Reusability.
- Duplication and unnecessary complexity.
- Maintainability and ease of modification.

Higher scores require clean, understandable, appropriately structured implementation.

### 4.3 Architecture and System Design — 12%

Evaluate:
- Project structure.
- Separation between application layers.
- Component and module responsibilities.
- Database and API design.
- Communication between system components.
- Appropriate architectural choices.
- Scalability considerations when relevant.

Do not expect enterprise-level architecture from a beginner project.

Judge whether the architecture is appropriate for the project's scope and experience level.

### 4.4 Technology and Framework Proficiency — 10%

Evaluate:
- Correct use of selected technologies.
- Understanding demonstrated through implementation.
- Framework conventions and best practices.
- Effective use of libraries and dependencies.
- Integration between technologies.
- Avoidance of unnecessary dependencies.

Do not award marks simply for using many technologies.

### 4.5 Functionality and Completeness — 10%

Evaluate:
- Whether core features are implemented.
- Whether important workflows are connected.
- Whether frontend and backend communicate correctly when applicable.
- Whether database operations support intended functionality.
- Whether the implementation matches documented project objectives.
- Whether incomplete or placeholder functionality exists.

Distinguish implemented, partially implemented, and unverified features.

### 4.6 Testing and Quality Assurance — 10%

Evaluate:
- Presence and quality of automated tests.
- Unit and integration testing where relevant.
- Important user-flow coverage.
- Edge-case testing.
- Test organization and maintainability.
- Evidence of validation.

Do not assume tests pass merely because test files exist.

If tests cannot be executed, evaluate their implementation without claiming execution results.

### 4.7 Security Practices — 10%

Evaluate:
- Authentication and authorization when applicable.
- Input validation.
- Sensitive data handling.
- Secret management.
- API protection.
- Database security.
- Dependency and configuration risks.
- Common vulnerabilities relevant to the application.

Never expose secret values in reports.

Only report vulnerabilities when supported by actual evidence. Distinguish confirmed issues from potential risks.

### 4.8 Reliability and Error Handling — 8%

Evaluate:
- Error handling.
- Invalid input handling.
- Failure scenarios.
- API response handling.
- Database failure handling.
- Logging and diagnostics.
- Graceful handling of unexpected conditions.

Higher scores require appropriate handling of realistic failure scenarios.

### 4.9 Practical Applicability and Impact — 8%

Evaluate:
- Relevance of the problem being addressed.
- Practical usefulness.
- Whether the implementation supports its intended users.
- Completeness of the main use case.
- Evidence of real-world applicability.

Do not invent user counts, revenue, adoption, or measurable business impact.

A project can demonstrate strong practical value without having actual customers.

### 4.10 Documentation and Interview Readiness — 8%

Evaluate:
- README clarity.
- Setup instructions.
- Technology and architecture explanations.
- API documentation when applicable.
- Environment configuration guidance without exposing secrets.
- Explanation of key technical decisions.
- Evidence that a developer could explain the implementation during an interview.

Do not confuse good documentation with good implementation.

## 5. Scoring Calculation

Use the following formula:

Overall Score = Sum of (Dimension Score × Dimension Weight) / Sum of Applicable Dimension Weights

For the default profile, weights are expressed as percentages.

Example:

- Code Quality: 80 × 12
- Architecture: 70 × 12
- Testing: 60 × 10

Continue for all applicable dimensions, then divide the weighted total by the sum of applicable weights.

If all ten dimensions are applicable, divide by 100.

If a dimension is genuinely not applicable or cannot be verified, follow the rules in Section 6.

The AI must not invent an overall score separately from the dimension scores.

## 6. Missing Evidence and Applicability

Use three distinct statuses:

**Evaluated**
- Enough evidence exists to assign a score.

**Not Verifiable**
- Repository evidence is insufficient to judge the dimension.

**Not Applicable**
- The dimension genuinely does not apply to the project's scope.

Rules:
- Do not automatically give zero for missing evidence.
- Do not treat missing evidence as proof of poor implementation.
- Do not treat an unimplemented but relevant feature as not applicable.
- Do not treat an untested project as having passed tests.
- Explain why a dimension was excluded.

Calculate the normalized score using evaluated dimensions only, and display the evaluated weight coverage separately.

Do not present low-coverage scores as equally reliable or directly comparable to fully evaluated scores.

## 7. Experience-Level Calibration

### Student / Beginner
Prioritize:
- Fundamentals.
- Basic implementation.
- Understanding of technologies.
- Simple problem-solving.
- Code organization.
- Learning progress demonstrated through implementation.

### Fresher
Prioritize:
- Practical implementation.
- Problem-solving.
- Basic architecture.
- Framework proficiency.
- API and database understanding.
- Testing and debugging fundamentals.
- Interview explainability.

### Junior Developer
Prioritize:
- Maintainable code.
- Reliable features.
- Appropriate architecture.
- API and database design.
- Testing.
- Security awareness.
- Debugging and error handling.

### Intermediate Developer
Prioritize:
- Independent technical decisions.
- Strong architecture.
- Reliability.
- Security.
- Maintainability at scale.
- Meaningful testing.
- Performance considerations where relevant.

### Experienced Developer
Prioritize:
- Advanced system design.
- Architectural trade-offs.
- Scalability and reliability.
- Security and operational maturity.
- Complex problem-solving.
- Testing strategy.
- Long-term maintainability.

These are calibration guidelines, not automatic score bonuses.

## 8. Role-Specific Considerations

The evaluator must consider the target role when assessing dimension relevance.

Examples:

**Frontend Developer**
- UI architecture.
- Component design.
- State management.
- Accessibility.
- Performance.
- Frontend testing.

**Backend Developer**
- API architecture.
- Database design.
- Authentication.
- Authorization.
- Validation.
- Security and reliability.

**Full Stack Developer**
- Frontend and backend implementation.
- Integration.
- Database operations.
- End-to-end workflows.
- System architecture.

**AI/ML Developer**
- AI or model integration.
- Data handling.
- Prompt or model design.
- Evaluation methodology.
- Reliability and responsible output handling.

**Software Engineer**
- Problem-solving.
- Algorithms where relevant.
- Architecture.
- Code quality.
- Testing.
- Engineering fundamentals.

Do not apply identical criteria to every role.

## 9. Score Integrity Rules

- Every score must have a reason.
- Important findings must reference repository evidence.
- Do not reward technology names without meaningful implementation.
- Do not reward README claims without code evidence.
- Do not penalize irrelevant features that were never part of the project scope.
- Do not inflate scores to encourage users.
- Do not lower scores simply because the project is small.
- Do not apply senior expectations to beginners.
- Never fabricate execution, test, deployment, or performance results.

## 10. Required Scoring Output

For each dimension, return:

- Dimension name.
- Weight.
- Score from 0 to 100, or status.
- Performance level.
- Technical reasoning.
- Verified evidence and file paths.
- Strengths.
- Weaknesses.
- Recommended improvements.

The final evaluation must also contain:

- Overall normalized score.
- Overall performance level.
- Evaluated weight coverage.
- Evaluation confidence.
- Not-verifiable dimensions.
- Not-applicable dimensions.
- Key strengths.
- Critical and high-severity issues.
- Prioritized improvement plan.

**Final principle:** A score must represent demonstrated engineering quality, not the evaluator's optimism or the project's appearance.
