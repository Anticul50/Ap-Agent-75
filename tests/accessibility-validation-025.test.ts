import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACCESSIBILITY_VALIDATION_SPEC,
  APAccessibilityGeometryValidator,
  APAccessibilityValidationEngine,
  APAccessibleInteractionValidator,
  AP_ACCESSIBILITY_25_VALIDATION_DOMAINS,
  AP_ACCESSIBILITY_AUDIT_TOOLCHAIN,
  AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS,
  AP_ACCESSIBILITY_VALIDATION_ARTIFACTS,
  AP_AUTONOMOUS_AGENT_DISCLOSURE_FIELDS,
  AP_FUNCTIONAL_AUTONOMY_MATRIX,
  AP_NORMATIVE_AUTHORITY_HIERARCHY,
  composeCombinedAccessibilityProfiles,
  getAccessibilityValidationSummary,
  loadCanonicalApsRegistryFromWorkspace,
  type APAccessibilityValidationContext,
  type APNormativeRequirement,
  type APRequirementEvaluation,
} from "../src/lib/accessibility-validation-engine";

test("Module 025: Artifacts exist, ProGuard preserves accessibility package, and canonical APS v1.0.0 loads read-only", () => {
  for (const relPath of Object.values(AP_ACCESSIBILITY_VALIDATION_ARTIFACTS)) {
    assert.ok(fs.existsSync(path.resolve(relPath)), `Lipsește artefactul 025: ${relPath}`);
  }

  const proguard = fs.readFileSync(
    path.resolve(AP_ACCESSIBILITY_VALIDATION_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.ok(proguard.includes("com.accesspower.aura.accessibility.**"));

  assert.equal(AP_ACCESSIBILITY_25_VALIDATION_DOMAINS.length, 25);
  assert.equal(AP_NORMATIVE_AUTHORITY_HIERARCHY.length, 8);
  assert.equal(AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS.length, 15);
  assert.equal(AP_FUNCTIONAL_AUTONOMY_MATRIX.length, 12);
  assert.equal(AP_AUTONOMOUS_AGENT_DISCLOSURE_FIELDS.length, 8);
  assert.ok(AP_ACCESSIBILITY_AUDIT_TOOLCHAIN.every((t) => t.runtimeBundled === false));
  assert.equal(ACCESSIBILITY_VALIDATION_SPEC.conformityClaimAllowedByAutomationAlone, false);
  assert.equal(ACCESSIBILITY_VALIDATION_SPEC.kotlinCompiledInWebContainer, false);
  assert.ok(getAccessibilityValidationSummary().includes("025"));

  const canonical = loadCanonicalApsRegistryFromWorkspace();
  assert.equal(canonical.available, true);
  assert.equal(canonical.manifest?.version, "1.0.0");
  assert.equal(canonical.manifest?.status, "FROZEN");
  assert.equal(canonical.requirements.length, 23);
  assert.ok(canonical.requirements.some((r) => r.id === "AP.REQ.KBD.B201"));
  assert.ok(canonical.missingNormativeArtifacts.includes("Accessibility Manifest v1.1.1"));
});

test("Module 025: APAccessibilityValidationEngine enforces fail-closed evidence, method coverage, and keeps releaseAuthorized false", async () => {
  const canonical = loadCanonicalApsRegistryFromWorkspace();
  const sampleReqs: APNormativeRequirement[] = canonical.requirements.slice(0, 3);
  const ctx: APAccessibilityValidationContext = {
    revision: "aura-rev-025",
    standardVersion: "1.0.0",
    platform: "Android",
    profileId: "VOICE_FIRST+SCREEN_READER",
    deviceId: "samsung-galaxy-s26-fe-pending",
  };

  // 1. Unverified registry MUST reject
  const unverifiedEngine = new APAccessibilityValidationEngine(
    {
      verifyIntegrity: async () => false,
      getRequirements: async () => sampleReqs,
    },
    { verify: async () => true },
    { verify: async () => true }
  );
  await assert.rejects(() => unverifiedEngine.validate(ctx, []), /Registrul normativ/);

  // 2. Partial method coverage + unverified NOT_APPLICABLE => INSUFFICIENT_EVIDENCE & BLOCKED
  const verifiedRegistry = {
    verifyIntegrity: async () => true,
    getRequirements: async () => sampleReqs,
  };
  const strictEngine = new APAccessibilityValidationEngine(
    verifiedRegistry,
    { verify: async (ev) => ev.artifactSha256.length >= 8 },
    { verify: async () => false }
  );

  const partialEvaluations: APRequirementEvaluation[] = [
    {
      requirementId: sampleReqs[0]!.id,
      outcome: "PASS",
      componentId: "btn-mic",
      description: "Automated only — missing required MANUAL method",
      evidence: [
        {
          id: "ev-1",
          requirementId: sampleReqs[0]!.id,
          revision: ctx.revision,
          method: "AUTOMATED",
          artifactReference: "atf-report.json",
          artifactSha256: "abc12345",
          evaluatorId: "ci-bot",
          timestampMs: 1,
        },
      ],
    },
    {
      requirementId: sampleReqs[1]!.id,
      outcome: "NOT_APPLICABLE",
      componentId: "decorative",
      description: "Attempted N/A without verification",
      evidence: [],
      applicabilityJustification: "Claimed N/A",
    },
  ];

  const blockedReport = await strictEngine.validate(ctx, partialEvaluations);
  assert.equal(blockedReport.accessibilityGatePassed, false);
  assert.equal(blockedReport.notTested, 1); // sampleReqs[2] missing
  assert.equal(blockedReport.insufficientEvidence, 2);
  assert.equal(blockedReport.blockingRequirements.length, 3);
  assert.equal(strictEngine.getState(), "BLOCKED");
  assert.equal(blockedReport.conformityClaimAuthorized, false);
  assert.equal(blockedReport.releaseAuthorized, false);

  // 3. Complete verified evidence across all required methods -> REVIEW_REQUIRED, still conformityClaimAuthorized=false
  const fullEngine = new APAccessibilityValidationEngine(
    verifiedRegistry,
    { verify: async (ev) => ev.artifactSha256 === "sha256-verified" },
    { verify: async () => true }
  );

  const completeEvaluations: APRequirementEvaluation[] = sampleReqs.map((req, idx) => ({
    requirementId: req.id,
    outcome: "PASS",
    componentId: `comp-${idx}`,
    description: "Verified automated + manual",
    evidence: req.requiredMethods.map((method, mIdx) => ({
      id: `ev-${idx}-${mIdx}`,
      requirementId: req.id,
      revision: ctx.revision,
      method,
      artifactReference: `evidence-${idx}-${method}.json`,
      artifactSha256: "sha256-verified",
      evaluatorId: "auditor-1",
      timestampMs: 100 + mIdx,
    })),
  }));

  const readyReport = await fullEngine.validate(ctx, completeEvaluations);
  assert.equal(readyReport.passed, 3);
  assert.equal(readyReport.accessibilityGatePassed, true);
  assert.equal(fullEngine.getState(), "REVIEW_REQUIRED");
  assert.equal(readyReport.conformityClaimAuthorized, false);
  assert.equal(readyReport.releaseAuthorized, false);
});

test("Module 025: APAccessibleInteractionValidator, GeometryValidator & Profile Composer enforce all invariants", () => {
  const interactionValidator = new APAccessibleInteractionValidator();

  // Essential sensitive action with only VOICE channel + missing cancellation/confirmation fails
  const issues = interactionValidator.validate({
    id: "approve-budget",
    accessibleName: "Aprobă buget 6 EUR",
    essential: true,
    sensitive: true,
    supportedChannels: ["VOICE", "TOUCH"],
    verifiedChannels: ["VOICE"],
    accessibleConfirmation: false,
    accessibleCancellation: false,
    independentCompletion: false,
  });
  assert.ok(issues.some((i) => i.code === "AURA-ALTERNATIVE-INPUT"));
  assert.ok(issues.some((i) => i.code === "AURA-CONFIRMATION"));
  assert.ok(issues.some((i) => i.code === "AURA-CANCELLATION"));
  assert.ok(issues.some((i) => i.code === "AURA-AUTONOMY"));

  // Multimodal verified sensitive action passes with 0 issues
  const zeroIssues = interactionValidator.validate({
    id: "stop-mic",
    accessibleName: "Oprește microfonul",
    essential: true,
    sensitive: false,
    supportedChannels: ["VOICE", "TOUCH", "SWITCH_ACCESS"],
    verifiedChannels: ["VOICE", "TOUCH"],
    accessibleConfirmation: true,
    accessibleCancellation: true,
    independentCompletion: true,
  });
  assert.equal(zeroIssues.length, 0);

  // Geometry & Contrast checks
  const geometry = new APAccessibilityGeometryValidator(48);
  assert.equal(geometry.validateTouchTarget({ componentId: "mic", widthDp: 48, heightDp: 48, interactive: true }), true);
  assert.equal(geometry.validateTouchTarget({ componentId: "tiny", widthDp: 40, heightDp: 48, interactive: true }), false);
  assert.equal(geometry.validateTouchTarget({ componentId: "icon", widthDp: 16, heightDp: 16, interactive: false }), true);

  const contrast = geometry.evaluateContrast("#FFFFFF", "#0B0914");
  assert.equal(contrast.passed, true);
  assert.ok(contrast.ratio >= 18);

  // Semi-transparent color must throw (must be composited on real background first)
  assert.throws(() => geometry.evaluateContrast(0x80ffffff, 0xff000000), /alfa == 255/);

  // Combinable profiles preserve simultaneous adaptations without forcing single choice
  const combo = composeCombinedAccessibilityProfiles([
    "ONE_HAND_LEFT",
    "LOW_VISION",
    "SCREEN_READER",
    "HEARING_ACCESSIBILITY",
  ]);
  assert.equal(combo.handLayout, "LEFT");
  assert.equal(combo.highContrastAndScaling, true);
  assert.equal(combo.requiresVisualAlternative, true);
});
