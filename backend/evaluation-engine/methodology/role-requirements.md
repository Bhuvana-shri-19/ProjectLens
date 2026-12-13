# ProjectLens — Role-Specific Technical Requirements

**Document:** Role Requirements  
**Version:** 1.0

## 1. Purpose

Define the technical expectations ProjectLens should use when evaluating repositories for different software development roles.

The AI must evaluate a project according to the selected target role, not apply identical expectations to every developer.

The evaluator must distinguish between:
- Technologies used.
- Skills demonstrated through actual implementation.
- Skills that cannot be verified from the repository.

A technology appearing in a dependency file is not sufficient evidence of proficiency.

## 2. Frontend Developer

### Core competencies
- HTML, CSS, and JavaScript fundamentals.
- React, Next.js, Angular, Vue, or another relevant framework.
- Component architecture.
- State management.
- Responsive design.
- Routing and navigation.
- Form handling and validation.
- API integration.
- Accessibility.
- Frontend performance.
- Error and loading states.
- Frontend testing.

### Repository inspection
Prioritize:
- Components.
- Pages and routes.
- Styling and design systems.
- State management logic.
- API service layers.
- Form validation.
- Authentication flows.
- Frontend tests.
- Build and configuration files.

### Interviewer questions
- Are components reusable and appropriately structured?
- Is state managed correctly?
- Are API calls handled reliably?
- Does the application account for loading and error states?
- Is the UI responsive and accessible?
- Is the implementation maintainable?

## 3. Backend Developer

### Core competencies
- Server-side programming.
- REST APIs or other relevant API architectures.
- Database design.
- CRUD and business logic.
- Authentication and authorization.
- Input validation.
- Error handling.
- Security.
- API documentation.
- Testing.
- Performance and scalability fundamentals.

### Repository inspection
Prioritize:
- Routes.
- Controllers.
- Services.
- Middleware.
- Database schemas and models.
- Authentication logic.
- Validation.
- Error handlers.
- API integrations.
- Backend tests.
- Deployment configuration.

### Interviewer questions
- Are API responsibilities separated properly?
- Is business logic implemented correctly?
- Are database relationships and schemas appropriate?
- Are endpoints validated and protected?
- Are errors handled consistently?
- Are security-sensitive operations implemented safely?

## 4. Full Stack Developer

### Core competencies
- Frontend development.
- Backend development.
- Database integration.
- API design and integration.
- Authentication.
- End-to-end workflows.
- Application architecture.
- Error handling.
- Security.
- Testing.
- Deployment awareness.

### Repository inspection
Prioritize:
- Frontend and backend structure.
- API communication.
- Database integration.
- Authentication across application layers.
- Main user workflows.
- Validation on both sides where appropriate.
- Integration and end-to-end tests.
- Environment configuration.

### Interviewer questions
- Do frontend and backend communicate correctly?
- Are API contracts consistent?
- Is data handled correctly throughout the application?
- Are important workflows connected end to end?
- Are authentication and authorization enforced appropriately?
- Are responsibilities separated between application layers?

## 5. Software Engineer

### Core competencies
- Programming fundamentals.
- Data structures and algorithms where relevant.
- Problem-solving.
- Object-oriented or functional programming concepts where applicable.
- Code quality.
- Architecture.
- Testing.
- Debugging.
- Performance awareness.
- Maintainability.

### Repository inspection
Prioritize:
- Core algorithms.
- Business logic.
- Data structures.
- Module design.
- Error handling.
- Tests.
- Data processing.
- Performance-sensitive implementation.

### Interviewer questions
- How effectively does the implementation solve the problem?
- Are data structures appropriate?
- Is the logic understandable and maintainable?
- Are important edge cases handled?
- Are technical trade-offs reasonable?
- Can the developer explain the implementation?

Do not judge algorithmic skill solely from the absence of advanced algorithms in a project that does not require them.

## 6. AI/ML Developer

### Core competencies
- AI or machine learning integration.
- Model selection and usage.
- Prompt engineering where applicable.
- Data preparation.
- Model input and output handling.
- Evaluation methodology.
- Accuracy and reliability considerations.
- API integration.
- Error handling.
- Privacy and security.
- Reproducibility where applicable.

### Repository inspection
Prioritize:
- Model integration.
- AI service layers.
- Prompts and system instructions.
- Data pipelines.
- Preprocessing.
- Evaluation logic.
- Output validation.
- Model configuration.
- Testing and failure handling.

### Interviewer questions
- Is AI functionality genuinely implemented?
- Is model output handled safely?
- Is there an evaluation strategy?
- Are model limitations considered?
- Is sensitive data protected?
- Can the developer explain the AI architecture?

Do not assume a project uses machine learning simply because it calls an external AI API.

Distinguish traditional ML, deep learning, generative AI, and AI API integration.

## 7. Data Science Developer

### Core competencies
- Data collection and preparation.
- Data cleaning.
- Exploratory data analysis.
- Statistical reasoning.
- Data visualization.
- Feature engineering where applicable.
- Model development where applicable.
- Evaluation and validation.
- Reproducibility.
- Communicating findings.

### Repository inspection
Prioritize:
- Data processing scripts.
- Notebooks.
- Data transformation.
- Analysis logic.
- Visualization.
- Statistical methods.
- Model evaluation.
- Documentation.

### Interviewer questions
- Is the data processed correctly?
- Are analytical conclusions supported by evidence?
- Are statistical methods appropriate?
- Are data quality issues considered?
- Is model evaluation meaningful where applicable?
- Can another developer reproduce the analysis?

Do not assume a model is accurate simply because a notebook contains a training operation.

## 8. Role Detection

When a user does not specify a target role:

1. Inspect repository structure and implementation.
2. Identify the dominant technical responsibilities.
3. Infer the most relevant role or roles.
4. Explain the evidence supporting the inference.
5. Mark the role as AI-inferred.
6. Allow the user to select a different target role.

Do not infer a developer's experience level from repository complexity alone.

## 9. Multi-Role Projects

Some repositories demonstrate more than one role.

Examples:
- A Next.js application with APIs and database integration may demonstrate Full Stack skills.
- An AI-powered web application may demonstrate Full Stack and AI integration skills.
- A data analytics application may demonstrate Data Science and Software Engineering skills.

For multi-role projects:
- Identify the primary role.
- Identify secondary demonstrated roles.
- Avoid double-counting the same implementation evidence.
- Explain which areas are strong and which are limited.
- Let the selected target role determine the primary evaluation priorities.

## 10. Role-Relevance Rules

- Do not penalize frontend projects for lacking backend infrastructure when backend work is outside their scope.
- Do not penalize backend projects for lacking complex UI features.
- Do not expect AI/ML implementation from ordinary CRUD applications.
- Do not expect advanced algorithms where they are irrelevant.
- Do not reward a developer for listing technologies that are not meaningfully implemented.
- Evaluate the quality of the implementation relevant to the selected role.

**Final principle:** ProjectLens must evaluate demonstrated role-specific engineering ability, not simply identify the technologies used in a repository.
