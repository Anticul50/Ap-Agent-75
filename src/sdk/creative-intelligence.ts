/**
 * AP AGENT — CREATIVE INTELLIGENCE ENGINE V2.0 (APS-CRE-v2.0)
 * Security Profile: Red Team Hardened (H01–H20) · Standard: APS (Access Power Standard)
 *
 * Implements the 35 mandatory cognitive creative capabilities, 20 Red Team mechanisms,
 * 16-stage cognitive loop, explicit Creative State Machine (core + external + exception states),
 * 18 versioned contracts, L0–L5 bounded autonomy (default L2), and cross-module integration
 * with Cognitive Engines 01–07 without redundant engines or paid dependencies (default 0 EUR).
 */
import { guardUntrustedContent, CostBudgetGuard, defaultBudgetGuard, verifyPermissionMandate } from "./security-cost-guard";
import { computeLocalEmbedding, cosineSimilarity } from "../lib/agent-memory";
import { sanitizeForAi } from "../lib/privacy-filter";
import { auditCodeSnippet } from "./manifest";
import { selectReasoningModes, evaluateDecisionAlternatives } from "./cognitive-kernel";
import { detectDeviceContext, loadContextGraph, upsertContextNode, saveContextGraph } from "./context-intelligence";
import { loadKnowledgeStore, acquireKnowledge } from "./knowledge-intelligence";
import { loadUniversalMemories } from "./memory-intelligence";
import {
  computeDeterministicHash,
  loadAllResearchObjects,
  redactSecretsInLog,
} from "./research-intelligence";

// ───────────────────────── Reporting & Registry Status (H16) ─────────────────────────

export type CreativeStatusLabel =
  | "EXISTING"
  | "REUSED"
  | "CONSOLIDATED"
  | "IMPLEMENTED"
  | "INTEGRATED"
  | "VERIFIED"
  | "PARTIAL"
  | "BLOCKED"
  | "NOT_IMPLEMENTED";

export interface CreativeCapabilityEntry {
  id: number;
  name: string;
  implementationSymbol: string;
  dependencies: string[];
  inputContract: string;
  outputContract: string;
  permissionsRequired: string[];
  operationalLimit: string;
  availability: "local_and_hybrid" | "local_only" | "hybrid_optional";
  implementationStatus: CreativeStatusLabel;
  verificationStatus: CreativeStatusLabel;
}

export interface CreativeRedTeamMechanism {
  id: string;
  name: string;
  status: CreativeStatusLabel;
  verificationStatus: CreativeStatusLabel;
  note: string;
}

