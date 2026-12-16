import { globalStop } from "../global-stop";
import { webLLMEngine } from "../llm/webllm-engine";
import { semanticEngine } from "../semantic/semantic-engine";
import { memoryCategories } from "./memory-categories";
import { MEMORY_CONFIG } from "./memory-config";
import { memoryDatabase } from "./memory-database";

export type DeviceTier = "constrained-mobile" | "standard-mobile" | "desktop";

export interface MobileEnvironmentProbe {
  deviceMemoryGB?: number | null;
  hardwareConcurrency?: number | null;
  userAgent?: string;
  isCoarsePointer?: boolean;
  saveData?: boolean;
  onLine?: boolean;
}

export interface MobileDeviceProfile {
  tier: DeviceTier;
  isMobile: boolean;
  isConstrainedRam: boolean;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  saveData: boolean;
  onLine: boolean;
}

export interface MemoryResourceBudget {
  tier: DeviceTier;
  isConstrainedMobile: boolean;
  eagerModelPreload: false;
  maxSemanticBatchSize: number;
  maxIncrementalRecordsPerPass: number;
  maxVectorsPerChunk: number;
  maxVectorsScanned: number;
  maxMemoryContextItems: number;
  maxMemoryContextChars: number;
  maxHistoryMessages: number;
  maxWorkingMemoryItems: number;
  yieldEveryItems: number;
  idleReleaseMs: number;
}

export interface ResourceReleaseReport {
  reason: "idle" | "background" | "memory-pressure" | "manual";
  semanticWorkerStopped: boolean;
  semanticSkippedBusy: boolean;
  databaseClosed: boolean;
  webLLMUnloaded: boolean;
  workingTrimmed: number;
  timestamp: number;
}

export interface OfflineReadinessReport {
  online: boolean;
  localOnlyConfigured: boolean;
  cloudSyncDisabled: boolean;
  indexedDBAccessible: boolean;
  semanticWorkerOfflineOnly: boolean;
  cacheStorageAvailable: boolean;
  cachedKeys: string[];
  serviceWorkerControlled: boolean;
  offlineCapable: boolean;
  notes: string[];
}

export function probeCurrentEnvironment(): MobileEnvironmentProbe {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          deviceMemory?: number;
          connection?: { saveData?: boolean };
        })
      : undefined;

  const isCoarsePointer =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : false;

  return {
    deviceMemoryGB:
      typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null,
    hardwareConcurrency:
      typeof nav?.hardwareConcurrency === "number"
        ? nav.hardwareConcurrency
        : null,
    userAgent: typeof nav?.userAgent === "string" ? nav.userAgent : "",
    isCoarsePointer,
    saveData: Boolean(nav?.connection?.saveData),
    onLine: typeof nav?.onLine === "boolean" ? nav.onLine : true,
  };
}

export function detectMobileDeviceProfile(
  probe: MobileEnvironmentProbe = probeCurrentEnvironment()
): MobileDeviceProfile {
  const ua = (probe.userAgent ?? "").toLowerCase();
  const uaMobile =
    /android|iphone|ipad|ipod|mobile|blackberry|iemobile|opera mini/.test(ua);
  const isMobile = uaMobile || Boolean(probe.isCoarsePointer);

  const mem = probe.deviceMemoryGB ?? null;
  const cores = probe.hardwareConcurrency ?? null;
  const saveData = Boolean(probe.saveData);

  const isConstrainedRam =
    (mem !== null && mem <= 4) ||
    (isMobile && cores !== null && cores <= 4) ||
    saveData;

  let tier: DeviceTier = "desktop";
  if (isMobile && isConstrainedRam) {
    tier = "constrained-mobile";
  } else if (isMobile) {
    tier = "standard-mobile";
  } else if (mem !== null && mem <= 2) {
    tier = "constrained-mobile";
  }

  return {
    tier,
    isMobile,
    isConstrainedRam,
    deviceMemoryGB: mem,
    hardwareConcurrency: cores,
    saveData,
    onLine: probe.onLine ?? true,
  };
}

