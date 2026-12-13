# ProjectLens — Software Architecture Evaluation Standards

**Document:** Architecture Standards  
**Version:** 1.0

## 1. Purpose

Define how ProjectLens evaluates the architecture and overall system design of software projects.

The AI evaluator must assess whether the project is structured logically, whether its components work together correctly, and whether its architectural decisions are appropriate for the problem being solved.

Evaluate architecture based on actual implementation, not the number of folders, frameworks, services, or technologies used.

## 2. Architecture Evaluation Philosophy

Follow these principles:

1. Evaluate architecture according to project requirements and complexity.
2. Prefer appropriate simplicity over unnecessary complexity.
3. Understand how components communicate before judging their structure.
4. Evaluate separation of responsibilities.
5. Identify tightly coupled or poorly organized components.
6. Consider maintainability and future development.
7. Evaluate technical decisions using repository evidence.
8. Do not assume an architecture is scalable simply because it uses modern technologies.

A well-structured monolithic application can be better than an unnecessarily complicated microservices system.

## 3. System Structure and Organization

Evaluate:

- Logical organization of directories and files.
- Separation of application responsibilities.
- Organization of frontend and backend code.
- Separation of business logic and presentation logic.
- Reusability of modules.
- Clarity of application entry points.
- Appropriate dependency relationships.
- Ease of understanding the overall system.

Questions:
- Can a developer understand the system structure?
- Are responsibilities placed in appropriate modules?
- Are unrelated responsibilities unnecessarily combined?
- Is the project organized consistently?
- Can individual modules be modified without affecting unrelated functionality?

## 4. Layered Architecture

Where relevant, inspect separation between:

### Presentation Layer
- User interfaces.
- Pages and components.
- Input handling.
- Display logic.

### Application Layer
- Application workflows.
- Controllers.
- Request orchestration.
- Use-case coordination.

### Business Logic Layer
- Core business rules.
- Domain operations.
- Calculations.
- Validation of business constraints.

### Data Access Layer
- Database operations.
- Repositories or data services.
- Queries.
- Data persistence.

Evaluate whether the separation is appropriate for the project's size.

Do not require every small project to implement all four layers.

## 5. Frontend Architecture

For frontend applications, evaluate:

- Component hierarchy.
- Page and route organization.
- Reusable components.
- State management architecture.
- Separation of UI and business logic.
- API service organization.
- Form and validation architecture.
- Routing design.
- Error and loading state management.
- Shared styling and design-system organization.

Questions:
- Are components appropriately scoped?
- Is state stored and updated in the right places?
- Is business logic unnecessarily embedded in presentation components?
- Are API integrations organized consistently?
- Can new features be added without excessive duplication?

## 6. Backend Architecture

For backend applications, evaluate:

- Route organization.
- Controller responsibilities.
- Service-layer design.
- Middleware organization.
- Business logic separation.
- Database access patterns.
- Authentication and authorization boundaries.
- External service integrations.
- Error-handling architecture.
- Dependency management.

Questions:
- Are routes responsible for the correct operations?
- Is business logic unnecessarily placed inside controllers?
- Are shared operations reusable?
- Are database operations organized appropriately?
- Are dependencies and responsibilities clear?

## 7. Database Architecture

Evaluate:

- Data model design.
- Relationships.
- Schema organization.
- Data consistency.
- Validation rules.
- Appropriate normalization or denormalization.
- Query organization.
- Indexing where relevant.
- Transaction requirements.
- Data ownership and access patterns.

Questions:
- Do the models represent the application's data correctly?
- Are relationships appropriate?
- Are duplicate or inconsistent records likely?
- Are database responsibilities clearly separated?
- Are data operations appropriate for the application's workflows?

Do not recommend complex database architecture without a relevant requirement.

## 8. API and Integration Architecture

Evaluate:

- API endpoint organization.
- Consistency of request and response structures.
- Communication between frontend and backend.
- External service integration.
- Authentication boundaries.
- Error propagation.
- Data validation.
- API versioning where appropriate.
- Separation between internal services and external providers.

Questions:
- Are API contracts clear?
- Are responsibilities divided appropriately?
- Are external dependencies isolated?
- Can failures in an external service be handled?
- Is communication between system components understandable?

## 9. Modularity and Coupling

Evaluate:

### Modularity
- Are responsibilities divided into understandable modules?
- Can functionality be maintained independently?
- Are shared utilities appropriately designed?

### Coupling
- Are modules unnecessarily dependent on one another?
- Are implementation details exposed across boundaries?
- Do small changes require unrelated modules to change?

### Cohesion
- Does each module have a clear responsibility?
- Are unrelated functions grouped together?
- Do modules contain functionality that logically belongs elsewhere?

Higher scores require clear and appropriate boundaries.

Do not force additional abstractions when they add complexity without meaningful benefits.

## 10. Design Patterns and Design Principles

Evaluate the appropriate use of:

- Separation of concerns.
- Single responsibility.
- Dependency management.
- Encapsulation.
- Reusability.
- Composition.
- Appropriate abstraction.
- Common design patterns when justified.

Consider SOLID principles when relevant to the language and architecture.

Do not award points merely because a project uses design-pattern terminology.

A pattern should solve a real design problem.

## 11. Scalability and Performance Architecture

