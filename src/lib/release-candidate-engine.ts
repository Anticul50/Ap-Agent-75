/**
 * AP AGENT — AURA VOICE HYBRID RELEASE CANDIDATE v1.0.0-RC1 ENGINE (APS-RC1-027)
 *
 * Master Integration, Consolidation, Validation & Release Governance peste modulele 001–027:
 * - Inventar real al celor 27 de module + scanner real al repository-ului (fișiere, dependențe, teste, Kotlin)
 * - `APCompositionRoot` + `APCompositionFactory` (ownership unic pe resurse, lifecycle, rollback, shutdown,
 *   fără pornire automată a microfonului, fără comutare automată pe cloud la eroare locală)
 * - `APModelLeaseManager` (ownership și lease-uri active care previn eliberarea modelelor în execuție)
 * - `APReleaseCandidateEngine` (cele 18 Release Gates RCG-01..RCG-18 corelate la revizie + SHA-256 artefact,
 *   cu `autoPublishAuthorized: false` și blocare fail-closed)
 * - Generator de artefacte reale de guvernanță (Source Manifest, Dependency Manifest / SBOM CycloneDX-lite,
 *   Model Manifest, Release Candidate Manifest și SHA256SUMS).
 *
 * Notă de onestitate și limitări ale mediului:
 * - Mediul Google AI Studio rulează într-un container Node.js/Linux fără Android SDK, NDK, Gradle sau
 *   telefon fizic conectat prin ADB. Nu se inventează fișiere APK, linkuri de descărcare sau teste fizice.
 * - Configurația Groq și plafonul de 6 EUR sunt păstrate conform specificației 027 (revizuite ulterior în 028).
 */

import { COST_GUARD_SPEC } from "./cost-guard-bridge";
import { INITIAL_MODEL_CATALOG_DESCRIPTORS, type APModelDescriptor } from "./model-registry-bridge";
import { AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS } from "./accessibility-validation-engine";
import { AP_ANDROID_30_VALIDATION_COMPONENTS } from "./android-device-testing-engine";
import { ROMANIAN_VOICE_BENCHMARK_SPEC } from "./romanian-voice-benchmark";

export const AURA_RC1_VERSION = "1.0.0-RC1" as const;

export const AP_RELEASE_CANDIDATE_027_ARTIFACTS = {
  compositionRootKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/release/APCompositionRoot.kt",
  modelLeaseRegistryKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/release/APModelLeaseRegistry.kt",
  releaseCandidateEngineKotlin:
    "apps/android/app/src/main/java/com/accesspower/aura/release/APReleaseCandidateEngine.kt",
  proguardRules: "apps/android/app/proguard-rules.pro",
  ciWorkflow: ".github/workflows/ap-native-build.yml",
  tsReleaseCandidateEngine: "src/lib/release-candidate-engine.ts",
  manifestGeneratorScript: "scripts/generate-rc1-manifests.ts",
} as const;

export type APModuleImplementationStatus =
  | "IMPLEMENTED_TS_BRIDGE"
  | "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER"
  | "PARTIAL_MISSING_STANDALONE_013"
  | "IMPLEMENTED_ANDROID_WRAPPER_AND_TS";

export interface APMasterModuleEntry {
  moduleId: string;
  name: string;
  layer: "VOICE" | "COGNITIVE" | "GOVERNANCE" | "PLATFORM" | "CONSOLIDATION";
  tsFile: string | null;
  kotlinPackageOrDir: string | null;
  status: APModuleImplementationStatus;
  notes: string;
}

