/**
 * AP AGENT — AP UNIFIED INTEGRATION ENGINE (APS-UNIFIED-INTEGRATION-018)
 *
 * Implements the TypeScript Composition Root, Dependency Graph Resolver (Kahn/DFS topological sort),
 * Module Inventory (001–018), Contract Gap Register, and Unified Runtime Lifecycle Coordinator
 * matching `com.accesspower.aura.voice.APUnifiedIntegrationEngine` & `APIntegrationModuleFactory`.
 *
 * Scope & Honesty Declaration:
 * - Connects the 17 module TypeScript specifications & runtime bridges inside this workspace
 *   (`001`–`012`, `014`–`017`) under a single lifecycle & dependency resolver.
 * - Native Android libraries (`sherpa-onnx.aar`, JNI, `AudioRecord`, `AudioTrack`, `ForegroundService`)
 *   cannot be compiled or executed in this web/Linux Node runtime; building the APK requires
 *   Android Studio or a GitHub Actions Android runner (`021 — Native Build`).
 * - Module `013 — AP Unified Voice Pipeline` has not been supplied as a standalone Kotlin/TS file in
 *   this workspace yet, so `APIntegratedConversation` tracks that missing link explicitly.
 */

import { SHERPA_ONNX_KOTLIN_SPEC } from "./sherpa-onnx-bridge";
import { ROMANIAN_PHONEMIZER_SPEC } from "./romanian-phonemizer";
import { PIPER_MIHAI_TTS_SPEC } from "./piper-mihai-tts";
import { SILERO_VAD_SPEC } from "./silero-vad-bridge";
import { SPEECH_DENOISER_SPEC } from "./speech-denoiser-bridge";
import { CONTINUOUS_AUDIO_STREAMING_SPEC } from "./audio-streaming-bridge";
import { SPEECH_RECOGNITION_SPEC } from "./speech-recognition-bridge";
import { KEYWORD_SPOTTER_SPEC } from "./keyword-spotter-bridge";
import { AUDIO_PLAYBACK_SPEC } from "./audio-playback-bridge";
import { BARGE_IN_SPEC } from "./barge-in-bridge";
import { GROQ_INTELLIGENCE_SPEC } from "./groq-intelligence-bridge";
import { GROQ_WHISPER_SPEC } from "./groq-whisper-bridge";
import { MODEL_REGISTRY_SPEC } from "./model-registry-bridge";
import { COST_GUARD_SPEC } from "./cost-guard-bridge";
import { STANDARD_ACCESSIBILITY_SPEC } from "./standard-accessibility-bridge";
import {
  ANDROID_NATIVE_BRIDGE_SPEC,
  type APNativeExecutionMode,
} from "./android-voice-native-bridge";

export type APIntegrationState =
  | "UNINITIALIZED"
  | "INITIALIZING"
  | "VALIDATING"
  | "READY"
  | "STARTING"
  | "ACTIVE"
  | "STOPPING"
  | "DEGRADED"
  | "RECOVERING"
  | "ERROR"
  | "RELEASED";

export type APModuleState =
  | "REGISTERED"
  | "INITIALIZING"
  | "READY"
  | "ACTIVE"
  | "DEGRADED"
  | "FAILED"
  | "RELEASED";

export type APModuleCriticality = "REQUIRED" | "OPTIONAL";

export interface APIntegrationConfig {
  language: string;
  localFirst: boolean;
  defaultBudgetEUR: number;
  maximumBudgetEUR: number;
  initializationTimeoutMs: number;
  moduleTimeoutMs: number;
  shutdownTimeoutMs: number;
  healthCheckIntervalMs: number;
  automaticMicrophoneRestart: boolean;
}

export interface APModuleHealth {
  healthy: boolean;
  ready: boolean;
  message?: string | null;
  details?: Record<string, unknown>;
}