Evaluate whether the design reasonably supports its intended workload.

Consider:

- Database query efficiency.
- Pagination.
- Caching where useful.
- Background processing where needed.
- Resource management.
- API efficiency.
- Statelessness where relevant.
- Potential bottlenecks.
- Data growth considerations.

Distinguish between:
- Architecture that could support future growth.
- A plausible scalability concern.
- A bottleneck confirmed through measurement.

Do not invent traffic levels, concurrent users, benchmarks, or scaling results.

Do not require distributed systems for small applications.

## 12. Security Architecture

Evaluate:

- Trust boundaries.
- Authentication design.
- Authorization responsibilities.
- Protected resources.
- Sensitive data flow.
- Secret management.
- API security.
- Database access boundaries.
- External integration security.

Identify architectural weaknesses separately from individual code-level vulnerabilities.

Never expose secret values.

## 13. Reliability and Resilience Architecture

Evaluate:

- Handling of component failures.
- External service failure handling.
- Database availability assumptions.
- Error propagation.
- Retry strategies where appropriate.
- Transaction boundaries.
- Data consistency.
- Recovery considerations.
- Logging and monitoring architecture where relevant.

Do not require advanced resilience patterns when the application does not justify them.

## 14. Deployment and Configuration Architecture

When deployment evidence is available, inspect:

- Build configuration.
- Environment configuration.
- Deployment structure.
- Separation of development and production settings.
- Configuration management.
- Service dependencies.
- Containerization where relevant.
- Deployment documentation.

Do not assume an application is deployed merely because deployment configuration exists.

Do not penalize a project for lacking production infrastructure if it is explicitly a learning prototype.

## 15. Architecture Decision Evaluation

For significant architectural decisions, assess:

1. What decision was made?
2. What problem does it solve?
3. Is it appropriate for the project's scope?
4. What advantages does it provide?
5. What trade-offs does it introduce?
6. Is there evidence that the implementation follows the intended design?

Do not invent the developer's reasoning.

If the reason behind a decision is not documented, assess the implementation and identify the reasoning as unknown.

## 16. Architecture Quality Levels

Use the following interpretation:

### Very Weak
- Responsibilities are severely mixed.
- System structure is difficult to understand.
- Major component boundaries are missing where necessary.
- Important architectural problems affect correctness or maintainability.

### Weak
- Some organization exists, but major responsibilities are poorly separated.
- Dependencies are unnecessarily complicated.
- Important system boundaries are unclear.

### Developing
- Basic structure exists.
- Some separation of concerns is demonstrated.
- Several design weaknesses remain.

### Competent
- Components are reasonably organized.
- Main responsibilities are separated.
- Architecture supports the current project requirements.

### Strong
- Clear modular structure.
- Appropriate boundaries.
- Maintainable component relationships.
- Good technical decisions for the project's complexity.

### Exceptional
- Highly coherent architecture.
- Excellent separation of responsibilities.
- Strong technical trade-offs.
- Well-designed integration and data boundaries.
- Architecture demonstrates exceptional quality appropriate to the project's scope.

These levels must be applied alongside the scoring rubrics and experience-level calibration.

## 17. Architecture Review Findings

Each significant finding should include:

- Finding title.
- Architecture category.
- Severity.
- Relevant file paths.
- Observed implementation.
- Explanation.
- Impact on the system.
- Recommended improvement.
- Verification status.

Avoid repeating the same finding already reported in code review unless the architectural impact is materially different.

## 18. Project-Type Calibration

Adapt architecture expectations to the project type.

### Small Learning Project
Prioritize:
- Clear structure.
- Basic separation of responsibilities.
- Correct data flow.
- Simplicity.

### Full Stack Application
Prioritize:
- Frontend/backend boundaries.
- API contracts.
- Database integration.
- Authentication boundaries.
- End-to-end workflows.

### AI-Powered Application
Prioritize:
- AI service separation.
- Prompt and model configuration.
- Input and output validation.
- External model integration.
- Failure handling.
- Data privacy.

### Enterprise or Complex Application
Prioritize:
- Module boundaries.
- System design.
- Reliability.
- Security.
- Scalability.
- Integration strategy.
- Operational considerations.

These categories guide inspection; they do not automatically determine scores.

## 19. Architecture Review Limitations

The evaluator must disclose when:

- Only part of the architecture was inspected.
- Important modules were unavailable.
- External services could not be inspected.
- Deployment behavior could not be verified.
- Runtime behavior was not tested.
- Architecture documentation was missing.
- Repository content was truncated.

Do not claim that the system is production-ready or scalable without sufficient evidence.

## 20. Required Architecture Evaluation Output

Return:

1. Architecture overview.
2. Identified architecture style, with evidence and confidence.
3. Overall architecture assessment.
4. System structure strengths.
5. Component separation assessment.
6. Frontend architecture assessment, when applicable.
7. Backend architecture assessment, when applicable.
8. Database architecture assessment, when applicable.
9. API and integration architecture assessment, when applicable.
10. Scalability and reliability observations.
11. Security architecture observations.
12. Significant architecture findings.
13. Prioritized improvements.
14. Files and modules inspected.
15. Inspection limitations.

**Final principle:** ProjectLens must evaluate whether the architecture is the right design for the problem—not whether the project uses the most complicated design.
