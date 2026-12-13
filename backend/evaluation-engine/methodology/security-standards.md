# ProjectLens — Application Security Evaluation Standards

**Document:** Security Standards  
**Version:** 1.0

## 1. Purpose

Define how ProjectLens evaluates the security of software applications through repository inspection.

The AI evaluator must behave like an application security reviewer who understands secure software development practices.

The objective is to identify:
- Confirmed security vulnerabilities.
- Potential security risks.
- Weak security implementation.
- Missing security protections relevant to the application.
- Opportunities to improve data protection and application security.

All findings must be supported by repository evidence.

## 2. Security Review Principles

Follow these rules:

1. Inspect actual implementation before reporting vulnerabilities.
2. Understand the application's architecture and data flow.
3. Identify trust boundaries between users, frontend, backend, databases, and external services.
4. Consider the application's purpose and sensitivity of its data.
5. Distinguish confirmed vulnerabilities from potential risks.
6. Never expose secrets or credentials in reports.
7. Do not assume a feature is insecure simply because its implementation is not visible in one file.
8. Inspect middleware, shared utilities, and related modules before concluding that a protection is missing.
9. Do not claim that a security scan was performed unless it actually was.
10. Recommend practical fixes appropriate to the project's technology stack.

## 3. Authentication Security

Evaluate how users prove their identity.

Inspect:
- Login implementation.
- Registration implementation.
- Password handling.
- Password hashing.
- Session management.
- Token generation and verification.
- Token expiration.
- Logout behavior.
- Password reset flows.
- OAuth integrations where applicable.
- Account recovery mechanisms.

Questions:
- Are passwords stored securely?
- Are authentication tokens verified correctly?
- Are token expiration and invalidation handled appropriately?
- Are authentication errors handled safely?
- Are protected operations restricted to authenticated users?
- Are authentication secrets managed securely?

Do not assume authentication is secure merely because a login page exists.

## 4. Authorization and Access Control

Evaluate whether users can access only the resources and operations they are permitted to use.

Inspect:
- Role-based access control.
- Permission checks.
- Resource ownership validation.
- Protected API routes.
- Administrative operations.
- Multi-user data isolation.
- Backend authorization middleware.

Look for:
- Missing permission checks.
- Insecure direct object references.
- Unauthorized resource access.
- Client-side-only access restrictions.
- Incorrect role validation.
- Inconsistent access control across endpoints.

Important rule:

Frontend route protection does not replace backend authorization.

A user interface hiding an action does not prove that the corresponding backend operation is protected.

## 5. Input Validation and Injection Risks

Inspect how the application handles untrusted input.

Evaluate:
- Request validation.
- Type and format checks.
- Database query construction.
- SQL or NoSQL query safety.
- Command execution.
- Template rendering.
- File and path handling.
- Output encoding.

Consider relevant vulnerability categories:
- SQL injection.
- NoSQL injection.
- Cross-site scripting (XSS).
- Command injection.
- Path traversal.
- Server-side request forgery (SSRF).
- Unsafe deserialization.

Only report a vulnerability when the inspected implementation demonstrates a credible attack path.

Distinguish unsafe patterns from confirmed exploitable behavior.

## 6. API Security

Inspect:
- Authentication requirements.
- Authorization checks.
- Request validation.
- Rate limiting where appropriate.
- CORS configuration.
- HTTP method restrictions.
- Sensitive response data.
- Error responses.
- API key handling.
- External API communication.

Questions:
- Can protected endpoints be accessed without authorization?
- Is user input validated on the server?
- Are sensitive fields unnecessarily returned?
- Are API credentials protected?
- Are external API failures handled safely?
- Are appropriate request limits implemented for exposed or sensitive operations?

Do not treat every missing rate limiter as a confirmed vulnerability. Consider the endpoint's exposure and risk.

## 7. Database Security

Evaluate:
- Safe query construction.
- Database authentication.
- Access restrictions.
- Input validation.
- Sensitive field handling.
- Data exposure.
- Database credentials.
- Data ownership checks.
- Backup and recovery considerations when evidence exists.

Look for:
- Unsafe query construction.
- Unauthorized data access.
- Exposure of sensitive records.
- Hardcoded database credentials.
- Missing authorization around database operations.

Do not expose connection strings, passwords, or other credentials.

## 8. Secrets and Configuration Security

Inspect:
- Environment variable usage.
- Configuration files.
- Git-tracked files.
- Secret management practices.
- API keys.
- Access tokens.
- Database credentials.
- Private certificates.
- Signing keys.

Never reproduce secret values in findings, logs, examples, or evaluation output.

If a secret appears to be committed:
- Report the file path and secret category only.
- Do not include the secret itself.
- Recommend revocation and rotation.
- Recommend removing the exposed value from the repository and addressing repository history where necessary.
- Recommend secure secret storage.

Never read or transmit `.env` contents to the AI model.

Do not assume that a variable name resembling an API key contains a real credential.

## 9. Cross-Site Scripting and Browser Security

For web applications, inspect:
- Rendering of user-controlled content.
- HTML injection.
- Output escaping.
- Content Security Policy where relevant.
- Cookie security attributes.
- Cross-origin behavior.
- CSRF protections where applicable.

Distinguish:
- Unsafe code patterns.
- Potentially exploitable rendering paths.
- Confirmed vulnerabilities supported by sufficient evidence.

Consider framework-specific protections, but do not assume frameworks automatically eliminate all risks.

## 10. File Upload and Download Security

When file handling exists, inspect:
- File type validation.
- File size restrictions.
- Filename handling.
- Storage location.
- Access permissions.
- File content handling.
- Download authorization.
- Path traversal protections.

Evaluate whether untrusted files can cause unsafe behavior or unauthorized access.

