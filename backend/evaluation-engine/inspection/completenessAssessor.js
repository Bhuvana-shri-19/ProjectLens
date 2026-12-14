/**
 * ProjectLens Evaluation Engine — Repository Inspection Completeness & Confidence Assessor
 *
 * Computes architecture-relative repository inspection completeness and deterministic
 * confidence ceilings separately from the 10-dimension weighted evaluation rubric.
 */

const path = require('path');
const {
  LAYER_SELECTION_ORDER,
  classifyDiscoveryLayer,
  isReadmeFile,
  isSecretFile,
  getFilePriority,
  shouldSkipPath,
} = require('../../utils/githubHelper');

const CORE_ARCHITECTURAL_LAYERS = Object.freeze([
  'manifests',
  'backend',
  'frontend',
  'api',
  'database',
  'testing',
  'ai_ml',
  'mobile',
  'devops',
]);

const HIGH_SIGNAL_CRITICAL_LAYERS = Object.freeze([
  'manifests',
  'backend',
  'frontend',
  'api',
  'database',
  'ai_ml',
  'mobile',
]);

const ALL_ASSESSOR_LAYERS = Object.freeze([
  ...LAYER_SELECTION_ORDER,
  'documentation',
]);

function roundToOneDecimal(value) {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function normalizePath(filePath) {
  if (typeof filePath !== 'string') return '';
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').trim();
}

function classifyAssessorLayer(filePath) {
  const normalized = normalizePath(filePath);
  const lower = normalized.toLowerCase();
  const ext = path.posix.extname(lower);

  if (
    isReadmeFile(normalized) ||
    ext === '.md' ||
    ext === '.mdx' ||
    ext === '.rst' ||
    /(^|\/)(docs?|documentation)\//.test(lower)
  ) {
    return 'documentation';
  }

  return classifyDiscoveryLayer(normalized);
}

function createLayerBucketMap(hasDiscoveredTree) {
  const map = {};
  for (const layer of ALL_ASSESSOR_LAYERS) {
    map[layer] = {
      layer,
      status: 'not_applicable',
      discovered: hasDiscoveredTree ? 0 : null,
      eligible: hasDiscoveredTree ? 0 : null,
      inspected: 0,
      skipped: 0,
      truncated: 0,
      omitted_important_files: [],
    };
  }
  return map;
}

function isImportantLayerFile(filePath, layer) {
  if (layer === 'testing' || layer === 'devops') {
    return true;
  }
  return getFilePriority(filePath) <= 3;
}

function determineArchitectureType(detectedLayers, inspectedFilesCount) {
  const set = new Set(detectedLayers);
  const hasFrontend = set.has('frontend');
  const hasBackendOrApi = set.has('backend') || set.has('api');
  const hasAiMl = set.has('ai_ml');
  const hasMobile = set.has('mobile');

  if (set.size === 0 && inspectedFilesCount === 0) {
    return 'empty';
  }
  if (hasMobile && (hasFrontend || hasBackendOrApi || hasAiMl)) {
    return 'multi_area';
  }
  if (hasAiMl && (hasFrontend || hasBackendOrApi)) {
    return 'multi_area';
  }
  if (hasFrontend && hasBackendOrApi) {
    return 'full_stack';
  }
  if (hasFrontend && !hasBackendOrApi && !hasMobile) {
    return 'frontend_only';
  }
  if (hasBackendOrApi && !hasFrontend && !hasMobile) {
    return 'backend_only';
  }
  if (hasMobile) {
    return 'mobile_only';
  }
  return 'general_or_library';
}

/**
 * Assesses repository inspection metrics, detected architectural layers,
 * architecture-relative completeness, omitted important files, and
 * deterministic confidence ceilings.
 */
function assessInspectionCompleteness(context = {}) {
  const {
    discoveredPaths = null,
    totalFilesDiscovered = null,
    treeTruncated = false,
    filesInspected = [],
    filesExcluded = [],
    securityFindings = [],
    lineNumbersAvailable = true,
    hasReadme = false,
  } = context;

  const hasDiscoveredTree = Array.isArray(discoveredPaths);
  const perLayer = createLayerBucketMap(hasDiscoveredTree);

  let eligibleFilesCount = hasDiscoveredTree ? 0 : null;
  let artifactExcludedCount = 0;
  let securityExcludedDiscoveredCount = 0;

  // 1. Account for discovered repository files (eligible vs non-eligible)
  if (hasDiscoveredTree) {
    for (const rawPath of discoveredPaths) {
      const normalized = normalizePath(rawPath);
      if (!normalized) continue;

      if (isReadmeFile(normalized)) {
        // README is eligible unless excluded for secret content
        if (!isSecretFile(normalized)) {
          perLayer.documentation.discovered += 1;
          perLayer.documentation.eligible += 1;
          eligibleFilesCount += 1;
        }
        continue;
      }

      const layer = classifyAssessorLayer(normalized);

      if (isSecretFile(normalized)) {
        securityExcludedDiscoveredCount += 1;
        continue;
      }

      if (shouldSkipPath(normalized, { allowReadme: false })) {
        artifactExcludedCount += 1;
        continue;
      }

      perLayer[layer].discovered += 1;
      perLayer[layer].eligible += 1;
      eligibleFilesCount += 1;
    }
  }

  // 2. Account for inspected files & truncated inspected files
  const truncatedFilePaths = [];
  let inspectedCodeFilesCount = 0;
  let inspectedImplFilesCount = 0;

  for (const entry of Array.isArray(filesInspected) ? filesInspected : []) {
    if (!entry || !entry.path) continue;
    const normalized = normalizePath(entry.path);
    const layer = classifyAssessorLayer(normalized);
    perLayer[layer].inspected += 1;
    if (layer !== 'documentation') {
      inspectedCodeFilesCount += 1;
      if (layer !== 'manifests') {
        inspectedImplFilesCount += 1;
      }
    }
    if (entry.truncated) {
      perLayer[layer].truncated += 1;
      truncatedFilePaths.push(normalized);
    }
  }

  // 3. Account for skipped / excluded files separately from artifact and expected secret-file filters
  const skippedDueToBudgetPaths = [];
  const skippedDueToSensitiveFiles = [];
  const skippedDueToSecretContent = [];
  const skippedDueToEmptyOrBinaryPaths = [];
  const skippedDueToArtifactPaths = [];
  const omittedImportantFiles = [];
  const omittedImportantSeen = new Set();

  for (const ex of Array.isArray(filesExcluded) ? filesExcluded : []) {
    if (!ex || !ex.path) continue;
    const normalized = normalizePath(ex.path);
    const layer = classifyAssessorLayer(normalized);
    const exType = ex.exclusion_type || '';

    if (
      exType === 'dependency_or_build' ||
      exType === 'lock_or_metadata' ||
      exType === 'binary_or_generated' ||
      exType === 'unsupported_extension'
    ) {
      skippedDueToArtifactPaths.push(normalized);
      continue;
    }

    if (exType === 'sensitive_file') {
      // Expected secret/credential files (.env, private keys, credentials.json) are non-eligible
      // and should be audited without penalizing layer inspection completeness.
      skippedDueToSensitiveFiles.push(normalized);
      continue;
    }

    perLayer[layer].skipped += 1;

    if (exType === 'context_budget_limit') {
      skippedDueToBudgetPaths.push(normalized);
      if (isImportantLayerFile(normalized, layer)) {
        perLayer[layer].omitted_important_files.push(normalized);
        if (!omittedImportantSeen.has(normalized)) {
          omittedImportantSeen.add(normalized);
          omittedImportantFiles.push({
            path: normalized,
            layer,
            reason: ex.reason || 'Important candidate file omitted due to inspection limits.',
          });
        }
      }
    } else if (exType === 'secret_detected') {
      skippedDueToSecretContent.push(normalized);
      if (isImportantLayerFile(normalized, layer) || layer === 'documentation') {
        perLayer[layer].omitted_important_files.push(normalized);
        if (!omittedImportantSeen.has(normalized)) {
          omittedImportantSeen.add(normalized);
          omittedImportantFiles.push({
            path: normalized,
            layer,
            reason: ex.reason || 'Source or documentation file excluded due to embedded secret pattern.',
          });
        }
      }
    } else if (exType === 'empty_file' || exType === 'binary_content') {
      skippedDueToEmptyOrBinaryPaths.push(normalized);
    }
  }

  // 4. Determine per-layer status relative to detected architecture
  const detectedLayers = [];
  const notApplicableLayers = [];
  const missingEvidenceLayers = [];
  const partiallyInspectedLayers = [];
  const fullyInspectedLayers = [];

  for (const layer of CORE_ARCHITECTURAL_LAYERS) {
    const bucket = perLayer[layer];
    const hasEligible = bucket.eligible !== null ? bucket.eligible > 0 : false;
    const hasDiscovered = bucket.discovered !== null ? bucket.discovered > 0 : false;
    const isPresent = hasEligible || hasDiscovered || bucket.inspected > 0;

    if (!isPresent) {
      bucket.status = 'not_applicable';
      notApplicableLayers.push(layer);
      continue;
    }

    detectedLayers.push(layer);

    if (bucket.inspected === 0) {
      bucket.status = 'missing_expected_evidence';
      missingEvidenceLayers.push(layer);
    } else if (bucket.skipped > 0 || bucket.truncated > 0 || treeTruncated) {
      bucket.status = 'partially_inspected';
      partiallyInspectedLayers.push(layer);
    } else {
      bucket.status = 'inspected';
      fullyInspectedLayers.push(layer);
    }
  }

  // Documentation bucket status (informational, not penalized as missing architecture if absent)
  if (perLayer.documentation.inspected > 0) {
    perLayer.documentation.status =
      perLayer.documentation.skipped > 0 || perLayer.documentation.truncated > 0
        ? 'partially_inspected'
        : 'inspected';
  } else if ((perLayer.documentation.eligible || 0) > 0 || hasReadme) {
    perLayer.documentation.status = 'missing_expected_evidence';
  }

  const inspectedFilesCount = Array.isArray(filesInspected) ? filesInspected.length : 0;
  const skippedFilesCount = Array.isArray(filesExcluded) ? filesExcluded.length : 0;
  const truncatedFilesCount = truncatedFilePaths.length;

  const architectureType = determineArchitectureType(detectedLayers, inspectedFilesCount);
  const coveredLayerCount = detectedLayers.length - missingEvidenceLayers.length;

  const layerCoveragePercentage =
    detectedLayers.length > 0
      ? roundToOneDecimal((coveredLayerCount / detectedLayers.length) * 100)
      : null;

  const eligibleFileCoveragePercentage =
    eligibleFilesCount !== null && eligibleFilesCount > 0
      ? roundToOneDecimal((Math.min(inspectedFilesCount, eligibleFilesCount) / eligibleFilesCount) * 100)
      : null;

  const completenessStatus =
    inspectedFilesCount === 0
      ? 'insufficient'
      : !treeTruncated &&
        totalFilesDiscovered !== null &&
        missingEvidenceLayers.length === 0 &&
        skippedDueToBudgetPaths.length === 0 &&
        skippedDueToSecretContent.length === 0 &&
        truncatedFilesCount === 0
      ? 'complete'
      : 'partial';

  // 5. Confidence assessment & deterministic ceilings
  const confidenceReasons = [];
  const criticalMissingCount = missingEvidenceLayers.filter((l) =>
    HIGH_SIGNAL_CRITICAL_LAYERS.includes(l)
  ).length;
  const truncatedRatio =
    inspectedFilesCount > 0 ? truncatedFilesCount / inspectedFilesCount : 0;
  const hasImplementationLayersInRepo = detectedLayers.some((l) => l !== 'manifests');

  let maxAllowedConfidence = 'high';
  let evidenceQuality = 'strong';

  if (
    inspectedFilesCount === 0 ||
    inspectedCodeFilesCount === 0 ||
    (hasImplementationLayersInRepo && inspectedImplFilesCount === 0) ||
    (eligibleFilesCount !== null &&
      eligibleFilesCount >= 4 &&
      eligibleFileCoveragePercentage !== null &&
      eligibleFileCoveragePercentage < 25) ||
    (eligibleFilesCount !== null &&
      eligibleFilesCount >= 2 &&
      eligibleFileCoveragePercentage !== null &&
      eligibleFileCoveragePercentage < 50 &&
      missingEvidenceLayers.length >= 1) ||
    (inspectedFilesCount > 0 && truncatedRatio >= 0.75) ||
    criticalMissingCount >= 2
  ) {
    maxAllowedConfidence = 'low';
    evidenceQuality = 'limited';
  } else if (
    completenessStatus !== 'complete' ||
    missingEvidenceLayers.length > 0 ||
    omittedImportantFiles.length > 0 ||
    skippedDueToBudgetPaths.length > 0 ||
    skippedDueToSecretContent.length > 0 ||
    truncatedFilesCount > 0 ||
    treeTruncated ||
    totalFilesDiscovered === null ||
    !lineNumbersAvailable
  ) {
    maxAllowedConfidence = 'medium';
    evidenceQuality = 'moderate';
  }

  if (inspectedFilesCount === 0 || inspectedCodeFilesCount === 0) {
    confidenceReasons.push('No executable or implementation source code files were inspected.');
  } else if (hasImplementationLayersInRepo && inspectedImplFilesCount === 0) {
    confidenceReasons.push('Only documentation or manifests were inspected; implementation source files were omitted.');
  }
  if (missingEvidenceLayers.length > 0) {
    confidenceReasons.push(
      `Important detected architectural layer(s) had zero inspected files: ${missingEvidenceLayers.join(', ')}.`
    );
  }
  if (omittedImportantFiles.length > 0) {
    confidenceReasons.push(
      `Important candidate files were skipped or withheld (${omittedImportantFiles.map((f) => f.path).slice(0, 5).join(', ')}).`
    );
  }
  if (skippedDueToBudgetPaths.length > 0 && omittedImportantFiles.length === 0) {
    confidenceReasons.push(
      `${skippedDueToBudgetPaths.length} eligible file(s) were omitted to stay within inspection budgets.`
    );
  }
  if (truncatedFilesCount > 0) {
    confidenceReasons.push(
      `${truncatedFilesCount} of ${inspectedFilesCount} inspected file(s) were truncated to fit payload limits.`
    );
  }
  if (treeTruncated) {
    confidenceReasons.push('Repository file tree was truncated by the GitHub API.');
  }
  if (totalFilesDiscovered === null) {
    confidenceReasons.push('Full discovered repository file inventory was unavailable.');
  }
  if (skippedDueToSecretContent.length > 0) {
    confidenceReasons.push(
      'One or more eligible source/documentation files were excluded because embedded secret patterns were detected.'
    );
  } else if (skippedDueToSensitiveFiles.length > 0) {
    confidenceReasons.push(
      'Sensitive environment/credential/key files were properly excluded without reducing inspection coverage of eligible code.'
    );
  }
  if (!lineNumbersAvailable && truncatedFilesCount === 0 && inspectedFilesCount > 0) {
    confidenceReasons.push('Exact source line numbers were unavailable from the retrieval source.');
  }
  if (maxAllowedConfidence === 'high') {
    confidenceReasons.push(
      `All ${detectedLayers.length} detected architectural layer(s) for this ${architectureType} repository were inspected cleanly without truncation or omitted eligible files.`
    );
  }

  const additionalLimitations = [];
  if (missingEvidenceLayers.length > 0) {
    additionalLimitations.push(
      `Detected repository layer(s) without inspected files (${missingEvidenceLayers.join(', ')}) cannot be verified.`
    );
  }
  if (omittedImportantFiles.length > 0) {
    additionalLimitations.push(
      `Important candidate file(s) omitted or withheld: ${omittedImportantFiles
        .map((f) => f.path)
        .slice(0, 8)
        .join(', ')}.`
    );
  }

  return {
    inspection_metrics: {
      total_discovered_files: totalFilesDiscovered,
      eligible_files: eligibleFilesCount,
      inspected_files: inspectedFilesCount,
      inspected_code_files: inspectedCodeFilesCount,
      inspected_implementation_files: inspectedImplFilesCount,
      skipped_files: skippedFilesCount,
      skipped_breakdown: {
        budget_limit: skippedDueToBudgetPaths.length,
        sensitive_file_excluded: skippedDueToSensitiveFiles.length || securityExcludedDiscoveredCount,
        secret_content_excluded: skippedDueToSecretContent.length,
        security_excluded:
          (skippedDueToSensitiveFiles.length || securityExcludedDiscoveredCount) +
          skippedDueToSecretContent.length,
        artifacts_or_unsupported: skippedDueToArtifactPaths.length || artifactExcludedCount,
        empty_or_binary: skippedDueToEmptyOrBinaryPaths.length,
      },
      truncated_files: truncatedFilesCount,
      truncated_file_paths: truncatedFilePaths,
      per_layer: perLayer,
    },
    architecture_profile: {
      architecture_type: architectureType,
      detected_layers: detectedLayers,
      not_applicable_layers: notApplicableLayers,
      missing_evidence_layers: missingEvidenceLayers,
      partially_inspected_layers: partiallyInspectedLayers,
      fully_inspected_layers: fullyInspectedLayers,
      has_tests_discovered: perLayer.testing.eligible > 0 || perLayer.testing.inspected > 0,
      tests_inspected_count: perLayer.testing.inspected,
      omitted_important_files: omittedImportantFiles,
    },
    inspection_completeness: {
      status: completenessStatus,
      relative_to_architecture: true,
      detected_layer_count: detectedLayers.length,
      covered_layer_count: coveredLayerCount,
      layer_coverage_percentage: layerCoveragePercentage,
      eligible_file_coverage_percentage: eligibleFileCoveragePercentage,
      rubric_coverage_independent: true,
      assessment_note:
        detectedLayers.length === 0
          ? 'No applicable architectural implementation layers were detected.'
          : `Inspected ${coveredLayerCount} of ${detectedLayers.length} detected architectural layer(s) (${architectureType}); ${notApplicableLayers.length} absent layer(s) treated as not applicable. Repository inspection completeness is independent of the 10-dimension weighted rubric coverage.`,
    },
    confidence_assessment: {
      level: maxAllowedConfidence,
      max_allowed_confidence: maxAllowedConfidence,
      evidence_quality: evidenceQuality,
      reasons: confidenceReasons,
    },
    additional_limitations: additionalLimitations,
  };
}

module.exports = {
  CORE_ARCHITECTURAL_LAYERS,
  ALL_ASSESSOR_LAYERS,
  classifyAssessorLayer,
  assessInspectionCompleteness,
};
