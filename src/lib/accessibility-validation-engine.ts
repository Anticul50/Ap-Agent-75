/**
 * AP AGENT — AP ACCESSIBILITY VALIDATION ENGINE (APS-A11Y-VALIDATION-025)
 *
 * Consolidates Module `016 — AP Standard Accessibility` (`src/lib/standard-accessibility-bridge.ts`)
 * across all 25 validation domains (`AAV-01`..`AAV-25`) matching `com.accesspower.aura.accessibility`:
 * - Canonical import (read-only) from `data/library/aps-manifest.json` & `data/library/aps-requirements.json`
 *   (AccessPower Standard v1.0.0 FROZEN baseline, `AP.REQ.*` identifiers)
 * - `APAccessibilityValidationEngine` — evidence SHA-256 & revision verification, required methods gate,
 *   verified `NOT_APPLICABLE` applicability gate, separation of `accessibilityGatePassed`,
 *   `conformityClaimAuthorized: false`, and `releaseAuthorized: false`
 * - `APAccessibleInteractionValidator` — multi-channel control, sensitive confirmation, essential cancellation,
 *   and independent completion verification (`AURA-*` provisional product checks)
 * - `APAccessibilityGeometryValidator` — reuses contrast math from `016`, adds opaque alpha check (`== 255`)
 *   and 48dp Android touch target validation
 * - Combinable AURA Accessibility Profiles, Autonomous Agent Accessible Disclosure validation,
 *   Functional Autonomy Matrix, and `0/15` Release Gate Checklist.
 *
 * Honesty & Normative Constraints:
 * - Kotlin modules under `apps/android/app/src/main/java/com/accesspower/aura/accessibility/` are NOT
 *   compiled with Gradle in this Linux/Node web container.
 * - Derived AI documents CANNOT alter canonical AccessPower Standard texts or convert missing evidence
 *   (`NOT_TESTED` / `INSUFFICIENT_EVIDENCE`) into `PASS`.
 */

import {
  STANDARD_ACCESSIBILITY_SPEC,
  calculateColorContrastRatio,
  evaluateWcagContrast,
  parseHexColorToArgbInt,
} from "./standard-accessibility-bridge";
import type { ApsManifest, ApsRequirement } from "./library-search";

export const AP_ACCESSIBILITY_25_VALIDATION_DOMAINS = [
  { id: "AAV-01", name: "AP Universal Access", pillar: "ACCESS" },
  { id: "AAV-02", name: "AP Accessibility Standard Validation", pillar: "ACCESSIBILITY" },
  { id: "AAV-03", name: "AP User Autonomy", pillar: "AUTONOMY" },
  { id: "AAV-04", name: "AP Voice-First Accessibility", pillar: "ACCESS" },
  { id: "AAV-05", name: "AP Romanian Language Accessibility", pillar: "ACCESSIBILITY" },
  { id: "AAV-06", name: "AP Motor Accessibility", pillar: "ACCESSIBILITY" },
  { id: "AAV-07", name: "AP One-Hand Interaction", pillar: "ACCESSIBILITY" },
  { id: "AAV-08", name: "AP Hands-Free Interaction", pillar: "AUTONOMY" },
  { id: "AAV-09", name: "AP Visual Accessibility", pillar: "ACCESSIBILITY" },
  { id: "AAV-10", name: "AP Auditory Accessibility", pillar: "ACCESSIBILITY" },
  { id: "AAV-11", name: "AP Cognitive Accessibility", pillar: "ACCESSIBILITY" },
  { id: "AAV-12", name: "AP Screen Reader Compatibility", pillar: "ACCESSIBILITY" },
  { id: "AAV-13", name: "AP Switch Access", pillar: "ACCESSIBILITY" },
  { id: "AAV-14", name: "AP Keyboard Navigation", pillar: "ACCESSIBILITY" },
  { id: "AAV-15", name: "AP Touch Target Validation", pillar: "ACCESSIBILITY" },
  { id: "AAV-16", name: "AP Contrast Validation", pillar: "ACCESSIBILITY" },
  { id: "AAV-17", name: "AP Text Scaling", pillar: "ACCESSIBILITY" },
  { id: "AAV-18", name: "AP Multimodal Feedback", pillar: "ACCESSIBILITY" },
  { id: "AAV-19", name: "AP Accessible Authentication", pillar: "AUTONOMY" },
  { id: "AAV-20", name: "AP Accessible Financial Control", pillar: "AUTONOMY" },
  { id: "AAV-21", name: "AP Accessible Agent Governance", pillar: "AUTONOMY" },
  { id: "AAV-22", name: "AP Error Recovery", pillar: "AUTONOMY" },
  { id: "AAV-23", name: "AP Automated Accessibility Audit", pillar: "GOVERNANCE" },
  { id: "AAV-24", name: "AP Manual Accessibility Audit", pillar: "GOVERNANCE" },
  { id: "AAV-25", name: "AP Accessibility Release Gate", pillar: "GOVERNANCE" },
] as const;