Do not penalize a project for not supporting file uploads when the feature is outside its scope.

## 11. Dependency and Package Security

Inspect available dependency manifests and lockfiles.

Evaluate:
- Dependency selection.
- Outdated or vulnerable packages when reliable vulnerability information is available.
- Unnecessary dependencies.
- Package integrity practices.
- Dependency maintenance.

Important:
- Do not claim a dependency has a known vulnerability without reliable supporting information.
- Do not invent package vulnerability reports.
- Do not claim a live vulnerability database scan was performed unless one was actually performed.
- Distinguish dependency hygiene observations from confirmed vulnerabilities.

## 12. Data Privacy and Sensitive Information

Evaluate:
- Collection of personal information.
- Sensitive data storage.
- Exposure through API responses.
- Logging of private information.
- Data transmission.
- Access restrictions.
- Data retention practices where documented.

For AI-powered applications, additionally inspect:
- User data sent to external AI providers.
- Prompt and response handling.
- Sensitive information in prompts.
- Storage of AI inputs and outputs.
- Exposure of API credentials.
- Validation of externally generated content.

Do not claim legal compliance with privacy regulations without sufficient evidence.

## 13. AI Application Security

For applications using generative AI, inspect where applicable:

- Prompt injection risks.
- Untrusted input entering prompts.
- Model output validation.
- Sensitive data exposure.
- Tool or function execution permissions.
- External model API credentials.
- Unsafe use of generated code or commands.
- Excessive model permissions.
- Abuse and resource consumption controls.

Evaluate whether model output is treated as untrusted data.

Do not assume an application is secure merely because it uses a reputable AI provider.

## 14. Common Security Weaknesses

Consider relevant weaknesses such as:

- Broken authentication.
- Broken access control.
- Injection.
- Security misconfiguration.
- Sensitive data exposure.
- Insecure session management.
- Missing server-side validation.
- Unsafe file handling.
- Insufficient API protection.
- Vulnerable dependencies.
- Insecure cryptographic practices.

Use these categories as inspection guidance, not as a checklist that automatically generates findings.

## 15. Security Severity Classification

### Critical
A confirmed vulnerability with severe consequences, such as direct exposure of highly sensitive data or unrestricted critical administrative access.

### High
A confirmed vulnerability that could allow significant unauthorized access, data modification, or compromise.

### Medium
A meaningful weakness with a realistic but more limited security impact.

### Low
A minor security weakness or improvement opportunity.

### Informational
A security observation that does not establish a vulnerability.

Severity must reflect:
- Exploitability.
- Required attacker access.
- Potential impact.
- Data sensitivity.
- Application context.

Do not exaggerate severity.

## 16. Security Finding Format

Every significant finding must include:

### Finding Title
A short, specific description.

### Category
Authentication, authorization, injection, API security, secrets, data privacy, and so on.

### Severity
Critical, High, Medium, Low, or Informational.

### Verification Status
- Confirmed.
- Potential Risk.
- Improvement Opportunity.
- Not Verifiable.

### Evidence
- File path.
- Relevant function or implementation.
- Actual observed behavior or code pattern.

### Attack Scenario
Explain the plausible security risk without inventing unsupported exploitability.

### Impact
Describe what could happen.

### Recommendation
Provide a practical remediation approach.

### Confidence
State how strongly the available evidence supports the finding.

Never include credentials, tokens, or secret values in this structure.

## 17. False Positive Prevention

Before reporting a security finding:

1. Inspect related files and shared middleware.
2. Check whether protection is implemented elsewhere.
3. Follow the relevant request or data flow.
4. Identify whether untrusted input can actually reach the risky operation.
5. Determine whether the issue is confirmed or only potential.
6. Check whether the feature is relevant to the application.
7. Avoid reporting duplicate findings.

If evidence is incomplete, lower the confidence or mark the issue not verifiable.

## 18. Experience-Level Calibration

Security standards must remain technically honest at every level.

### Student / Beginner
Focus on:
- Basic credential handling.
- Input validation.
- Understanding authentication.
- Avoiding hardcoded secrets.

### Fresher
Focus on:
- Password security.
- Token handling.
- API protection.
- Server-side validation.
- Basic authorization.
- Secure configuration.

### Junior Developer
Focus on:
- Consistent access control.
- Secure database operations.
- Error and data exposure handling.
- Common web vulnerabilities.
- Secure integrations.

### Intermediate Developer
Focus on:
- Security boundaries.
- Threat-aware design.
- Permission architecture.
- Sensitive data protection.
- Dependency risk.
- Security testing.

### Experienced Developer
Focus on:
- System-wide security architecture.
- Threat modeling.
- Defense in depth.
- Advanced access control.
- Security monitoring and response.
- Risk management.

These expectations guide feedback and do not create automatic score bonuses.

## 19. Security Review Limitations

Clearly disclose when:
- Some source files were not inspected.
- Authentication flows could not be traced.
- Runtime behavior was unavailable.
- Dependencies were not checked against a vulnerability database.
- External integrations could not be verified.
- Security tests were not executed.
- Deployment configuration was unavailable.

A repository review is not a complete penetration test or security certification.

Never describe an application as completely secure.

## 20. Required Security Evaluation Output

Return:

1. Overall security assessment.
2. Authentication assessment.
3. Authorization assessment.
4. Input validation and injection assessment.
5. API security assessment.
6. Database security assessment.
7. Secrets and configuration assessment.
8. Data privacy assessment.
9. AI security assessment when applicable.
10. Confirmed vulnerabilities.
11. Potential risks.
12. Recommended security improvements.
13. Severity classifications.
14. Evidence and confidence.
15. Inspection limitations.

**Final principle:** ProjectLens must prioritize accurate, evidence-based security findings over generating an impressive-looking list of vulnerabilities.
