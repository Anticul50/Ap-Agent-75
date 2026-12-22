/**
 * AP AGENT — AP COST GUARD SPECIFICATION & BRIDGE (APS-COST-GUARD-015)
 *
 * Implements the TypeScript specification, microEUR policy defaults, tariff cost calculator,
 * resource prioritization table, and ledger contracts for APCostGuard (module 015).
 *
 * Note: The corresponding Kotlin module (`com.accesspower.aura.voice.APCostGuard`) is an
 * Android architecture specification and has not been compiled with Gradle or executed on
 * Android hardware in this workspace. Local ceiling enforcement (0 EUR default, max 6 EUR/month)
 * is a client-side protection layer and must be paired with server-side gateway validation.
 */

export type APCostMode = "LOCAL_ONLY" | "FREE_ONLY" | "CONTROLLED_PAID" | "BLOCKED";

export type APBillingUnit = "TOKENS" | "AUDIO_SECONDS" | "REQUESTS";

export type APReservationStatus = "RESERVED" | "SETTLED" | "RELEASED" | "UNCERTAIN";

export interface APCostPolicy {
  mode: APCostMode;
  monthlyLimitMicroEUR: number;
  dailyLimitMicroEUR: number;
  absoluteMonthlyLimitMicroEUR: number;
  maximumRequestMicroEUR: number;
  paidUsageAuthorized: boolean;
  blockUnknownPrices: boolean;
}

export interface APProviderTariff {
  provider: string;
  modelId: string;
  billingUnit: APBillingUnit;
  inputMicroEURPerMillion: number;
  outputMicroEURPerMillion: number;
  audioMicroEURPerHour: number;
  requestMicroEUR: number;
  minimumBillableAudioSeconds: number;
  audioBillingIncrementSeconds: number;
  minimumRequestMicroEUR: number;
  verified: boolean;
  verifiedAtMs: number;
  validUntilMs: number;
  sourceUrl: string;
  guaranteedFree: boolean;
}

export interface APBudgetReservation {
  id: string;
  provider: string;
  modelId: string;
  billingUnit: APBillingUnit;
  reservedMicroEUR: number;
  actualMicroEUR: number | null;
  createdAtMs: number;
  settledAtMs: number | null;
  billingDay: string;
  billingMonth: string;
  status: APReservationStatus;
  estimatedInputTokens: number;
  maximumOutputTokens: number;
  audioSeconds: number;
  tariffSnapshot: APProviderTariff;
}

export interface APCostLedger {
  policy: APCostPolicy;
  tariffs: APProviderTariff[];
  reservations: APBudgetReservation[];
}

export interface APCostSnapshot {
  mode: APCostMode;
  monthlyLimitEUR: number;
  dailyLimitEUR: number;
  monthlyCommittedEUR: number;
  dailyCommittedEUR: number;
  monthlyRemainingEUR: number;
  dailyRemainingEUR: number;
  reservedEUR: number;
  uncertainEUR: number;
  activeReservations: number;
  settledRequests: number;
  paidUsageAuthorized: boolean;
}

export interface APCostDecision {
  allowed: boolean;
  reservationId: string | null;
  estimatedMicroEUR: number;
  reason: string | null;
}

export interface APCostResourcePriorityEntry {
  priority: number;
  resource: string;
  apiCostLabel: string;
  execution: "LOCAL" | "CLOUD_FREE" | "CLOUD_CREDITS" | "CLOUD_PAID";
}

export const MICRO_EUR_PER_EUR = 1_000_000;
export const HARD_MONTHLY_LIMIT_MICRO_EUR = 6_000_000;

export const DEFAULT_AP_COST_POLICY: APCostPolicy = {
  mode: "FREE_ONLY",
  monthlyLimitMicroEUR: 0,
  dailyLimitMicroEUR: 200_000,
  absoluteMonthlyLimitMicroEUR: HARD_MONTHLY_LIMIT_MICRO_EUR,
  maximumRequestMicroEUR: 50_000,
  paidUsageAuthorized: false,
  blockUnknownPrices: true,
};

export const SIX_EURO_AP_COST_POLICY: APCostPolicy = {
  mode: "CONTROLLED_PAID",
  monthlyLimitMicroEUR: HARD_MONTHLY_LIMIT_MICRO_EUR,
  dailyLimitMicroEUR: 200_000,
  absoluteMonthlyLimitMicroEUR: HARD_MONTHLY_LIMIT_MICRO_EUR,
  maximumRequestMicroEUR: 50_000,
  paidUsageAuthorized: true,
  blockUnknownPrices: true,
};

export const AP_COST_RESOURCE_PRIORITIES: readonly APCostResourcePriorityEntry[] = [
  { priority: 1, resource: "Sherpa-ONNX", apiCostLabel: "0 €", execution: "LOCAL" },
  { priority: 2, resource: "Piper Mihai", apiCostLabel: "0 €", execution: "LOCAL" },
  { priority: 3, resource: "Silero VAD", apiCostLabel: "0 €", execution: "LOCAL" },
  { priority: 4, resource: "GTCRN", apiCostLabel: "0 €", execution: "LOCAL" },
  { priority: 5, resource: "Inteligență locală", apiCostLabel: "0 €", execution: "LOCAL" },
  { priority: 6, resource: "Groq Free Tier verificat", apiCostLabel: "0 €", execution: "CLOUD_FREE" },
  {
    priority: 7,
    resource: "Credite promoționale verificate",
    apiCostLabel: "Acoperit din credite",
    execution: "CLOUD_CREDITS",
  },
  { priority: 8, resource: "GPT-OSS 20B plătit", apiCostLabel: "Controlat", execution: "CLOUD_PAID" },
  { priority: 9, resource: "GPT-OSS 120B plătit", apiCostLabel: "Controlat", execution: "CLOUD_PAID" },
  { priority: 10, resource: "Whisper Cloud plătit", apiCostLabel: "Controlat", execution: "CLOUD_PAID" },
];