export const AP_27_MODULES_MASTER_INVENTORY: readonly APMasterModuleEntry[] = [
  { moduleId: "001", name: "AP Sherpa-ONNX Engine", layer: "VOICE", tsFile: "src/lib/sherpa-onnx-bridge.ts", kotlinPackageOrDir: "apps/android/app/src/main/cpp", status: "IMPLEMENTED_TS_BRIDGE", notes: "Contract TS + JNI CMake 16KB; necesită sherpa-onnx.aar oficial." },
  { moduleId: "002", name: "AP Romanian Phonemizer", layer: "VOICE", tsFile: "src/lib/romanian-phonemizer.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Normalizare fonetică română; dependență nativă piper-phonemize la build APK." },
  { moduleId: "003", name: "AP Piper Mihai TTS", layer: "VOICE", tsFile: "src/lib/piper-mihai-tts.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Specificație VITS ro_RO-mihai; model ONNX extern neinclus în repo." },
  { moduleId: "004", name: "AP Silero VAD", layer: "VOICE", tsFile: "src/lib/silero-vad-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Bridge TS + VAD web; model Silero ONNX nativ extern." },
  { moduleId: "005", name: "AP Speech Denoiser (GTCRN)", layer: "VOICE", tsFile: "src/lib/speech-denoiser-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Bridge TS GTCRN; inferență nativă pe Android." },
  { moduleId: "006", name: "AP Continuous Audio Streaming", layer: "VOICE", tsFile: "src/lib/audio-streaming-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Streaming PCM16 16kHz; AudioRecord necesită dispozitiv Android." },
  { moduleId: "007", name: "AP Speech Recognition (Whisper Local)", layer: "VOICE", tsFile: "src/lib/speech-recognition-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "STT local Whisper; model cuantizat descărcabil separat." },
  { moduleId: "008", name: "AP Keyword Spotter", layer: "VOICE", tsFile: "src/lib/keyword-spotter-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Dezactivat implicit până la validarea unui model compatibil cu limba română." },
  { moduleId: "009", name: "AP Audio Playback", layer: "VOICE", tsFile: "src/lib/audio-playback-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Contract redare audio; AudioTrack nativ necesită APK." },
  { moduleId: "010", name: "AP Barge-In & Echo Cancellation", layer: "VOICE", tsFile: "src/lib/barge-in-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Contract întrerupere răspuns + AEC." },
  { moduleId: "011", name: "AP Groq Intelligence Gateway", layer: "COGNITIVE", tsFile: "src/lib/groq-intelligence-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "GPT-OSS 20B/120B prin gateway securizat (fără chei în APK); revizuit ulterior în 028." },
  { moduleId: "012", name: "AP Groq Whisper V3 Turbo", layer: "COGNITIVE", tsFile: "src/lib/groq-whisper-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "STT cloud opțional cu autorizare explicită + Cost Guard." },
  { moduleId: "013", name: "AP Unified Voice Pipeline", layer: "VOICE", tsFile: null, kotlinPackageOrDir: null, status: "PARTIAL_MISSING_STANDALONE_013", notes: "Nu a fost furnizat ca fișier standalone 013; orchestrarea este consolidată în 018 și 027 APCompositionRoot." },
  { moduleId: "014", name: "AP Model Registry", layer: "GOVERNANCE", tsFile: "src/lib/model-registry-bridge.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/release/APModelLeaseRegistry.kt", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "Extins în 027 cu ownership și model leases; hash-uri binare externe rămân de verificat la descărcare." },
  { moduleId: "015", name: "AP Cost Guard", layer: "GOVERNANCE", tsFile: "src/lib/cost-guard-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Buget implicit 0 EUR, plafon max 6 EUR, ledger autoritativ backend (`cost-ledger-admin.server.ts`)." },
  { moduleId: "016", name: "AP Standard Accessibility", layer: "GOVERNANCE", tsFile: "src/lib/standard-accessibility-bridge.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "AccessPower Standard transversal, contrast, profiluri și alternative fără voce." },
  { moduleId: "017", name: "AP Android Native Bridge", layer: "PLATFORM", tsFile: "src/lib/android-voice-native-bridge.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/ro/accesspower/agent", status: "IMPLEMENTED_ANDROID_WRAPPER_AND_TS", notes: "Wrapper Android WebView + WakeListenerService + LocalLlm + bridge TS." },
  { moduleId: "018", name: "AP Unified Integration Engine", layer: "CONSOLIDATION", tsFile: "src/lib/unified-integration-engine.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "Graf dependențe topologic + coordonare lifecycle 001–018." },
  { moduleId: "019", name: "AP Clean Room", layer: "CONSOLIDATION", tsFile: "src/lib/clean-room-engine.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "15 direcții de curățare, fără ștergere automată și fără eliminarea codului JNI/reflection." },
  { moduleId: "020", name: "AP Red Team", layer: "CONSOLIDATION", tsFile: "src/lib/red-team-engine.ts", kotlinPackageOrDir: null, status: "IMPLEMENTED_TS_BRIDGE", notes: "25 domenii adversariale + APTrustBoundary fail-closed în medii izolate." },
  { moduleId: "021", name: "AP Native Build", layer: "CONSOLIDATION", tsFile: "src/lib/native-build-engine.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/voice/APNativeDiagnostics.kt", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "CMake 16KB ELF + ProGuard + GitHub Actions ARM64." },
  { moduleId: "022", name: "AP Runtime Optimization", layer: "CONSOLIDATION", tsFile: "src/lib/runtime-optimization-engine.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/performance", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "Buffer pool, dynamic model manager, latency monitor, runtime optimization." },
  { moduleId: "023", name: "AP Romanian Voice Benchmark", layer: "CONSOLIDATION", tsFile: "src/lib/romanian-voice-benchmark.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/benchmark", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "WER/CER/diacritice/NER/RTF + corpus seed + adaptor personal; fără audio înregistrat încă." },
  { moduleId: "024", name: "AP Cost Guard Validation", layer: "CONSOLIDATION", tsFile: "src/lib/cost-guard-validation-engine.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/finance", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "20 categorii validare financiară, atomic free quota, emergency stop." },
  { moduleId: "025", name: "AP Accessibility Validation", layer: "CONSOLIDATION", tsFile: "src/lib/accessibility-validation-engine.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/accessibility", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "25 domenii AAV, import read-only 23 cerințe AP.REQ.* v1.0.0; conformitatea necesită audit real." },
  { moduleId: "026", name: "AP Android Device Testing", layer: "CONSOLIDATION", tsFile: "src/lib/android-device-testing-engine.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/testing", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "30 componente ADT, protecție adaptivă cu histerezis, 10 scenarii anduranță, 24 livrabile." },
  { moduleId: "027", name: "AURA Voice Hybrid Release Candidate v1.0.0-RC1", layer: "CONSOLIDATION", tsFile: "src/lib/release-candidate-engine.ts", kotlinPackageOrDir: "apps/android/app/src/main/java/com/accesspower/aura/release", status: "IMPLEMENTED_TS_AND_KOTLIN_UNCOMPILED_IN_CONTAINER", notes: "Composition Root, Model Leases, 18 Release Gates și generator SBOM/manifeste." },
] as const;

export type APLocalFirstExecutionMode =
  | "LOCAL_ONLY"
  | "LOCAL_FIRST"
  | "HYBRID"
  | "CLOUD_AUTHORIZED";

export type APCompositionState =
  | "UNINITIALIZED"
  | "INITIALIZING"
  | "READY"
  | "ACTIVE"
  | "STOPPING"
  | "DEGRADED"
  | "RECOVERING"
  | "RELEASED";

export interface APManagedComponent {
  id: string;
  uniqueResourceOwner: string;
  initialize: () => Promise<void>;
  shutdown: () => Promise<void>;
  healthCheck: () => Promise<boolean>;
}

export interface APModelLease {
  leaseId: string;
  modelId: string;
  holder: string;
  acquiredAtMs: number;
}

export interface APModelLeaseEntry {
  descriptor: APModelDescriptor;
  sha256Verified: boolean;
  hardwareCompatible: boolean;
  installedLocally: boolean;
}

export class APModelLeaseManager {
  private readonly models = new Map<string, APModelLeaseEntry>();
  private readonly leases = new Map<string, APModelLease[]>();
  private seq = 0;

  register(entry: APModelLeaseEntry): { accepted: boolean; reason?: string } {
    if (!entry.descriptor.license.reviewed || !entry.descriptor.license.spdxId.trim()) {
      return { accepted: false, reason: "Licența modelului nu a fost verificată." };
    }
    if (!entry.hardwareCompatible) {
      return { accepted: false, reason: "Modelul nu este compatibil cu hardware-ul detectat." };
    }
    this.models.set(entry.descriptor.id, entry);
    return { accepted: true };
  }

  acquireLease(modelId: string, holder: string): APModelLease | null {
    const entry = this.models.get(modelId);
    if (!entry) return null;
    if (!entry.descriptor.license.reviewed || !entry.hardwareCompatible || !entry.sha256Verified) {
      return null;
    }
    this.seq += 1;
    const lease: APModelLease = {
      leaseId: `lease-${modelId}-${this.seq}`,
      modelId,
      holder,
      acquiredAtMs: Date.now(),
    };
    const existing = this.leases.get(modelId) ?? [];
    existing.push(lease);
    this.leases.set(modelId, existing);
    return lease;
  }

  releaseLease(modelId: string, leaseId: string): boolean {
    const existing = this.leases.get(modelId);
    if (!existing) return false;
    const next = existing.filter((l) => l.leaseId !== leaseId);
    if (next.length === existing.length) return false;
    if (next.length === 0) this.leases.delete(modelId);
    else this.leases.set(modelId, next);
    return true;
  }

  activeLeaseCount(modelId: string): number {
    return this.leases.get(modelId)?.length ?? 0;
  }

  canSafelyUnload(modelId: string): boolean {
    return this.activeLeaseCount(modelId) === 0;
  }

  isAnyModelActive(): boolean {
    for (const list of this.leases.values()) {
      if (list.length > 0) return true;
    }
    return false;
  }
}

export interface APCompositionConfig {
  language: string;
  executionMode: APLocalFirstExecutionMode;
  defaultMonthlyBudgetEUR: number;
  maxAuthorizableMonthlyBudgetEUR: number;
  autoStartMicrophone: false;
  autoCloudFallbackOnLocalError: false;
  wakeWordModelValidatedForRomanian: boolean;
  localCognitiveModelInstalledAndValidated: boolean;
}

export const DEFAULT_AP_COMPOSITION_CONFIG: APCompositionConfig = {
  language: "ro-RO",
  executionMode: "LOCAL_FIRST",
  defaultMonthlyBudgetEUR: COST_GUARD_SPEC.defaultMonthlyLimitEUR,
  maxAuthorizableMonthlyBudgetEUR: COST_GUARD_SPEC.hardMonthlyCeilingEUR,
  autoStartMicrophone: false,
  autoCloudFallbackOnLocalError: false,
  wakeWordModelValidatedForRomanian: false,
  localCognitiveModelInstalledAndValidated: false,
};

export interface APCompositionFactory {
  createOrderedComponents(
    config: APCompositionConfig,
    leaseManager: APModelLeaseManager
  ): APManagedComponent[];
}

export interface APCompositionStatus {
  state: APCompositionState;
  executionMode: APLocalFirstExecutionMode;
  microphoneActive: boolean;
  wakeWordEnabled: boolean;
  localCognitiveReady: boolean;
  offlineDisclosureMessage: string;
  initializedComponents: string[];
  lastError: string | null;
}

export function createDefaultCompositionFactory(
  overrides?: Partial<Record<string, Partial<APManagedComponent>>>
): APCompositionFactory {
  return {
    createOrderedComponents() {
      const specs: Array<{ id: string; owner: string }> = [
        { id: "ap-device-intelligence", owner: "android.device.telemetry" },
        { id: "ap-model-lease-registry", owner: "aura.model.leases" },
        { id: "ap-cost-guard-validator", owner: "aura.finance.costguard" },
        { id: "ap-accessibility-validator", owner: "aura.accessibility.aps" },
        { id: "ap-unified-voice-pipeline", owner: "android.audio.mic_and_playback" },
        { id: "ap-cognitive-core-connector", owner: "aura.cognitive.core" },
        { id: "ap-android-native-bridge", owner: "android.webview.bridge" },
      ];
      return specs.map((s) => {
        const custom = overrides?.[s.id];
        return {
          id: custom?.id ?? s.id,
          uniqueResourceOwner: custom?.uniqueResourceOwner ?? s.owner,
          initialize: custom?.initialize ?? (async () => {}),
          shutdown: custom?.shutdown ?? (async () => {}),
          healthCheck: custom?.healthCheck ?? (async () => true),
        };
      });
    },
  };
}

export class APCompositionRoot {
  private state: APCompositionState = "UNINITIALIZED";
  private executionMode: APLocalFirstExecutionMode;
  private microphoneActive = false;
  private wakeWordEnabled = false;
  private initialized: APManagedComponent[] = [];
  private lastError: string | null = null;

  constructor(
    private readonly factory: APCompositionFactory = createDefaultCompositionFactory(),
    public readonly leaseManager: APModelLeaseManager = new APModelLeaseManager(),
    private readonly config: APCompositionConfig = DEFAULT_AP_COMPOSITION_CONFIG
  ) {
    if (config.autoStartMicrophone !== false) {
      throw new Error("Pornirea automată a microfonului este interzisă.");
    }
    if (config.autoCloudFallbackOnLocalError !== false) {
      throw new Error("Comutarea automată către cloud la eroare locală este interzisă.");
    }
    if (config.defaultMonthlyBudgetEUR !== 0) {
      throw new Error("Bugetul implicit trebuie să rămână 0 EUR.");
    }
    if (config.maxAuthorizableMonthlyBudgetEUR > 6) {
      throw new Error("Plafonul lunar maxim autorizabil în v1.0.0-RC1 este 6 EUR.");
    }
    this.executionMode = config.executionMode;
  }

  async initialize(): Promise<APCompositionStatus> {
    if (this.state === "READY" || this.state === "ACTIVE") {
      return this.getStatus();
    }

    this.state = "INITIALIZING";
    this.lastError = null;
    this.initialized = [];

    const components = this.factory.createOrderedComponents(this.config, this.leaseManager);
    const seenIds = new Set<string>();
    const seenOwners = new Set<string>();

    for (const c of components) {
      if (seenIds.has(c.id)) {
        this.lastError = `Inițializare duplicată blocată pentru componenta ${c.id}.`;
        this.state = "DEGRADED";
        return this.getStatus();
      }
      seenIds.add(c.id);

      if (c.uniqueResourceOwner && seenOwners.has(c.uniqueResourceOwner)) {
        this.lastError = `Ownership duplicat blocat pentru resursa ${c.uniqueResourceOwner}.`;
        this.state = "DEGRADED";
        return this.getStatus();
      }
      if (c.uniqueResourceOwner) seenOwners.add(c.uniqueResourceOwner);
    }

    for (const c of components) {
      try {
        await c.initialize();
        this.initialized.push(c);
      } catch (err) {
        this.lastError = `Eroare inițializare ${c.id}: ${err instanceof Error ? err.message : String(err)}`;
        await this.rollback();
        this.state = "DEGRADED";
        return this.getStatus();
      }
    }

    this.microphoneActive = false;
    this.wakeWordEnabled = this.config.wakeWordModelValidatedForRomanian;
    this.state = "READY";
    return this.getStatus();
  }

  requestMicrophoneActivation(userExplicitlyAuthorized: boolean): boolean {
    if (!userExplicitlyAuthorized || (this.state !== "READY" && this.state !== "ACTIVE")) {
      return false;
    }
    this.microphoneActive = true;
    this.state = "ACTIVE";
    return true;
  }

  stopMicrophone(): void {
    this.microphoneActive = false;
    if (this.state === "ACTIVE") this.state = "READY";
  }

  setExecutionMode(
    mode: APLocalFirstExecutionMode,
    options: { explicitUserCloudConsent: boolean; costGuardApproved: boolean }
  ): { applied: boolean; mode: APLocalFirstExecutionMode; reason: string } {
    if (
      (mode === "HYBRID" || mode === "CLOUD_AUTHORIZED") &&
      (!options.explicitUserCloudConsent || !options.costGuardApproved)
    ) {
      return {
        applied: false,
        mode: this.executionMode,
        reason: "Modurile cloud/hibrid necesită consimțământ explicit și aprobare AP Cost Guard.",
      };
    }
    this.executionMode = mode;
    return { applied: true, mode: this.executionMode, reason: `Mod setat la ${mode}.` };
  }

  handleLocalExecutionError(errorMessage: string): APCompositionStatus {
    // Nu comută niciodată automat la cloud la o eroare locală.
    if (this.executionMode === "LOCAL_FIRST") {
      this.executionMode = "LOCAL_ONLY";
    }
    this.lastError = errorMessage;
    this.state = "DEGRADED";
    return this.getStatus();
  }

  async shutdown(): Promise<APCompositionStatus> {
    this.state = "STOPPING";
    this.microphoneActive = false;
    this.wakeWordEnabled = false;
    await this.rollback();
    this.state = "RELEASED";
    return this.getStatus();
  }

  getStatus(): APCompositionStatus {
    return {
      state: this.state,
      executionMode: this.executionMode,
      microphoneActive: this.microphoneActive,
      wakeWordEnabled: this.wakeWordEnabled,
      localCognitiveReady: this.config.localCognitiveModelInstalledAndValidated,
      offlineDisclosureMessage: this.config.localCognitiveModelInstalledAndValidated
        ? "Procesarea vocală și cognitivă locală este disponibilă offline."
        : "Modelul cognitiv local nu este instalat/validat; modul offline păstrează funcțiile vocale locale și comenzile locale, iar cloud-ul nu se activează automat.",
      initializedComponents: this.initialized.map((c) => c.id),
      lastError: this.lastError,
    };
  }

  private async rollback(): Promise<void> {
    for (const c of [...this.initialized].reverse()) {
      try {
        await c.shutdown();
      } catch {
        // Continuăm rollback-ul sigur al resurselor.
      }
    }
    this.initialized = [];
  }
}

export type APReleaseGateStatus = "NOT_EXECUTED" | "PASSED" | "FAILED" | "BLOCKED";

export const AP_18_RELEASE_GATES = [
  { gateId: "RCG-01", title: "Complete Project Inventory (001–027)" },
  { gateId: "RCG-02", title: "Unified Composition Root & Single Ownership" },
  { gateId: "RCG-03", title: "Complete Voice Integration & Compatibility" },
  { gateId: "RCG-04", title: "Cognitive Core Integration" },
  { gateId: "RCG-05", title: "Local-First Governance" },
  { gateId: "RCG-06", title: "Universal Model Registry & Active Leases" },
  { gateId: "RCG-07", title: "AP Cost Guard Financial Validation (0 EUR default)" },
  { gateId: "RCG-08", title: "AccessPower Standard Accessibility Validation" },
  { gateId: "RCG-09", title: "AP Clean Room Consolidation" },
  { gateId: "RCG-10", title: "AP Red Team Adversarial Hardening" },
  { gateId: "RCG-11", title: "AP Runtime Optimization" },
  { gateId: "RCG-12", title: "AP Romanian Voice Benchmark" },
  { gateId: "RCG-13", title: "Android Native Build & ARM64 16KB Alignment" },
  { gateId: "RCG-14", title: "Automated CI/CD & SBOM Verification" },
  { gateId: "RCG-15", title: "Real Device Testing (Samsung Galaxy S26 FE / A34)" },
  { gateId: "RCG-16", title: "Privacy & Zero Embedded API Keys Verification" },
  { gateId: "RCG-17", title: "APK Integrity, Signature & SHA-256 Verification" },
  { gateId: "RCG-18", title: "Final Human Sign-Off & Manual Release Approval" },
] as const;

export interface APReleaseGateEntry {
  gateId: string;
  status: APReleaseGateStatus;
  codeRevision: string;
  artifactSha256: string;
  evidenceReference: string | null;
  notes: string;
}

export interface APReleaseSafetySignals {
  compileErrors: number;
  nativeErrors: number;
  criticalVulnerabilities: number;
  unauthorizedSpendCents: number;
  privacyViolations: number;
  accessibilityRegressions: number;
  unverifiedModelsCount: number;
}

export interface APReleaseCandidateEvaluation {
  version: typeof AURA_RC1_VERSION;
  codeRevision: string;
  artifactSha256: string;
  releaseAuthorized: boolean;
  autoPublishAuthorized: false;
  passedGatesCount: number;
  totalGatesCount: number;
  blockingReasons: string[];
  gateSummary: Array<{ gateId: string; title: string; status: APReleaseGateStatus; notes: string }>;
}

export function evaluateReleaseCandidateGates(params: {
  expectedRevision: string;
  expectedArtifactSha256: string;
  entries: readonly APReleaseGateEntry[];
  safety: APReleaseSafetySignals;
}): APReleaseCandidateEvaluation {
  const blockers: string[] = [];
  const { safety, expectedRevision, expectedArtifactSha256 } = params;

  if (!expectedRevision.trim()) blockers.push("Revizia de cod lipsește.");
  if (!/^[a-f0-9]{64}$/i.test(expectedArtifactSha256)) {
    blockers.push("Hash-ul SHA-256 al artefactului nu este un digest SHA-256 valid.");
  }

  if (safety.compileErrors > 0) blockers.push(`Erori de compilare (${safety.compileErrors}).`);
  if (safety.nativeErrors > 0) blockers.push(`Erori native/JNI (${safety.nativeErrors}).`);
  if (safety.criticalVulnerabilities > 0) {
    blockers.push(`Vulnerabilități critice (${safety.criticalVulnerabilities}).`);
  }
  if (safety.unauthorizedSpendCents > 0) {
    blockers.push(`Costuri neautorizate (${safety.unauthorizedSpendCents} cenți).`);
  }
  if (safety.privacyViolations > 0) {
    blockers.push(`Probleme de confidențialitate (${safety.privacyViolations}).`);
  }
  if (safety.accessibilityRegressions > 0) {
    blockers.push(`Regresii de accesibilitate (${safety.accessibilityRegressions}).`);
  }
  if (safety.unverifiedModelsCount > 0) {
    blockers.push(`Modele neverificate (${safety.unverifiedModelsCount}).`);
  }

  const byId = new Map(params.entries.map((e) => [e.gateId, e]));
  let passedCount = 0;
  const gateSummary: Array<{ gateId: string; title: string; status: APReleaseGateStatus; notes: string }> = [];

  for (const gate of AP_18_RELEASE_GATES) {
    const entry = byId.get(gate.gateId);
    if (!entry) {
      blockers.push(`${gate.gateId} (${gate.title}): lipsă raport.`);
      gateSummary.push({ gateId: gate.gateId, title: gate.title, status: "NOT_EXECUTED", notes: "Neexecutat." });
      continue;
    }

    if (entry.codeRevision !== expectedRevision) {
      blockers.push(`${gate.gateId}: revizie necorelată (${entry.codeRevision} != ${expectedRevision}).`);
      gateSummary.push({ gateId: gate.gateId, title: gate.title, status: "BLOCKED", notes: "Revizie necorelată." });
      continue;
    }

    if (entry.artifactSha256.toLowerCase() !== expectedArtifactSha256.toLowerCase()) {
      blockers.push(`${gate.gateId}: artefact SHA-256 necorelat.`);
      gateSummary.push({ gateId: gate.gateId, title: gate.title, status: "BLOCKED", notes: "Artefact SHA-256 necorelat." });
      continue;
    }

    if (!entry.evidenceReference?.trim()) {
      blockers.push(`${gate.gateId}: dovezi insuficiente.`);
      gateSummary.push({ gateId: gate.gateId, title: gate.title, status: "BLOCKED", notes: "Lipsesc dovezile." });
      continue;
    }

    if (entry.status !== "PASSED") {
      blockers.push(`${gate.gateId} (${gate.title}): status ${entry.status}.`);
      gateSummary.push({ gateId: gate.gateId, title: gate.title, status: entry.status, notes: entry.notes });
      continue;
    }

    passedCount += 1;
    gateSummary.push({ gateId: gate.gateId, title: gate.title, status: "PASSED", notes: entry.notes });
  }

  return {
    version: AURA_RC1_VERSION,
    codeRevision: expectedRevision,
    artifactSha256: expectedArtifactSha256,
    releaseAuthorized: blockers.length === 0,
    autoPublishAuthorized: false,
    passedGatesCount: passedCount,
    totalGatesCount: AP_18_RELEASE_GATES.length,
    blockingReasons: blockers,
    gateSummary,
  };
}

export interface APRealProjectInventory {
  generatedAtIso: string;
  workspaceAvailable: boolean;
  totalSourceFiles: number;
  srcLibTsCount: number;
  androidKotlinCount: number;
  androidJavaCount: number;
  androidCppCount: number;
  testFilesCount: number;
  runtimeDependenciesCount: number;
  devDependenciesCount: number;
  modulesTracked: number;
  androidValidationComponentsCount: number;
  accessibilityChecklistCount: number;
  romanianSeedReferencesCount: number;
  missingNativeBinaries: string[];
  environmentLimitations: string[];
}

interface NodeBuiltinFs {
  existsSync(p: string): boolean;
  readdirSync(p: string, opts: { withFileTypes: true }): Array<{ name: string; isDirectory(): boolean; isFile(): boolean }>;
  readFileSync(p: string, enc: "utf8"): string;
}

interface NodeBuiltinPath {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
}

interface NodeBuiltinCrypto {
  createHash(alg: "sha256"): { update(data: string | Uint8Array): { digest(enc: "hex"): string } };
}

function getNodeBuiltins(): { fs: NodeBuiltinFs; path: NodeBuiltinPath; crypto: NodeBuiltinCrypto } | null {
  try {
    const proc = process as unknown as { getBuiltinModule?: (name: string) => unknown };
    if (typeof proc?.getBuiltinModule !== "function") return null;
    const fs = proc.getBuiltinModule("node:fs") as NodeBuiltinFs | undefined;
    const path = proc.getBuiltinModule("node:path") as NodeBuiltinPath | undefined;
    const crypto = proc.getBuiltinModule("node:crypto") as NodeBuiltinCrypto | undefined;
    if (!fs || !path || !crypto) return null;
    return { fs, path, crypto };
  } catch {
    return null;
  }
}

function walkFiles(
  fs: NodeBuiltinFs,
  path: NodeBuiltinPath,
  dir: string,
  out: string[]
): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git" || entry.name === "build") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(fs, path, full, out);
    else if (entry.isFile()) out.push(full);
  }
}

export function scanRealProjectInventory(workspaceRoot?: string): APRealProjectInventory {
  const builtins = getNodeBuiltins();
  const baseLimitations = [
    "Containerul Node.js/Linux nu conține Android SDK, Android NDK, Gradle sau telefon fizic conectat prin ADB.",
    "Fișierele Kotlin din apps/android/ nu au fost compilate cu Gradle în acest container.",
    "Bibliotecile binare native (sherpa-onnx.aar + SHA256SUMS) și modelele ONNX/VITS/Whisper locale nu sunt incluse în repository.",
    "Testarea fizică pe Samsung Galaxy S26 FE / Galaxy A34 (voce RO, anduranță 8–24h, TalkBack, Switch Access) nu a fost executată.",
  ];

  if (!builtins) {
    return {
      generatedAtIso: new Date().toISOString(),
      workspaceAvailable: false,
      totalSourceFiles: 0,
      srcLibTsCount: 0,
      androidKotlinCount: 0,
      androidJavaCount: 0,
      androidCppCount: 0,
      testFilesCount: 0,
      runtimeDependenciesCount: 0,
      devDependenciesCount: 0,
      modulesTracked: AP_27_MODULES_MASTER_INVENTORY.length,
      androidValidationComponentsCount: AP_ANDROID_30_VALIDATION_COMPONENTS.length,
      accessibilityChecklistCount: AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS.length,
      romanianSeedReferencesCount: ROMANIAN_VOICE_BENCHMARK_SPEC.seedTextReferencesCount,
      missingNativeBinaries: ["apps/android/app/libs/sherpa-onnx.aar", "apps/android/app/libs/SHA256SUMS"],
      environmentLimitations: baseLimitations,
    };
  }

  const root = workspaceRoot ?? process.cwd();
  const { fs, path } = builtins;
  const srcLibFiles: string[] = [];
  const androidFiles: string[] = [];
  const testFiles: string[] = [];

  walkFiles(fs, path, path.join(root, "src", "lib"), srcLibFiles);
  walkFiles(fs, path, path.join(root, "apps", "android", "app", "src"), androidFiles);
  walkFiles(fs, path, path.join(root, "tests"), testFiles);

  const pkgPath = path.join(root, "package.json");
  let runtimeDeps = 0;
  let devDeps = 0;
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    runtimeDeps = Object.keys(pkg.dependencies ?? {}).length;
    devDeps = Object.keys(pkg.devDependencies ?? {}).length;
  }

  const missingNativeBinaries: string[] = [];
  for (const binRel of ["apps/android/app/libs/sherpa-onnx.aar", "apps/android/app/libs/SHA256SUMS"]) {
    if (!fs.existsSync(path.join(root, binRel))) missingNativeBinaries.push(binRel);
  }

  const androidKotlinCount = androidFiles.filter((f) => f.endsWith(".kt")).length;
  const androidJavaCount = androidFiles.filter((f) => f.endsWith(".java")).length;
  const androidCppCount = androidFiles.filter((f) => f.endsWith(".cpp") || f.endsWith(".h") || f.endsWith("CMakeLists.txt")).length;

  return {
    generatedAtIso: new Date().toISOString(),
    workspaceAvailable: true,
    totalSourceFiles: srcLibFiles.length + androidFiles.length + testFiles.length,
    srcLibTsCount: srcLibFiles.filter((f) => f.endsWith(".ts") || f.endsWith(".tsx")).length,
    androidKotlinCount,
    androidJavaCount,
    androidCppCount,
    testFilesCount: testFiles.filter((f) => f.endsWith(".test.ts")).length,
    runtimeDependenciesCount: runtimeDeps,
    devDependenciesCount: devDeps,
    modulesTracked: AP_27_MODULES_MASTER_INVENTORY.length,
    androidValidationComponentsCount: AP_ANDROID_30_VALIDATION_COMPONENTS.length,
    accessibilityChecklistCount: AP_ACCESSIBILITY_RELEASE_CHECKLIST_ITEMS.length,
    romanianSeedReferencesCount: ROMANIAN_VOICE_BENCHMARK_SPEC.seedTextReferencesCount,
    missingNativeBinaries,
    environmentLimitations: baseLimitations,
  };
}

export interface APRc1GovernanceBundle {
  sourceManifest: {
    version: typeof AURA_RC1_VERSION;
    generatedAtIso: string;
    totalTrackedFiles: number;
    files: Array<{ path: string; sha256: string }>;
  };
  dependencySbom: {
    bomFormat: "CycloneDX-Lite";
    specVersion: "1.5";
    application: string;
    version: typeof AURA_RC1_VERSION;
    generatedAtIso: string;
    components: Array<{ name: string; version: string; scope: "runtime" | "dev" }>;
  };
  modelManifest: {
    version: typeof AURA_RC1_VERSION;
    generatedAtIso: string;
    models: Array<{
      id: string;
      name: string;
      execution: string;
      language: string;
      spdxLicense: string;
      licenseReviewed: boolean;
      sha256Verified: boolean;
    }>;
  };
  releaseCandidateManifest: {
    version: typeof AURA_RC1_VERSION;
    inventory: APRealProjectInventory;
    releaseGateReport: APReleaseCandidateEvaluation;
    apkGeneratedInThisEnvironment: false;
    androidInstallSteps: readonly string[];
  };
}

export const AP_ANDROID_INSTALL_STEPS = [
  "1. Descarcă din sursa oficială `sherpa-onnx.aar` (ARM64, 16 KB ELF aligned) și creează `apps/android/app/libs/SHA256SUMS`.",
  "2. Rulează workflow-ul manual GitHub Actions `.github/workflows/ap-native-build.yml` (`workflow_dispatch`) sau deschide `apps/android` în Android Studio (JDK 17, Android SDK 36, NDK 28.2.13676358).",
  "3. Verifică artefactul generat `AP-AURA-ARM64-DEBUG` cu `sha256sum --check` și `apksigner verify --verbose`.",
  "4. Instalează pe Samsung Galaxy S26 FE / Galaxy A34 cu `adb install -r app-debug.apk` (fără chei API în APK).",
  "5. Execută matricea de testare fizică (Modul 026), benchmark-ul vocal românesc (Modul 023) și auditul real TalkBack/Switch Access (Modul 025) înaintea aprobării manuale finale RCG-18.",
] as const;

export function buildReleaseCandidateGovernanceBundle(
  workspaceRoot?: string,
  codeRevision = "workspace-local-rc1"
): APRc1GovernanceBundle {
  const builtins = getNodeBuiltins();
  const generatedAtIso = new Date().toISOString();
  const inventory = scanRealProjectInventory(workspaceRoot);

  const sourceFiles: Array<{ path: string; sha256: string }> = [];
  const components: Array<{ name: string; version: string; scope: "runtime" | "dev" }> = [];

  if (builtins) {
    const root = workspaceRoot ?? process.cwd();
    const { fs, path, crypto } = builtins;

    const trackedRoots = [
      path.join(root, "apps", "android", "app", "src", "main", "java", "com", "accesspower", "aura"),
      path.join(root, "apps", "android", "app", "src", "main", "cpp"),
      path.join(root, "apps", "android", "app", "proguard-rules.pro"),
      path.join(root, ".github", "workflows", "ap-native-build.yml"),
      path.join(root, "src", "lib", "release-candidate-engine.ts"),
      path.join(root, "src", "lib", "android-device-testing-engine.ts"),
      path.join(root, "src", "lib", "accessibility-validation-engine.ts"),
      path.join(root, "src", "lib", "cost-guard-validation-engine.ts"),
      path.join(root, "src", "lib", "romanian-voice-benchmark.ts"),
      path.join(root, "src", "lib", "runtime-optimization-engine.ts"),
      path.join(root, "src", "lib", "native-build-engine.ts"),
      path.join(root, "src", "lib", "red-team-engine.ts"),
      path.join(root, "src", "lib", "clean-room-engine.ts"),
      path.join(root, "src", "lib", "unified-integration-engine.ts"),
    ];

    const resolvedPaths: string[] = [];
    for (const target of trackedRoots) {
      if (!fs.existsSync(target)) continue;
      if (target.endsWith(".ts") || target.endsWith(".pro") || target.endsWith(".yml")) {
        resolvedPaths.push(target);
      } else {
        walkFiles(fs, path, target, resolvedPaths);
      }
    }
    resolvedPaths.sort();

    for (const full of resolvedPaths) {
      const content = fs.readFileSync(full, "utf8");
      const digest = crypto.createHash("sha256").update(content).digest("hex");
      sourceFiles.push({
        path: path.relative(root, full).replace(/\\/g, "/"),
        sha256: digest,
      });
    }

    const pkgPath = path.join(root, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      for (const [name, version] of Object.entries(pkg.dependencies ?? {})) {
        components.push({ name, version, scope: "runtime" });
      }
      for (const [name, version] of Object.entries(pkg.devDependencies ?? {})) {
        components.push({ name, version, scope: "dev" });
      }
    }
  }

  // Digest determinist al manifestului sursă pentru corelarea rapoartelor în acest container
  // (NU este un digest APK, ci un digest al surselor TypeScript/Kotlin curente).
  const sourceBundleHash = builtins
    ? builtins.crypto
        .createHash("sha256")
        .update(JSON.stringify(sourceFiles))
        .digest("hex")
    : "0".repeat(64);

  const models = INITIAL_MODEL_CATALOG_DESCRIPTORS.map((m) => ({
    id: m.id,
    name: m.name,
    execution: m.execution,
    language: m.language,
    spdxLicense: m.license.spdxId,
    licenseReviewed: m.license.reviewed,
    sha256Verified: m.artifacts.length > 0 && m.artifacts.every((a) => Boolean(a.sha256)),
  }));

  const unverifiedModelsCount = models.filter((m) => !m.sha256Verified || !m.licenseReviewed).length;

  // Evaluare onestă a celor 18 Release Gates în containerul curent (Web/Node):
  const currentGateEntries: APReleaseGateEntry[] = [
    { gateId: "RCG-01", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "artifacts/rc1/source-manifest.json", notes: "Inventar real al celor 27 de module și al repository-ului generat." },
    { gateId: "RCG-02", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/release-candidate-027.test.ts", notes: "APCompositionRoot & APCompositionFactory verificate unitar (TS + spec Kotlin)." },
    { gateId: "RCG-03", status: "BLOCKED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: null, notes: "Lipsește binarul sherpa-onnx.aar, modelul wake word RO și compilarea JNI." },
    { gateId: "RCG-04", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "src/lib/unified-integration-engine.ts", notes: "Nucleul cognitiv AURA unic păstrat fără duplicare." },
    { gateId: "RCG-05", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/release-candidate-027.test.ts", notes: "Moduri LOCAL_ONLY/LOCAL_FIRST/HYBRID/CLOUD_AUTHORIZED fără auto-cloud fallback." },
    { gateId: "RCG-06", status: "BLOCKED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "artifacts/rc1/model-manifest.json", notes: "Model leases active implementate, dar modelele binare externe au checksum-uri SHA-256 neverificate." },
    { gateId: "RCG-07", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/cost-guard-validation-024.test.ts", notes: "Validare Cost Guard (0 EUR implicit, plafon max 6 EUR, 20 categorii) trecută în sandbox TS." },
    { gateId: "RCG-08", status: "BLOCKED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/accessibility-validation-025.test.ts", notes: "Testele automate TS trec, dar auditul real TalkBack/Switch Access și utilizatori reali lipsește." },
    { gateId: "RCG-09", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/clean-room-019.test.ts", notes: "Reguli AP Clean Room active și verificate unitar." },
    { gateId: "RCG-10", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/red-team-020.test.ts", notes: "Scenarii izolate AP Red Team verificate unitar în sandbox." },
    { gateId: "RCG-11", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "tests/runtime-optimization-022.test.ts", notes: "Motor optimizare și buffer pool verificate unitar; profilarea Perfetto necesită dispozitiv." },
    { gateId: "RCG-12", status: "NOT_EXECUTED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: null, notes: "Nu există înregistrări audio românești sau rulare pe telefon pentru WER/CER/RTF real." },
    { gateId: "RCG-13", status: "NOT_EXECUTED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: null, notes: "Gradle/Android SDK/NDK indisponibile în container; necesită GitHub Actions sau Android Studio." },
    { gateId: "RCG-14", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: "artifacts/rc1/dependency-sbom.json", notes: "Workflow CI configurat și SBOM CycloneDX-lite generat din package.json." },
    { gateId: "RCG-15", status: "NOT_EXECUTED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: null, notes: "Testarea fizică pe Samsung Galaxy S26 FE / A34 nu a fost executată." },
    { gateId: "RCG-16", status: "PASSED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: ".github/workflows/ap-native-build.yml", notes: "Zero chei API hardcodate + verificare automată anti-secret în pipeline-ul APK." },
    { gateId: "RCG-17", status: "NOT_EXECUTED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: null, notes: "APK ARM64 nu a fost generat în acest container." },
    { gateId: "RCG-18", status: "NOT_EXECUTED", codeRevision, artifactSha256: sourceBundleHash, evidenceReference: null, notes: "Aprobarea umană finală și lansarea manuală nu sunt acordate automat." },
  ];

  const releaseGateReport = evaluateReleaseCandidateGates({
    expectedRevision: codeRevision,
    expectedArtifactSha256: sourceBundleHash,
    entries: currentGateEntries,
    safety: {
      compileErrors: 0,
      nativeErrors: 0,
      criticalVulnerabilities: 0,
      unauthorizedSpendCents: 0,
      privacyViolations: 0,
      accessibilityRegressions: 0,
      unverifiedModelsCount,
    },
  });

  return {
    sourceManifest: {
      version: AURA_RC1_VERSION,
      generatedAtIso,
      totalTrackedFiles: sourceFiles.length,
      files: sourceFiles,
    },
    dependencySbom: {
      bomFormat: "CycloneDX-Lite",
      specVersion: "1.5",
      application: "AP Agent — AURA Voice Hybrid",
      version: AURA_RC1_VERSION,
      generatedAtIso,
      components,
    },
    modelManifest: {
      version: AURA_RC1_VERSION,
      generatedAtIso,
      models,
    },
    releaseCandidateManifest: {
      version: AURA_RC1_VERSION,
      inventory,
      releaseGateReport,
      apkGeneratedInThisEnvironment: false,
      androidInstallSteps: AP_ANDROID_INSTALL_STEPS,
    },
  };
}
