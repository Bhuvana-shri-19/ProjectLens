/**
 * ProjectLens Evaluation Engine — Rubric & Methodology Configuration
 * Single source of truth for dimensions, weights, scoring scale, roles,
 * experience-level calibration, defaults, and schema/rubric versions.
 */

const VERSIONS = Object.freeze({
  schemaVersion: 'projectlens-evaluation-v1',
  methodologyVersion: 'projectlens-methodology-v1',
  rubricVersion: 'projectlens-rubrics-v1',
});

const ROUNDING_POLICY = Object.freeze({
  overallScoreMode: 'integer',
  coverageDecimalPlaces: 1,
});

const SCORE_SCALE = Object.freeze([
  Object.freeze({
    min: 0,
    max: 19,
    label: 'Very Weak',
    interpretation:
      'Relevant implementation is absent or severely deficient, based on inspected evidence.',
  }),
  Object.freeze({
    min: 20,
    max: 39,
    label: 'Weak',
    interpretation:
      'Major gaps exist; implementation demonstrates limited understanding.',
  }),
  Object.freeze({
    min: 40,
    max: 59,
    label: 'Developing',
    interpretation:
      'Basic implementation exists, but important weaknesses remain.',
  }),
  Object.freeze({
    min: 60,
    max: 74,
    label: 'Competent',
    interpretation:
      'Functional and reasonably implemented, with identifiable improvements needed.',
  }),
  Object.freeze({
    min: 75,
    max: 89,
    label: 'Strong',
    interpretation:
      'Good engineering practices, meaningful implementation, and relatively few weaknesses.',
  }),
  Object.freeze({
    min: 90,
    max: 100,
    label: 'Exceptional',
    interpretation:
      'Excellent implementation quality, strong technical decisions, and convincing evidence of mastery.',
  }),
]);

const DIMENSION_STATUSES = Object.freeze([
  'evaluated',
  'not_verifiable',
  'not_applicable',
]);

const ROLE_SELECTION_SOURCES = Object.freeze(['user_selected', 'ai_inferred']);

const EXPERIENCE_SELECTION_SOURCES = Object.freeze([
  'user_selected',
  'default_assessment',
]);

const CONFIDENCE_LEVELS = Object.freeze(['high', 'medium', 'low']);

const EVIDENCE_TYPES = Object.freeze(['direct', 'inferred', 'documentation']);

const INSPECTION_STATUSES = Object.freeze(['completed', 'partial', 'failed']);

const TECHNICAL_MATURITY_LEVELS = Object.freeze([
  'Very Weak',
  'Weak',
  'Developing',
  'Competent',
  'Strong',
  'Exceptional',
]);

const ROLE_READINESS_LEVELS = Object.freeze([
  'Not Yet Demonstrated',
  'Developing',
  'Promising',
  'Demonstrated',
]);

const FINDING_CATEGORIES = Object.freeze([
  'code_quality',
  'architecture',
  'security',
  'performance',
  'reliability',
  'testing',
  'functionality',
  'documentation',
  'other',
]);

const FINDING_SEVERITIES = Object.freeze([
  'critical',
  'high',
  'medium',
  'low',
  'informational',
]);

const FINDING_TYPES = Object.freeze([
  'confirmed_issue',
  'potential_risk',
  'improvement_opportunity',
]);

const FINDING_VERIFICATION_STATUSES = Object.freeze([
  'verified_in_source',
  'partially_verified',
  'not_fully_verified',
]);

const IMPROVEMENT_PRIORITIES = Object.freeze([
  'critical',
  'important',
  'enhancement',
]);

const EFFORT_LEVELS = Object.freeze(['small', 'medium', 'large', 'unknown']);

const DIFFICULTY_LEVELS = Object.freeze(['beginner', 'medium', 'advanced']);

const RESUME_STATUSES = Object.freeze([
  'not_ready',
  'developing',
  'good',
  'strong',
]);

const EVIDENCE_QUALITY_LEVELS = Object.freeze(['strong', 'moderate', 'limited']);