export const AP_COST_SECURITY_CONTROLS = [
  { mechanism: "Rezervare înaintea execuției", stage: "Cod redactat" },
  { mechanism: "Persistență atomică locală", stage: "Cod redactat" },
  { mechanism: "Blocare tarif necunoscut", stage: "Cod redactat" },
  { mechanism: "Reconciliere tokeni", stage: "Cod redactat" },
  { mechanism: "Reconciliere facturi", stage: "Interfață locală" },
  { mechanism: "Recuperare după repornire", stage: "Cod redactat" },
  { mechanism: "Blocare financiară de urgență", stage: "Cod redactat" },
  { mechanism: "Control simultan multi-device", stage: "Necesită backend" },
  { mechanism: "Monitorizare cote gratuite reale", stage: "Necesită adaptor" },
  { mechanism: "Administrare credite promoționale", stage: "Necesită AP Orchestrator" },
  { mechanism: "Conversie USD–EUR actualizată", stage: "Necesită adaptor" },
  { mechanism: "Validare criptografică a tarifelor", stage: "Necesită backend" },
] as const;

export function microEurToEur(microEUR: number): number {
  return microEUR / MICRO_EUR_PER_EUR;
}

export function calculateTariffMicroEur(
  tariff: APProviderTariff,
  params: { inputTokens?: number; outputTokens?: number; audioSeconds?: number }
): number {
  const inputTokens = params.inputTokens ?? 0;
  const outputTokens = params.outputTokens ?? 0;
  const audioSeconds = params.audioSeconds ?? 0;

  if (inputTokens < 0 || outputTokens < 0 || !Number.isFinite(audioSeconds) || audioSeconds < 0) {
    throw new Error("Parametri de consum invalizi pentru calculul în microEUR.");
  }

  let variableCost = 0;
  if (tariff.billingUnit === "TOKENS") {
    const raw =
      inputTokens * tariff.inputMicroEURPerMillion +
      outputTokens * tariff.outputMicroEURPerMillion;
    variableCost = Math.ceil(raw / 1_000_000);
  } else if (tariff.billingUnit === "AUDIO_SECONDS") {
    const increment = tariff.audioBillingIncrementSeconds > 0 ? tariff.audioBillingIncrementSeconds : 1;
    const minimum = Math.max(audioSeconds, tariff.minimumBillableAudioSeconds);
    const billableSeconds = Math.ceil(minimum / increment) * increment;
    variableCost = Math.ceil((billableSeconds * tariff.audioMicroEURPerHour) / 3600);
  }

  return Math.max(variableCost + tariff.requestMicroEUR, tariff.minimumRequestMicroEUR);
}

export function validateCostGuardPolicy(policy: APCostPolicy): { valid: boolean; reason?: string } {
  if (policy.absoluteMonthlyLimitMicroEUR < 0 || policy.absoluteMonthlyLimitMicroEUR > HARD_MONTHLY_LIMIT_MICRO_EUR) {
    return { valid: false, reason: "Plafonul absolut lunar depășește limita de 6 €." };
  }
  if (policy.monthlyLimitMicroEUR < 0 || policy.monthlyLimitMicroEUR > policy.absoluteMonthlyLimitMicroEUR) {
    return { valid: false, reason: "Limita lunară este în afara intervalului permis." };
  }
  if (policy.dailyLimitMicroEUR < 0 || policy.dailyLimitMicroEUR > HARD_MONTHLY_LIMIT_MICRO_EUR) {
    return { valid: false, reason: "Limita zilnică depășește limita maximă." };
  }
  if (policy.maximumRequestMicroEUR < 0 || policy.maximumRequestMicroEUR > HARD_MONTHLY_LIMIT_MICRO_EUR) {
    return { valid: false, reason: "Limita per solicitare depășește limita maximă." };
  }
  if (!policy.blockUnknownPrices) {
    return { valid: false, reason: "Tarifele necunoscute trebuie blocate." };
  }
  if (policy.mode === "CONTROLLED_PAID" && !policy.paidUsageAuthorized) {
    return { valid: false, reason: "Modul CONTROLLED_PAID necesită paidUsageAuthorized = true." };
  }
  return { valid: true };
}

export const COST_GUARD_SPEC = {
  moduleId: "015",
  name: "AP Cost Guard",
  packageName: "com.accesspower.aura.voice",
  className: "APCostGuard",
  storageDirectory: "ap-cost-guard",
  ledgerFile: "ledger.json",
  currency: "EUR",
  accountingUnit: "microEUR",
  billingTimezone: "UTC",
  defaultMonthlyLimitEUR: 0.0,
  hardMonthlyCeilingEUR: 6.0,
  defaultDailyLimitEUR: 0.2,
  defaultMaxRequestEUR: 0.05,
  automaticPaidUpgrade: false,
  unknownPricesBlocked: true,
  expiredTariffsBlocked: true,
} as const;

export function getCostGuardSummary(): string {
  return `Modulul 015 (${COST_GUARD_SPEC.name}) impune controlul financiar centralizat în microEUR (UTC) pentru inteligență artificială și transcriere vocală: buget implicit 0 €/lună, plafon maxim autorizabil 6 €/lună, blocarea tarifelor necunoscute/expirate, rezervare înaintea execuției și reconciliere post-execuție.`;
}