export const AP_ACCESSIBILITY_VALIDATION_ARTIFACTS = {
  validationEngineKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/accessibility/APAccessibilityValidationEngine.kt",
  interactionValidatorKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/accessibility/APAccessibleInteractionValidator.kt",
  geometryValidatorKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/accessibility/APAccessibilityGeometryValidator.kt",
  proguardRules: "apps/android/app/proguard-rules.pro",
  bridge016: "src/lib/standard-accessibility-bridge.ts",
  canonicalManifest: "data/library/aps-manifest.json",
  canonicalRequirements: "data/library/aps-requirements.json",
  tsValidationEngine: "src/lib/accessibility-validation-engine.ts",
} as const;

export interface APNormativeDocumentEntry {
  document: string;
  authority: string;
  workspaceStatus: "AVAILABLE_READONLY" | "EXTERNAL_OR_PENDING_IMPORT";
  path: string | null;
}

export const AP_NORMATIVE_AUTHORITY_HIERARCHY: readonly APNormativeDocumentEntry[] = [
  {
    document: "Accessibility Manifest v1.1.1",
    authority: "Doctrină și principii (FROZEN PUBLIC BASELINE)",
    workspaceStatus: "EXTERNAL_OR_PENDING_IMPORT",
    path: null,
  },
  {
    document: "AccessPower Standard v1.0.0",
    authority: "Cerințe normative interne (FROZEN BASELINE)",
    workspaceStatus: "AVAILABLE_READONLY",
    path: "data/library/aps-manifest.json",
  },
  {
    document: "Machine-Readable Core",
    authority: "Reprezentarea structurată a cerințelor",
    workspaceStatus: "EXTERNAL_OR_PENDING_IMPORT",
    path: null,
  },
  {
    document: "Requirement Registry",
    authority: "Registrul cerințelor canonice AP.REQ.*",
    workspaceStatus: "AVAILABLE_READONLY",
    path: "data/library/aps-requirements.json",
  },
  {
    document: "Profile Framework",
    authority: "Profiluri de aplicabilitate",
    workspaceStatus: "EXTERNAL_OR_PENDING_IMPORT",
    path: null,
  },
  {
    document: "Implementation Guidance v0.1",
    authority: "Ghidare tehnică",
    workspaceStatus: "EXTERNAL_OR_PENDING_IMPORT",
    path: null,
  },
  {
    document: "AI Coding Profile v0.1",
    authority: "Reguli de implementare AI",
    workspaceStatus: "EXTERNAL_OR_PENDING_IMPORT",
    path: null,
  },
  {
    document: "AP-NCF v3.3",
    authority: "Metodologie de dezvoltare și validare",
    workspaceStatus: "EXTERNAL_OR_PENDING_IMPORT",
    path: null,
  },
];