const DIMENSIONS = Object.freeze([
  Object.freeze({
    id: 'technical_depth',
    name: 'Technical Depth and Problem-Solving',
    weight: 12,
    description:
      'Evaluates complexity of the actual problem being solved, meaningful algorithms and problem-solving logic, edge-case handling, appropriate technical decisions, and ability to solve problems beyond basic CRUD operations when relevant without rewarding unnecessary complexity.',
    criteria: Object.freeze([
      'Complexity of the actual problem being solved.',
      'Meaningful algorithms and problem-solving logic.',
      'Handling of edge cases.',
      'Appropriate technical decisions.',
      'Ability to solve problems beyond basic CRUD operations when relevant.',
    ]),
  }),
  Object.freeze({
    id: 'code_quality',
    name: 'Code Quality and Maintainability',
    weight: 12,
    description:
      'Evaluates readability and consistency, naming conventions, code organization, separation of responsibilities, reusability, duplication and unnecessary complexity, and maintainability and ease of modification.',
    criteria: Object.freeze([
      'Readability and consistency.',
      'Naming conventions.',
      'Code organization.',
      'Separation of responsibilities.',
      'Reusability.',
      'Duplication and unnecessary complexity.',
      'Maintainability and ease of modification.',
    ]),
  }),
  Object.freeze({
    id: 'architecture',
    name: 'Architecture and System Design',
    weight: 12,
    description:
      'Evaluates project structure, separation between application layers, component and module responsibilities, database and API design, communication between system components, appropriate architectural choices, and scalability considerations when relevant.',
    criteria: Object.freeze([
      'Project structure.',
      'Separation between application layers.',
      'Component and module responsibilities.',
      'Database and API design.',
      'Communication between system components.',
      'Appropriate architectural choices.',
      'Scalability considerations when relevant.',
    ]),
  }),
  Object.freeze({
    id: 'technology_proficiency',
    name: 'Technology and Framework Proficiency',
    weight: 10,
    description:
      'Evaluates correct use of selected technologies, understanding demonstrated through implementation, framework conventions and best practices, effective use of libraries and dependencies, integration between technologies, and avoidance of unnecessary dependencies.',
    criteria: Object.freeze([
      'Correct use of selected technologies.',
      'Understanding demonstrated through implementation.',
      'Framework conventions and best practices.',
      'Effective use of libraries and dependencies.',
      'Integration between technologies.',
      'Avoidance of unnecessary dependencies.',
    ]),
  }),
  Object.freeze({
    id: 'functionality',
    name: 'Functionality and Completeness',
    weight: 10,
    description:
      'Evaluates whether core features are implemented, important workflows are connected, frontend and backend communicate correctly when applicable, database operations support intended functionality, implementation matches documented objectives, and whether incomplete or placeholder functionality exists.',
    criteria: Object.freeze([
      'Whether core features are implemented.',
      'Whether important workflows are connected.',
      'Whether frontend and backend communicate correctly when applicable.',
      'Whether database operations support intended functionality.',
      'Whether the implementation matches documented project objectives.',
      'Whether incomplete or placeholder functionality exists.',
    ]),
  }),
  Object.freeze({
    id: 'testing',
    name: 'Testing and Quality Assurance',
    weight: 10,
    description:
      'Evaluates presence and quality of automated tests, unit and integration testing where relevant, important user-flow coverage, edge-case testing, test organization and maintainability, and evidence of validation without claiming execution results unless executed.',
    criteria: Object.freeze([
      'Presence and quality of automated tests.',
      'Unit and integration testing where relevant.',
      'Important user-flow coverage.',
      'Edge-case testing.',
      'Test organization and maintainability.',
      'Evidence of validation.',
    ]),
  }),
  Object.freeze({
    id: 'security',
    name: 'Security Practices',
    weight: 10,
    description:
      'Evaluates authentication and authorization when applicable, input validation, sensitive data handling, secret management, API protection, database security, dependency and configuration risks, and common vulnerabilities relevant to the application without exposing secret values.',
    criteria: Object.freeze([
      'Authentication and authorization when applicable.',
      'Input validation.',
      'Sensitive data handling.',
      'Secret management.',
      'API protection.',
      'Database security.',
      'Dependency and configuration risks.',
      'Common vulnerabilities relevant to the application.',
    ]),
  }),
  Object.freeze({
    id: 'reliability',
    name: 'Reliability and Error Handling',
    weight: 8,
    description:
      'Evaluates error handling, invalid input handling, failure scenarios, API response handling, database failure handling, logging and diagnostics, and graceful handling of unexpected conditions.',
    criteria: Object.freeze([
      'Error handling.',
      'Invalid input handling.',
      'Failure scenarios.',
      'API response handling.',
      'Database failure handling.',
      'Logging and diagnostics.',
      'Graceful handling of unexpected conditions.',
    ]),
  }),
  Object.freeze({
    id: 'practical_impact',
    name: 'Practical Applicability and Impact',
    weight: 8,
    description:
      'Evaluates relevance of the problem being addressed, practical usefulness, whether the implementation supports its intended users, completeness of the main use case, and evidence of real-world applicability without inventing metrics.',
    criteria: Object.freeze([
      'Relevance of the problem being addressed.',
      'Practical usefulness.',
      'Whether the implementation supports its intended users.',
      'Completeness of the main use case.',
      'Evidence of real-world applicability.',
    ]),
  }),
  Object.freeze({
    id: 'documentation',
    name: 'Documentation and Interview Readiness',
    weight: 8,
    description:
      'Evaluates README clarity, setup instructions, technology and architecture explanations, API documentation when applicable, environment configuration guidance without exposing secrets, explanation of key technical decisions, and evidence a developer could explain the implementation during an interview.',
    criteria: Object.freeze([
      'README clarity.',
      'Setup instructions.',
      'Technology and architecture explanations.',
      'API documentation when applicable.',
      'Environment configuration guidance without exposing secrets.',
      'Explanation of key technical decisions.',
      'Evidence that a developer could explain the implementation during an interview.',
    ]),
  }),
]);