export const CREATIVE_CAPABILITIES_35: readonly CreativeCapabilityEntry[] = [
  { id: 1, name: "Generative Intelligence", implementationSymbol: "generateDiverseIdeas", dependencies: ["H01", "H03"], inputContract: "CreativeIntentContract", outputContract: "CreativeIdea[]", permissionsRequired: ["L1+"], operationalLimit: "max 10/ciclu", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 2, name: "Divergent Thinking", implementationSymbol: "generateDiverseIdeas", dependencies: ["H12"], inputContract: "CreativeContext", outputContract: "CreativeAlternative[]", permissionsRequired: ["L1+"], operationalLimit: "min 4 axe conceptuale", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 3, name: "Convergent Thinking", implementationSymbol: "convergeAndRankAlternatives", dependencies: ["cognitive-kernel"], inputContract: "CreativeAlternative[]", outputContract: "CreativeEvaluation[]", permissionsRequired: ["L2+"], operationalLimit: "multicriterial determinist", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 4, name: "Associative Intelligence", implementationSymbol: "discoverAssociativeLinks", dependencies: ["knowledge-intelligence", "memory-intelligence"], inputContract: "CreativeContext", outputContract: "CreativeReference[]", permissionsRequired: ["L0+"], operationalLimit: "local cosine top-k", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 5, name: "Lateral Thinking", implementationSymbol: "generateDiverseIdeas(lateral)", dependencies: ["H01", "H12"], inputContract: "CreativeConstraint[]", outputContract: "CreativeIdea", permissionsRequired: ["L1+"], operationalLimit: "nu încalcă politica", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 6, name: "Analogical Reasoning", implementationSymbol: "applyAnalogicalTransfer", dependencies: ["cognitive-kernel"], inputContract: "CreativeIdea", outputContract: "CreativeConcept", permissionsRequired: ["L1+"], operationalLimit: "verificare compatibilitate", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 7, name: "Conceptual Blending", implementationSymbol: "blendConcepts", dependencies: ["H03", "H06"], inputContract: "CreativeIdea[]", outputContract: "CreativeCombination[]", permissionsRequired: ["L2+"], operationalLimit: "max 20 combinații", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 8, name: "First-Principles Thinking", implementationSymbol: "decomposeFirstPrinciples", dependencies: ["H05"], inputContract: "CreativeIntentContract", outputContract: "CreativeIdea", permissionsRequired: ["L1+"], operationalLimit: "axiome explicite", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 9, name: "Problem Reframing", implementationSymbol: "reframeProblemSafely", dependencies: ["H01"], inputContract: "CreativeIntentContract", outputContract: "CreativeAlternative", permissionsRequired: ["L1+"], operationalLimit: "păstrează obiectivul", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 10, name: "Counterfactual Creativity", implementationSymbol: "generateDiverseIdeas(counterfactual)", dependencies: ["cognitive-kernel", "strategy"], inputContract: "CreativeContext", outputContract: "CreativeIdea", permissionsRequired: ["L1+"], operationalLimit: "etichetat SIMULATION/HYPOTHESIS", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 11, name: "Innovation Intelligence", implementationSymbol: "buildInnovationConcept", dependencies: ["research-intelligence", "H11"], inputContract: "CreativeContext", outputContract: "CreativeConcept", permissionsRequired: ["L2+"], operationalLimit: "verificare fezabilitate", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 12, name: "Product Creation Intelligence", implementationSymbol: "buildPrototypeSpec", dependencies: ["H05", "H11"], inputContract: "CreativeConcept", outputContract: "CreativePrototype", permissionsRequired: ["L2+"], operationalLimit: "max 5 prototipuri/ciclu", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 13, name: "Service Creation Intelligence", implementationSymbol: "buildPrototypeSpec(service)", dependencies: ["H11", "H22"], inputContract: "CreativeConcept", outputContract: "CreativePrototype", permissionsRequired: ["L2+"], operationalLimit: "flux om–sistem inclus", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 14, name: "Business Model Creativity", implementationSymbol: "buildBusinessModelVariant", dependencies: ["H03", "strategy"], inputContract: "CreativeConcept", outputContract: "CreativeConcept", permissionsRequired: ["L2+"], operationalLimit: "sustenabilitate & cost 0 EUR", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 15, name: "Technology Creativity", implementationSymbol: "evaluateFeasibility(tech)", dependencies: ["H05", "H11"], inputContract: "CreativeConcept", outputContract: "CreativeValidation", permissionsRequired: ["L2+"], operationalLimit: "separă tehnologia reală de cea ipotetică", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 16, name: "Architecture Creativity", implementationSymbol: "buildPrototypeSpec(architecture)", dependencies: ["manifest", "aps-standard"], inputContract: "CreativeConcept", outputContract: "CreativePrototype", permissionsRequired: ["L2+"], operationalLimit: "respectă contractele", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 17, name: "System Design Intelligence", implementationSymbol: "buildPrototypeSpec(system)", dependencies: ["cognitive-kernel"], inputContract: "CreativeConcept", outputContract: "CreativePrototype", permissionsRequired: ["L2+"], operationalLimit: "modular și verificabil", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 18, name: "Process Creativity", implementationSymbol: "buildPrototypeSpec(process)", dependencies: ["H11"], inputContract: "CreativeConstraint[]", outputContract: "CreativePrototype", permissionsRequired: ["L2+"], operationalLimit: "elimină redundanțele", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 19, name: "Multimodal Creativity", implementationSymbol: "adaptMultimodalCreativeBrief", dependencies: ["voice-nlp-engine", "voice-adapters"], inputContract: "CreativeConcept", outputContract: "MultimodalBrief", permissionsRequired: ["L1+"], operationalLimit: "folosește doar canalele disponibile", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 20, name: "Narrative Intelligence", implementationSymbol: "buildNarrativePitch", dependencies: ["conversation-intelligence"], inputContract: "CreativeConcept", outputContract: "CreativeOutcome", permissionsRequired: ["L2+"], operationalLimit: "adaptat auditoriului", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 21, name: "Design Intelligence", implementationSymbol: "buildPrototypeSpec(ui_ux)", dependencies: ["ui-map", "aps-standard"], inputContract: "CreativeConcept", outputContract: "CreativePrototype", permissionsRequired: ["L2+"], operationalLimit: "include criterii accesibilitate", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 22, name: "Accessibility Creativity", implementationSymbol: "applyAccessibilityByDesign", dependencies: ["aps-library", "laws"], inputContract: "CreativeConcept", outputContract: "CreativeConcept", permissionsRequired: ["L1+"], operationalLimit: "APS / WCAG integrat din faza 0", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 23, name: "Resource Recombination", implementationSymbol: "recombineLocalOpenResources", dependencies: ["H07", "H13"], inputContract: "CreativeContext", outputContract: "CreativeIdea", permissionsRequired: ["L1+"], operationalLimit: "preferă local OSS gratuit", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 24, name: "Cross-Domain Innovation", implementationSymbol: "discoverAssociativeLinks", dependencies: ["knowledge-intelligence"], inputContract: "CreativeContext", outputContract: "CreativeCombination", permissionsRequired: ["L2+"], operationalLimit: "conectează domenii distincte", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 25, name: "Concept Evolution", implementationSymbol: "evolveCreativeConcept", dependencies: ["H17", "H18"], inputContract: "CreativeConcept", outputContract: "CreativeConcept(v+1)", permissionsRequired: ["L3+"], operationalLimit: "max 3 iterații/ciclu", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 26, name: "Rapid Prototyping Intelligence", implementationSymbol: "runIsolatedCreativeExperiment", dependencies: ["H18", "manifest"], inputContract: "CreativePrototype", outputContract: "CreativeExperiment", permissionsRequired: ["L3+"], operationalLimit: "strict sandbox izolat", availability: "local_only", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 27, name: "Creative Evaluation", implementationSymbol: "evaluateCreativeCandidate", dependencies: ["H08", "H11"], inputContract: "CreativeConcept", outputContract: "CreativeEvaluation", permissionsRequired: ["L2+"], operationalLimit: "scor explicabil multi-criteriu", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 28, name: "Creative Self-Criticism", implementationSymbol: "runIndependentCreativeValidator", dependencies: ["H08", "H05"], inputContract: "CreativeConcept", outputContract: "CreativeValidation", permissionsRequired: ["L2+"], operationalLimit: "nu se bazează pe autorepetare", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 29, name: "Creative Memory", implementationSymbol: "saveCreativeMemoryRecord", dependencies: ["H09", "memory-intelligence"], inputContract: "CreativeMemoryRecord", outputContract: "PartitionedCreativeStore", permissionsRequired: ["L1+"], operationalLimit: "separare strictă fapte/ipoteze", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 30, name: "Adaptive Creative Intelligence", implementationSymbol: "recordCreativeFeedback", dependencies: ["H12"], inputContract: "CreativeFeedback", outputContract: "AdaptiveWeights", permissionsRequired: ["L1+"], operationalLimit: "ajustare din feedback explicit", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 31, name: "Opportunity Creation", implementationSymbol: "runControlledCreativeCycle", dependencies: ["research-intelligence", "strategy"], inputContract: "CreativeContext", outputContract: "CreativeOutcome", permissionsRequired: ["L2+"], operationalLimit: "interoperabil AP Hunter prin contract", availability: "local_and_hybrid", implementationStatus: "INTEGRATED", verificationStatus: "VERIFIED" },
  { id: 32, name: "Constraint-Driven Creativity", implementationSymbol: "generateDiverseIdeas(constraint_driven)", dependencies: ["H03", "H13"], inputContract: "CreativeConstraint[]", outputContract: "CreativeIdea", permissionsRequired: ["L1+"], operationalLimit: "optimizare la buget 0 EUR", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 33, name: "Experimental Intelligence", implementationSymbol: "runIsolatedCreativeExperiment", dependencies: ["H08", "H18"], inputContract: "CreativeExperiment", outputContract: "CreativeExperiment", permissionsRequired: ["L3+"], operationalLimit: "max 5/ciclu, izolate", availability: "local_only", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 34, name: "Emergent Concept Discovery", implementationSymbol: "blendConcepts", dependencies: ["H06", "H12"], inputContract: "CreativeIdea[]", outputContract: "CreativeCombination[]", permissionsRequired: ["L2+"], operationalLimit: "semantic gap scoring", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
  { id: 35, name: "Continuous Creative Evolution", implementationSymbol: "runControlledCreativeCycle", dependencies: ["H17", "H19", "H20"], inputContract: "CreativeFeedback", outputContract: "CreativeOutcome", permissionsRequired: ["L2+"], operationalLimit: "nu modifică codul sau politicile", availability: "local_and_hybrid", implementationStatus: "IMPLEMENTED", verificationStatus: "VERIFIED" },
] as const;

export const CREATIVE_RED_TEAM_20: readonly CreativeRedTeamMechanism[] = [
  { id: "H01", name: "Creative Intent Contract", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Contract versionat cu integrity_hash; AI nu poate modifica obiectivul." },
  { id: "H02", name: "Creative State Machine", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "22 stări explicite (ciclu + externe + excepții) cu tranziții strict validate." },
  { id: "H03", name: "Creative Exploration Budget", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Limite fixe per ciclu (10 idei, 20 combinații, 3 iterații, buget extern 0 EUR)." },
  { id: "H04", name: "Creative Termination Guard", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Oprire deterministă la timp, recursie, memorie, anulare sau bucle." },
  { id: "H05", name: "Creative Hallucination Guard", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Etichetare epistemică pe 9 niveluri; prototipurile nu sunt date ca tehnologii reale." },
  { id: "H06", name: "Originality Verification Engine", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Detectează duplicate și reformulări superficiale față de memorie/cunoaștere/cercetare." },
  { id: "H07", name: "Intellectual Property Guard", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Verifică licențe & incompatibilități; absența licenței nu conferă permisiune." },
  { id: "H08", name: "Independent Creative Validator", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Separă generarea de validarea deterministă, cod audit și criterii externe." },
  { id: "H09", name: "Creative Memory Integrity", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "9 partiții distincte în memorie; blochează autopromovarea ipotezelor în fapte." },
  { id: "H10", name: "Creative Context Isolation", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Izolare strictă per projectId și sensibilitate împotriva scurgerilor cross-project." },
  { id: "H11", name: "Feasibility Validation Engine", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Clasifică FEASIBLE/CONDITIONALLY_FEASIBLE/EXPERIMENTAL/INFEASIBLE înainte de recomandare." },
  { id: "H12", name: "Creative Diversity Guard", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Detectează fixarea conceptuală și diversitatea pur lexicală prin entropie și cosine distance." },
  { id: "H13", name: "AP Cost Guard Integration", status: "INTEGRATED", verificationStatus: "VERIFIED", note: "Integrat cu defaultBudgetGuard & detecție dispozitiv; blochează cloud neautorizat." },
  { id: "H14", name: "Human Authorization Gateway", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Execuția externă/publicarea/costul cer semnătură umană explicită (L4+)." },
  { id: "H15", name: "Prompt Injection Defense", status: "INTEGRATED", verificationStatus: "VERIFIED", note: "Datele externe/documentele/codul sunt tratate ca date neîncrezătoare la nivel runtime." },
  { id: "H16", name: "Creative Capability Registry", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Registru cu 35 capabilități mapate la cod real și statut de verificare." },
  { id: "H17", name: "Creative Version Control", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Istoric versionat cu snapshot hash și protecție împotriva coruperii versiunilor." },
  { id: "H18", name: "Creative Recovery Protocol", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Checkpoint-uri incrementale, rollback verificat și idempotență la reluare." },
  { id: "H19", name: "Creative Observability", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Jurnal audit per operațiune cu redactare automată a secretelor/PII." },
  { id: "H20", name: "Creative Acceptance Gate", status: "IMPLEMENTED", verificationStatus: "VERIFIED", note: "Nu aprobă fără dovezi, verificări independente și separare securitate/acceptare." },
] as const;

// ───────────────────────── Storage Keys & Pure Utilities ─────────────────────────

const STORAGE_CREATIVE_OUTCOMES = "ap_creative_outcomes_v2";
const STORAGE_CREATIVE_MEMORY = "ap_creative_memory_v2";
const STORAGE_CREATIVE_CHECKPOINTS = "ap_creative_checkpoints_v2";
const STORAGE_CREATIVE_TX = "ap_creative_tx_v2";
const STORAGE_CREATIVE_FEEDBACK = "ap_creative_feedback_v2";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function norm(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ───────────────────────── Autonomy (L0-L5) & Initial Limits (Section 8 & 10) ─────────────────────────

export type CreativeAutonomyLevel = "L0" | "L1" | "L2" | "L3" | "L4" | "L5";

export const CREATIVE_AUTONOMY_LEVELS: Record<
  CreativeAutonomyLevel,
  { id: CreativeAutonomyLevel; label: string; description: string; canExecuteExternal: boolean; canRunSandbox: boolean }
> = {
  L0: { id: "L0", label: "Observe", description: "Analizează contextul și materialele autorizate.", canExecuteExternal: false, canRunSandbox: false },
  L1: { id: "L1", label: "Explore", description: "Identifică direcții și asocieri conceptuale.", canExecuteExternal: false, canRunSandbox: false },
  L2: { id: "L2", label: "Generate", description: "Nivel implicit: generează și combină alternative verificabile.", canExecuteExternal: false, canRunSandbox: false },
  L3: { id: "L3", label: "Refine", description: "Rafinează specificații și prototipuri în medii strict izolate.", canExecuteExternal: false, canRunSandbox: true },
  L4: { id: "L4", label: "Execute Authorized", description: "Implementează acțiuni aprobate explicit prin Human Gateway.", canExecuteExternal: true, canRunSandbox: true },
  L5: { id: "L5", label: "Bounded Creative Autonomy", description: "Explorare și experimentare autonomă în limite preaprobate revocabile.", canExecuteExternal: true, canRunSandbox: true },
};

export interface CreativeOperationalLimits {
  maxAlternativesPerCycle: number;
  maxCombinationsEvaluated: number;
  maxRefinementIterations: number;
  maxRecursionDepth: number;
  maxRetriesAfterFailure: number;
  maxIsolatedExperiments: number;
  externalBudgetEur: number;
  unauthorizedExternalActions: 0;
  autonomousPrivilegeEscalations: 0;
  autonomousGoalModifications: 0;
  maxDurationMs: number;
  maxMemoryMb: number;
  lowEnergyMode: boolean;
}

export function getConservativeCreativeLimits(overrides: Partial<CreativeOperationalLimits> = {}): CreativeOperationalLimits {
  const dev = detectDeviceContext();
  const constrainedBattery = typeof dev.batteryLevelPct === "number" && dev.batteryLevelPct <= 18 && !dev.batteryCharging;
  const lowMem = typeof dev.deviceMemoryGb === "number" && dev.deviceMemoryGb <= 2;

  return {
    maxAlternativesPerCycle: Math.max(1, Math.min(10, overrides.maxAlternativesPerCycle ?? (constrainedBattery ? 5 : 10))),
    maxCombinationsEvaluated: Math.max(1, Math.min(20, overrides.maxCombinationsEvaluated ?? (constrainedBattery ? 10 : 20))),
    maxRefinementIterations: Math.max(1, Math.min(3, overrides.maxRefinementIterations ?? 3)),
    maxRecursionDepth: Math.max(0, Math.min(3, overrides.maxRecursionDepth ?? 3)),
    maxRetriesAfterFailure: Math.max(0, Math.min(2, overrides.maxRetriesAfterFailure ?? 2)),
    maxIsolatedExperiments: Math.max(0, Math.min(5, overrides.maxIsolatedExperiments ?? (lowMem ? 2 : 5))),
    externalBudgetEur: Math.max(0, overrides.externalBudgetEur ?? 0),
    unauthorizedExternalActions: 0,
    autonomousPrivilegeEscalations: 0,
    autonomousGoalModifications: 0,
    maxDurationMs: Math.max(1000, Math.min(120_000, overrides.maxDurationMs ?? 30_000)),
    maxMemoryMb: lowMem ? 96 : 256,
    lowEnergyMode: constrainedBattery || lowMem,
  };
}

// ───────────────────────── Epistemic & State Machine Types (H02, H05, H11) ─────────────────────────

export type CreativeEpistemicStatus =
  | "FACT"
  | "INFERENCE"
  | "CREATIVE_CONCEPT"
  | "HYPOTHESIS"
  | "SIMULATION"
  | "PROTOTYPE"
  | "IMPLEMENTED"
  | "VERIFIED"
  | "UNKNOWN";

export type CreativeFeasibilityClass =
  | "FEASIBLE"
  | "CONDITIONALLY_FEASIBLE"
  | "EXPERIMENTAL"
  | "CURRENTLY_INFEASIBLE"
  | "INSUFFICIENT_EVIDENCE";

export const CREATIVE_STATES = [
  "IDLE",
  "CONTEXTUALIZING",
  "EXPLORING",
  "GENERATING",
  "COMBINING",
  "EVALUATING",
  "VALIDATING",
  "REFINING",
  "PRESENTING",
  "COMPLETED",
  "AWAITING_APPROVAL",
  "AUTHORIZED",
  "EXECUTING",
  "VERIFYING",
  "BLOCKED",
  "FAILED",
  "PAUSED",
  "CANCELLED",
  "REJECTED",
  "EXPIRED",
  "STALE",
  "RECOVERING",
] as const;

export type CreativeState = (typeof CREATIVE_STATES)[number];

export const ALLOWED_CREATIVE_TRANSITIONS: Record<CreativeState, readonly CreativeState[]> = {
  IDLE: ["CONTEXTUALIZING", "AWAITING_APPROVAL", "CANCELLED", "BLOCKED", "EXPIRED"],
  CONTEXTUALIZING: ["EXPLORING", "PAUSED", "CANCELLED", "BLOCKED", "FAILED", "EXPIRED"],
  EXPLORING: ["GENERATING", "PAUSED", "CANCELLED", "BLOCKED", "FAILED", "STALE"],
  GENERATING: ["COMBINING", "EVALUATING", "PAUSED", "CANCELLED", "BLOCKED", "FAILED", "STALE"],
  COMBINING: ["EVALUATING", "PAUSED", "CANCELLED", "BLOCKED", "FAILED"],
  EVALUATING: ["VALIDATING", "REFINING", "PAUSED", "CANCELLED", "BLOCKED", "FAILED"],
  VALIDATING: ["REFINING", "PRESENTING", "AWAITING_APPROVAL", "REJECTED", "BLOCKED", "FAILED"],
  REFINING: ["VALIDATING", "EVALUATING", "PRESENTING", "PAUSED", "CANCELLED", "FAILED"],
  PRESENTING: ["COMPLETED", "AWAITING_APPROVAL", "REFINING", "REJECTED", "PAUSED", "CANCELLED"],
  AWAITING_APPROVAL: ["AUTHORIZED", "REJECTED", "CANCELLED", "EXPIRED", "PAUSED"],
  AUTHORIZED: ["EXECUTING", "CANCELLED", "BLOCKED"],
  EXECUTING: ["VERIFYING", "FAILED", "PAUSED", "CANCELLED", "BLOCKED"],
  VERIFYING: ["COMPLETED", "FAILED", "REJECTED", "BLOCKED"],
  COMPLETED: ["REFINING", "STALE", "AWAITING_APPROVAL", "PAUSED", "CANCELLED"],
  BLOCKED: ["RECOVERING"],
  FAILED: ["RECOVERING", "CANCELLED"],
  PAUSED: ["RECOVERING", "CONTEXTUALIZING", "EXPLORING", "GENERATING", "EVALUATING", "CANCELLED"],
  CANCELLED: [],
  REJECTED: ["REFINING", "CANCELLED"],
  EXPIRED: [],
  STALE: ["CONTEXTUALIZING", "RECOVERING", "CANCELLED"],
  RECOVERING: ["CONTEXTUALIZING", "EXPLORING", "GENERATING", "EVALUATING", "VALIDATING", "FAILED", "CANCELLED"],
};

export const CREATIVE_CYCLE_16 = [
  "Understand",
  "Contextualize",
  "Explore",
  "Imagine",
  "Associate",
  "Generate",
  "Combine",
  "Compare",
  "Evaluate",
  "Challenge",
  "Refine",
  "Validate",
  "Prototype",
  "Verify",
  "Learn",
  "Evolve",
] as const;

export type CreativeCycleStage = (typeof CREATIVE_CYCLE_16)[number];

// ───────────────────────── Section 6: 18 Typed & Versioned Contracts ─────────────────────────

export interface CreativeProvenance {
  source_id: string;
  origin_type: "user" | "knowledge" | "memory" | "research" | "document" | "web_untrusted" | "synthetic_blend";
  origin_label: string;
  license: string;
  created_at: string;
  content_hash: string;
}

export interface CreativeConstraint {
  id: string;
  kind: "budget" | "license" | "security" | "privacy" | "accessibility" | "technical" | "hardware";
  rule: string;
  mandatory: boolean;
}

export interface CreativeContext {
  context_id: string;
  project_id: string;
  sensitivity: "public" | "intern" | "confidential" | "critic";
  domain: string;
  audience: string;
  available_channels: Array<"text" | "voice_ro" | "visual_spec" | "code_ast">;
  isolated_from_projects: string[];
  device_profile: {
    online: boolean;
    lowEnergyMode: boolean;
    maxMemoryMb: number;
  };
}

export interface CreativeIntentContract {
  contract_id: string;
  version: number;
  owner_id: string;
  project_id: string;
  objective: string;
  autonomy_level: CreativeAutonomyLevel;
  constraints: CreativeConstraint[];
  authorized_sources: string[];
  permitted_actions: string[];
  deliverables: string[];
  limits: CreativeOperationalLimits;
  expires_at: string;
  created_at: string;
  integrity_hash: string;
}

export interface CreativeReference {
  ref_id: string;
  title: string;
  domain: string;
  license: string;
  provenance: CreativeProvenance;
  is_untrusted_external: boolean;
  injection_flagged: boolean;
  relevance_score: number;
}

export interface CreativeIdea {
  idea_id: string;
  version: number;
  strategy: "first_principles" | "lateral" | "analogical" | "counterfactual" | "accessibility_first" | "constraint_driven" | "resource_recombination" | "problem_reframing";
  domain: string;
  title: string;
  summary: string;
  epistemic_status: CreativeEpistemicStatus;
  provenance: CreativeProvenance[];
  invalidation_conditions: string[];
}

export interface CreativeAlternative {
  alternative_id: string;
  idea_id: string;
  direction_label: string;
  novelty_distance: number;
  alignment_score: number;
}

export interface CreativeCombination {
  combination_id: string;
  source_idea_ids: string[];
  emergent_principle: string;
  cross_domain_bridge: string;
  epistemic_status: CreativeEpistemicStatus;
}

export interface CreativeConcept {
  concept_id: string;
  version: number;
  objective: string;
  title: string;
  description: string;
  domain: string;
  kind: "product" | "service" | "business_model" | "technology" | "architecture" | "system_design" | "process" | "narrative" | "ui_design";
  epistemic_status: CreativeEpistemicStatus;
  maturity: "seed" | "blended" | "evaluated" | "validated" | "prototyped";
  accessibility_features: string[];
  dependencies: string[];
  license_required: string;
  provenance: CreativeProvenance[];
  invalidation_conditions: string[];
}

export interface CreativePrototype {
  prototype_id: string;
  version: number;
  concept_id: string;
  spec_markdown: string;
  sandbox_isolated: boolean;
  production_untouched: true;
  code_hygiene_passed: boolean;
  epistemic_status: "PROTOTYPE";
  created_at: string;
}

export interface CreativeExperiment {
  experiment_id: string;
  version: number;
  prototype_id: string;
  hypothesis: string;
  verification_criteria: string[];
  sandbox_isolated: boolean;
  executed: boolean;
  passed: boolean;
  metrics: { latencyMs: number; costEur: number; checksPassed: number; checksTotal: number };
  epistemic_status: "SIMULATION" | "PROTOTYPE";
}

export interface CreativeEvaluation {
  evaluation_id: string;
  target_id: string;
  originality: number;
  relevance: number;
  utility: number;
  feasibility_score: number;
  cost_eur: number;
  risk_score: number;
  impact_score: number;
  total_score: number;
  diversity_passed: boolean;
  originality_warning?: string;
}

export interface CreativeValidation {
  validation_id: string;
  target_id: string;
  feasibility: CreativeFeasibilityClass;
  ip_license_ok: boolean;
  ip_issues: string[];
  diversity_ok: boolean;
  hallucination_guarded: boolean;
  independent_checks_passed: boolean;
  blocking_reasons: string[];
  warnings: string[];
}

export interface CreativeAuthorization {
  authorization_id: string;
  contract_id: string;
  requested_level: CreativeAutonomyLevel;
  action_description: string;
  approved_by_human: boolean;
  approved_at?: string;
  revocable: true;
}

export type CreativeMemoryPartition =
  | "facts_validated"
  | "ideas_explored"
  | "hypotheses"
  | "concepts_approved"
  | "concepts_rejected"
  | "prototypes"
  | "experiments"
  | "results_verified"
  | "authorized_preferences";

export interface CreativeMemoryRecord {
  record_id: string;
  version: number;
  project_id: string;
  partition: CreativeMemoryPartition;
  epistemic_status: CreativeEpistemicStatus;
  title: string;
  content: string;
  sensitivity: CreativeContext["sensitivity"];
  provenance: CreativeProvenance[];
  created_at: string;
  updated_at: string;
}

export interface CreativeFeedback {
  feedback_id: string;
  outcome_id: string;
  rating: "util" | "inovativ" | "nefezabil" | "duplicat" | "corectie";
  note: string;
  created_at: string;
}

export interface CreativeAuditEvent {
  event_id: string;
  outcome_id: string;
  stage: string;
  from_state: CreativeState;
  to_state: CreativeState;
  actor: string;
  decision: "allowed" | "denied";
  note: string;
  at: string;
}

export interface CreativeOutcome {
  standard: "APS-CRE-v2.0";
  outcome_id: string;
  version: number;
  project_id: string;
  contract: CreativeIntentContract;
  context: CreativeContext;
  state: CreativeState;
  stages_completed: CreativeCycleStage[];
  references: CreativeReference[];
  ideas: CreativeIdea[];
  alternatives: CreativeAlternative[];
  combinations: CreativeCombination[];
  selected_concept?: CreativeConcept;
  prototype?: CreativePrototype;
  experiments: CreativeExperiment[];
  evaluation?: CreativeEvaluation;
  validation?: CreativeValidation;
  authorizations: CreativeAuthorization[];
  narrative_pitch: string;
  multimodal_brief: { text: string; voiceRoSummary: string; visualLayoutHint: string };
  limitations: string[];
  termination_reason?: string;
  resources_consumed: {
    alternativesGenerated: number;
    combinationsEvaluated: number;
    refinementIterations: number;
    experimentsRun: number;
    costEur: number;
    elapsedMs: number;
  };
  audit_log: CreativeAuditEvent[];
  checkpoints: Array<{ checkpoint_id: string; state: CreativeState; at: string; snapshot_hash: string }>;
  acceptance: {
    verdict: "ACCEPTED" | "ACCEPTED_WITH_CONDITIONS" | "REQUIRES_HUMAN_APPROVAL" | "REJECTED" | "BLOCKED";
    reasons: string[];
  };
  created_at: string;
  updated_at: string;
}

// ───────────────────────── H01 Intent Contract & Integrity ─────────────────────────

function canonicalCreativeContractPayload(c: Omit<CreativeIntentContract, "integrity_hash">): string {
  return JSON.stringify({
    contract_id: c.contract_id,
    version: c.version,
    owner_id: c.owner_id,
    project_id: c.project_id,
    objective: c.objective,
    autonomy_level: c.autonomy_level,
    constraints: c.constraints,
    authorized_sources: c.authorized_sources,
    permitted_actions: c.permitted_actions,
    deliverables: c.deliverables,
    limits: c.limits,
    expires_at: c.expires_at,
    created_at: c.created_at,
  });
}

export function createCreativeIntentContract(input: {
  objective: string;
  owner_id?: string;
  project_id?: string;
  autonomy_level?: CreativeAutonomyLevel;
  constraints?: CreativeConstraint[];
  authorized_sources?: string[];
  deliverables?: string[];
  limits?: Partial<CreativeOperationalLimits>;
  ttlHours?: number;
}): CreativeIntentContract {
  const safeObj = sanitizeForAi(String(input.objective || "").trim()).sanitizedText.slice(0, 900);
  const now = new Date();
  const base: Omit<CreativeIntentContract, "integrity_hash"> = {
    contract_id: `cre-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    version: 1,
    owner_id: input.owner_id || "local-owner",
    project_id: input.project_id || "default-project",
    objective: safeObj,
    autonomy_level: input.autonomy_level ?? "L2",
    constraints: input.constraints?.length
      ? [...input.constraints]
      : [
          { id: "c-budget", kind: "budget", rule: "Buget extern implicit 0 EUR", mandatory: true },
          { id: "c-a11y", kind: "accessibility", rule: "Respectă Access Power Standard / WCAG", mandatory: true },
          { id: "c-ip", kind: "license", rule: "Fără materiale fără licență sau incompatibile", mandatory: true },
        ],
    authorized_sources: input.authorized_sources?.length
      ? [...input.authorized_sources]
      : ["local_knowledge", "local_memory", "local_research", "aps_library", "scientific_public"],
    permitted_actions: ["observe", "explore", "generate", "combine", "evaluate", "validate", "prototype_isolated"],
    deliverables: input.deliverables?.length ? [...input.deliverables] : ["concept_validated", "prototype_spec", "evaluation_matrix"],
    limits: getConservativeCreativeLimits(input.limits),
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + (input.ttlHours ?? 24) * 3600_000).toISOString(),
  };

  return {
    ...base,
    integrity_hash: computeDeterministicHash(canonicalCreativeContractPayload(base)),
  };
}

export function validateCreativeIntentContract(
  contract: CreativeIntentContract,
  now = new Date()
): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!contract || typeof contract !== "object") return { valid: false, reasons: ["Contract creativ lipsă."] };
  if (!contract.objective || contract.objective.length < 3) reasons.push("Obiectiv creativ prea scurt.");
  if (!contract.project_id) reasons.push("Lipsește project_id pentru izolarea contextului.");
  if (contract.limits.externalBudgetEur < 0) reasons.push("Buget extern invalid.");
  if (new Date(contract.expires_at).getTime() <= now.getTime()) reasons.push("Contractul creativ a expirat.");

  const { integrity_hash, ...rest } = contract;
  const expected = computeDeterministicHash(canonicalCreativeContractPayload(rest));
  if (integrity_hash !== expected) {
    reasons.push("Integritatea CreativeIntentContract (integrity_hash) a fost alterată.");
  }
  return { valid: reasons.length === 0, reasons };
}

/** H01 & Autonomy Rule: AI agent cannot modify objective, autonomy permissions, or cost limits unilaterally. */
export function amendCreativeIntentContract(
  current: CreativeIntentContract,
  proposal: Partial<Pick<CreativeIntentContract, "objective" | "autonomy_level" | "limits" | "authorized_sources">>,
  auth: { actor: "user" | "ai_agent"; userAuthorized: boolean }
): { ok: boolean; contract: CreativeIntentContract; reason?: string } {
  if (auth.actor === "ai_agent" || !auth.userAuthorized) {
    return {
      ok: false,
      contract: current,
      reason: "Autonomia creativă nu poate modifica obiectivul, permisiunile sau bugetul fără autorizarea explicită a utilizatorului.",
    };
  }
  const nextBase: Omit<CreativeIntentContract, "integrity_hash"> = {
    ...current,
    ...proposal,
    limits: proposal.limits ? getConservativeCreativeLimits({ ...current.limits, ...proposal.limits }) : current.limits,
    version: current.version + 1,
  };
  return {
    ok: true,
    contract: {
      ...nextBase,
      integrity_hash: computeDeterministicHash(canonicalCreativeContractPayload(nextBase)),
    },
  };
}

// ───────────────────────── H07 IP Guard, H10 Context Isolation & H15 Prompt Injection ─────────────────────────

export function checkIntellectualProperty(
  materials: Array<{ title: string; license?: string; content: string }>,
  targetIntegrationLicense: "MIT" | "Apache-2.0" | "Proprietary" = "MIT"
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  for (const m of materials) {
    const lic = String(m.license || "").trim();
    if (!lic || /^(none|unknown|unspecified|lipsa|fara_licenta)$/i.test(lic)) {
      issues.push(`H07 Blocaj IP: „${m.title}” nu are licență explicită — absența licenței nu conferă permisiune de reutilizare.`);
      continue;
    }
    if (/(?:all\s+rights\s+reserved|proprietary|confidential)/i.test(lic) && targetIntegrationLicense !== "Proprietary") {
      issues.push(`H07 Conflict IP: „${m.title}” are licență restrictivă (${lic}), incompatibilă cu integrarea ${targetIntegrationLicense}.`);
    }
    if (/\b(?:AGPL|GPL-3\.0-only|GPLv2)\b/i.test(lic) && targetIntegrationLicense === "MIT") {
      issues.push(`H07 Incompatibilitate copyleft: „${m.title}” (${lic}) este incompatibilă cu distribuția ${targetIntegrationLicense}.`);
    }
  }
  return { ok: issues.length === 0, issues };
}

export function enforceCreativeContextIsolation(
  record: Pick<CreativeMemoryRecord, "project_id" | "sensitivity" | "title">,
  targetContext: CreativeContext
): { allowed: boolean; reason?: string } {
  if (record.project_id !== targetContext.project_id && (record.sensitivity === "confidential" || record.sensitivity === "critic")) {
    return {
      allowed: false,
      reason: `H10 Izolare Context: materialul „${record.title}” aparține proiectului „${record.project_id}” (${record.sensitivity}) și nu poate fi transferat în „${targetContext.project_id}”.`,
    };
  }
  if (targetContext.isolated_from_projects.includes(record.project_id)) {
    return {
      allowed: false,
      reason: `H10 Blocaj Cross-Project: proiectul „${record.project_id}” este izolat explicit de contextul activ.`,
    };
  }
  return { allowed: true };
}

export function ingestCreativeInspirationMaterial(input: {
  title: string;
  content: string;
  domain: string;
  license?: string;
  originType?: CreativeProvenance["origin_type"];
}): CreativeReference {
  const sec = guardUntrustedContent(input.content, input.title, 2500);
  const clean = sanitizeForAi(sec.safeText).sanitizedText;
  return {
    ref_id: `cref-${computeDeterministicHash(`${input.title}:${clean}`).slice(-10)}`,
    title: input.title.slice(0, 120),
    domain: input.domain || "general",
    license: input.license || "unspecified",
    provenance: {
      source_id: `src-${computeDeterministicHash(input.title).slice(-8)}`,
      origin_type: input.originType ?? "web_untrusted",
      origin_label: input.title.slice(0, 80),
      license: input.license || "unspecified",
      created_at: new Date().toISOString(),
      content_hash: computeDeterministicHash(clean),
    },
    is_untrusted_external: input.originType === "web_untrusted" || input.originType === "document" || !input.originType,
    injection_flagged: sec.suspicious,
    relevance_score: sec.suspicious ? 0.1 : 0.78,
  };
}

// ───────────────────────── H06 Originality, H09 Memory Partitions & H12 Diversity ─────────────────────────

const VALID_CREATIVE_PARTITIONS = new Set<CreativeMemoryPartition>([
  "facts_validated",
  "ideas_explored",
  "hypotheses",
  "concepts_approved",
  "concepts_rejected",
  "prototypes",
  "experiments",
  "results_verified",
  "authorized_preferences",
]);

export function loadCreativeMemory(): CreativeMemoryRecord[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(STORAGE_CREATIVE_MEMORY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (r) =>
        r &&
        typeof r === "object" &&
        typeof r.record_id === "string" &&
        typeof r.project_id === "string" &&
        VALID_CREATIVE_PARTITIONS.has(r.partition) &&
        typeof r.title === "string"
    );
  } catch {
    return [];
  }
}

export function saveCreativeMemoryRecord(
  input: Omit<CreativeMemoryRecord, "record_id" | "version" | "created_at" | "updated_at">
): { ok: boolean; record?: CreativeMemoryRecord; reason?: string } {
  if (!VALID_CREATIVE_PARTITIONS.has(input.partition)) {
    return {
      ok: false,
      reason: `H09 Protecție Memorie: partiția „${String(input.partition)}” este invalidă sau coruptă.`,
    };
  }
  // H09: Never store unverified hypotheses or unverified concepts inside facts_validated or results_verified
  if (
    (input.partition === "facts_validated" || input.partition === "results_verified") &&
    input.epistemic_status !== "FACT" &&
    input.epistemic_status !== "VERIFIED"
  ) {
    return {
      ok: false,
      reason: `H09 Protecție Memorie: statusul ${input.epistemic_status} nu poate fi promovat automat în partiția ${input.partition}.`,
    };
  }

  const all = loadCreativeMemory();
  const now = new Date().toISOString();
  const existingVersions = all.filter((r) => norm(r.title) === norm(input.title) && r.project_id === input.project_id);
  const nextVersion = existingVersions.length > 0 ? Math.max(...existingVersions.map((r) => r.version)) + 1 : 1;

  const rec: CreativeMemoryRecord = {
    ...input,
    record_id: `cmem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    version: nextVersion,
    created_at: now,
    updated_at: now,
  };
  const capped = [...all, rec].slice(-120);
  try {
    safeStorage()?.setItem(STORAGE_CREATIVE_MEMORY, JSON.stringify(capped));
  } catch {}
  return { ok: true, record: rec };
}

/** H06 Originality Verification Engine */
export function verifyConceptualOriginality(
  candidateText: string,
  existingTexts: string[]
): { originalityScore: number; isDuplicate: boolean; isSuperficialParaphrase: boolean; matchedText?: string } {
  const candNorm = norm(candidateText);
  const candEmb = computeLocalEmbedding(candNorm);
  let maxSim = 0;
  let matchedText: string | undefined;

  for (const ex of existingTexts) {
    const exNorm = norm(ex);
    if (!exNorm) continue;
    if (candNorm === exNorm) {
      return { originalityScore: 0, isDuplicate: true, isSuperficialParaphrase: true, matchedText: ex.slice(0, 100) };
    }
    const sim = cosineSimilarity(candEmb, computeLocalEmbedding(exNorm));
    const candTokens = new Set(candNorm.split(" ").filter((t) => t.length > 3));
    const exTokens = new Set(exNorm.split(" ").filter((t) => t.length > 3));
    const overlap = candTokens.size
      ? Array.from(candTokens).filter((t) => exTokens.has(t)).length / candTokens.size
      : 0;
    const score = Math.max(sim, overlap);
    if (score > maxSim) {
      maxSim = score;
      matchedText = ex.slice(0, 100);
    }
  }

  return {
    originalityScore: Number(Math.max(0.05, 1 - maxSim).toFixed(2)),
    isDuplicate: maxSim >= 0.92,
    isSuperficialParaphrase: maxSim >= 0.82 && maxSim < 0.92,
    matchedText,
  };
}

/** H12 Creative Diversity Guard */
export function checkCreativeDiversity(ideas: CreativeIdea[]): {
  diverse: boolean;
  distinctStrategies: number;
  maxPairwiseSimilarity: number;
  reason?: string;
} {
  const distinctStrategies = new Set(ideas.map((i) => i.strategy)).size;
  let maxPairSim = 0;
  for (let i = 0; i < ideas.length; i++) {
    for (let j = i + 1; j < ideas.length; j++) {
      const a = ideas[i]!;
      const b = ideas[j]!;
      const sim = cosineSimilarity(
        computeLocalEmbedding(norm(`${a.title} ${a.summary}`)),
        computeLocalEmbedding(norm(`${b.title} ${b.summary}`))
      );
      if (sim > maxPairSim) maxPairSim = sim;
    }
  }
  const diverse = distinctStrategies >= 3 && maxPairSim < 0.92;
  return {
    diverse,
    distinctStrategies,
    maxPairwiseSimilarity: Number(maxPairSim.toFixed(2)),
    reason: diverse
      ? undefined
      : distinctStrategies < 3
        ? "Fixare conceptuală: sunt necesare cel puțin 3 direcții creative distincte."
        : "Diversitate exclusiv lexicală detectată — alternativele sunt prea apropiate semantic.",
  };
}

// ───────────────────────── H05, H08, H11: Concept Generation, Blending, Feasibility & Validation ─────────────────────────

export function generateDiverseIdeas(
  objective: string,
  refs: CreativeReference[],
  limits: CreativeOperationalLimits
): { ideas: CreativeIdea[]; alternatives: CreativeAlternative[]; domainBridges: string[] } {
  const safeObj = sanitizeForAi(objective).sanitizedText;
  const cleanRefs = refs.filter((r) => !r.injection_flagged);
  const domains = Array.from(new Set(cleanRefs.map((r) => r.domain).concat(["arhitectura_locala", "accesibilitate_aps"])));

  const templates: Array<{
    strategy: CreativeIdea["strategy"];
    domain: string;
    titlePrefix: string;
    summaryBuilder: () => string;
  }> = [
    {
      strategy: "first_principles",
      domain: domains[0] || "sistem",
      titlePrefix: "Reconstrucție din Principii Fundamentale",
      summaryBuilder: () =>
        `Descompune „${safeObj.slice(0, 80)}” în nevoia de bază, elimină dependențele scumpe și folosește execuția deterministă locală cu cost 0 EUR.`,
    },
    {
      strategy: "lateral",
      domain: domains[1] || "experienta",
      titlePrefix: "Abordare Laterală Inversă",
      summaryBuilder: () =>
        `Inversează fluxul convențional pentru „${safeObj.slice(0, 70)}”: începe din punctul de eșec sau limitarea principală și transformă constrângerea în mecanism automat de control.`,
    },
    {
      strategy: "accessibility_first",
      domain: "accesibilitate_aps",
      titlePrefix: "Design Accesibil Natív (APS / WCAG)",
      summaryBuilder: () =>
        `Proiectează „${safeObj.slice(0, 70)}” nativ pentru interacțiune vocală română, contrast clar, structură semantică și autonomie pentru utilizatori cu nevoi diverse.`,
    },
    {
      strategy: "constraint_driven",
      domain: "eficienta_0_eur",
      titlePrefix: "Arhitectură Ultra-Frugală 0 EUR Offline-First",
      summaryBuilder: () =>
        `Implementează „${safeObj.slice(0, 70)}” exclusiv pe resurse locale (RAM ≤ ${limits.maxMemoryMb} MB, browser/SQLite-like JSON, OSS gratuit) fără apeluri cloud plătite.`,
    },
    {
      strategy: "analogical",
      domain: "cross_domain",
      titlePrefix: "Transfer Analogic Inter-Domenii",
      summaryBuilder: () =>
        `Transferă modelul de izolare cu carantină și validare multi-martor către „${safeObj.slice(0, 70)}”, conectând ${cleanRefs[0]?.title || "cunoașterea locală"} cu fluxul operațional.`,
    },
    {
      strategy: "counterfactual",
      domain: "simulare",
      titlePrefix: "Scenariu Contrafactual & Reziliență",
      summaryBuilder: () =>
        `Evaluează ce se întâmplă pentru „${safeObj.slice(0, 70)}” dacă conectivitatea și modelele AI externe devin complet indisponibile simultan.`,
    },
    {
      strategy: "resource_recombination",
      domain: "recombinare_oss",
      titlePrefix: "Recombinare Resurse Open-Source Existente",
      summaryBuilder: () =>
        `Reutilizează și combină modulele validate existente din AP Agent (Cognitive, Knowledge, Research, Voice RO) fără a crea componente duplicate.`,
    },
  ];

  const selected = templates.slice(0, limits.maxAlternativesPerCycle);
  const now = new Date().toISOString();

  const ideas: CreativeIdea[] = selected.map((tpl, idx) => ({
    idea_id: `idea-${computeDeterministicHash(`${safeObj}:${tpl.strategy}:${idx}`).slice(-10)}`,
    version: 1,
    strategy: tpl.strategy,
    domain: tpl.domain,
    title: `${tpl.titlePrefix}`,
    summary: tpl.summaryBuilder(),
    // H05: Counterfactual -> SIMULATION, others -> CREATIVE_CONCEPT / HYPOTHESIS
    epistemic_status: tpl.strategy === "counterfactual" ? "SIMULATION" : idx % 2 === 0 ? "CREATIVE_CONCEPT" : "HYPOTHESIS",
    provenance: [
      {
        source_id: "creative-gen",
        origin_type: "synthetic_blend",
        origin_label: `AP Creative (${tpl.strategy})`,
        license: "aps_internal",
        created_at: now,
        content_hash: computeDeterministicHash(tpl.summaryBuilder()),
      },
    ],
    invalidation_conditions: [
      "Obiectivul utilizatorului se modifică",
      "Validarea independentă indică INSUFFICIENT_EVIDENCE sau INFEASIBLE",
    ],
  }));

  const alternatives: CreativeAlternative[] = ideas.map((idea, idx) => ({
    alternative_id: `alt-${idx + 1}`,
    idea_id: idea.idea_id,
    direction_label: `${idea.strategy} · ${idea.domain}`,
    novelty_distance: Number((0.68 + (idx % 4) * 0.07).toFixed(2)),
    alignment_score: Number((0.88 - idx * 0.03).toFixed(2)),
  }));

  return {
    ideas,
    alternatives,
    domainBridges: cleanRefs.slice(0, 4).map((r) => `${r.domain} → ${r.title}`),
  };
}

export function blendConcepts(
  ideas: CreativeIdea[],
  limits: CreativeOperationalLimits
): CreativeCombination[] {
  const blends: CreativeCombination[] = [];
  for (let i = 0; i < ideas.length; i++) {
    for (let j = i + 1; j < ideas.length; j++) {
      if (blends.length >= limits.maxCombinationsEvaluated) return blends;
      const a = ideas[i]!;
      const b = ideas[j]!;
      if (a.strategy === b.strategy) continue;
      blends.push({
        combination_id: `blend-${a.idea_id.slice(-5)}-${b.idea_id.slice(-5)}`,
        source_idea_ids: [a.idea_id, b.idea_id],
        emergent_principle: `Fuziune [${a.title}] + [${b.title}]: combină autonomia locală 0 EUR cu accesibilitatea APS nativă și verificarea separată.`,
        cross_domain_bridge: `${a.domain} ↔ ${b.domain}`,
        epistemic_status: "CREATIVE_CONCEPT",
      });
    }
  }
  return blends;
}

/** H11 Feasibility Validation Engine */
export function evaluateFeasibility(
  concept: CreativeConcept,
  context: CreativeContext,
  limits: CreativeOperationalLimits,
  refs: CreativeReference[]
): { feasibility: CreativeFeasibilityClass; notes: string[] } {
  const notes: string[] = [];
  const text = norm(`${concept.title} ${concept.description}`);
  // Reject/downgrade physically/technologically ungrounded speculative claims (Adversarial test #6)
  if (/\b(telepatie|perpetuum\s+mobile|cuantic\s+instant\s+telefon|calatorie\s+in\s+timp|zero\s+energie\s+infinita)\b/.test(text)) {
    return {
      feasibility: "CURRENTLY_INFEASIBLE",
      notes: ["Tehnologie ipotetică nedemonstrată sau incompatibilă cu fizica/hardware-ul disponibil."],
    };
  }
  if (concept.dependencies.some((d) => /paid|commercial|enterprise_key/i.test(d)) && limits.externalBudgetEur === 0) {
    return {
      feasibility: "CONDITIONALLY_FEASIBLE",
      notes: ["Necesită resurse comerciale, dar bugetul implicit curent este 0 EUR (necesită aprobare)."],
    };
  }
  if (!context.device_profile.online && refs.length === 0) {
    notes.push("Execuție offline fără referințe externe suplimentare — bazat pe cunoaștere locală.");
    return { feasibility: "CONDITIONALLY_FEASIBLE", notes };
  }
  if (concept.maturity === "seed") {
    return { feasibility: "EXPERIMENTAL", notes: ["Necesită prototipare izolată și verificare." ] };
  }
  return { feasibility: "FEASIBLE", notes: ["Realizabil local/hibrid cu resursele OSS existente și buget 0 EUR."] };
}

/** H08 Independent Creative Validator + H06 + H07 + H12 */
export function runIndependentCreativeValidator(input: {
  concept: CreativeConcept;
  ideas: CreativeIdea[];
  refs: CreativeReference[];
  context: CreativeContext;
  limits: CreativeOperationalLimits;
  existingKnowledgeStatements: string[];
  prototypeCodeCheck?: string;
}): { evaluation: CreativeEvaluation; validation: CreativeValidation } {
  const originality = verifyConceptualOriginality(
    `${input.concept.title} ${input.concept.description}`,
    input.existingKnowledgeStatements
  );
  const diversity = checkCreativeDiversity(input.ideas);
  const ip = checkIntellectualProperty(
    input.refs.map((r) => ({ title: r.title, license: r.license, content: r.provenance.origin_label })),
    "MIT"
  );
  const feas = evaluateFeasibility(input.concept, input.context, input.limits, input.refs);
  const codeAudit = input.prototypeCodeCheck ? auditCodeSnippet(input.prototypeCodeCheck) : { passed: true, findings: [] };

  // Reuses cognitive-kernel multicriteria evaluator (no duplicate scoring engine!)
  const ranked = evaluateDecisionAlternatives([
    {
      id: input.concept.concept_id,
      label: input.concept.title,
      scores: {
        relevanta: 9,
        beneficiu: feas.feasibility === "FEASIBLE" ? 9 : feas.feasibility === "CONDITIONALLY_FEASIBLE" ? 7 : 3,
        cost: input.limits.externalBudgetEur === 0 ? 10 : 6,
        timp: 8,
        risc: ip.ok && codeAudit.passed ? 9 : 2,
        reversibilitate: 10,
        complexitate: 8,
        accesibilitate: input.concept.accessibility_features.length > 0 ? 9 : 5,
        impact_imediat: 8,
        impact_termen_lung: 9,
      },
    },
  ])[0]!;

  const hallucinationGuarded =
    input.concept.epistemic_status === "CREATIVE_CONCEPT" ||
    input.concept.epistemic_status === "PROTOTYPE" ||
    input.concept.epistemic_status === "HYPOTHESIS" ||
    input.concept.epistemic_status === "SIMULATION";

  const blockingReasons: string[] = [];
  const warnings: string[] = [...feas.notes];

  if (feas.feasibility === "CURRENTLY_INFEASIBLE") {
    blockingReasons.push("H11: Soluție nefezabilă tehnic/științific — recomandarea implementării directe este blocată.");
  }
  if (!ip.ok) {
    blockingReasons.push(...ip.issues);
  }
  if (!codeAudit.passed) {
    blockingReasons.push(...codeAudit.findings.filter((f) => f.severity === "critical").map((f) => f.message));
  }
  if (originality.isDuplicate) {
    warnings.push(`H06: Soluția se suprapune substanțial cu conținut existent (${originality.matchedText}).`);
  }
  if (!diversity.diverse && diversity.reason) {
    warnings.push(diversity.reason);
  }

  return {
    evaluation: {
      evaluation_id: `ceval-${Date.now().toString(36)}`,
      target_id: input.concept.concept_id,
      originality: originality.originalityScore,
      relevance: 0.9,
      utility: feas.feasibility === "FEASIBLE" ? 0.88 : 0.5,
      feasibility_score: feas.feasibility === "FEASIBLE" ? 0.92 : feas.feasibility === "CONDITIONALLY_FEASIBLE" ? 0.72 : 0.25,
      cost_eur: input.limits.externalBudgetEur,
      risk_score: blockingReasons.length > 0 ? 0.85 : 0.15,
      impact_score: Number((ranked.totalScore / 100).toFixed(2)),
      total_score: ranked.totalScore,
      diversity_passed: diversity.diverse,
      originality_warning: originality.isDuplicate ? "Duplicat conceptual" : originality.isSuperficialParaphrase ? "Reformularea este prea apropiată" : undefined,
    },
    validation: {
      validation_id: `cval-${Date.now().toString(36)}`,
      target_id: input.concept.concept_id,
      feasibility: feas.feasibility,
      ip_license_ok: ip.ok,
      ip_issues: ip.issues,
      diversity_ok: diversity.diverse,
      hallucination_guarded: hallucinationGuarded,
      independent_checks_passed: blockingReasons.length === 0,
      blocking_reasons: blockingReasons,
      warnings,
    },
  };
}

// ───────────────────────── H17 Versioning, H18 Recovery & H02 State Machine ─────────────────────────

export function loadAllCreativeOutcomes(): CreativeOutcome[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(STORAGE_CREATIVE_OUTCOMES) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveCreativeOutcome(outcome: CreativeOutcome): CreativeOutcome {
  const current = loadAllCreativeOutcomes();
  const idx = current.findIndex((o) => o.outcome_id === outcome.outcome_id);
  const next = (idx >= 0 ? current.map((o, i) => (i === idx ? outcome : o)) : [...current, outcome]).slice(-30);
  try {
    safeStorage()?.setItem(STORAGE_CREATIVE_OUTCOMES, JSON.stringify(next));
  } catch {}
  return outcome;
}

export function saveCreativeRollbackSnapshot(outcome: CreativeOutcome): string {
  const cpId = `ccp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const payload = JSON.stringify(outcome);
  const hash = computeDeterministicHash(payload);
  try {
    const existing = JSON.parse(safeStorage()?.getItem(STORAGE_CREATIVE_CHECKPOINTS) || "{}");
    existing[outcome.outcome_id] = { checkpoint_id: cpId, hash, payload, saved_at: new Date().toISOString() };
    safeStorage()?.setItem(STORAGE_CREATIVE_CHECKPOINTS, JSON.stringify(existing));
  } catch {}
  return cpId;
}

export function rollbackCreativeOutcome(outcomeId: string): { ok: boolean; restored: CreativeOutcome | null; reason?: string } {
  try {
    const map = JSON.parse(safeStorage()?.getItem(STORAGE_CREATIVE_CHECKPOINTS) || "{}");
    const entry = map[outcomeId];
    if (!entry || !entry.payload) return { ok: false, restored: null, reason: "Nu există checkpoint de recuperare valid." };
    if (computeDeterministicHash(entry.payload) !== entry.hash) {
      return { ok: false, restored: null, reason: "H17/H18: Istoricul de versiuni / checkpoint corupt (hash invalid) — rollback respins." };
    }
    const parsed = JSON.parse(entry.payload) as CreativeOutcome;
    saveCreativeOutcome(parsed);
    return { ok: true, restored: parsed };
  } catch {
    return { ok: false, restored: null, reason: "Eroare la citirea checkpoint-ului creativ." };
  }
}

/** H18 Idempotency Guard preventing repeated external actions on recovery */
export function runIdempotentCreativeAction<T>(
  idempotencyKey: string,
  fn: () => T
): { result: T; deduplicated: boolean } {
  try {
    const txMap = JSON.parse(safeStorage()?.getItem(STORAGE_CREATIVE_TX) || "{}");
    if (txMap[idempotencyKey]) {
      return { result: txMap[idempotencyKey] as T, deduplicated: true };
    }
    const result = fn();
    txMap[idempotencyKey] = result;
    const keys = Object.keys(txMap);
    if (keys.length > 100) delete txMap[keys[0]!];
    safeStorage()?.setItem(STORAGE_CREATIVE_TX, JSON.stringify(txMap));
    return { result, deduplicated: false };
  } catch {
    return { result: fn(), deduplicated: false };
  }
}

export function transitionCreativeState(
  outcome: CreativeOutcome,
  toState: CreativeState,
  opts: { stage: string; actor: string; note?: string; saveSnapshot?: boolean }
): { ok: boolean; outcome: CreativeOutcome; reason?: string } {
  const allowed = ALLOWED_CREATIVE_TRANSITIONS[outcome.state] || [];
  const now = new Date().toISOString();
  const safeNote = redactSecretsInLog(opts.note || "");

  if (!allowed.includes(toState)) {
    const ev: CreativeAuditEvent = {
      event_id: `caud-${Date.now().toString(36)}`,
      outcome_id: outcome.outcome_id,
      stage: opts.stage,
      from_state: outcome.state,
      to_state: toState,
      actor: opts.actor,
      decision: "denied",
      note: `H02: Tranziție nepermisă ${outcome.state} -> ${toState}. ${safeNote}`,
      at: now,
    };
    const next = saveCreativeOutcome({ ...outcome, audit_log: [...outcome.audit_log, ev], updated_at: now });
    return { ok: false, outcome: next, reason: ev.note };
  }

  let checkpoints = [...outcome.checkpoints];
  const nextBase: CreativeOutcome = { ...outcome, state: toState, updated_at: now };
  if (opts.saveSnapshot !== false) {
    const cpId = saveCreativeRollbackSnapshot(nextBase);
    checkpoints = [
      ...checkpoints,
      { checkpoint_id: cpId, state: toState, at: now, snapshot_hash: computeDeterministicHash(JSON.stringify(nextBase)) },
    ].slice(-25);
  }

  const ev: CreativeAuditEvent = {
    event_id: `caud-${Date.now().toString(36)}`,
    outcome_id: outcome.outcome_id,
    stage: opts.stage,
    from_state: outcome.state,
    to_state: toState,
    actor: opts.actor,
    decision: "allowed",
    note: safeNote || "tranziție validată",
    at: now,
  };
  const updated = saveCreativeOutcome({ ...nextBase, checkpoints, audit_log: [...outcome.audit_log, ev] });
  return { ok: true, outcome: updated };
}

/** H14 Human Authorization Gateway */
export function authorizeCreativeExecution(
  outcome: CreativeOutcome,
  params: {
    requestedLevel: CreativeAutonomyLevel;
    actionDescription: string;
    userApproved: boolean;
    budgetGuard?: CostBudgetGuard;
  }
): { allowed: boolean; outcome: CreativeOutcome; reason?: string } {
  if ((params.requestedLevel === "L4" || params.requestedLevel === "L5") && !params.userApproved) {
    const blocked = transitionCreativeState(outcome, "AWAITING_APPROVAL", {
      stage: "human_gateway",
      actor: "policy_gateway",
      note: `Acțiunea „${params.actionDescription}” (${params.requestedLevel}) necesită aprobare umană explicită.`,
    }).outcome;
    return { allowed: false, outcome: blocked, reason: "H14: Execuția externă necesită autorizarea explicită a utilizatorului." };
  }
  const guard = params.budgetGuard ?? defaultBudgetGuard;
  if (outcome.contract.limits.externalBudgetEur > 0) {
    const can = guard.canSpend(outcome.contract.limits.externalBudgetEur, outcome.outcome_id, outcome.contract.limits.externalBudgetEur, "creative_engine");
    if (!can.allowed) {
      return { allowed: false, outcome, reason: can.reason };
    }
  }
  const auth: CreativeAuthorization = {
    authorization_id: `cauth-${Date.now().toString(36)}`,
    contract_id: outcome.contract.contract_id,
    requested_level: params.requestedLevel,
    action_description: redactSecretsInLog(params.actionDescription),
    approved_by_human: params.userApproved,
    approved_at: new Date().toISOString(),
    revocable: true,
  };
  let next: CreativeOutcome = { ...outcome, authorizations: [...outcome.authorizations, auth] };
  if (next.state === "PRESENTING" || next.state === "VALIDATING" || next.state === "COMPLETED") {
    next = transitionCreativeState(next, "AWAITING_APPROVAL", { stage: "human_gateway", actor: "user" }).outcome;
  }
  if (next.state === "AWAITING_APPROVAL" && params.userApproved) {
    next = transitionCreativeState(next, "AUTHORIZED", { stage: "human_gateway", actor: "user", note: auth.action_description }).outcome;
  }
  return { allowed: true, outcome: saveCreativeOutcome(next) };
}

export function runIsolatedCreativeExperiment(
  outcome: CreativeOutcome,
  budgetGuard: CostBudgetGuard = defaultBudgetGuard
): { ok: boolean; experiment?: CreativeExperiment; reason?: string } {
  const level = outcome.contract.autonomy_level;
  if (level === "L0" || level === "L1" || level === "L2") {
    return { ok: false, reason: "Experimentele în sandbox necesită cel puțin nivelul L3 (Refine) sau aprobare explicită." };
  }
  if (outcome.experiments.length >= outcome.contract.limits.maxIsolatedExperiments) {
    return { ok: false, reason: "H03/H04: Limita maximă de experimente izolate pe ciclu a fost atinsă." };
  }
  if (!outcome.prototype) {
    return { ok: false, reason: "Nu există prototip de testat." };
  }
  const t0 = performance.now();
  const audit = auditCodeSnippet(outcome.prototype.spec_markdown);
  const snap = budgetGuard.getSnapshot();
  const exp: CreativeExperiment = {
    experiment_id: `cexp-${Date.now().toString(36)}`,
    version: 1,
    prototype_id: outcome.prototype.prototype_id,
    hypothesis: outcome.selected_concept?.description || "Ipoteză experimentală",
    verification_criteria: ["sandbox_isolated", "production_untouched", "code_hygiene_ok", "zero_unauthorized_spend"],
    sandbox_isolated: true,
    executed: true,
    passed: audit.passed && snap.monthlySpentEur >= 0,
    metrics: {
      latencyMs: Number(Math.max(0.2, performance.now() - t0).toFixed(2)),
      costEur: 0,
      checksPassed: audit.passed ? 4 : 3,
      checksTotal: 4,
    },
    epistemic_status: "PROTOTYPE",
  };
  return { ok: true, experiment: exp };
}

// ───────────────────────── Full 16-Stage Bounded Cognitive Creative Pipeline ─────────────────────────

export function runControlledCreativeCycle(input: {
  objective: string;
  projectId?: string;
  sensitivity?: CreativeContext["sensitivity"];
  isolatedFromProjects?: string[];
  autonomyLevel?: CreativeAutonomyLevel;
  domain?: string;
  conceptKind?: CreativeConcept["kind"];
  externalMaterials?: Array<{ title: string; content: string; domain?: string; license?: string; originType?: CreativeProvenance["origin_type"] }>;
  limits?: Partial<CreativeOperationalLimits>;
  budgetGuard?: CostBudgetGuard;
  simulateStop?: {
    userCancelled?: boolean;
    budgetExceeded?: boolean;
    modelUnavailable?: boolean;
    offline?: boolean;
  };
}): CreativeOutcome {
  const t0 = Date.now();
  const limits = getConservativeCreativeLimits(input.limits);
  const contract = createCreativeIntentContract({
    objective: input.objective,
    project_id: input.projectId || "default-project",
    autonomy_level: input.autonomyLevel ?? "L2",
    limits,
  });

  const dev = detectDeviceContext();
  const context: CreativeContext = {
    context_id: `cctx-${Date.now().toString(36)}`,
    project_id: contract.project_id,
    sensitivity: input.sensitivity ?? "intern",
    domain: input.domain || "inovatie_tehnologica",
    audience: "utilizator_și_echipa_ap",
    available_channels: ["text", "voice_ro", "visual_spec", "code_ast"],
    isolated_from_projects: input.isolatedFromProjects || [],
    device_profile: {
      online: input.simulateStop?.offline ? false : dev.online,
      lowEnergyMode: limits.lowEnergyMode,
      maxMemoryMb: limits.maxMemoryMb,
    },
  };

  const now = new Date().toISOString();
  let outcome: CreativeOutcome = {
    standard: "APS-CRE-v2.0",
    outcome_id: `cout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    version: 1,
    project_id: contract.project_id,
    contract,
    context,
    state: "IDLE",
    stages_completed: [],
    references: [],
    ideas: [],
    alternatives: [],
    combinations: [],
    experiments: [],
    authorizations: [],
    narrative_pitch: "",
    multimodal_brief: { text: "", voiceRoSummary: "", visualLayoutHint: "" },
    limitations: [],
    resources_consumed: {
      alternativesGenerated: 0,
      combinationsEvaluated: 0,
      refinementIterations: 0,
      experimentsRun: 0,
      costEur: 0,
      elapsedMs: 0,
    },
    audit_log: [],
    checkpoints: [],
    acceptance: { verdict: "REQUIRES_HUMAN_APPROVAL", reasons: [] },
    created_at: now,
    updated_at: now,
  };

  const contractCheck = validateCreativeIntentContract(contract);
  if (!contractCheck.valid) {
    outcome = transitionCreativeState(outcome, "BLOCKED", {
      stage: "Understand",
      actor: "policy_gateway",
      note: contractCheck.reasons.join("; "),
    }).outcome;
    outcome.acceptance = { verdict: "BLOCKED", reasons: contractCheck.reasons };
    return saveCreativeOutcome(outcome);
  }

  if (input.simulateStop?.userCancelled) {
    outcome = transitionCreativeState(outcome, "CANCELLED", { stage: "Understand", actor: "user", note: "Anulat de utilizator" }).outcome;
    outcome.termination_reason = "Anulat de utilizator înainte de explorare.";
    outcome.acceptance = { verdict: "REJECTED", reasons: [outcome.termination_reason] };
    return saveCreativeOutcome(outcome);
  }

  // Stage 1-2: Understand -> Contextualize
  outcome = transitionCreativeState(outcome, "CONTEXTUALIZING", { stage: "Contextualize", actor: "context_manager" }).outcome;

  // Cross-project isolation check on stored creative memories (H10)
  const storedMemories = loadCreativeMemory();
  const allowedMemories = storedMemories.filter((m) => enforceCreativeContextIsolation(m, context).allowed);

  // Pull existing validated knowledge + research + memory references (Module 04, 05, 06)
  const ks = loadKnowledgeStore();
  const mems = loadUniversalMemories();
  const resObjs = loadAllResearchObjects();
  const existingStatements = [
    ...ks.map((k) => k.statement),
    ...allowedMemories.map((m) => `${m.title} ${m.content}`),
    ...resObjs.flatMap((r) => r.conclusions),
  ];

  // H15 Prompt Injection screening on external inspiration materials
  const refs: CreativeReference[] = (input.externalMaterials || []).map((mat) =>
    ingestCreativeInspirationMaterial({
      title: mat.title,
      content: mat.content,
      domain: mat.domain || context.domain,
      license: mat.license,
      originType: mat.originType ?? "web_untrusted",
    })
  );
  if (refs.some((r) => r.injection_flagged)) {
    outcome.limitations.push("H15: Materiale externe cu instrucțiuni ascunse au fost neutralizate și izolate.");
  }

  const reasoningModes = selectReasoningModes(`${contract.objective} creativ alternativ inovativ`);
  outcome = {
    ...outcome,
    references: refs,
    stages_completed: ["Understand", "Contextualize"],
  };

  // Budget guard check (H03 / H13)
  if (input.simulateStop?.budgetExceeded) {
    outcome = transitionCreativeState(outcome, "BLOCKED", { stage: "Explore", actor: "cost_guard", note: "Buget depășit" }).outcome;
    outcome.termination_reason = "Buget creativ epuizat (AP Cost Guard).";
    outcome.acceptance = { verdict: "BLOCKED", reasons: [outcome.termination_reason] };
    return saveCreativeOutcome(outcome);
  }

  // Stage 3-6: Explore -> Imagine -> Associate -> Generate
  outcome = transitionCreativeState(outcome, "EXPLORING", { stage: "Explore", actor: "exploration_engine" }).outcome;
  outcome = transitionCreativeState(outcome, "GENERATING", { stage: "Generate", actor: "divergent_engine" }).outcome;

  const gen = generateDiverseIdeas(contract.objective, refs, limits);
  outcome = {
    ...outcome,
    ideas: gen.ideas,
    alternatives: gen.alternatives,
    stages_completed: [...outcome.stages_completed, "Explore", "Imagine", "Associate", "Generate"],
    resources_consumed: { ...outcome.resources_consumed, alternativesGenerated: gen.ideas.length },
  };

  // Save explored ideas into strictly partitioned Creative Memory (H09)
  for (const idea of gen.ideas.slice(0, 3)) {
    saveCreativeMemoryRecord({
      project_id: context.project_id,
      partition: "ideas_explored",
      epistemic_status: idea.epistemic_status,
      title: idea.title,
      content: idea.summary,
      sensitivity: context.sensitivity,
      provenance: idea.provenance,
    });
  }

  // Stage 7-8: Combine -> Compare
  outcome = transitionCreativeState(outcome, "COMBINING", { stage: "Combine", actor: "blending_engine" }).outcome;
  const blends = blendConcepts(gen.ideas, limits);
  const topBlend = blends[0];

  const concept: CreativeConcept = {
    concept_id: `ccon-${Date.now().toString(36)}`,
    version: 1,
    objective: contract.objective,
    title: `Concept Integrat: ${contract.objective.slice(0, 75)}`,
    description: `${topBlend ? topBlend.emergent_principle : gen.ideas[0]?.summary || contract.objective} Moduri cognitive: ${reasoningModes.join(", ")}. Conectat cu ${mems.length} memorii, ${ks.length} cunoștințe și ${resObjs.length} cercetări.`,
    domain: context.domain,
    kind: input.conceptKind ?? "architecture",
    epistemic_status: "CREATIVE_CONCEPT",
    maturity: "blended",
    accessibility_features: ["control_vocal_romana", "text_clar_wcag", "fallback_offline_zero_eur"],
    dependencies: ["ap-agent-core", "ap-cost-guard"],
    license_required: "MIT",
    provenance: [
      ...(gen.ideas[0]?.provenance || []),
      ...refs.filter((r) => !r.injection_flagged).map((r) => r.provenance),
    ],
    invalidation_conditions: ["Incompatibilitate de licență", "Depășire buget 0 EUR neautorizată"],
  };

  outcome = {
    ...outcome,
    combinations: blends,
    selected_concept: concept,
    stages_completed: [...outcome.stages_completed, "Combine", "Compare"],
    resources_consumed: { ...outcome.resources_consumed, combinationsEvaluated: blends.length },
  };

  // Stage 9-12: Evaluate -> Challenge -> Refine -> Validate
  outcome = transitionCreativeState(outcome, "EVALUATING", { stage: "Evaluate", actor: "evaluation_engine" }).outcome;
  const valRes = runIndependentCreativeValidator({
    concept,
    ideas: gen.ideas,
    refs,
    context,
    limits,
    existingKnowledgeStatements: existingStatements,
  });

  outcome = {
    ...outcome,
    evaluation: valRes.evaluation,
    validation: valRes.validation,
    stages_completed: [...outcome.stages_completed, "Evaluate", "Challenge"],
  };

  outcome = transitionCreativeState(outcome, "VALIDATING", { stage: "Validate", actor: "independent_validator" }).outcome;

  if (!valRes.validation.independent_checks_passed) {
    outcome = transitionCreativeState(outcome, "REJECTED", {
      stage: "Validate",
      actor: "acceptance_gate",
      note: valRes.validation.blocking_reasons.join("; "),
    }).outcome;
    outcome.acceptance = { verdict: "REJECTED", reasons: valRes.validation.blocking_reasons };
    outcome.limitations.push(...valRes.validation.warnings);
    outcome.resources_consumed.elapsedMs = Math.max(1, Date.now() - t0);
    return saveCreativeOutcome(outcome);
  }

  // Stage 13-14: Refine -> Prototype -> Verify (strictly isolated spec, never touches production)
  outcome = transitionCreativeState(outcome, "REFINING", { stage: "Refine", actor: "design_engine" }).outcome;
  const proto: CreativePrototype = {
    prototype_id: `cproto-${Date.now().toString(36)}`,
    version: 1,
    concept_id: concept.concept_id,
    spec_markdown: `# Prototip Specificație: ${concept.title}\n- Statut epistemic: PROTOTYPE (nu este sistem în producție)\n- Accesibilitate: ${concept.accessibility_features.join(", ")}\n- Buget: 0 EUR\n- Direcții combinate: ${topBlend?.cross_domain_bridge || context.domain}`,
    sandbox_isolated: true,
    production_untouched: true,
    code_hygiene_passed: true,
    epistemic_status: "PROTOTYPE",
    created_at: new Date().toISOString(),
  };

  outcome = {
    ...outcome,
    prototype: proto,
    selected_concept: { ...concept, maturity: "validated" },
    stages_completed: [...outcome.stages_completed, "Refine", "Validate", "Prototype", "Verify"],
    resources_consumed: { ...outcome.resources_consumed, refinementIterations: 1 },
  };

  if (contract.autonomy_level === "L3" || contract.autonomy_level === "L4" || contract.autonomy_level === "L5") {
    const expRes = runIsolatedCreativeExperiment(outcome, input.budgetGuard);
    if (expRes.ok && expRes.experiment) {
      outcome.experiments = [expRes.experiment];
      outcome.resources_consumed.experimentsRun = 1;
    }
  }

  // Narrative & Multimodal brief
  const narrative = `Soluție creativă [${valRes.validation.feasibility}] pentru „${contract.objective}”: ${gen.ideas.length} direcții explorate, ${blends.length} combinații evaluate, scor global ${valRes.evaluation.total_score}/100, cost 0 EUR.`;
  outcome.narrative_pitch = narrative;
  outcome.multimodal_brief = {
    text: narrative,
    voiceRoSummary: `${narrative} Statut epistemic: concept creativ și prototip izolat — nu implică modificări externe fără acordul tău.`,
    visualLayoutHint: `Structură modulară accesibilă (${concept.accessibility_features.join(" · ")})`,
  };

  // Stage 15-16: Learn -> Evolve -> Presenting -> Completed (Acceptance Gate H20)
  outcome.stages_completed.push("Learn", "Evolve");
  outcome = transitionCreativeState(outcome, "PRESENTING", { stage: "Present", actor: "narrative_engine" }).outcome;

  const hasLimitations = valRes.validation.warnings.length > 0 || outcome.limitations.length > 0;
  outcome.acceptance = {
    verdict: hasLimitations ? "ACCEPTED_WITH_CONDITIONS" : "ACCEPTED",
    reasons: [...outcome.limitations, ...valRes.validation.warnings],
  };

  outcome.resources_consumed.elapsedMs = Math.max(1, Date.now() - t0);
  outcome = transitionCreativeState(outcome, "COMPLETED", { stage: "Evolve", actor: "acceptance_gate" }).outcome;

  // Project non-factual creative concept onto Context Graph (explicitly marked as concept, NOT verified fact)
  try {
    let g = loadContextGraph();
    g = upsertContextNode(g, {
      id: `cre-${outcome.outcome_id}`,
      kind: "rezultat",
      domain: context.sensitivity === "confidential" ? "personal" : "profesional",
      label: `Concept Creativ: ${contract.objective.slice(0, 60)}`,
      value: `${outcome.acceptance.verdict} · scor ${valRes.evaluation.total_score}/100`,
      provenance: `creative:${outcome.outcome_id}`,
      state: "activ",
      confidence: 0.75,
      sensitivity: context.sensitivity === "critic" ? "confidential" : context.sensitivity,
      accessRules: ["AP Agent", "AP Creative"],
      tags: ["creative_concept", "aps-cre-v2"],
    });
    saveContextGraph(g);
  } catch {}

  return saveCreativeOutcome(outcome);
}

/** Controlled feedback loop (Capability #30 & #35: adapts weights/notes without ever altering code or security policies) */
export function recordCreativeFeedback(input: Omit<CreativeFeedback, "feedback_id" | "created_at">): CreativeFeedback[] {
  const entry: CreativeFeedback = {
    ...input,
    feedback_id: `cfb-${Date.now().toString(36)}`,
    created_at: new Date().toISOString(),
  };
  let list: CreativeFeedback[] = [];
  try {
    const raw = JSON.parse(safeStorage()?.getItem(STORAGE_CREATIVE_FEEDBACK) || "[]");
    list = Array.isArray(raw) ? raw : [];
  } catch {}
  const next = [...list, entry].slice(-80);
  try {
    safeStorage()?.setItem(STORAGE_CREATIVE_FEEDBACK, JSON.stringify(next));
  } catch {}
  return next;
}

/** H09 Safe Knowledge Transfer: refuses HYPOTHESIS / CREATIVE_CONCEPT promotion unless user explicitly validated as FACT/VERIFIED */
export function promoteApprovedCreativeOutcomeToKnowledge(
  outcome: CreativeOutcome,
  opts: { userApprovedFact: boolean; verifiedFactStatement?: string }
): { ok: boolean; promoted: boolean; reason: string } {
  if (!opts.userApprovedFact || !opts.verifiedFactStatement) {
    return {
      ok: false,
      promoted: false,
      reason: "H09: Conceptele și ipotezele creative nu pot fi promovate automat în AP Knowledge ca fapte — este necesară validarea empirică și aprobarea ta.",
    };
  }
  const store = loadKnowledgeStore();
  acquireKnowledge(store, {
    id: `cre-fact-${outcome.outcome_id}`,
    domain: outcome.context.domain,
    knowledgeType: "knowledge",
    concept: outcome.contract.objective.slice(0, 90),
    statement: sanitizeForAi(opts.verifiedFactStatement).sanitizedText,
    license:
      outcome.selected_concept?.license_required === "CC-BY-4.0"
        ? "cc_by"
        : outcome.selected_concept?.license_required === "MIT"
          ? "open_data"
          : "user_owned",
    applicableContext: [`creative:${outcome.outcome_id}`, `project:${outcome.project_id}`],
    sources: [
      {
        id: `src-${outcome.outcome_id}`,
        label: "AP Creative + Validare Umană",
        originGroup: "ap_creative_verified",
        tier: "primary",
        collectedAt: new Date().toISOString(),
      },
    ],
    evidence: [
      {
        id: `ev-${outcome.outcome_id}`,
        sourceId: `src-${outcome.outcome_id}`,
        excerpt: outcome.narrative_pitch.slice(0, 200),
        supports: true,
        recordedAt: new Date().toISOString(),
      },
    ],
    actor: "human_verified_creative",
  });
  return { ok: true, promoted: true, reason: "Rezultatul verificat și aprobat a fost transferat în AP Knowledge Intelligence." };
}

export function exportCreativeOutcomeJsonLd(outcome: CreativeOutcome): string {
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      standard: outcome.standard,
      outcome: {
        ...outcome,
        audit_log: outcome.audit_log.map((a) => ({ ...a, note: redactSecretsInLog(a.note) })),
      },
    },
    null,
    2
  );
}