export type APValidationDomain =
  | "UNIVERSAL_ACCESS"
  | "USER_AUTONOMY"
  | "VOICE_INTERACTION"
  | "ROMANIAN_LANGUAGE"
  | "MOTOR_ACCESSIBILITY"
  | "ONE_HAND_INTERACTION"
  | "HANDS_FREE_INTERACTION"
  | "VISUAL_ACCESSIBILITY"
  | "AUDITORY_ACCESSIBILITY"
  | "COGNITIVE_ACCESSIBILITY"
  | "SCREEN_READER"
  | "SWITCH_ACCESS"
  | "KEYBOARD_NAVIGATION"
  | "TOUCH_TARGETS"
  | "CONTRAST"
  | "TEXT_SCALING"
  | "MULTIMODAL_FEEDBACK"
  | "AUTHENTICATION"
  | "FINANCIAL_CONTROL"
  | "AGENT_GOVERNANCE"
  | "ERROR_RECOVERY";

export type APValidationOutcome =
  | "PASS"
  | "FAIL"
  | "NOT_TESTED"
  | "NOT_APPLICABLE"
  | "INSUFFICIENT_EVIDENCE"
  | "ERROR";

export type APValidationSeverity = "INFORMATIONAL" | "MINOR" | "MAJOR" | "CRITICAL";

export type APEvaluationMethod =
  | "AUTOMATED"
  | "MANUAL"
  | "ASSISTIVE_TECHNOLOGY"
  | "USER_TESTING"
  | "HYBRID";

export type APAccessibilityGateState =
  | "IDLE"
  | "VALIDATING"
  | "BLOCKED"
  | "REVIEW_REQUIRED"
  | "ERROR";

export interface APNormativeRequirement {
  id: string;
  standardVersion: string;
  sourceReference: string;
  domain: APValidationDomain;
  description: string;
  mandatory: boolean;
  severity: APValidationSeverity;
  requiredMethods: APEvaluationMethod[];
}

export interface APAccessibilityEvidence {
  id: string;
  requirementId: string;
  revision: string;
  method: APEvaluationMethod;
  artifactReference: string;
  artifactSha256: string;
  evaluatorId: string;
  timestampMs: number;
}

export interface APRequirementEvaluation {
  requirementId: string;
  outcome: APValidationOutcome;
  componentId: string;
  description: string;
  evidence: APAccessibilityEvidence[];
  applicabilityJustification?: string | null;
}

export interface APAccessibilityValidationContext {
  revision: string;
  standardVersion: string;
  platform: string;
  profileId: string;
  deviceId: string;
}

export interface APNormativeRequirementRegistry {
  getRequirements(standardVersion: string, profileId: string): Promise<APNormativeRequirement[]>;
  verifyIntegrity(): Promise<boolean>;
}

export interface APAccessibilityEvidenceVerifier {
  verify(evidence: APAccessibilityEvidence, context: APAccessibilityValidationContext): Promise<boolean>;
}

export interface APApplicabilityVerifier {
  verify(
    requirement: APNormativeRequirement,
    evaluation: APRequirementEvaluation,
    context: APAccessibilityValidationContext
  ): Promise<boolean>;
}

export interface APAccessibilityValidationReport {
  revision: string;
  standardVersion: string;
  totalRequirements: number;
  passed: number;
  failed: number;
  notTested: number;
  notApplicable: number;
  insufficientEvidence: number;
  criticalFailures: number;
  majorFailures: number;
  blockingRequirements: string[];
  evaluations: APRequirementEvaluation[];
  accessibilityGatePassed: boolean;
  conformityClaimAuthorized: false;
  releaseAuthorized: false;
}

