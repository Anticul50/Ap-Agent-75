import type { BlockageReport, CircuitSnapshot, RecoveryPolicy, TaskCheckpoint } from "./types";

export class CircuitBreaker {
  private readonly name: string;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private state: "CLOSED" | "OPEN" | "HALF_OPEN" = "CLOSED";
  private failures = 0;
  private consecutiveFailures = 0;
  private openedAt: number | null = null;
  private lastError?: string;

  constructor(name: string, failureThreshold = 3, cooldownMs = 60_000) {
    this.name = name;
    this.failureThreshold = Math.max(1, failureThreshold);
    this.cooldownMs = Math.max(1000, cooldownMs);
  }

  public canExecute(now = Date.now()): boolean {
    if (this.state === "CLOSED") return true;
    if (this.state === "OPEN" && this.openedAt !== null) {
      if (now - this.openedAt >= this.cooldownMs) {
        this.state = "HALF_OPEN";
        return true;
      }
      return false;
    }
    return this.state === "HALF_OPEN";
  }

  public recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.state = "CLOSED";
    this.openedAt = null;
    this.lastError = undefined;
  }

  public recordFailure(err: unknown, now = Date.now()): void {
    this.failures += 1;
    this.consecutiveFailures += 1;
    this.lastError = err instanceof Error ? err.message : String(err || "Unknown error");

    if (this.state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAt = now;
    }
  }

  public reset(): void {
    this.state = "CLOSED";
    this.failures = 0;
    this.consecutiveFailures = 0;
    this.openedAt = null;
    this.lastError = undefined;
  }

  public getSnapshot(now = Date.now()): CircuitSnapshot {
    // Trigger automatic transition to HALF_OPEN on inspection if cooldown elapsed
    this.canExecute(now);
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAt,
      lastError: this.lastError,
    };
  }
}

export class CircuitRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>();

  public get(name: string, failureThreshold = 3, cooldownMs = 60_000): CircuitBreaker {
    let existing = this.breakers.get(name);
    if (!existing) {
      existing = new CircuitBreaker(name, failureThreshold, cooldownMs);
      this.breakers.set(name, existing);
    }
    return existing;
  }

  public getAllSnapshots(): CircuitSnapshot[] {
    return Array.from(this.breakers.values()).map((b) => b.getSnapshot());
  }
}

export const defaultCircuitRegistry = new CircuitRegistry();

export class CallLoopDetector {
  private readonly windowMs: number;
  private readonly maxRepeats: number;
  private readonly history = new Map<string, number[]>();

  constructor(windowMs = 30_000, maxRepeats = 4) {
    this.windowMs = windowMs;
    this.maxRepeats = maxRepeats;
  }

  public recordAndCheck(signature: string, now = Date.now()): boolean {
    const prev = this.history.get(signature) ?? [];
    const recent = prev.filter((ts) => now - ts <= this.windowMs);
    recent.push(now);
    this.history.set(signature, recent);
    return recent.length > this.maxRepeats;
  }

  public clear(signature?: string): void {
    if (signature) this.history.delete(signature);
    else this.history.clear();
  }
}

export const defaultLoopDetector = new CallLoopDetector();