const TARGET_ROLES = Object.freeze([
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'Software Engineer',
  'AI/ML Developer',
  'Data Science Developer',
]);

const ROLE_PROFILES = Object.freeze({
  'Frontend Developer': Object.freeze({
    name: 'Frontend Developer',
    coreCompetencies: Object.freeze([
      'HTML, CSS, and JavaScript fundamentals.',
      'React, Next.js, Angular, Vue, or another relevant framework.',
      'Component architecture.',
      'State management.',
      'Responsive design.',
      'Routing and navigation.',
      'Form handling and validation.',
      'API integration.',
      'Accessibility.',
      'Frontend performance.',
      'Error and loading states.',
      'Frontend testing.',
    ]),
    inspectionPriorities: Object.freeze([
      'Components.',
      'Pages and routes.',
      'Styling and design systems.',
      'State management logic.',
      'API service layers.',
      'Form validation.',
      'Authentication flows.',
      'Frontend tests.',
      'Build and configuration files.',
    ]),
    interviewerQuestions: Object.freeze([
      'Are components reusable and appropriately structured?',
      'Is state managed correctly?',
      'Are API calls handled reliably?',
      'Does the application account for loading and error states?',
      'Is the UI responsive and accessible?',
      'Is the implementation maintainable?',
    ]),
  }),
  'Backend Developer': Object.freeze({
    name: 'Backend Developer',
    coreCompetencies: Object.freeze([
      'Server-side programming.',
      'REST APIs or other relevant API architectures.',
      'Database design.',
      'CRUD and business logic.',
      'Authentication and authorization.',
      'Input validation.',
      'Error handling.',
      'Security.',
      'API documentation.',
      'Testing.',
      'Performance and scalability fundamentals.',
    ]),
    inspectionPriorities: Object.freeze([
      'Routes.',
      'Controllers.',
      'Services.',
      'Middleware.',
      'Database schemas and models.',
      'Authentication logic.',
      'Validation.',
      'Error handlers.',
      'API integrations.',
      'Backend tests.',
      'Deployment configuration.',
    ]),
    interviewerQuestions: Object.freeze([
      'Are API responsibilities separated properly?',
      'Is business logic implemented correctly?',
      'Are database relationships and schemas appropriate?',
      'Are endpoints validated and protected?',
      'Are errors handled consistently?',
      'Are security-sensitive operations implemented safely?',
    ]),
  }),
  'Full Stack Developer': Object.freeze({
    name: 'Full Stack Developer',
    coreCompetencies: Object.freeze([
      'Frontend development.',
      'Backend development.',
      'Database integration.',
      'API design and integration.',
      'Authentication.',
      'End-to-end workflows.',
      'Application architecture.',
      'Error handling.',
      'Security.',
      'Testing.',
      'Deployment awareness.',
    ]),
    inspectionPriorities: Object.freeze([
      'Frontend and backend structure.',
      'API communication.',
      'Database integration.',
      'Authentication across application layers.',
      'Main user workflows.',
      'Validation on both sides where appropriate.',
      'Integration and end-to-end tests.',
      'Environment configuration.',
    ]),
    interviewerQuestions: Object.freeze([
      'Do frontend and backend communicate correctly?',
      'Are API contracts consistent?',
      'Is data handled correctly throughout the application?',
      'Are important workflows connected end to end?',
      'Are authentication and authorization enforced appropriately?',
      'Are responsibilities separated between application layers?',
    ]),
  }),
  'Software Engineer': Object.freeze({
    name: 'Software Engineer',
    coreCompetencies: Object.freeze([
      'Programming fundamentals.',
      'Data structures and algorithms where relevant.',
      'Problem-solving.',
      'Object-oriented or functional programming concepts where applicable.',
      'Code quality.',
      'Architecture.',
      'Testing.',
      'Debugging.',
      'Performance awareness.',
      'Maintainability.',
    ]),
    inspectionPriorities: Object.freeze([
      'Core algorithms.',
      'Business logic.',
      'Data structures.',
      'Module design.',
      'Error handling.',
      'Tests.',
      'Data processing.',
      'Performance-sensitive implementation.',
    ]),
    interviewerQuestions: Object.freeze([
      'How effectively does the implementation solve the problem?',
      'Are data structures appropriate?',
      'Is the logic understandable and maintainable?',
      'Are important edge cases handled?',
      'Are technical trade-offs reasonable?',
      'Can the developer explain the implementation?',
    ]),
  }),
  'AI/ML Developer': Object.freeze({
    name: 'AI/ML Developer',
    coreCompetencies: Object.freeze([
      'AI or machine learning integration.',
      'Model selection and usage.',
      'Prompt engineering where applicable.',
      'Data preparation.',
      'Model input and output handling.',
      'Evaluation methodology.',
      'Accuracy and reliability considerations.',
      'API integration.',
      'Error handling.',
      'Privacy and security.',
      'Reproducibility where applicable.',
    ]),
    inspectionPriorities: Object.freeze([
      'Model integration.',
      'AI service layers.',
      'Prompts and system instructions.',
      'Data pipelines.',
      'Preprocessing.',
      'Evaluation logic.',
      'Output validation.',
      'Model configuration.',
      'Testing and failure handling.',
    ]),
    interviewerQuestions: Object.freeze([
      'Is AI functionality genuinely implemented?',
      'Is model output handled safely?',
      'Is there an evaluation strategy?',
      'Are model limitations considered?',
      'Is sensitive data protected?',
      'Can the developer explain the AI architecture?',
    ]),
  }),
  'Data Science Developer': Object.freeze({
    name: 'Data Science Developer',
    coreCompetencies: Object.freeze([
      'Data collection and preparation.',
      'Data cleaning.',
      'Exploratory data analysis.',
      'Statistical reasoning.',
      'Data visualization.',
      'Feature engineering where applicable.',
      'Model development where applicable.',
      'Evaluation and validation.',
      'Reproducibility.',
      'Communicating findings.',
    ]),
    inspectionPriorities: Object.freeze([
      'Data processing scripts.',
      'Notebooks.',
      'Data transformation.',
      'Analysis logic.',
      'Visualization.',
      'Statistical methods.',
      'Model evaluation.',
      'Documentation.',
    ]),
    interviewerQuestions: Object.freeze([
      'Is the data processed correctly?',
      'Are analytical conclusions supported by evidence?',
      'Are statistical methods appropriate?',
      'Are data quality issues considered?',
      'Is model evaluation meaningful where applicable?',
      'Can another developer reproduce the analysis?',
    ]),
  }),
});