function mapChapterToDomain(chapter: number): APValidationDomain {
  switch (chapter) {
    case 1:
      return "VISUAL_ACCESSIBILITY";
    case 2:
      return "KEYBOARD_NAVIGATION";
    case 3:
      return "CONTRAST";
    case 4:
      return "SCREEN_READER";
    case 5:
      return "COGNITIVE_ACCESSIBILITY";
    case 6:
      return "VOICE_INTERACTION";
    case 7:
      return "TOUCH_TARGETS";
    case 8:
      return "AUTHENTICATION";
    case 9:
      return "UNIVERSAL_ACCESS";
    case 10:
      return "FINANCIAL_CONTROL";
    case 11:
      return "USER_AUTONOMY";
    default:
      return "AGENT_GOVERNANCE";
  }
}

export function loadCanonicalApsRegistryFromWorkspace(): {
  available: boolean;
  manifest: ApsManifest | null;
  requirements: APNormativeRequirement[];
  missingNormativeArtifacts: string[];
} {
  const missingNormativeArtifacts = AP_NORMATIVE_AUTHORITY_HIERARCHY
    .filter((d) => d.workspaceStatus !== "AVAILABLE_READONLY")
    .map((d) => d.document);

  try {
    const proc = (globalThis as {
      process?: { versions?: { node?: string }; getBuiltinModule?: (id: string) => unknown; cwd?: () => string };
    }).process;

    if (!proc?.versions?.node || typeof proc.getBuiltinModule !== "function") {
      return { available: false, manifest: null, requirements: [], missingNormativeArtifacts };
    }

    const fs = proc.getBuiltinModule("node:fs") as {
      existsSync(p: string): boolean;
      readFileSync(p: string, enc: string): string;
    };
    const path = proc.getBuiltinModule("node:path") as { resolve(...p: string[]): string };

    const manifestPath = path.resolve(AP_ACCESSIBILITY_VALIDATION_ARTIFACTS.canonicalManifest);
    const reqsPath = path.resolve(AP_ACCESSIBILITY_VALIDATION_ARTIFACTS.canonicalRequirements);

    if (!fs.existsSync(manifestPath) || !fs.existsSync(reqsPath)) {
      return { available: false, manifest: null, requirements: [], missingNormativeArtifacts };
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as ApsManifest;
    const rawReqs = JSON.parse(fs.readFileSync(reqsPath, "utf8")) as ApsRequirement[];

    if (manifest.standard !== "AccessPower Standard" || manifest.status !== "FROZEN" || !Array.isArray(rawReqs)) {
      return { available: false, manifest: null, requirements: [], missingNormativeArtifacts };
    }

    const requirements: APNormativeRequirement[] = rawReqs.map((r) => ({
      id: r.id,
      standardVersion: manifest.version,
      sourceReference: `${manifest.standard} v${manifest.version} · Cap. ${r.c} (${r.s})`,
      domain: mapChapterToDomain(r.c),
      description: r.text,
      mandatory: r.level === "MUST" || r.level === "MUST_NOT" || r.level === "COMPOSITE",
      severity: r.level === "MUST" || r.level === "MUST_NOT" ? "CRITICAL" : "MINOR",
      requiredMethods:
        r.c === 4 || r.c === 6 || r.c === 8 || r.c === 12
          ? ["AUTOMATED", "ASSISTIVE_TECHNOLOGY", "MANUAL"]
          : ["AUTOMATED", "MANUAL"],
    }));

    return {
      available: requirements.length > 0,
      manifest,
      requirements,
      missingNormativeArtifacts,
    };
  } catch {
    return { available: false, manifest: null, requirements: [], missingNormativeArtifacts };
  }
}

export class APAccessibilityValidationEngine {
  private state: APAccessibilityGateState = "IDLE";
  private lastReport: APAccessibilityValidationReport | null = null;

  constructor(
    private readonly registry: APNormativeRequirementRegistry,
    private readonly evidenceVerifier: APAccessibilityEvidenceVerifier,
    private readonly applicabilityVerifier: APApplicabilityVerifier
  ) {}

  getState(): APAccessibilityGateState {
    return this.state;
  }

  getLastReport(): APAccessibilityValidationReport | null {
    return this.lastReport;
  }

  async validate(
    context: APAccessibilityValidationContext,
    evaluations: readonly APRequirementEvaluation[]
  ): Promise<APAccessibilityValidationReport> {
    this.lastReport = null;
    this.state = "VALIDATING";

    try {
      const integrityOk = await this.registry.verifyIntegrity();
      if (!integrityOk) {
        throw new Error("Registrul normativ nu este verificat");
      }

      const requirements = await this.registry.getRequirements(
        context.standardVersion,
        context.profileId
      );
      if (requirements.length === 0) {
        throw new Error("Registrul de cerințe normative este gol.");
      }
      if (requirements.some((r) => r.standardVersion !== context.standardVersion)) {
        throw new Error("Versiunea standardului din cerințe nu corespunde contextului.");
      }

      const reqIds = new Set(requirements.map((r) => r.id));
      if (reqIds.size !== requirements.length) {
        throw new Error("ID-uri de cerințe duplicate în registru.");
      }
      const evalIds = new Set(evaluations.map((e) => e.requirementId));
      if (evalIds.size !== evaluations.length) {
        throw new Error("Evaluări duplicate pentru aceeași cerință.");
      }

      const indexed = new Map(evaluations.map((e) => [e.requirementId, e]));
      const verified: APRequirementEvaluation[] = [];
      const blockingRequirements: string[] = [];
      let criticalFailures = 0;
      let majorFailures = 0;

      for (const requirement of requirements) {
        const rawEval: APRequirementEvaluation = indexed.get(requirement.id) ?? {
          requirementId: requirement.id,
          outcome: "NOT_TESTED",
          componentId: "UNVERIFIED",
          description: "Evaluare absentă",
          evidence: [],
        };

        const result = await this.verifyEvaluation(requirement, rawEval, context);
        verified.push(result);

        if (result.outcome === "FAIL") {
          if (requirement.severity === "CRITICAL") criticalFailures += 1;
          else if (requirement.severity === "MAJOR") majorFailures += 1;
        }

        const accepted = result.outcome === "PASS" || result.outcome === "NOT_APPLICABLE";
        const severityBlocks = requirement.severity === "CRITICAL" || requirement.severity === "MAJOR";
        if (!accepted && (requirement.mandatory || severityBlocks)) {
          blockingRequirements.push(requirement.id);
        }
      }

      const accessibilityGatePassed = blockingRequirements.length === 0;
      const report: APAccessibilityValidationReport = {
        revision: context.revision,
        standardVersion: context.standardVersion,
        totalRequirements: requirements.length,
        passed: verified.filter((e) => e.outcome === "PASS").length,
        failed: verified.filter((e) => e.outcome === "FAIL").length,
        notTested: verified.filter((e) => e.outcome === "NOT_TESTED").length,
        notApplicable: verified.filter((e) => e.outcome === "NOT_APPLICABLE").length,
        insufficientEvidence: verified.filter(
          (e) => e.outcome === "INSUFFICIENT_EVIDENCE" || e.outcome === "ERROR"
        ).length,
        criticalFailures,
        majorFailures,
        blockingRequirements,
        evaluations: verified,
        accessibilityGatePassed,
        conformityClaimAuthorized: false,
        releaseAuthorized: false,
      };

      this.lastReport = report;
      this.state = accessibilityGatePassed ? "REVIEW_REQUIRED" : "BLOCKED";
      return report;
    } catch (err) {
      this.state = "ERROR";
      throw err;
    }
  }

  private async verifyEvaluation(
    requirement: APNormativeRequirement,
    evaluation: APRequirementEvaluation,
    context: APAccessibilityValidationContext
  ): Promise<APRequirementEvaluation> {
    if (evaluation.outcome === "NOT_APPLICABLE") {
      const justified = Boolean(evaluation.applicabilityJustification?.trim());
      const valid = justified && (await this.applicabilityVerifier.verify(requirement, evaluation, context));
      return valid ? evaluation : { ...evaluation, outcome: "INSUFFICIENT_EVIDENCE" };
    }

    if (evaluation.outcome !== "PASS") {
      return evaluation;
    }

    const validEvidence: APAccessibilityEvidence[] = [];
    for (const ev of evaluation.evidence) {
      if (
        ev.requirementId === requirement.id &&
        ev.revision === context.revision &&
        (await this.evidenceVerifier.verify(ev, context))
      ) {
        validEvidence.push(ev);
      }
    }

    const presentMethods = new Set(validEvidence.map((e) => e.method));
    const sufficient =
      validEvidence.length > 0 && requirement.requiredMethods.every((m) => presentMethods.has(m));

    return sufficient
      ? { ...evaluation, evidence: validEvidence }
      : { ...evaluation, outcome: "INSUFFICIENT_EVIDENCE", evidence: validEvidence };
  }
}

export type APInteractionChannel =
  | "TOUCH"
  | "VOICE"
  | "KEYBOARD"
  | "SCREEN_READER"
  | "SWITCH_ACCESS"
  | "HAPTIC"
  | "VISUAL"
  | "AUDIO";

export interface APAccessibleAction {
  id: string;
  accessibleName: string | null;
  essential: boolean;
  sensitive: boolean;
  supportedChannels: readonly APInteractionChannel[];
  verifiedChannels: readonly APInteractionChannel[];
  accessibleConfirmation: boolean | null;
  accessibleCancellation: boolean | null;
  independentCompletion: boolean | null;
}

export interface APInteractionIssue {
  actionId: string;
  code: string;
  description: string;
  blocking: boolean;
}

const INPUT_CHANNELS = new Set<APInteractionChannel>([
  "TOUCH",
  "VOICE",
  "KEYBOARD",
  "SWITCH_ACCESS",
]);

export class APAccessibleInteractionValidator {
  validate(action: APAccessibleAction): APInteractionIssue[] {
    const issues: APInteractionIssue[] = [];
    const supportedSet = new Set(action.supportedChannels);
    const verifiedInputs = new Set(
      action.verifiedChannels.filter((c) => supportedSet.has(c) && INPUT_CHANNELS.has(c))
    );

    if (!action.accessibleName?.trim()) {
      issues.push({
        actionId: action.id,
        code: "AURA-NAME-MISSING",
        description: "Denumire accesibilă absentă",
        blocking: action.essential,
      });
    }

    if (action.essential && verifiedInputs.size === 0) {
      issues.push({
        actionId: action.id,
        code: "AURA-NO-VERIFIED-INPUT",
        description: "Nicio modalitate de control verificată",
        blocking: true,
      });
    }

    if (action.essential && verifiedInputs.size < 2) {
      issues.push({
        actionId: action.id,
        code: "AURA-ALTERNATIVE-INPUT",
        description: "Alternativă de control insuficient verificată",
        blocking: true,
      });
    }

    if (action.sensitive && action.accessibleConfirmation !== true) {
      issues.push({
        actionId: action.id,
        code: "AURA-CONFIRMATION",
        description: "Confirmarea accesibilă nu este verificată",
        blocking: true,
      });
    }

    if (action.essential && action.accessibleCancellation !== true) {
      issues.push({
        actionId: action.id,
        code: "AURA-CANCELLATION",
        description: "Anularea accesibilă nu este verificată",
        blocking: true,
      });
    }

    if (action.essential && action.independentCompletion !== true) {
      issues.push({
        actionId: action.id,
        code: "AURA-AUTONOMY",
        description: "Finalizarea independentă nu este demonstrată",
        blocking: true,
      });
    }

    return issues;
  }
}

export interface APTouchTarget {
  componentId: string;
  widthDp: number;
  heightDp: number;
  interactive: boolean;
}

export interface APContrastEvaluation {
  ratio: number;
  requiredRatio: number;
  passed: boolean;
  caveat: string;
}

export class APAccessibilityGeometryValidator {
  constructor(private readonly minimumTouchTargetDp = 48) {
    if (minimumTouchTargetDp <= 0) {
      throw new Error("minimumTouchTargetDp trebuie să fie pozitiv.");
    }
  }

  validateTouchTarget(target: APTouchTarget): boolean {
    if (!target.interactive) return true;
    return target.widthDp >= this.minimumTouchTargetDp && target.heightDp >= this.minimumTouchTargetDp;
  }

  evaluateContrast(foregroundHexOrArgb: string | number, backgroundHexOrArgb: string | number, largeText = false): APContrastEvaluation {
    const fg = parseHexColorToArgbInt(foregroundHexOrArgb);
    const bg = parseHexColorToArgbInt(backgroundHexOrArgb);
    if (((fg >>> 24) & 0xff) !== 255 || ((bg >>> 24) & 0xff) !== 255) {
      throw new Error("Culoarea trebuie compusă pe fundalul real (alfa == 255).");
    }
    const ratio = Number(calculateColorContrastRatio(fg, bg).toFixed(2));
    const wcag = evaluateWcagContrast(fg, bg);
    const requiredRatio = largeText ? 3.0 : 4.5;
    return {
      ratio,
      requiredRatio,
      passed: largeText ? wcag.aaLarge : wcag.aaNormal,
      caveat: wcag.pairOnlyDisclaimer,
    };
  }
}

export type APAuraCombinableProfileKey =
  | "UNIVERSAL_MODE"
  | "VOICE_FIRST"
  | "HANDS_FREE"
  | "ONE_HAND_LEFT"
  | "ONE_HAND_RIGHT"
  | "SCREEN_READER"
  | "LOW_VISION"
  | "COGNITIVE_MODE"
  | "HEARING_ACCESSIBILITY"
  | "SWITCH_ACCESS"
  | "CUSTOM_MODE";

export function composeCombinedAccessibilityProfiles(
  selected: readonly APAuraCombinableProfileKey[]
): {
  activeProfiles: APAuraCombinableProfileKey[];
  handLayout: "LEFT" | "RIGHT" | "BOTH";
  requiresVoiceAlternative: boolean;
  requiresVisualAlternative: boolean;
  simplifiedCognitiveUi: boolean;
  highContrastAndScaling: boolean;
} {
  const unique = Array.from(new Set(selected));
  const left = unique.includes("ONE_HAND_LEFT");
  const right = unique.includes("ONE_HAND_RIGHT");
  const handLayout = left && !right ? "LEFT" : right && !left ? "RIGHT" : "BOTH";

  return {
    activeProfiles: unique,
    handLayout,
    requiresVoiceAlternative: true,
    requiresVisualAlternative: unique.includes("HEARING_ACCESSIBILITY") || unique.includes("SCREEN_READER"),
    simplifiedCognitiveUi: unique.includes("COGNITIVE_MODE"),
    highContrastAndScaling: unique.includes("LOW_VISION"),
  };
}

export const AP_AUTONOMOUS_AGENT_DISCLOSURE_FIELDS = [
  "proposedAction",
  "actionReason",
  "resourcesUsed",
  "dataInvolved",
  "estimatedCostEUR",
  "requiresExplicitConfirmation",
  "outcomeSummary",
  "cancellationPath",
] as const;

export const AP_FUNCTIONAL_AUTONOMY_MATRIX = [
  { capability: "Activare AURA", voiceControl: true, alternativeControl: "Buton accesibil", validatedOnDevice: false },
  { capability: "Oprire răspuns", voiceControl: true, alternativeControl: "Buton accesibil", validatedOnDevice: false },
  { capability: "Oprire microfon", voiceControl: true, alternativeControl: "Buton și notificare Android", validatedOnDevice: false },
  { capability: "Repetare răspuns", voiceControl: true, alternativeControl: "Control vizual", validatedOnDevice: false },
  { capability: "Consultare memorie", voiceControl: true, alternativeControl: "Interfață semantică", validatedOnDevice: false },
  { capability: "Verificare buget", voiceControl: true, alternativeControl: "Dashboard accesibil", validatedOnDevice: false },
  { capability: "Blocare servicii plătite", voiceControl: true, alternativeControl: "Control financiar", validatedOnDevice: false },
  { capability: "Confirmare acțiuni", voiceControl: true, alternativeControl: "Autentificare accesibilă", validatedOnDevice: false },
  { capability: "Anulare acțiuni", voiceControl: true, alternativeControl: "Control vizual", validatedOnDevice: false },
  { capability: "Modificare preferințe", voiceControl: true, alternativeControl: "Setări accesibile", validatedOnDevice: false },
  { capability: "Recuperare după eroare", voiceControl: true, alternativeControl: "Instrucțiuni accesibile", validatedOnDevice: false },
  { capability: "Schimbare profil", voiceControl: true, alternativeControl: "Setări accesibile", validatedOnDevice: false },
] as const;

export const AP_ACCESSIBILITY_AUDIT_TOOLCHAIN = [
  { tool: "Google Accessibility Test Framework", scope: "Audit Android", runtimeBundled: false },
  { tool: "axe-core", scope: "Audit web", runtimeBundled: false },
  { tool: "Pa11y", scope: "Testare automată web", runtimeBundled: false },
  { tool: "Lighthouse", scope: "Evaluare web", runtimeBundled: false },
  { tool: "Accessibility Insights", scope: "Evaluare asistată", runtimeBundled: false },
  { tool: "Playwright", scope: "Teste funcționale web", runtimeBundled: false },
  { tool: "Espresso", scope: "Testare Android", runtimeBundled: false },
  { tool: "UI Automator", scope: "Testare interacțiuni Android", runtimeBundled: false },
] as const;

export const AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS = [
  "Cerințe AccessPower Standard importate și verificate",
  "Interacțiune vocală în limba română",
  "Compatibilitate TalkBack",
  "Utilizare cu o singură mână",
  "Control alternativ fără voce",
  "Navigare și focus accesibile",
  "Contrast și scalare text",
  "Feedback multimodal",
  "Autorizare financiară accesibilă",
  "Oprire microfon și întrerupere răspuns",
  "Autonomie funcțională",
  "Recuperare accesibilă după erori",
  "Dovezi de audit automat și manual",
  "Testare pe dispozitiv real",
  "Review normativ final",
] as const;

export const ACCESSIBILITY_VALIDATION_SPEC = {
  moduleId: "025",
  name: "AP Accessibility Validation",
  packageName: "com.accesspower.aura.accessibility",
  kotlinClasses: [
    "APAccessibilityValidationEngine",
    "APAccessibleInteractionValidator",
    "APAccessibilityGeometryValidator",
  ],
  consolidatesModule: STANDARD_ACCESSIBILITY_SPEC.moduleId,
  validationDomainsCount: AP_ACCESSIBILITY_25_VALIDATION_DOMAINS.length,
  normativeDocumentsTracked: AP_NORMATIVE_AUTHORITY_HIERARCHY.length,
  releaseChecklistCount: AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS.length,
  conformityClaimAllowedByAutomationAlone: false,
  kotlinCompiledInWebContainer: false,
} as const;

export function getAccessibilityValidationSummary(): string {
  return `Modulul 025 (${ACCESSIBILITY_VALIDATION_SPEC.name}) consolidează modulul 016 pe ${ACCESSIBILITY_VALIDATION_SPEC.validationDomainsCount} domenii transversale (AAV-01..AAV-25), importând read-only cerințele canonice AccessPower Standard v1.0.0 (` +
    "`AP.REQ.*`), validând interacțiunile multimodale, autonomia funcțională, geometria 48dp/contrast și blocând release-ul sau declarația de conformitate când dovezile sunt incomplete.";
}
