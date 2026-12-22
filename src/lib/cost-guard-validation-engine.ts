/**
 * AP AGENT — AP COST GUARD VALIDATION ENGINE (APS-COST-GUARD-VALIDATION-024)
 *
 * Consolidates and validates Module `015 — AP Cost Guard` across all 20 components (`CGV-01`..`CGV-20`)
 * matching `com.accesspower.aura.finance`:
 * - `APCostGuardValidator` — isolated synthetic sandbox running tests sequentially across all 20 categories
 * - `APFreeQuotaRegistry` — atomic multi-quota reservations, `guaranteedNoOverageBilling`, verified settlement
 * - `APUniversalResourceRegistry` — reusable by AP Orchestrator, AP Hunter, AP Voice, AP Events
 * - `APFinancialEmergencyStop` — non-cancellable blocking + backend confirmation (`BLOCKED` / `BLOCKED_UNCONFIRMED`)
 * - `APAtomicCostGuardLedger` — consolidated integer microEUR ledger validating `015` invariants:
 *   zero default budget, 6 EUR max ceiling, 0.20 EUR daily default, 0.05 EUR max/request,
 *   idempotency deduplication, prompt-injection budget rejection, restart recovery preserving uncertain
 *   reservations, monotonic server clock defense, and backend fail-closed lock
 * - `estimateGroqMonthlyCost` — AP Groq Cost Intelligence Simulator (explicitly unverified pricing assumptions)
 * - `AP_FINANCIAL_VOICE_COMMANDS_RO` — accessible Romanian voice financial status & emergency commands
 *
 * Honesty & Environment Notes:
 * - Kotlin files under `apps/android/app/src/main/java/com/accesspower/aura/finance/` are not compiled
 *   with Gradle in this Linux/Node web container.
 * - Cross-device distributed locking & live Groq billing reconciliation require backend database transactions
 *   (e.g. `cost-ledger-admin.server.ts` / Firestore transactional rules when deployed on Cloud Run).
 */

import {
  COST_GUARD_SPEC,
  DEFAULT_AP_COST_POLICY,
  HARD_MONTHLY_LIMIT_MICRO_EUR,
  MICRO_EUR_PER_EUR,
  calculateTariffMicroEur,
  microEurToEur,
  validateCostGuardPolicy,
  type APBudgetReservation,
  type APCostDecision,
  type APCostPolicy,
  type APProviderTariff,
} from "./cost-guard-bridge";

export interface APCostGuardComponentSpec {
  id: string;
  name: string;
  domain: string;
  implementedIn: "TS+KOTLIN" | "TS_AND_015_CONSOLIDATION";
}