const EXPERIENCE_LEVELS = Object.freeze([
  'Student / Beginner',
  'Fresher',
  'Junior Developer',
  'Intermediate Developer',
  'Experienced Developer',
]);

const EXPERIENCE_LEVEL_PROFILES = Object.freeze({
  'Student / Beginner': Object.freeze({
    name: 'Student / Beginner',
    expectedAbilities: Object.freeze([
      'Understand programming fundamentals.',
      'Write basic functions and logic.',
      'Use variables, conditions, loops, and data structures.',
      'Build simple applications.',
      'Understand basic project structure.',
      'Use Git and GitHub.',
      'Understand basic database operations where relevant.',
      'Integrate simple APIs where relevant.',
    ]),
    evaluationFocus: Object.freeze([
      'Fundamental understanding demonstrated through code.',
      'Correctness of basic logic.',
      'Ability to complete a working use case.',
      'Basic code organization.',
      'Appropriate technology usage.',
      'Learning and problem-solving demonstrated through implementation.',
    ]),
    doNotRequire: Object.freeze([
      'Enterprise architecture.',
      'Advanced scalability.',
      'Complex distributed systems.',
      'Production-grade DevOps.',
      'Advanced security architecture.',
    ]),
    interviewerAssessment:
      'Can the developer explain the project, demonstrate programming fundamentals, and describe how the implementation works?',
  }),
  Fresher: Object.freeze({
    name: 'Fresher',
    expectedAbilities: Object.freeze([
      'Apply programming fundamentals to practical problems.',
      'Build functional applications.',
      'Understand frontend or backend frameworks relevant to the role.',
      'Work with APIs and databases.',
      'Understand authentication fundamentals where relevant.',
      'Organize code appropriately.',
      'Handle common errors.',
      'Write basic tests.',
      'Use Git and development tools.',
    ]),
    evaluationFocus: Object.freeze([
      'Practical implementation ability.',
      'Framework understanding.',
      'Database and API fundamentals.',
      'Problem-solving.',
      'Code readability.',
      'Basic architecture.',
      'Testing awareness.',
      'Ability to explain technical decisions.',
    ]),
    doNotRequire: Object.freeze([]),
    interviewerAssessment:
      'Can the developer independently understand, implement, debug, and explain a reasonably scoped application?',
  }),
  'Junior Developer': Object.freeze({
    name: 'Junior Developer',
    expectedAbilities: Object.freeze([
      'Independently implement assigned features.',
      'Understand application architecture.',
      'Write maintainable code.',
      'Design and consume APIs.',
      'Work with databases.',
      'Handle validation and errors.',
      'Write meaningful tests.',
      'Follow security fundamentals.',
      'Debug application issues.',
    ]),
    evaluationFocus: Object.freeze([
      'Maintainability.',
      'Feature completeness.',
      'Testing quality.',
      'Appropriate architecture.',
      'Reliable integrations.',
      'Secure implementation.',
      'Practical debugging ability.',
    ]),
    doNotRequire: Object.freeze([]),
    interviewerAssessment:
      'Can the developer take ownership of individual features and implement them using established engineering practices?',
  }),
  'Intermediate Developer': Object.freeze({
    name: 'Intermediate Developer',
    expectedAbilities: Object.freeze([
      'Design and implement complete application modules.',
      'Make appropriate technical decisions.',
      'Understand architectural trade-offs.',
      'Improve application reliability.',
      'Design maintainable APIs and data models.',
      'Apply security practices.',
      'Develop meaningful testing strategies.',
      'Identify performance bottlenecks.',
      'Improve existing codebases.',
    ]),
    evaluationFocus: Object.freeze([
      'Design decisions.',
      'Architecture quality.',
      'Reliability and security.',
      'Testing strategy.',
      'Maintainability.',
      'Performance considerations.',
      'Technical independence.',
    ]),
    doNotRequire: Object.freeze([]),
    interviewerAssessment:
      'Can the developer independently design, implement, improve, and maintain significant parts of a software system?',
  }),
  'Experienced Developer': Object.freeze({
    name: 'Experienced Developer',
    expectedAbilities: Object.freeze([
      'Design complex software systems.',
      'Evaluate architectural trade-offs.',
      'Address scalability and reliability.',
      'Build secure systems.',
      'Establish testing and quality strategies.',
      'Identify technical risks.',
      'Improve system performance.',
      'Manage technical complexity.',
      'Make decisions that support long-term maintainability.',
    ]),
    evaluationFocus: Object.freeze([
      'Advanced system design.',
      'Architectural reasoning.',
      'Reliability and operational maturity.',
      'Security strategy.',
      'Scalability.',
      'Performance.',
      'Technical decision-making.',
      'Long-term engineering quality.',
    ]),
    doNotRequire: Object.freeze([]),
    interviewerAssessment:
      'Does the repository demonstrate strong engineering judgment, system-level thinking, and the ability to manage significant technical complexity?',
  }),
});