export function defaultIsRetryableError(err: unknown): boolean {
  const anyErr = err as any;
  const status = anyErr?.status;
  if (typeof status === "number") {
    if (status === 429 || status === 408 || (status >= 500 && status <= 599)) return true;
    if (status >= 400 && status < 500) return false;
  }
  const msg = String(anyErr?.message || err || "").toLowerCase();
  if (
    msg.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("high demand") ||
    msg.includes("unavailable") ||
    msg.includes("temporarily")
  ) {
    return true;
  }
  return false;
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label = "Operation"): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} a depășit limita de timp (${timeoutMs}ms).`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function withRecovery<T>(
  operation: (attempt: number) => Promise<T>,
  policy: RecoveryPolicy = {},
  circuitRegistry: CircuitRegistry = defaultCircuitRegistry,
  loopDetector: CallLoopDetector = defaultLoopDetector
): Promise<{ ok: true; value: T; attempts: number } | { ok: false; report: BlockageReport; error: unknown }> {
  const maxRetries = Math.max(0, policy.maxRetries ?? 2);
  const timeoutMs = policy.timeoutMs ?? 15_000;
  const baseDelayMs = policy.baseDelayMs ?? 200;
  const isRetryable = policy.isRetryable ?? defaultIsRetryableError;

  if (policy.loopSignature && loopDetector.recordAndCheck(policy.loopSignature)) {
    const err = new Error(`Buclă repetitivă detectată pentru "${policy.loopSignature}".`);
    return {
      ok: false,
      error: err,
      report: {
        blocked: true,
        cause: err.message,
        attempts: 0,
        degradedMode: true,
        recommendedNextStep: "Modifică parametrii sau intervino manual înainte de a relua sarcina.",
        timestamp: new Date().toISOString(),
      },
    };
  }

  const breaker = policy.circuitName ? circuitRegistry.get(policy.circuitName) : null;
  if (breaker && !breaker.canExecute()) {
    const snap = breaker.getSnapshot();
    const err = new Error(`CircuitBreaker deschis pentru "${policy.circuitName}" (${snap.lastError || "eroare repetată"}).`);
    return {
      ok: false,
      error: err,
      report: {
        blocked: true,
        cause: err.message,
        attempts: 0,
        degradedMode: true,
        recommendedNextStep: "Comută pe furnizor alternativ/local sau așteaptă răcirea circuitului.",
        timestamp: new Date().toISOString(),
      },
    };
  }

  let lastError: unknown = null;
  let attempts = 0;

  for (let i = 0; i <= maxRetries; i++) {
    attempts = i + 1;
    try {
      const value = await withTimeout(operation(attempts), timeoutMs, policy.circuitName || "Execuție");
      breaker?.recordSuccess();
      return { ok: true, value, attempts };
    } catch (err) {
      lastError = err;
      breaker?.recordFailure(err);

      if (i < maxRetries && isRetryable(err)) {
        const jitter = Math.floor(Math.random() * 60);
        const delay = baseDelayMs * Math.pow(2, i) + jitter;
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      break;
    }
  }

  const cause = lastError instanceof Error ? lastError.message : String(lastError || "Eroare necunoscută");
  return {
    ok: false,
    error: lastError,
    report: {
      blocked: true,
      cause,
      attempts,
      degradedMode: true,
      recommendedNextStep:
        "Verifică conectivitatea sau utilizează modul local determinist / alternativ.",
      timestamp: new Date().toISOString(),
    },
  };
}

export class TaskCheckpointStore {
  private readonly storageKey: string;
  private readonly store = new Map<string, TaskCheckpoint>();
  private readonly idempotencyIndex = new Map<string, string>();

  constructor(storageKey = "ap_sdk_task_checkpoints") {
    this.storageKey = storageKey;
    this.loadFromBrowserStorage();
  }

  private loadFromBrowserStorage(): void {
    try {
      if (typeof localStorage === "undefined") return;
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const cp of parsed) {
          if (cp && typeof cp.taskId === "string") {
            this.store.set(cp.taskId, cp);
            if (cp.idempotencyKey) {
              this.idempotencyIndex.set(cp.idempotencyKey, cp.taskId);
            }
          }
        }
      }
    } catch {
      // Ignore corrupt browser storage
    }
  }

  private persistToBrowserStorage(): void {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(this.storageKey, JSON.stringify(Array.from(this.store.values()).slice(-100)));
    } catch {
      // Ignore storage quota errors
    }
  }

  public get(taskId: string): TaskCheckpoint | null {
    return this.store.get(taskId) ?? null;
  }

  public findByIdempotencyKey(idempotencyKey: string): TaskCheckpoint | null {
    const taskId = this.idempotencyIndex.get(idempotencyKey);
    return taskId ? this.get(taskId) : null;
  }

  public saveCheckpoint(cp: Omit<TaskCheckpoint, "updatedAt">): TaskCheckpoint {
    const full: TaskCheckpoint = {
      ...cp,
      updatedAt: new Date().toISOString(),
    };
    this.store.set(full.taskId, full);
    if (full.idempotencyKey) {
      this.idempotencyIndex.set(full.idempotencyKey, full.taskId);
    }
    this.persistToBrowserStorage();
    return full;
  }

  public listBlockedOrIncomplete(): TaskCheckpoint[] {
    return Array.from(this.store.values()).filter(
      (c) => c.status === "BLOCKED" || c.status === "RUNNING" || c.status === "PENDING"
    );
  }

  public exportJson(): string {
    return JSON.stringify(Array.from(this.store.values()), null, 2);
  }

  public importJson(raw: string): number {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return 0;
    let count = 0;
    for (const cp of parsed) {
      if (cp && typeof cp.taskId === "string") {
        this.store.set(cp.taskId, cp);
        if (cp.idempotencyKey) this.idempotencyIndex.set(cp.idempotencyKey, cp.taskId);
        count++;
      }
    }
    this.persistToBrowserStorage();
    return count;
  }
}

export const defaultTaskCheckpoints = new TaskCheckpointStore();