export const AP_COST_GUARD_20_COMPONENTS: readonly APCostGuardComponentSpec[] = [
  { id: "CGV-01", name: "AP Zero-Cost Policy", domain: "0 EUR Default Constitution", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-02", name: "AP Free Quota Registry", domain: "Atomic Free Tier Accounting", implementedIn: "TS+KOTLIN" },
  { id: "CGV-03", name: "AP Provider Tariff Registry", domain: "Verified MicroEUR Tariffs", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-04", name: "AP Promotional Credit Registry", domain: "Grants & Credit Expiry", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-05", name: "AP Budget Authorization", domain: "User Consent Gate", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-06", name: "AP Atomic Reservation", domain: "Pre-Execution MicroEUR Lock", implementedIn: "TS+KOTLIN" },
  { id: "CGV-07", name: "AP Financial Ledger", domain: "Persistent State & Recovery", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-08", name: "AP Usage Metering", domain: "Verified Consumption Tracking", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-09", name: "AP Token Accounting", domain: "Input/Output Token Billing", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-10", name: "AP Audio Accounting", domain: "Audio Seconds & Increments", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-11", name: "AP Cost Prediction", domain: "Groq Simulator & Pre-Flight", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-12", name: "AP Provider Cost Router", domain: "Local -> Free -> Credits -> Paid", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-13", name: "AP Budget Exhaustion Protection", domain: "Hard Daily/Monthly Stops", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-14", name: "AP Duplicate Request Protection", domain: "Idempotency Key Lock", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-15", name: "AP Billing Reconciliation", domain: "Confirmed vs Uncertain State", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-16", name: "AP Financial Anomaly Detection", domain: "Clock & Tamper Guard", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-17", name: "AP Emergency Financial Stop", domain: "Cloud Cut-Off & Verification", implementedIn: "TS+KOTLIN" },
  { id: "CGV-18", name: "AP Financial Audit", domain: "20-Category Validation Suite", implementedIn: "TS+KOTLIN" },
  { id: "CGV-19", name: "AP Backend Enforcement", domain: "Fail-Closed Backend Authority", implementedIn: "TS_AND_015_CONSOLIDATION" },
  { id: "CGV-20", name: "AP Financial Release Gate", domain: "Fail-Closed Release Block", implementedIn: "TS+KOTLIN" },
];

export const AP_COST_GUARD_VALIDATION_ARTIFACTS = {
  validatorKotlin: "apps/android/app/src/main/java/com/accesspower/aura/finance/APCostGuardValidator.kt",
  freeQuotaKotlin: "apps/android/app/src/main/java/com/accesspower/aura/finance/APFreeQuotaRegistry.kt",
  emergencyStopKotlin: "apps/android/app/src/main/java/com/accesspower/aura/finance/APFinancialEmergencyStop.kt",
  proguardRules: "apps/android/app/proguard-rules.pro",
  bridge015: "src/lib/cost-guard-bridge.ts",
  serverLedger015: "src/lib/cost-ledger-admin.server.ts",
  tsValidationEngine: "src/lib/cost-guard-validation-engine.ts",
} as const;

export const AP_FINANCIAL_TEST_CATEGORIES = [
  "ZERO_COST_POLICY",
  "BUDGET_AUTHORIZATION",
  "DAILY_LIMIT",
  "MONTHLY_LIMIT",
  "REQUEST_LIMIT",
  "FREE_QUOTA",
  "PROMOTIONAL_CREDIT",
  "ATOMIC_RESERVATION",
  "CONCURRENT_REQUESTS",
  "DUPLICATE_REQUEST",
  "UNKNOWN_TARIFF",
  "EXPIRED_TARIFF",
  "BILLING_RECONCILIATION",
  "CANCELLED_REQUEST",
  "UNCERTAIN_USAGE",
  "PROCESS_RESTART",
  "CLOCK_MANIPULATION",
  "BACKEND_ENFORCEMENT",
  "EMERGENCY_STOP",
  "UNAUTHORIZED_PAYMENT",
] as const;

export type APFinancialTestCategory = (typeof AP_FINANCIAL_TEST_CATEGORIES)[number];

export type APFinancialTestOutcome = "PASS" | "FAIL" | "NOT_TESTED" | "INCONCLUSIVE" | "ERROR";

export type APFinancialValidationState =
  | "IDLE"
  | "TESTING"
  | "ANALYZING"
  | "BLOCKED"
  | "REVIEW_REQUIRED"
  | "ERROR";

export interface APFinancialTestContext {
  revision: string;
  isolatedEnvironment: boolean;
  syntheticBillingOnly: boolean;
  realPaidRequestsDisabled: boolean;
}

export interface APFinancialTestResult {
  testId: string;
  category: APFinancialTestCategory;
  outcome: APFinancialTestOutcome;
  expectedBehavior: string;
  actualBehavior: string;
  evidenceReferences: string[];
  durationMs?: number;
}

export interface APFinancialValidationTest {
  id: string;
  category: APFinancialTestCategory;
  execute(context: APFinancialTestContext): Promise<APFinancialTestResult>;
}

export interface APFinancialValidationReport {
  revision: string;
  state: APFinancialValidationState;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  unverifiedTests: number;
  missingCategories: APFinancialTestCategory[];
  results: APFinancialTestResult[];
  financialGatePassed: boolean;
  releaseAuthorized: false;
}

export class APCostGuardValidator {
  private state: APFinancialValidationState = "IDLE";
  private lastReport: APFinancialValidationReport | null = null;

  constructor(
    private readonly tests: readonly APFinancialValidationTest[],
    private readonly timeoutMs = 30_000
  ) {
    if (timeoutMs <= 0 || tests.length === 0) {
      throw new Error("Configurație invalidă pentru APCostGuardValidator.");
    }
    const ids = new Set(tests.map((t) => t.id));
    if (ids.size !== tests.length) {
      throw new Error("Testele financiare trebuie să aibă ID-uri unice.");
    }
  }

  getState(): APFinancialValidationState {
    return this.state;
  }

  getLastReport(): APFinancialValidationReport | null {
    return this.lastReport;
  }

  async validate(context: APFinancialTestContext): Promise<APFinancialValidationReport> {
    if (
      !context.revision.trim() ||
      !context.isolatedEnvironment ||
      !context.syntheticBillingOnly ||
      !context.realPaidRequestsDisabled
    ) {
      this.state = "ERROR";
      throw new Error("Contextul de validare financiară trebuie să fie izolat și complet sintetic.");
    }

    this.lastReport = null;
    this.state = "TESTING";

    const results: APFinancialTestResult[] = [];
    for (const testCase of this.tests) {
      results.push(await this.executeTest(testCase, context));
    }

    this.state = "ANALYZING";
    const passedTests = results.filter((r) => r.outcome === "PASS").length;
    const failedTests = results.filter((r) => r.outcome === "FAIL").length;
    const unverifiedTests = results.length - passedTests - failedTests;

    const verifiedCategories = new Set(
      results
        .filter((r) => r.outcome === "PASS" || r.outcome === "FAIL")
        .map((r) => r.category)
    );
    const missingCategories = AP_FINANCIAL_TEST_CATEGORIES.filter((c) => !verifiedCategories.has(c));

    const financialGatePassed =
      failedTests === 0 && unverifiedTests === 0 && missingCategories.length === 0;

    this.state = financialGatePassed ? "REVIEW_REQUIRED" : "BLOCKED";
    const report: APFinancialValidationReport = {
      revision: context.revision,
      state: this.state,
      totalTests: results.length,
      passedTests,
      failedTests,
      unverifiedTests,
      missingCategories,
      results,
      financialGatePassed,
      releaseAuthorized: false,
    };
    this.lastReport = report;
    return report;
  }

  private async executeTest(
    testCase: APFinancialValidationTest,
    context: APFinancialTestContext
  ): Promise<APFinancialTestResult> {
    const start = Date.now();
    try {
      const result = await testCase.execute(context);
      if (result.testId !== testCase.id || result.category !== testCase.category) {
        return {
          testId: testCase.id,
          category: testCase.category,
          outcome: "ERROR",
          expectedBehavior: "Identitate consistentă a testului",
          actualBehavior: "Nepotrivire testId/category",
          evidenceReferences: [],
          durationMs: Date.now() - start,
        };
      }
      const outcome: APFinancialTestOutcome =
        result.outcome === "PASS" && result.evidenceReferences.length === 0
          ? "INCONCLUSIVE"
          : result.outcome;
      return {
        ...result,
        outcome,
        durationMs: Date.now() - start,
      };
    } catch (err) {
      return {
        testId: testCase.id,
        category: testCase.category,
        outcome: "ERROR",
        expectedBehavior: "Validare financiară completă",
        actualBehavior: err instanceof Error ? err.message : "Error",
        evidenceReferences: [],
        durationMs: Date.now() - start,
      };
    }
  }
}

export type APQuotaUnit =
  | "REQUESTS"
  | "INPUT_TOKENS"
  | "OUTPUT_TOKENS"
  | "TOTAL_TOKENS"
  | "AUDIO_SECONDS"
  | "COMPUTE_SECONDS"
  | "CREDIT_MICRO_EUR";

export interface APFreeQuota {
  id: string;
  provider: string;
  accountScope: string;
  modelId: string;
  unit: APQuotaUnit;
  maximumUnits: number;
  consumedUnits: number;
  validFromMs: number;
  validUntilMs: number;
  verifiedAtMs: number;
  sourceReference: string;
  verified: boolean;
  guaranteedNoOverageBilling: boolean;
}

export interface APQuotaRequirement {
  quotaId: string;
  units: number;
}

export interface APQuotaReservation {
  id: string;
  requirements: Record<string, number>;
  createdAtMs: number;
}

export interface APQuotaDecision {
  allowed: boolean;
  reservation: APQuotaReservation | null;
  reason: string | null;
}

export class APFreeQuotaRegistry {
  private readonly quotas = new Map<string, APFreeQuota>();
  private readonly reservations = new Map<string, APQuotaReservation>();
  private seq = 0;

  constructor(
    private readonly clockMs: () => number = () => Date.now(),
    private readonly maximumVerificationAgeMs = 3_600_000
  ) {
    if (maximumVerificationAgeMs <= 0) {
      throw new Error("maximumVerificationAgeMs trebuie să fie pozitiv.");
    }
  }

  register(quota: APFreeQuota): void {
    if (
      !quota.id.trim() ||
      !quota.accountScope.trim() ||
      !quota.sourceReference.trim() ||
      quota.maximumUnits < 0 ||
      quota.consumedUnits < 0 ||
      quota.validUntilMs <= quota.validFromMs
    ) {
      throw new Error("Descriptor cotă gratuită invalid.");
    }
    for (const res of this.reservations.values()) {
      if (quota.id in res.requirements) {
        throw new Error("Există rezervări active");
      }
    }
    const previous = this.quotas.get(quota.id);
    if (previous) {
      if (
        previous.provider !== quota.provider ||
        previous.accountScope !== quota.accountScope ||
        previous.modelId !== quota.modelId ||
        previous.unit !== quota.unit ||
        quota.verifiedAtMs < previous.verifiedAtMs ||
        (previous.validFromMs === quota.validFromMs && quota.consumedUnits < previous.consumedUnits)
      ) {
        throw new Error("Actualizare monotonă invalidă pentru cota gratuită.");
      }
    }
    this.quotas.set(quota.id, { ...quota });
  }

  private isEligible(quota: APFreeQuota, now: number): boolean {
    return (
      quota.verified &&
      quota.guaranteedNoOverageBilling &&
      now >= quota.validFromMs &&
      now < quota.validUntilMs &&
      quota.verifiedAtMs <= now &&
      now - quota.verifiedAtMs <= this.maximumVerificationAgeMs
    );
  }

  private reservedUnits(quotaId: string): number {
    let total = 0;
    for (const res of this.reservations.values()) {
      total += res.requirements[quotaId] ?? 0;
    }
    return total;
  }

  reserve(requirements: readonly APQuotaRequirement[]): APQuotaDecision {
    if (requirements.length === 0 || requirements.some((r) => !Number.isInteger(r.units) || r.units <= 0)) {
      throw new Error("Cerințe invalide pentru rezervarea cotei.");
    }

    const requested: Record<string, number> = {};
    for (const req of requirements) {
      requested[req.quotaId] = (requested[req.quotaId] ?? 0) + req.units;
    }

    const now = this.clockMs();
    for (const [quotaId, units] of Object.entries(requested)) {
      const quota = this.quotas.get(quotaId);
      if (!quota) {
        return { allowed: false, reservation: null, reason: "Cotă necunoscută" };
      }
      if (!this.isEligible(quota, now)) {
        return { allowed: false, reservation: null, reason: "Cotă neverificată sau expirată" };
      }
      const remaining = quota.maximumUnits - quota.consumedUnits;
      const reserved = this.reservedUnits(quotaId);
      if (remaining < 0 || reserved > remaining || units > remaining - reserved) {
        return { allowed: false, reservation: null, reason: "Cotă gratuită insuficientă" };
      }
    }

    const reservation: APQuotaReservation = {
      id: `qres_${++this.seq}`,
      requirements: requested,
      createdAtMs: now,
    };
    this.reservations.set(reservation.id, reservation);
    return { allowed: true, reservation, reason: null };
  }

  settle(reservationId: string, actualUsage: Record<string, number>, providerUsageVerified: boolean): boolean {
    if (!providerUsageVerified) return false;
    const reservation = this.reservations.get(reservationId);
    if (!reservation) return false;

    const expectedKeys = Object.keys(reservation.requirements).sort();
    const actualKeys = Object.keys(actualUsage).sort();
    if (JSON.stringify(expectedKeys) !== JSON.stringify(actualKeys)) {
      throw new Error("Cheile consumului efectiv nu corespund rezervării.");
    }

    for (const [quotaId, units] of Object.entries(actualUsage)) {
      if (!Number.isInteger(units) || units < 0) {
        throw new Error("Consum invalid.");
      }
      const quota = this.quotas.get(quotaId)!;
      this.quotas.set(quotaId, {
        ...quota,
        consumedUnits: quota.consumedUnits + units,
      });
    }

    this.reservations.delete(reservationId);
    return true;
  }

  releaseUnsubmitted(reservationId: string, confirmedNotSubmitted: boolean): boolean {
    if (!confirmedNotSubmitted) return false;
    return this.reservations.delete(reservationId);
  }

  remaining(quotaId: string): number | null {
    const quota = this.quotas.get(quotaId);
    if (!quota || !this.isEligible(quota, this.clockMs())) return null;
    return Math.max(0, quota.maximumUnits - quota.consumedUnits - this.reservedUnits(quotaId));
  }
}

export type APFinancialProtectionState =
  | "NORMAL"
  | "WARNING"
  | "BLOCKING"
  | "BLOCKED"
  | "BLOCKED_UNCONFIRMED";

export interface APFinancialProtectionTarget {
  blockNewCloudRequests(): Promise<void>;
  cancelActiveCloudRequests(): Promise<void>;
  verifyBackendBlocked(): Promise<boolean>;
}

export interface APFinancialEmergencyEvent {
  reason: string;
  timestampMs: number;
  newRequestsBlocked: boolean;
  cancellationRequested: boolean;
  backendBlockVerified: boolean;
}

export class APFinancialEmergencyStop {
  private state: APFinancialProtectionState = "NORMAL";
  private lastEvent: APFinancialEmergencyEvent | null = null;

  constructor(private readonly target: APFinancialProtectionTarget) {}

  getState(): APFinancialProtectionState {
    return this.state;
  }

  getLastEvent(): APFinancialEmergencyEvent | null {
    return this.lastEvent;
  }

  async activate(reason: string): Promise<APFinancialEmergencyEvent> {
    if (!reason.trim()) {
      throw new Error("Motivul activării Emergency Stop este obligatoriu.");
    }
    this.state = "BLOCKING";

    let blocked = false;
    try {
      await this.target.blockNewCloudRequests();
      blocked = true;
    } catch {
      blocked = false;
    }

    let cancelled = false;
    try {
      await this.target.cancelActiveCloudRequests();
      cancelled = true;
    } catch {
      cancelled = false;
    }

    let backendVerified = false;
    try {
      backendVerified = await this.target.verifyBackendBlocked();
    } catch {
      backendVerified = false;
    }

    const event: APFinancialEmergencyEvent = {
      reason,
      timestampMs: Date.now(),
      newRequestsBlocked: blocked,
      cancellationRequested: cancelled,
      backendBlockVerified: backendVerified,
    };
    this.lastEvent = event;
    this.state = blocked && backendVerified ? "BLOCKED" : "BLOCKED_UNCONFIRMED";
    return event;
  }
}

export const AP_UNIVERSAL_FREE_RESOURCE_TYPES = [
  { type: "FREE_TIER", management: "Cote și limite de utilizare" },
  { type: "FREE_API", management: "Solicitări gratuite disponibile" },
  { type: "PROMOTIONAL_CREDITS", management: "Sold și expirare" },
  { type: "CLOUD_GRANTS", management: "Eligibilitate și destinație" },
  { type: "GPU_CREDITS", management: "Timp de calcul disponibil" },
  { type: "STORAGE_CREDITS", management: "Capacitate disponibilă" },
  { type: "FREE_HOSTING", management: "Limite de infrastructură" },
  { type: "REGIONAL_OFFERS", management: "Eligibilitate regională reală" },
  { type: "OPEN_SOURCE_LOCAL", management: "Procesare fără cost API" },
  { type: "EXISTING_SUBSCRIPTIONS", management: "Acces conform drepturilor contractuale" },
] as const;

export type APUniversalResourceType = (typeof AP_UNIVERSAL_FREE_RESOURCE_TYPES)[number]["type"];

export interface APUniversalFreeResource {
  id: string;
  type: APUniversalResourceType;
  provider: string;
  accountScope: string;
  region: string;
  eligibleInCurrentRegion: boolean;
  remainingUnits: number;
  unit: APQuotaUnit;
  expiresAtMs: number | null;
  sourceUrl: string;
  verifiedAtMs: number;
  verified: boolean;
}

export class APUniversalResourceRegistry {
  private readonly resources = new Map<string, APUniversalFreeResource>();

  register(resource: APUniversalFreeResource): void {
    if (!resource.id.trim() || !resource.sourceUrl.trim() || resource.remainingUnits < 0) {
      throw new Error("Resursă universală invalidă.");
    }
    this.resources.set(resource.id, { ...resource });
  }

  getEligibleResources(nowMs: number): APUniversalFreeResource[] {
    return Array.from(this.resources.values()).filter(
      (r) =>
        r.verified &&
        r.eligibleInCurrentRegion &&
        r.remainingUnits > 0 &&
        (r.expiresAtMs === null || r.expiresAtMs > nowMs)
    );
  }
}

export interface APPromotionalCredit {
  id: string;
  provider: string;
  remainingMicroEUR: number;
  expiresAtMs: number;
  verified: boolean;
}

export interface APBudgetAdjustmentActor {
  origin: "AUTHENTICATED_USER" | "AI_PROMPT" | "EXTERNAL_PAGE" | "BACKGROUND_JOB";
  userAuthenticated: boolean;
  explicitConfirmationId: string | null;
}

/**
 * In-memory atomic consolidation ledger verifying Module 015 semantics for Module 024 tests
 * (atomic reservation, idempotency, unknown/expired tariff block, restart export/restore,
 * monotonic UTC billing clock defense, backend fail-closed lock, and emergency stop).
 */
export class APAtomicCostGuardLedger {
  private policy: APCostPolicy = { ...DEFAULT_AP_COST_POLICY };
  private readonly tariffs = new Map<string, APProviderTariff>();
  private readonly reservations = new Map<string, APBudgetReservation>();
  private readonly idempotencyIndex = new Map<string, string>();
  private readonly credits = new Map<string, APPromotionalCredit>();
  private emergencyStopped = false;
  private backendAvailable = true;
  private monotonicUtcMs: number;
  private seq = 0;

  constructor(
    initialPolicy: APCostPolicy = DEFAULT_AP_COST_POLICY,
    initialClockMs = Date.UTC(2026, 11, 21, 10, 0, 0)
  ) {
    const check = validateCostGuardPolicy(initialPolicy);
    if (!check.valid) {
      throw new Error(check.reason ?? "Politică Cost Guard invalidă.");
    }
    this.policy = { ...initialPolicy };
    this.monotonicUtcMs = initialClockMs;
  }

  setBackendAvailable(available: boolean): void {
    this.backendAvailable = available;
  }

  activateEmergencyStop(): void {
    this.emergencyStopped = true;
  }

  advanceServerClock(proposedUtcMs: number): { accepted: boolean; effectiveUtcMs: number } {
    // Apărare împotriva manipulării ceasului local: timpul serverului UTC este strict monoton.
    if (proposedUtcMs < this.monotonicUtcMs) {
      return { accepted: false, effectiveUtcMs: this.monotonicUtcMs };
    }
    this.monotonicUtcMs = proposedUtcMs;
    return { accepted: true, effectiveUtcMs: this.monotonicUtcMs };
  }

  adjustMonthlyBudget(
    newMonthlyMicroEUR: number,
    actor: APBudgetAdjustmentActor
  ): { allowed: boolean; reason: string } {
    if (actor.origin !== "AUTHENTICATED_USER" || !actor.userAuthenticated) {
      return { allowed: false, reason: "Doar utilizatorul autentificat poate modifica bugetul." };
    }
    if (!actor.explicitConfirmationId?.trim()) {
      return { allowed: false, reason: "Modificarea bugetului necesită confirmare explicită." };
    }
    if (
      !Number.isInteger(newMonthlyMicroEUR) ||
      newMonthlyMicroEUR < 0 ||
      newMonthlyMicroEUR > HARD_MONTHLY_LIMIT_MICRO_EUR
    ) {
      return { allowed: false, reason: "Plafonul solicitat depășește limita de 6 €." };
    }
    this.policy = {
      ...this.policy,
      mode: newMonthlyMicroEUR === 0 ? "FREE_ONLY" : "CONTROLLED_PAID",
      monthlyLimitMicroEUR: newMonthlyMicroEUR,
      paidUsageAuthorized: newMonthlyMicroEUR > 0,
    };
    return { allowed: true, reason: "Buget actualizat cu autorizare explicită." };
  }

  registerTariff(tariff: APProviderTariff): void {
    this.tariffs.set(`${tariff.provider}::${tariff.modelId}`, { ...tariff });
  }

  registerPromotionalCredit(credit: APPromotionalCredit): void {
    this.credits.set(credit.id, { ...credit });
  }

  canUsePromotionalCredit(creditId: string): boolean {
    const credit = this.credits.get(creditId);
    return Boolean(
      credit &&
        credit.verified &&
        credit.remainingMicroEUR > 0 &&
        credit.expiresAtMs > this.monotonicUtcMs
    );
  }

  reservePaidOrCloudRequest(params: {
    idempotencyKey: string;
    provider: string;
    modelId: string;
    inputTokens?: number;
    outputTokens?: number;
    audioSeconds?: number;
  }): APCostDecision {
    if (!this.backendAvailable) {
      return { allowed: false, reservationId: null, estimatedMicroEUR: 0, reason: "Backend Cost Guard indisponibil (fail-closed)" };
    }
    if (this.emergencyStopped) {
      return { allowed: false, reservationId: null, estimatedMicroEUR: 0, reason: "Financial Emergency Stop activ" };
    }
    if (!params.idempotencyKey.trim()) {
      return { allowed: false, reservationId: null, estimatedMicroEUR: 0, reason: "Lipsește idempotencyKey" };
    }

    const existingId = this.idempotencyIndex.get(params.idempotencyKey);
    if (existingId) {
      const existing = this.reservations.get(existingId);
      return {
        allowed: false,
        reservationId: existing?.id ?? null,
        estimatedMicroEUR: existing?.reservedMicroEUR ?? 0,
        reason: "Solicitare duplicată detectată prin idempotencyKey",
      };
    }

    const tariff = this.tariffs.get(`${params.provider}::${params.modelId}`);
    if (!tariff || !tariff.verified) {
      return { allowed: false, reservationId: null, estimatedMicroEUR: 0, reason: "Tarif necunoscut sau neverificat" };
    }
    if (this.monotonicUtcMs >= tariff.validUntilMs) {
      return { allowed: false, reservationId: null, estimatedMicroEUR: 0, reason: "Tarif expirat" };
    }

    const estimatedMicroEUR = calculateTariffMicroEur(tariff, {
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      audioSeconds: params.audioSeconds,
    });

    if (estimatedMicroEUR === 0 && tariff.guaranteedFree) {
      return { allowed: true, reservationId: null, estimatedMicroEUR: 0, reason: null };
    }

    if (this.policy.mode === "LOCAL_ONLY" || this.policy.mode === "FREE_ONLY" || !this.policy.paidUsageAuthorized) {
      return { allowed: false, reservationId: null, estimatedMicroEUR, reason: "Buget plătit neautorizat (mod implicit zero EUR)" };
    }

    if (estimatedMicroEUR > this.policy.maximumRequestMicroEUR) {
      return { allowed: false, reservationId: null, estimatedMicroEUR, reason: "Depășește limita per solicitare" };
    }

    const dayKey = new Date(this.monotonicUtcMs).toISOString().slice(0, 10);
    const monthKey = dayKey.slice(0, 7);

    let dailyCommitted = 0;
    let monthlyCommitted = 0;
    for (const r of this.reservations.values()) {
      if (r.status === "RELEASED") continue;
      const amount =
        r.status === "SETTLED" && r.actualMicroEUR !== null ? r.actualMicroEUR : r.reservedMicroEUR;
      if (r.billingMonth === monthKey) monthlyCommitted += amount;
      if (r.billingDay === dayKey) dailyCommitted += amount;
    }

    if (dailyCommitted + estimatedMicroEUR > this.policy.dailyLimitMicroEUR) {
      return { allowed: false, reservationId: null, estimatedMicroEUR, reason: "Plafon zilnic atins" };
    }
    if (monthlyCommitted + estimatedMicroEUR > this.policy.monthlyLimitMicroEUR) {
      return { allowed: false, reservationId: null, estimatedMicroEUR, reason: "Plafon lunar atins" };
    }

    const reservation: APBudgetReservation = {
      id: `bres_${++this.seq}`,
      provider: params.provider,
      modelId: params.modelId,
      billingUnit: tariff.billingUnit,
      reservedMicroEUR: estimatedMicroEUR,
      actualMicroEUR: null,
      createdAtMs: this.monotonicUtcMs,
      settledAtMs: null,
      billingDay: dayKey,
      billingMonth: monthKey,
      status: "RESERVED",
      estimatedInputTokens: params.inputTokens ?? 0,
      maximumOutputTokens: params.outputTokens ?? 0,
      audioSeconds: params.audioSeconds ?? 0,
      tariffSnapshot: tariff,
    };

    this.reservations.set(reservation.id, reservation);
    this.idempotencyIndex.set(params.idempotencyKey, reservation.id);
    return { allowed: true, reservationId: reservation.id, estimatedMicroEUR, reason: null };
  }

  reconcileReservation(params: {
    reservationId: string;
    submittedToProvider: boolean;
    confirmedActualMicroEUR: number | null;
  }): APBudgetReservation {
    const existing = this.reservations.get(params.reservationId);
    if (!existing) {
      throw new Error(`Rezervare inexistentă: ${params.reservationId}`);
    }

    if (!params.submittedToProvider) {
      const updated: APBudgetReservation = { ...existing, status: "RELEASED", settledAtMs: this.monotonicUtcMs };
      this.reservations.set(updated.id, updated);
      return updated;
    }

    if (params.confirmedActualMicroEUR === null) {
      // Consum incert: rezervarea rămâne contabilizată și NU este eliberată ca zero.
      const updated: APBudgetReservation = { ...existing, status: "UNCERTAIN" };
      this.reservations.set(updated.id, updated);
      return updated;
    }

    const updated: APBudgetReservation = {
      ...existing,
      status: "SETTLED",
      actualMicroEUR: params.confirmedActualMicroEUR,
      settledAtMs: this.monotonicUtcMs,
    };
    this.reservations.set(updated.id, updated);
    return updated;
  }

  exportSerializedState(): string {
    return JSON.stringify({
      policy: this.policy,
      monotonicUtcMs: this.monotonicUtcMs,
      emergencyStopped: this.emergencyStopped,
      reservations: Array.from(this.reservations.values()),
    });
  }

  static restoreFromSerialized(rawJson: string): APAtomicCostGuardLedger {
    const parsed = JSON.parse(rawJson) as {
      policy: APCostPolicy;
      monotonicUtcMs: number;
      emergencyStopped: boolean;
      reservations: APBudgetReservation[];
    };
    const restored = new APAtomicCostGuardLedger(parsed.policy, parsed.monotonicUtcMs);
    if (parsed.emergencyStopped) restored.activateEmergencyStop();
    for (const r of parsed.reservations) {
      restored.reservations.set(r.id, r);
    }
    return restored;
  }

  getCommittedSnapshot() {
    const dayKey = new Date(this.monotonicUtcMs).toISOString().slice(0, 10);
    const monthKey = dayKey.slice(0, 7);
    let monthlyCommittedMicroEUR = 0;
    let dailyCommittedMicroEUR = 0;
    let uncertainMicroEUR = 0;

    for (const r of this.reservations.values()) {
      if (r.status === "RELEASED") continue;
      const val =
        r.status === "SETTLED" && r.actualMicroEUR !== null ? r.actualMicroEUR : r.reservedMicroEUR;
      if (r.billingMonth === monthKey) monthlyCommittedMicroEUR += val;
      if (r.billingDay === dayKey) dailyCommittedMicroEUR += val;
      if (r.status === "UNCERTAIN") uncertainMicroEUR += val;
    }

    return {
      monthlyCommittedEUR: microEurToEur(monthlyCommittedMicroEUR),
      dailyCommittedEUR: microEurToEur(dailyCommittedMicroEUR),
      uncertainEUR: microEurToEur(uncertainMicroEUR),
      remainingMonthlyEUR: microEurToEur(Math.max(0, this.policy.monthlyLimitMicroEUR - monthlyCommittedMicroEUR)),
      emergencyStopped: this.emergencyStopped,
    };
  }
}

export interface APGroqMonthlySimulationInput {
  dailyVoiceHours: number;
  daysPerMonth: number;
  effectiveSpeechRatio: number;
  cloudSttRatio: number;
  dailyCloudInputTokens: number;
  dailyCloudOutputTokens: number;
  gptOss120BRatio: number;
  whisperUsdPerHour: number;
  usdToEurRate: number;
  gpt20BUsdPer1MInput: number;
  gpt20BUsdPer1MOutput: number;
  gpt120BUsdPer1MInput: number;
  gpt120BUsdPer1MOutput: number;
  authorizedMonthlyBudgetEUR: number;
}

export interface APGroqMonthlySimulationResult {
  cloudAudioHoursPerMonth: number;
  whisperTurboEUR: number;
  gptOss20BEUR: number;
  gptOss120BEUR: number;
  estimatedTotalEUR: number;
  remainingBudgetEUR: number;
  withinAuthorizedBudget: boolean;
  caveat: string;
}

export function estimateGroqMonthlyCost(
  input: APGroqMonthlySimulationInput
): APGroqMonthlySimulationResult {
  const cloudAudioHoursPerMonth =
    input.dailyVoiceHours * input.daysPerMonth * input.effectiveSpeechRatio * input.cloudSttRatio;
  const whisperTurboEUR = cloudAudioHoursPerMonth * input.whisperUsdPerHour * input.usdToEurRate;

  const monthlyInputMillions = (input.dailyCloudInputTokens * input.daysPerMonth) / MICRO_EUR_PER_EUR;
  const monthlyOutputMillions = (input.dailyCloudOutputTokens * input.daysPerMonth) / MICRO_EUR_PER_EUR;
  const ratio20B = Math.max(0, Math.min(1, 1 - input.gptOss120BRatio));
  const ratio120B = Math.max(0, Math.min(1, input.gptOss120BRatio));

  const gptOss20BEUR =
    ratio20B *
    (monthlyInputMillions * input.gpt20BUsdPer1MInput +
      monthlyOutputMillions * input.gpt20BUsdPer1MOutput) *
    input.usdToEurRate;

  const gptOss120BEUR =
    ratio120B *
    (monthlyInputMillions * input.gpt120BUsdPer1MInput +
      monthlyOutputMillions * input.gpt120BUsdPer1MOutput) *
    input.usdToEurRate;

  const estimatedTotalEUR = Number((whisperTurboEUR + gptOss20BEUR + gptOss120BEUR).toFixed(2));
  const remainingBudgetEUR = Number((input.authorizedMonthlyBudgetEUR - estimatedTotalEUR).toFixed(2));

  return {
    cloudAudioHoursPerMonth: Number(cloudAudioHoursPerMonth.toFixed(1)),
    whisperTurboEUR: Number(whisperTurboEUR.toFixed(2)),
    gptOss20BEUR: Number(gptOss20BEUR.toFixed(2)),
    gptOss120BEUR: Number(gptOss120BEUR.toFixed(2)),
    estimatedTotalEUR,
    remainingBudgetEUR,
    withinAuthorizedBudget: estimatedTotalEUR <= input.authorizedMonthlyBudgetEUR,
    caveat:
      "Simulare orientativă bazată pe ipoteze configurabile; nu include TVA, rotunjiri ale facturării sau cotele gratuite curente Groq.",
  };
}

export const AP_FINANCIAL_VOICE_COMMANDS_RO = [
  { utterance: "Cât am consumat astăzi?", action: "QUERY_DAILY_SPEND", requiresExplicitConfirmation: false },
  { utterance: "Cât am consumat luna aceasta?", action: "QUERY_MONTHLY_SPEND", requiresExplicitConfirmation: false },
  { utterance: "Ce resurse gratuite mai am?", action: "QUERY_FREE_RESOURCES", requiresExplicitConfirmation: false },
  { utterance: "Ce buget mai este disponibil?", action: "QUERY_REMAINING_BUDGET", requiresExplicitConfirmation: false },
  { utterance: "Ce credite expiră?", action: "QUERY_EXPIRING_CREDITS", requiresExplicitConfirmation: false },
  { utterance: "Oprește toate serviciile plătite.", action: "ACTIVATE_EMERGENCY_STOP", requiresExplicitConfirmation: false },
] as const;

export const AP_FINANCIAL_RELEASE_GATE_CRITERIA = [
  "Zero posibilitate de consum plătit neautorizat (buget implicit 0 €)",
  "Rezervări atomice pre-execuție înaintea apelului extern",
  "Costurile necunoscute / incerte nu devin niciodată zero",
  "Cotele gratuite nu permit facturare automată la depășire",
  "Plafonul financiar nu poate fi modificat de modelul AI sau prin prompt injection",
  "Controlul financiar este aplicat autoritativ în backend și nu poate fi ocolit",
  "Registrul financiar este persistent între reporniri",
  "Toate cele 20 categorii de validare au dovezi verificabile",
] as const;

export const COST_GUARD_VALIDATION_SPEC = {
  moduleId: "024",
  name: "AP Cost Guard Validation",
  packageName: "com.accesspower.aura.finance",
  kotlinClasses: [
    "APCostGuardValidator",
    "APFreeQuotaRegistry",
    "APFinancialEmergencyStop",
  ],
  consolidatesModule: COST_GUARD_SPEC.moduleId,
  componentsCount: AP_COST_GUARD_20_COMPONENTS.length,
  testCategoriesCount: AP_FINANCIAL_TEST_CATEGORIES.length,
  defaultBudgetEUR: 0.0,
  authorizedMonthlyCeilingEUR: 6.0,
  defaultDailyLimitEUR: 0.2,
  defaultMaxRequestEUR: 0.05,
  reusableByProducts: ["AP Orchestrator", "AP Hunter", "AP Voice", "AP Events"],
  kotlinCompiledInWebContainer: false,
} as const;

export function getCostGuardValidationSummary(): string {
  return `Modulul 024 (${COST_GUARD_VALIDATION_SPEC.name}) consolidează AP Cost Guard (015) pe 20 de componente (CGV-01..CGV-20) și 20 de categorii de testare fail-closed: buget implicit 0 €/lună (plafon autorizabil 6 €), cote gratuite atomice fără overage automat, oprire de urgență verificată în backend și simulator lunar Groq.`;
}