const DEFAULT_EXPERIENCE_POLICY = Object.freeze({
  defaultExperienceLevel: 'Fresher',
  defaultExperienceSelectionSource: 'default_assessment',
  isProvisionalByDefault: true,
  allowAutomaticScoreBonus: false,
  inferEmploymentHistory: false,
  provisionalLimitationNote:
    'Experience level was not explicitly selected; provisional assessment uses the Fresher baseline without inferring employment history or years of experience.',
});

function getDimensionById(dimensionId) {
  if (typeof dimensionId !== 'string') return null;
  return DIMENSIONS.find((dimension) => dimension.id === dimensionId) || null;
}

function getDimensionsMap() {
  return DIMENSIONS.reduce((acc, dimension) => {
    acc[dimension.id] = dimension;
    return acc;
  }, {});
}

function getTotalDimensionWeight(dimensions = DIMENSIONS) {
  if (!Array.isArray(dimensions)) return 0;
  return dimensions.reduce((sum, dimension) => sum + (Number(dimension?.weight) || 0), 0);
}

function getScoreLabel(score) {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
    return null;
  }
  const rounded = Math.round(score);
  const band = SCORE_SCALE.find(
    (entry) => rounded >= entry.min && rounded <= entry.max
  );
  return band ? band.label : null;
}