export interface APIntegrationModule {
  id: string;
  moduleNumber: string;
  name: string;
  dependencies: string[];
  criticality: APModuleCriticality;
  resourceOwner: string;
  bridgeFile: string | null;
  initialize: () => Promise<void>;
  release: () => Promise<void>;
  health: () => Promise<APModuleHealth>;
  releaseUnusedResources?: () => Promise<void>;
}

export interface APModuleReport {
  id: string;
  moduleNumber: string;
  name: string;
  state: APModuleState;
  initializationTimeMs: number;
  error: string | null;
}

export interface APIntegrationReport {
  state: APIntegrationState;
  registeredModules: number;
  readyModules: number;
  failedModules: number;
  initializationTimeMs: number;
  executionMode: APNativeExecutionMode;
  microphoneActive: boolean;
  generation: number;
  modules: APModuleReport[];
  error: string | null;
}

export interface APIntegratedConversation {
  start(): Promise<void>;
  stop(): Promise<void>;
  interrupt(): Promise<void>;
  submitText(text: string): Promise<void>;
  repeatLastResponse(): Promise<void>;
  setExecutionMode(mode: APNativeExecutionMode): Promise<void>;
  isMicrophoneActive(): boolean;
  isReady(): boolean;
}

export interface APContractGap {
  id: string;
  modulesAffected: string[];
  severity: "BLOCKER" | "HIGH" | "MEDIUM";
  description: string;
  resolutionStatus: "RESOLVED_IN_TS_BRIDGE" | "REQUIRES_KOTLIN_MODULE" | "REQUIRES_ANDROID_BUILD";
}

export const DEFAULT_AP_INTEGRATION_CONFIG: APIntegrationConfig = {
  language: "ro-RO",
  localFirst: true,
  defaultBudgetEUR: 0.0,
  maximumBudgetEUR: 6.0,
  initializationTimeoutMs: 120_000,
  moduleTimeoutMs: 30_000,
  shutdownTimeoutMs: 15_000,
  healthCheckIntervalMs: 15_000,
  automaticMicrophoneRestart: false,
};

export const UNIFIED_CONTRACT_GAPS: readonly APContractGap[] = [
  {
    id: "GAP-013-PIPELINE",
    modulesAffected: ["013", "018"],
    severity: "BLOCKER",
    description:
      "Modulul 013 (APUnifiedVoicePipeline.kt) nu a fost furnizat ca fișier separat în workspace; adaptorul concret APIntegratedConversation este reprezentat contractual până la livrarea codului 013.",
    resolutionStatus: "REQUIRES_KOTLIN_MODULE",
  },
  {
    id: "GAP-014-NAMING",
    modulesAffected: ["014", "017", "018"],
    severity: "MEDIUM",
    description:
      "Diagrama din modulul 017 referă `APVoiceModelRegistry.kt`, iar specificația 014 și Factory 018 folosesc clasa `APModelRegistry`.",
    resolutionStatus: "RESOLVED_IN_TS_BRIDGE",
  },
  {
    id: "GAP-017-WINDOW-APNATIVE",
    modulesAffected: ["017", "apps/android"],
    severity: "HIGH",
    description:
      "Interfața existentă `src/platform/native-bridge.ts` (`@JavascriptInterface`) coexistă cu noul adaptor `src/services/ap-native-bridge.ts` (`WebViewCompat.addWebMessageListener`), fără coliziune de tipuri TypeScript; unificarea pe Kotlin se finalizează în etapa 021.",
    resolutionStatus: "RESOLVED_IN_TS_BRIDGE",
  },
  {
    id: "GAP-021-NATIVE-TOOLCHAIN",
    modulesAffected: ["001-018"],
    severity: "BLOCKER",
    description:
      "Compilarea Kotlin, NDK/JNI și legarea `sherpa-onnx.aar` pentru ARM64 necesită Gradle/Android SDK (GitHub Actions sau Android Studio), indisponibile în mediul browser/Node.",
    resolutionStatus: "REQUIRES_ANDROID_BUILD",
  },
];