export function computeMobileResourceBudget(
  profile: MobileDeviceProfile = detectMobileDeviceProfile()
): MemoryResourceBudget {
  if (profile.tier === "constrained-mobile") {
    return {
      tier: profile.tier,
      isConstrainedMobile: true,
      eagerModelPreload: false,
      maxSemanticBatchSize: 2,
      maxIncrementalRecordsPerPass: 12,
      maxVectorsPerChunk: 32,
      maxVectorsScanned: 250,
      maxMemoryContextItems: 3,
      maxMemoryContextChars: 560,
      maxHistoryMessages: 8,
      maxWorkingMemoryItems: 16,
      yieldEveryItems: 16,
      idleReleaseMs: 30_000,
    };
  }

  if (profile.tier === "standard-mobile") {
    return {
      tier: profile.tier,
      isConstrainedMobile: false,
      eagerModelPreload: false,
      maxSemanticBatchSize: 3,
      maxIncrementalRecordsPerPass: 24,
      maxVectorsPerChunk: 64,
      maxVectorsScanned: 500,
      maxMemoryContextItems: 4,
      maxMemoryContextChars: 720,
      maxHistoryMessages: 12,
      maxWorkingMemoryItems: 24,
      yieldEveryItems: 32,
      idleReleaseMs: 45_000,
    };
  }

  return {
    tier: "desktop",
    isConstrainedMobile: false,
    eagerModelPreload: false,
    maxSemanticBatchSize: 4,
    maxIncrementalRecordsPerPass: 48,
    maxVectorsPerChunk: 128,
    maxVectorsScanned: 1000,
    maxMemoryContextItems: 5,
    maxMemoryContextChars: 900,
    maxHistoryMessages: 20,
    maxWorkingMemoryItems: 32,
    yieldEveryItems: 64,
    idleReleaseMs: 120_000,
  };
}

export async function yieldToEventLoop(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (globalStop.isHalted()) {
    throw new Error("Global STOP activ");
  }

  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Operație anulată", "AbortError"));
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      if (globalStop.isHalted()) {
        reject(new Error("Global STOP activ"));
        return;
      }
      resolve();
    }, 0);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Operație anulată", "AbortError"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function processInIncrementalChunks<T, R>(
  items: readonly T[],
  chunkSize: number,
  processor: (chunk: T[], chunkIndex: number) => Promise<R> | R,
  signal?: AbortSignal
): Promise<R[]> {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const results: R[] = [];

  for (let i = 0, chunkIdx = 0; i < items.length; i += safeSize, chunkIdx++) {
    signal?.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    const chunk = items.slice(i, i + safeSize);
    results.push(await processor(chunk, chunkIdx));

    if (i + safeSize < items.length) {
      await yieldToEventLoop(signal);
    }
  }

  return results;
}

export interface MobileOptimizerHooks {
  stopSemantic?: () => void;
  isSemanticBusy?: () => boolean;
  isSemanticReady?: () => boolean;
  closeDatabase?: () => void;
  isDatabaseOpen?: () => boolean;
  unloadWebLLM?: () => Promise<void>;
  isWebLLMBusy?: () => boolean;
  isWebLLMReady?: () => boolean;
  trimWorkingMemory?: (maxItems: number) => Promise<number> | number;
}

export class MemoryMobileOptimizer {
  private probeOverride: MobileEnvironmentProbe | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private listenersAttached = false;
  private lastActivityAt = Date.now();
  private lastReleaseReport: ResourceReleaseReport | null = null;

  private readonly hooks: Required<MobileOptimizerHooks>;

  private readonly onVisibilityChange = () => {
    if (typeof document !== "undefined" && document.hidden) {
      void this.releaseIdleResources({ reason: "background" });
    }
  };

  private readonly onPageHide = () => {
    void this.releaseIdleResources({ reason: "background" });
  };

  constructor(hooks: MobileOptimizerHooks = {}) {
    this.hooks = {
      stopSemantic: hooks.stopSemantic ?? (() => semanticEngine.stop()),
      isSemanticBusy:
        hooks.isSemanticBusy ?? (() => semanticEngine.getStatus().processing),
      isSemanticReady:
        hooks.isSemanticReady ?? (() => semanticEngine.getStatus().ready),
      closeDatabase: hooks.closeDatabase ?? (() => memoryDatabase.close()),
      isDatabaseOpen: hooks.isDatabaseOpen ?? (() => memoryDatabase.isOpen()),
      unloadWebLLM: hooks.unloadWebLLM ?? (() => webLLMEngine.unload()),
      isWebLLMBusy:
        hooks.isWebLLMBusy ?? (() => webLLMEngine.getStatus().processing),
      isWebLLMReady:
        hooks.isWebLLMReady ?? (() => webLLMEngine.getStatus().ready),
      trimWorkingMemory:
        hooks.trimWorkingMemory ??
        (async (maxItems: number) => {
          const all = await memoryCategories.working.list({
            includeDeprecated: true,
          });
          if (all.length <= maxItems) return 0;
          const toDrop = all.slice(maxItems);
          let removed = 0;
          for (const rec of toDrop) {
            if (await memoryCategories.working.remove(rec.id)) {
              removed++;
            }
          }
          return removed;
        }),
    };
  }

  setProbeOverride(probe: MobileEnvironmentProbe | null): void {
    this.probeOverride = probe ? { ...probe } : null;
  }