function isValidScoreLabelForScore(score, label) {
  const expectedLabel = getScoreLabel(score);
  return expectedLabel !== null && expectedLabel === label;
}

function isValidTargetRole(role) {
  return typeof role === 'string' && TARGET_ROLES.includes(role);
}

function getRoleProfile(role) {
  return isValidTargetRole(role) ? ROLE_PROFILES[role] : null;
}

function isValidExperienceLevel(level) {
  return typeof level === 'string' && EXPERIENCE_LEVELS.includes(level);
}

function getExperienceProfile(level) {
  return isValidExperienceLevel(level) ? EXPERIENCE_LEVEL_PROFILES[level] : null;
}

function resolveExperienceContext(requestedLevel) {
  if (requestedLevel === undefined || requestedLevel === null || String(requestedLevel).trim() === '') {
    return {
      experienceLevel: DEFAULT_EXPERIENCE_POLICY.defaultExperienceLevel,
      experienceSelectionSource: DEFAULT_EXPERIENCE_POLICY.defaultExperienceSelectionSource,
      isProvisional: true,
      calibrationNote: DEFAULT_EXPERIENCE_POLICY.provisionalLimitationNote,
    };
  }

  const trimmed = String(requestedLevel).trim();
  if (!isValidExperienceLevel(trimmed)) {
    throw new Error(
      `Unsupported experience level "${trimmed}". Allowed values: ${EXPERIENCE_LEVELS.join(', ')}.`
    );
  }

  return {
    experienceLevel: trimmed,
    experienceSelectionSource: 'user_selected',
    isProvisional: false,
    calibrationNote: null,
  };
}