export const UNIFIED_MODULE_ORDER_SPEC = [
  { order: 1, id: "model-registry", moduleNumber: "014", name: MODEL_REGISTRY_SPEC.name, regime: "Obligatoriu" },
  { order: 2, id: "cost-guard", moduleNumber: "015", name: COST_GUARD_SPEC.name, regime: "Obligatoriu" },
  { order: 3, id: "accessibility", moduleNumber: "016", name: STANDARD_ACCESSIBILITY_SPEC.name, regime: "Obligatoriu" },
  { order: 4, id: "sherpa-runtime", moduleNumber: "001", name: "AP Sherpa-ONNX Runtime", regime: "Obligatoriu" },
  { order: 5, id: "romanian-phonemizer", moduleNumber: "002", name: ROMANIAN_PHONEMIZER_SPEC.name, regime: "Obligatoriu pentru Piper" },
  { order: 6, id: "piper-tts", moduleNumber: "003", name: PIPER_MIHAI_TTS_SPEC.name, regime: "Obligatoriu pentru voce locală" },
  { order: 7, id: "silero-vad", moduleNumber: "004", name: SILERO_VAD_SPEC.name, regime: "Obligatoriu" },
  { order: 8, id: "speech-denoiser", moduleNumber: "005", name: SPEECH_DENOISER_SPEC.name, regime: "Opțional" },
  { order: 9, id: "audio-playback", moduleNumber: "009", name: AUDIO_PLAYBACK_SPEC.name, regime: "Obligatoriu" },
  { order: 10, id: "speech-recognition", moduleNumber: "007", name: SPEECH_RECOGNITION_SPEC.name, regime: "Obligatoriu pentru STT offline" },
  { order: 11, id: "keyword-spotter", moduleNumber: "008", name: KEYWORD_SPOTTER_SPEC.name, regime: "Opțional" },
  { order: 12, id: "groq-intelligence", moduleNumber: "011", name: GROQ_INTELLIGENCE_SPEC.name, regime: "Opțional" },
  { order: 13, id: "groq-speech", moduleNumber: "012", name: GROQ_WHISPER_SPEC.name, regime: "Opțional" },
  { order: 14, id: "audio-streaming", moduleNumber: "006", name: CONTINUOUS_AUDIO_STREAMING_SPEC.name, regime: "Obligatoriu" },
  { order: 15, id: "barge-in", moduleNumber: "010", name: BARGE_IN_SPEC.name, regime: "Obligatoriu" },
  { order: 16, id: "unified-voice-pipeline", moduleNumber: "013", name: "AP Unified Voice Pipeline", regime: "Obligatoriu" },
  { order: 17, id: "android-native-bridge", moduleNumber: "017", name: ANDROID_NATIVE_BRIDGE_SPEC.name, regime: "Punct de intrare Android" },
] as const;

