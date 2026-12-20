/**
 * Continuous Maintenance Scheduler (04.50 & 05.60):
 * Runs memory consolidation, knowledge learning/verification, and temporal context cleanup
 * automatically on idle callbacks, visibility blur/pagehide, and periodic intervals while
 * the application tab is open (respecting zero-cost & non-AI-weight-mutating guarantees).
 */
import { invalidateOutdatedNodes, loadContextGraph, saveContextGraph } from "./context-intelligence";
import { loadKnowledgeStore, runKnowledgeLearningCycle } from "./knowledge-intelligence";
import { loadUniversalMemories, runMemoryConsolidationCycle } from "./memory-intelligence";

export interface MaintenanceTickResult {
  ran: boolean;
  reason: string;
  ranAt: string;
  memoriesAnalyzed: number;
  knowledgeValidated: number;
  archivedContextNodes: number;
}

let lastMaintenanceRunMs = 0;

export function resetMaintenanceSchedulerStateForTests(): void {
  lastMaintenanceRunMs = 0;
}

export function runContinuousMaintenanceTick(opts: {
  force?: boolean;
  minIntervalMs?: number;
  reason?: string;
} = {}): MaintenanceTickResult {
  const nowMs = Date.now();
  const minInterval = opts.minIntervalMs ?? 120_000;
  if (!opts.force && lastMaintenanceRunMs > 0 && nowMs - lastMaintenanceRunMs < minInterval) {
    return {
      ran: false,
      reason: "throttled",
      ranAt: new Date(nowMs).toISOString(),
      memoriesAnalyzed: 0,
      knowledgeValidated: 0,
      archivedContextNodes: 0,
    };
  }
  lastMaintenanceRunMs = nowMs;

  const memReport = runMemoryConsolidationCycle(loadUniversalMemories());
  const knowReport = runKnowledgeLearningCycle(loadKnowledgeStore());
  const ctxInv = invalidateOutdatedNodes(loadContextGraph());
  if (ctxInv.archivedIds.length > 0) {
    saveContextGraph(ctxInv.graph);
  }

  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ap-state-synced", { detail: { source: "maintenance_loop" } }));
    }
  } catch {}

  return {
    ran: true,
    reason: opts.reason ?? "scheduled",
    ranAt: new Date(nowMs).toISOString(),
    memoriesAnalyzed: memReport.analyzedCount,
    knowledgeValidated: knowReport.totalItems,
    archivedContextNodes: ctxInv.archivedIds.length,
  };
}

export function installContinuousMaintenanceLoop(intervalMs = 3 * 60_000): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const scheduleIdle = (reason: string) => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof ric === "function") {
      ric(() => void runContinuousMaintenanceTick({ reason }), { timeout: 2500 });
    } else {
      window.setTimeout(() => void runContinuousMaintenanceTick({ reason }), 250);
    }
  };

  const firstTimer = window.setTimeout(() => scheduleIdle("startup_idle"), 15_000);
  const timer = window.setInterval(() => scheduleIdle("periodic_interval"), intervalMs);

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      runContinuousMaintenanceTick({ minIntervalMs: 30_000, reason: "tab_blur" });
    }
  };
  const onPageHide = () => {
    runContinuousMaintenanceTick({ minIntervalMs: 30_000, reason: "pagehide" });
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);

  return () => {
    window.clearTimeout(firstTimer);
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
  };
}