  getProfile(): MobileDeviceProfile {
    return detectMobileDeviceProfile(
      this.probeOverride ?? probeCurrentEnvironment()
    );
  }

  getBudget(): MemoryResourceBudget {
    return computeMobileResourceBudget(this.getProfile());
  }

  markActivity(scheduleIdle = true): void {
    this.lastActivityAt = Date.now();
    if (scheduleIdle && typeof window !== "undefined") {
      this.scheduleIdleRelease();
    }
  }

  getLastActivityAt(): number {
    return this.lastActivityAt;
  }

  getLastReleaseReport(): ResourceReleaseReport | null {
    return this.lastReleaseReport;
  }

  scheduleIdleRelease(delayMs?: number): void {
    this.cancelIdleRelease();
    const timeoutMs = delayMs ?? this.getBudget().idleReleaseMs;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      void this.releaseIdleResources({ reason: "idle" });
    }, timeoutMs);
  }

  cancelIdleRelease(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  async releaseIdleResources(
    options: {
      includeWebLLM?: boolean;
      force?: boolean;
      reason?: ResourceReleaseReport["reason"];
    } = {}
  ): Promise<ResourceReleaseReport> {
    this.cancelIdleRelease();
    const budget = this.getBudget();
    const reason = options.reason ?? "manual";

    let semanticWorkerStopped = false;
    let semanticSkippedBusy = false;

    if (this.hooks.isSemanticBusy() && !options.force) {
      semanticSkippedBusy = true;
    } else if (this.hooks.isSemanticReady() || options.force) {
      this.hooks.stopSemantic();
      semanticWorkerStopped = true;
    }

    let databaseClosed = false;
    if (this.hooks.isDatabaseOpen()) {
      this.hooks.closeDatabase();
      databaseClosed = true;
    }

    let workingTrimmed = 0;
    if (!globalStop.isHalted()) {
      try {
        workingTrimmed = await this.hooks.trimWorkingMemory(
          budget.maxWorkingMemoryItems
        );
      } catch {
        // ignore if working memory already empty or halted
      }
    }

    let webLLMUnloaded = false;
    if (
      options.includeWebLLM &&
      this.hooks.isWebLLMReady() &&
      (!this.hooks.isWebLLMBusy() || options.force)
    ) {
      try {
        await this.hooks.unloadWebLLM();
        webLLMUnloaded = true;
      } catch {
        // ignore unload errors on teardown
      }
    }

    const report: ResourceReleaseReport = {
      reason,
      semanticWorkerStopped,
      semanticSkippedBusy,
      databaseClosed,
      webLLMUnloaded,
      workingTrimmed,
      timestamp: Date.now(),
    };
    this.lastReleaseReport = report;
    return report;
  }

  attachLifecycleListeners(): void {
    if (this.listenersAttached) return;
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", this.onPageHide);
    }
    this.listenersAttached = true;
  }

  detachLifecycleListeners(): void {
    this.cancelIdleRelease();
    if (!this.listenersAttached) return;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.onPageHide);
    }
    this.listenersAttached = false;
  }

  async verifyOfflineReadiness(
    database = memoryDatabase,
    signal?: AbortSignal
  ): Promise<OfflineReadinessReport> {
    signal?.throwIfAborted();
    const profile = this.getProfile();
    const notes: string[] = [];

    const localOnlyConfigured = MEMORY_CONFIG.localOnly === true;
    const cloudSyncDisabled = MEMORY_CONFIG.cloudSync === false;

    let indexedDBAccessible = false;
    if (!globalStop.isHalted()) {
      try {
        await database.open(undefined, signal);
        indexedDBAccessible = database.isOpen();
      } catch (err) {
        notes.push(
          `IndexedDB indisponibil: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    } else {
      notes.push("Global STOP activ în timpul verificării offline");
    }

    let cacheStorageAvailable = false;
    let cachedKeys: string[] = [];
    if (typeof caches !== "undefined" && typeof caches.keys === "function") {
      cacheStorageAvailable = true;
      try {
        cachedKeys = await caches.keys();
      } catch {
        // ignore restricted cache storage errors
      }
    }

    const serviceWorkerControlled =
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      Boolean(navigator.serviceWorker?.controller);

    if (!profile.onLine) {
      notes.push("Dispozitiv offline: memoria locală operează fără rețea.");
    }

    const offlineCapable =
      localOnlyConfigured && cloudSyncDisabled && indexedDBAccessible;

    return {
      online: profile.onLine,
      localOnlyConfigured,
      cloudSyncDisabled,
      indexedDBAccessible,
      semanticWorkerOfflineOnly: true,
      cacheStorageAvailable,
      cachedKeys,
      serviceWorkerControlled,
      offlineCapable,
      notes,
    };
  }
}

export const memoryMobileOptimizer = new MemoryMobileOptimizer();