export function resolveIntegrationDependencies(
  modules: readonly APIntegrationModule[]
): APIntegrationModule[] {
  const seenIds = new Set<string>();
  for (const mod of modules) {
    if (seenIds.has(mod.id)) {
      throw new Error(`Identificatori de module duplicați: ${mod.id}`);
    }
    seenIds.add(mod.id);
  }

  const registry = new Map(modules.map((m) => [m.id, m]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: APIntegrationModule[] = [];

  const visit = (id: string) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new Error(`Dependență circulară: ${id}`);
    }
    const mod = registry.get(id);
    if (!mod) {
      throw new Error(`Modul lipsă: ${id}`);
    }
    visiting.add(id);
    for (const dep of mod.dependencies) {
      visit(dep);
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(mod);
  };

  for (const mod of modules) {
    visit(mod.id);
  }

  return ordered;
}

export function createDefaultAuraIntegrationModules(): APIntegrationModule[] {
  const makeDescriptorModule = (
    id: string,
    moduleNumber: string,
    name: string,
    dependencies: string[],
    criticality: APModuleCriticality,
    resourceOwner: string,
    bridgeFile: string | null,
    readyState = true
  ): APIntegrationModule => {
    let active = false;
    return {
      id,
      moduleNumber,
      name,
      dependencies,
      criticality,
      resourceOwner,
      bridgeFile,
      initialize: async () => {
        active = readyState;
      },
      release: async () => {
        active = false;
      },
      health: async () => ({
        healthy: active,
        ready: active,
        message: active ? "Specificație bridge disponibilă." : "Neinițializat.",
        details: { moduleNumber, resourceOwner, bridgeFile },
      }),
      releaseUnusedResources: async () => {},
    };
  };

  return [
    makeDescriptorModule("model-registry", MODEL_REGISTRY_SPEC.moduleId, MODEL_REGISTRY_SPEC.name, [], "REQUIRED", "APModelRegistry", "src/lib/model-registry-bridge.ts"),
    makeDescriptorModule("cost-guard", COST_GUARD_SPEC.moduleId, COST_GUARD_SPEC.name, [], "REQUIRED", "APCostGuard", "src/lib/cost-guard-bridge.ts"),
    makeDescriptorModule("accessibility", STANDARD_ACCESSIBILITY_SPEC.moduleId, STANDARD_ACCESSIBILITY_SPEC.name, [], "REQUIRED", "APStandardAccessibility", "src/lib/standard-accessibility-bridge.ts"),
    makeDescriptorModule("sherpa-runtime", "001", SHERPA_ONNX_KOTLIN_SPEC.className, ["model-registry"], "REQUIRED", "APSherpaRuntime", "src/lib/sherpa-onnx-bridge.ts"),
    makeDescriptorModule("romanian-phonemizer", ROMANIAN_PHONEMIZER_SPEC.moduleId, ROMANIAN_PHONEMIZER_SPEC.name, ["sherpa-runtime"], "REQUIRED", "APRomanianPhonemizer", "src/lib/romanian-phonemizer.ts"),
    makeDescriptorModule("piper-tts", PIPER_MIHAI_TTS_SPEC.moduleId, PIPER_MIHAI_TTS_SPEC.name, ["sherpa-runtime", "romanian-phonemizer"], "REQUIRED", "APPiperMihaiTTS", "src/lib/piper-mihai-tts.ts"),
    makeDescriptorModule("silero-vad", SILERO_VAD_SPEC.moduleId, SILERO_VAD_SPEC.name, ["sherpa-runtime"], "REQUIRED", "APSileroVAD", "src/lib/silero-vad-bridge.ts"),
    makeDescriptorModule("speech-denoiser", SPEECH_DENOISER_SPEC.moduleId, SPEECH_DENOISER_SPEC.name, ["sherpa-runtime"], "OPTIONAL", "APSpeechDenoiser", "src/lib/speech-denoiser-bridge.ts"),
    makeDescriptorModule("audio-playback", AUDIO_PLAYBACK_SPEC.moduleId, AUDIO_PLAYBACK_SPEC.name, ["piper-tts"], "REQUIRED", "APAudioPlaybackEngine", "src/lib/audio-playback-bridge.ts"),
    makeDescriptorModule("speech-recognition", SPEECH_RECOGNITION_SPEC.moduleId, SPEECH_RECOGNITION_SPEC.name, ["sherpa-runtime", "cost-guard"], "REQUIRED", "APSpeechRecognition", "src/lib/speech-recognition-bridge.ts"),
    makeDescriptorModule("keyword-spotter", KEYWORD_SPOTTER_SPEC.moduleId, KEYWORD_SPOTTER_SPEC.name, ["sherpa-runtime"], "OPTIONAL", "APKeywordSpotter", "src/lib/keyword-spotter-bridge.ts"),
    makeDescriptorModule("groq-intelligence", GROQ_INTELLIGENCE_SPEC.moduleId, GROQ_INTELLIGENCE_SPEC.name, ["cost-guard"], "OPTIONAL", "APGroqIntelligenceProvider", "src/lib/groq-intelligence-bridge.ts"),
    makeDescriptorModule("groq-speech", GROQ_WHISPER_SPEC.moduleId, GROQ_WHISPER_SPEC.name, ["cost-guard"], "OPTIONAL", "APGroqWhisperProvider", "src/lib/groq-whisper-bridge.ts"),
    makeDescriptorModule("audio-streaming", CONTINUOUS_AUDIO_STREAMING_SPEC.moduleId, CONTINUOUS_AUDIO_STREAMING_SPEC.name, ["silero-vad", "speech-denoiser"], "REQUIRED", "APContinuousAudioStreamingEngine", "src/lib/audio-streaming-bridge.ts"),
    makeDescriptorModule("barge-in", BARGE_IN_SPEC.moduleId, BARGE_IN_SPEC.name, ["audio-streaming", "audio-playback", "piper-tts"], "REQUIRED", "APBargeInController", "src/lib/barge-in-bridge.ts"),
    makeDescriptorModule("unified-voice-pipeline", "013", "AP Unified Voice Pipeline", ["audio-streaming", "speech-recognition", "barge-in", "accessibility"], "REQUIRED", "APUnifiedVoicePipeline", null),
    makeDescriptorModule("android-native-bridge", ANDROID_NATIVE_BRIDGE_SPEC.moduleId, ANDROID_NATIVE_BRIDGE_SPEC.name, ["unified-voice-pipeline", "cost-guard", "accessibility"], "REQUIRED", "APAndroidNativeBridge", "src/lib/android-voice-native-bridge.ts"),
  ];
}

export class APUnifiedIntegrationEngine {
  private state: APIntegrationState = "UNINITIALIZED";
  private orderedModules: APIntegrationModule[] = [];
  private initializedModules = new Set<string>();
  private moduleReports = new Map<string, APModuleReport>();
  private generation = 0;
  private initialized = false;
  private released = false;
  private initializationTimeMs = 0;
  private executionMode: APNativeExecutionMode = "HYBRID";
  private lastError: string | null = null;
  private pendingLifecycle: Promise<void> = Promise.resolve();

  constructor(
    private readonly conversation: APIntegratedConversation,
    private readonly modules: readonly APIntegrationModule[],
    private readonly config: APIntegrationConfig = DEFAULT_AP_INTEGRATION_CONFIG
  ) {
    if (config.defaultBudgetEUR !== 0.0) {
      throw new Error("Bugetul implicit trebuie să fie 0.0 EUR.");
    }
    if (config.maximumBudgetEUR < 0.0 || config.maximumBudgetEUR > 6.0) {
      throw new Error("Plafonul maxim configurabil nu poate depăși 6.0 EUR.");
    }
    if (config.automaticMicrophoneRestart) {
      throw new Error("Reactivarea automată a microfonului este interzisă.");
    }
  }

  private runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const next = this.pendingLifecycle.then(task, task);
    this.pendingLifecycle = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async initialize(): Promise<APIntegrationReport> {
    return this.runSerialized(async () => {
      if (this.released) {
        throw new Error("Engine-ul de integrare a fost deja eliberat.");
      }
      if (this.initialized) {
        return this.getReport();
      }

      const startedAt = Date.now();
      this.lastError = null;
      this.state = "INITIALIZING";

      try {
        this.orderedModules = resolveIntegrationDependencies(this.modules);
        this.moduleReports.clear();

        for (const mod of this.orderedModules) {
          this.moduleReports.set(mod.id, {
            id: mod.id,
            moduleNumber: mod.moduleNumber,
            name: mod.name,
            state: "REGISTERED",
            initializationTimeMs: 0,
            error: null,
          });
        }

        for (const mod of this.orderedModules) {
          await this.initializeSingleModule(mod);
        }

        this.state = "VALIDATING";
        this.validateRequiredModules();

        if (!this.conversation.isReady()) {
          throw new Error("Pipeline-ul vocal nu este pregătit.");
        }

        await this.conversation.setExecutionMode(this.executionMode);
        this.initialized = true;
        this.initializationTimeMs = Date.now() - startedAt;

        const hasFailedOptional = Array.from(this.moduleReports.values()).some(
          (r) => r.state === "FAILED"
        );
        this.state = hasFailedOptional ? "DEGRADED" : "READY";
        return this.getReport();
      } catch (err) {
        await this.rollbackInitialization();
        this.lastError = err instanceof Error ? err.message : String(err);
        this.state = "ERROR";
        throw err;
      }
    });
  }

  private async initializeSingleModule(mod: APIntegrationModule): Promise<void> {
    const missingDeps = mod.dependencies.filter((d) => !this.initializedModules.has(d));
    if (missingDeps.length > 0) {
      const msg = `Dependențe indisponibile: ${missingDeps.join(", ")}`;
      this.moduleReports.set(mod.id, {
        id: mod.id,
        moduleNumber: mod.moduleNumber,
        name: mod.name,
        state: "FAILED",
        initializationTimeMs: 0,
        error: msg,
      });
      if (mod.criticality === "REQUIRED") {
        throw new Error(msg);
      }
      return;
    }

    const start = Date.now();
    this.moduleReports.set(mod.id, {
      id: mod.id,
      moduleNumber: mod.moduleNumber,
      name: mod.name,
      state: "INITIALIZING",
      initializationTimeMs: 0,
      error: null,
    });

    try {
      await mod.initialize();
      const health = await mod.health();
      if (!health.healthy || !health.ready) {
        throw new Error(health.message ?? "Modul indisponibil");
      }
      this.initializedModules.add(mod.id);
      this.moduleReports.set(mod.id, {
        id: mod.id,
        moduleNumber: mod.moduleNumber,
        name: mod.name,
        state: "READY",
        initializationTimeMs: Date.now() - start,
        error: null,
      });
    } catch (err) {
      try {
        await mod.release();
      } catch {}
      const msg = err instanceof Error ? err.message : String(err);
      this.moduleReports.set(mod.id, {
        id: mod.id,
        moduleNumber: mod.moduleNumber,
        name: mod.name,
        state: "FAILED",
        initializationTimeMs: Date.now() - start,
        error: msg,
      });
      if (mod.criticality === "REQUIRED") {
        throw err;
      }
    }
  }

  private validateRequiredModules(): void {
    const missing = this.orderedModules.filter(
      (m) => m.criticality === "REQUIRED" && !this.initializedModules.has(m.id)
    );
    if (missing.length > 0) {
      throw new Error(`Module obligatorii indisponibile: ${missing.map((m) => m.id).join(", ")}`);
    }
  }

  private async rollbackInitialization(): Promise<void> {
    this.initialized = false;
    for (const mod of [...this.orderedModules].reverse()) {
      if (this.initializedModules.has(mod.id)) {
        try {
          await mod.release();
        } catch {}
        this.moduleReports.set(mod.id, {
          id: mod.id,
          moduleNumber: mod.moduleNumber,
          name: mod.name,
          state: "RELEASED",
          initializationTimeMs: 0,
          error: null,
        });
      }
    }
    this.initializedModules.clear();
  }

  async start(): Promise<void> {
    return this.runSerialized(async () => {
      if (!this.initialized || this.released) {
        throw new Error("Engine neinițializat.");
      }
      this.validateRequiredModules();
      if (this.conversation.isMicrophoneActive()) return;
      this.generation += 1;
      this.state = "STARTING";
      await this.conversation.start();
      if (!this.conversation.isMicrophoneActive()) {
        throw new Error("Microfonul nu a fost activat.");
      }
      this.state = "ACTIVE";
    });
  }

  async stop(): Promise<void> {
    return this.runSerialized(async () => {
      if (!this.initialized || this.released) return;
      this.generation += 1;
      this.state = "STOPPING";
      await this.conversation.interrupt();
      await this.conversation.stop();
      if (this.conversation.isMicrophoneActive()) {
        throw new Error("Microfonul este încă activ.");
      }
      this.state = "READY";
    });
  }

  async interrupt(): Promise<void> {
    if (!this.initialized || this.released) {
      throw new Error("Engine indisponibil.");
    }
    this.generation += 1;
    await this.conversation.interrupt();
  }

  async setExecutionMode(mode: APNativeExecutionMode): Promise<void> {
    return this.runSerialized(async () => {
      if (!this.initialized || this.released) {
        throw new Error("Engine indisponibil.");
      }
      await this.conversation.interrupt();
      this.generation += 1;
      await this.conversation.setExecutionMode(mode);
      this.executionMode = mode;
    });
  }

  async release(): Promise<void> {
    return this.runSerialized(async () => {
      if (this.released) return;
      this.released = true;
      this.generation += 1;
      try {
        await this.conversation.interrupt();
        await this.conversation.stop();
      } catch {}
      await this.rollbackInitialization();
      this.state = "RELEASED";
    });
  }

  getReport(): APIntegrationReport {
    const modules = Array.from(this.moduleReports.values());
    return {
      state: this.state,
      registeredModules: this.modules.length,
      readyModules: modules.filter((m) => m.state === "READY" || m.state === "ACTIVE").length,
      failedModules: modules.filter((m) => m.state === "FAILED").length,
      initializationTimeMs: this.initializationTimeMs,
      executionMode: this.executionMode,
      microphoneActive: this.conversation.isReady() ? this.conversation.isMicrophoneActive() : false,
      generation: this.generation,
      modules,
      error: this.lastError,
    };
  }
}

let singletonRoot: APUnifiedIntegrationEngine | null = null;

export function createAuraCompositionRoot(
  conversation?: APIntegratedConversation
): APUnifiedIntegrationEngine {
  if (singletonRoot) return singletonRoot;
  const fallbackConversation: APIntegratedConversation = conversation ?? {
    start: async () => {},
    stop: async () => {},
    interrupt: async () => {},
    submitText: async () => {},
    repeatLastResponse: async () => {},
    setExecutionMode: async () => {},
    isMicrophoneActive: () => false,
    isReady: () => true,
  };
  singletonRoot = new APUnifiedIntegrationEngine(
    fallbackConversation,
    createDefaultAuraIntegrationModules(),
    DEFAULT_AP_INTEGRATION_CONFIG
  );
  return singletonRoot;
}

export const UNIFIED_INTEGRATION_SPEC = {
  moduleId: "018",
  name: "AP Unified Integration Engine",
  packageName: "com.accesspower.aura.voice",
  classes: ["APUnifiedIntegrationEngine", "APIntegrationModuleFactory"],
  contractualInterface: "APNativeVoiceRuntime",
  conversationAdapterInterface: "APIntegratedConversation",
  orderedModuleCount: UNIFIED_MODULE_ORDER_SPEC.length,
  contractGaps: UNIFIED_CONTRACT_GAPS,
  defaultBudgetEUR: 0.0,
  maxBudgetEUR: 6.0,
  automaticMicrophoneRestart: false,
} as const;

export function getUnifiedIntegrationSummary(): string {
  return `Modulul 018 (${UNIFIED_INTEGRATION_SPEC.name}) unifică cele ${UNIFIED_INTEGRATION_SPEC.orderedModuleCount} module într-un graf ordonat de dependențe cu Composition Root unic, rollback controlat, politică financiară 0 €/lună implicit (max 6 €) și evidențierea transparentă a celor ${UNIFIED_INTEGRATION_SPEC.contractGaps.length} puncte contractuale de rezolvat înainte de build-ul Android nativ.`;
}