function validateRubricConfig(config = {}) {
  const dimensions = config.dimensions || DIMENSIONS;
  const scale = config.scoreScale || SCORE_SCALE;
  const roles = config.targetRoles || TARGET_ROLES;
  const roleProfiles = config.roleProfiles || ROLE_PROFILES;
  const levels = config.experienceLevels || EXPERIENCE_LEVELS;
  const levelProfiles = config.experienceLevelProfiles || EXPERIENCE_LEVEL_PROFILES;
  const defaultPolicy = config.defaultExperiencePolicy || DEFAULT_EXPERIENCE_POLICY;

  const errors = [];

  // 1. Validate dimensions
  if (!Array.isArray(dimensions) || dimensions.length !== 10) {
    errors.push(`Expected exactly 10 dimensions, received ${Array.isArray(dimensions) ? dimensions.length : 0}.`);
  } else {
    const seenIds = new Set();
    let totalWeight = 0;

    for (const dim of dimensions) {
      if (!dim || typeof dim.id !== 'string' || !dim.id.trim()) {
        errors.push('Every dimension must have a non-empty string id.');
        continue;
      }
      if (seenIds.has(dim.id)) {
        errors.push(`Duplicate dimension id: ${dim.id}.`);
      }
      seenIds.add(dim.id);

      if (typeof dim.name !== 'string' || !dim.name.trim()) {
        errors.push(`Dimension ${dim.id} must have a non-empty name.`);
      }
      if (typeof dim.weight !== 'number' || !Number.isFinite(dim.weight) || dim.weight <= 0) {
        errors.push(`Dimension ${dim.id} must have a positive numeric weight.`);
      } else {
        totalWeight += dim.weight;
      }
    }

    if (totalWeight !== 100) {
      errors.push(`Total dimension weight must equal 100, received ${totalWeight}.`);
    }
  }

  // 2. Validate score scale has no gaps or overlaps from 0 to 100
  if (!Array.isArray(scale) || scale.length === 0) {
    errors.push('Score scale must be a non-empty array.');
  } else {
    const sorted = [...scale].sort((a, b) => a.min - b.min);
    let expectedMin = 0;

    for (const band of sorted) {
      if (
        typeof band.min !== 'number' ||
        typeof band.max !== 'number' ||
        !Number.isInteger(band.min) ||
        !Number.isInteger(band.max) ||
        band.min > band.max
      ) {
        errors.push(`Invalid score range: ${JSON.stringify(band)}.`);
        break;
      }
      if (band.min < expectedMin) {
        errors.push(`Score range overlap detected at ${band.min} (expected >= ${expectedMin}).`);
      } else if (band.min > expectedMin) {
        errors.push(`Score range gap detected between ${expectedMin} and ${band.min - 1}.`);
      }
      if (typeof band.label !== 'string' || !band.label.trim()) {
        errors.push(`Score range ${band.min}-${band.max} must have a label.`);
      }
      expectedMin = band.max + 1;
    }

    if (expectedMin !== 101) {
      errors.push(`Score scale must cover 0 through 100 continuously (ended at ${expectedMin - 1}).`);
    }
  }

  // 3. Validate 6 target roles and profiles
  if (!Array.isArray(roles) || roles.length !== 6 || new Set(roles).size !== 6) {
    errors.push('Exactly 6 unique target roles are required.');
  } else {
    for (const role of roles) {
      if (!roleProfiles || !roleProfiles[role]) {
        errors.push(`Missing role profile for "${role}".`);
      }
    }
  }

  // 4. Validate 5 experience levels and profiles
  if (!Array.isArray(levels) || levels.length !== 5 || new Set(levels).size !== 5) {
    errors.push('Exactly 5 unique experience levels are required.');
  } else {
    for (const level of levels) {
      if (!levelProfiles || !levelProfiles[level]) {
        errors.push(`Missing experience profile for "${level}".`);
      }
    }
  }

  // 5. Validate default experience policy
  if (!levels.includes(defaultPolicy.defaultExperienceLevel)) {
    errors.push(
      `Invalid defaultExperienceLevel: "${defaultPolicy.defaultExperienceLevel}".`
    );
  }
  if (!EXPERIENCE_SELECTION_SOURCES.includes(defaultPolicy.defaultExperienceSelectionSource)) {
    errors.push(
      `Invalid defaultExperienceSelectionSource: "${defaultPolicy.defaultExperienceSelectionSource}".`
    );
  }
  if (defaultPolicy.allowAutomaticScoreBonus !== false) {
    errors.push('allowAutomaticScoreBonus must remain false.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid rubric configuration: ${errors.join(' ')}`);
  }

  return {
    valid: true,
    totalWeight: getTotalDimensionWeight(dimensions),
    dimensionCount: dimensions.length,
    roleCount: roles.length,
    experienceLevelCount: levels.length,
  };
}

// Validate at module load so configuration mistakes fail immediately
validateRubricConfig();

module.exports = {
  VERSIONS,
  ROUNDING_POLICY,
  SCORE_SCALE,
  DIMENSION_STATUSES,
  ROLE_SELECTION_SOURCES,
  EXPERIENCE_SELECTION_SOURCES,
  CONFIDENCE_LEVELS,
  EVIDENCE_TYPES,
  INSPECTION_STATUSES,
  TECHNICAL_MATURITY_LEVELS,
  ROLE_READINESS_LEVELS,
  FINDING_CATEGORIES,
  FINDING_SEVERITIES,
  FINDING_TYPES,
  FINDING_VERIFICATION_STATUSES,
  IMPROVEMENT_PRIORITIES,
  EFFORT_LEVELS,
  DIFFICULTY_LEVELS,
  RESUME_STATUSES,
  EVIDENCE_QUALITY_LEVELS,
  DIMENSIONS,
  TARGET_ROLES,
  ROLE_PROFILES,
  EXPERIENCE_LEVELS,
  EXPERIENCE_LEVEL_PROFILES,
  DEFAULT_EXPERIENCE_POLICY,
  getDimensionById,
  getDimensionsMap,
  getTotalDimensionWeight,
  getScoreLabel,
  isValidScoreLabelForScore,
  isValidTargetRole,
  getRoleProfile,
  isValidExperienceLevel,
  getExperienceProfile,
  resolveExperienceContext,
  validateRubricConfig,
};
