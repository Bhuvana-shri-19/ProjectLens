const mongoose = require('mongoose');
const {
  TARGET_ROLES,
  EXPERIENCE_LEVELS,
  ROLE_SELECTION_SOURCES,
  EXPERIENCE_SELECTION_SOURCES,
  CONFIDENCE_LEVELS,
  INSPECTION_STATUSES,
} = require('../evaluation-engine/config/rubricConfig');

const projectResultSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    githubUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    repositoryOwner: {
      type: String,
      trim: true,
      default: '',
    },
    repositoryName: {
      type: String,
      trim: true,
      default: '',
    },
    repoInfo: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    evaluation: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    overallScore: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    // Optional v1 evaluation metadata fields (null on legacy records so legacy detection stays intact)
    schemaVersion: {
      type: String,
      trim: true,
      default: null,
    },
    methodologyVersion: {
      type: String,
      trim: true,
      default: null,
    },
    rubricVersion: {
      type: String,
      trim: true,
      default: null,
    },
    evaluatedWeightCoverage: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    targetRole: {
      type: String,
      enum: [...TARGET_ROLES, null],
      default: null,
    },
    experienceLevel: {
      type: String,
      enum: [...EXPERIENCE_LEVELS, null],
      default: null,
    },
    roleSelectionSource: {
      type: String,
      enum: [...ROLE_SELECTION_SOURCES, null],
      default: null,
    },
    experienceSelectionSource: {
      type: String,
      enum: [...EXPERIENCE_SELECTION_SOURCES, null],
      default: null,
    },
    isProvisionalExperienceLevel: {
      type: Boolean,
      default: null,
    },
    commitSha: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null,
    },
    evaluatedAt: {
      type: Date,
      default: null,
    },
    // Optional history summary fields (null on legacy / older v1 records without fabrication)
    projectType: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    architectureType: {
      type: String,
      enum: ['frontend_only', 'backend_only', 'full_stack', 'multi_area', 'general_or_library', null],
      default: null,
    },
    inspectionCompleteness: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    confidenceLevel: {
      type: String,
      enum: [...CONFIDENCE_LEVELS, null],
      default: null,
    },
    evaluationStatus: {
      type: String,
      enum: [...INSPECTION_STATUSES, null],
      default: null,
    },
  },
  {
    timestamps: true,
    minimize: false,
  }
);

projectResultSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('ProjectResult', projectResultSchema);
