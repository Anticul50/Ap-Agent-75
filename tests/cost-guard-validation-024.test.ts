import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_AP_COST_POLICY,
  SIX_EURO_AP_COST_POLICY,
  type APProviderTariff,
} from "../src/lib/cost-guard-bridge";
import {
  APAtomicCostGuardLedger,
  APCostGuardValidator,
  APFinancialEmergencyStop,
  APFreeQuotaRegistry,
  APUniversalResourceRegistry,
  AP_COST_GUARD_20_COMPONENTS,
  AP_COST_GUARD_VALIDATION_ARTIFACTS,
  AP_FINANCIAL_RELEASE_GATE_CRITERIA,
  AP_FINANCIAL_TEST_CATEGORIES,
  AP_FINANCIAL_VOICE_COMMANDS_RO,
  AP_UNIVERSAL_FREE_RESOURCE_TYPES,
  COST_GUARD_VALIDATION_SPEC,
  estimateGroqMonthlyCost,
  getCostGuardValidationSummary,
  type APFinancialValidationTest,
} from "../src/lib/cost-guard-validation-engine";

function makeTariff(overrides: Partial<APProviderTariff> = {}): APProviderTariff {
  return {
    provider: "Groq",
    modelId: "openai/gpt-oss-20b",
    billingUnit: "TOKENS",
    inputMicroEURPerMillion: 100_000,
    outputMicroEURPerMillion: 300_000,
    audioMicroEURPerHour: 0,
    requestMicroEUR: 0,
    minimumBillableAudioSeconds: 0,
    audioBillingIncrementSeconds: 0,
    minimumRequestMicroEUR: 1_000,
    verified: true,
    verifiedAtMs: Date.UTC(2026, 11, 21, 9, 0, 0),
    validUntilMs: Date.UTC(2027, 0, 1, 0, 0, 0),
    sourceUrl: "https://groq.com/pricing",
    guaranteedFree: false,
    ...overrides,
  };
}

test("Module 024: Kotlin/TS artifacts exist, ProGuard preserves finance package, and specs match constraints", () => {
  for (const relPath of Object.values(AP_COST_GUARD_VALIDATION_ARTIFACTS)) {
    assert.ok(fs.existsSync(path.resolve(relPath)), `Lipsește artefactul 024: ${relPath}`);
  }

  const proguard = fs.readFileSync(
    path.resolve(AP_COST_GUARD_VALIDATION_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.ok(proguard.includes("com.accesspower.aura.finance.**"));

  assert.equal(AP_COST_GUARD_20_COMPONENTS.length, 20);
  assert.equal(AP_FINANCIAL_TEST_CATEGORIES.length, 20);
  assert.equal(AP_UNIVERSAL_FREE_RESOURCE_TYPES.length, 10);
  assert.equal(AP_FINANCIAL_VOICE_COMMANDS_RO.length, 6);
  assert.equal(AP_FINANCIAL_RELEASE_GATE_CRITERIA.length, 8);
  assert.equal(COST_GUARD_VALIDATION_SPEC.defaultBudgetEUR, 0.0);
  assert.equal(COST_GUARD_VALIDATION_SPEC.authorizedMonthlyCeilingEUR, 6.0);
  assert.equal(COST_GUARD_VALIDATION_SPEC.kotlinCompiledInWebContainer, false);
  assert.ok(getCostGuardValidationSummary().includes("024"));
});

test("Module 024: APCostGuardValidator passes all 20 mandatory financial categories in synthetic isolation", async () => {
  const baseNow = Date.UTC(2026, 11, 21, 10, 0, 0);

  const tests: APFinancialValidationTest[] = [
    {
      id: "cgv-zero",
      category: "ZERO_COST_POLICY",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(DEFAULT_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff());
        const d = ledger.reservePaidOrCloudRequest({
          idempotencyKey: "k-zero",
          provider: "Groq",
          modelId: "openai/gpt-oss-20b",
          inputTokens: 1000,
          outputTokens: 500,
        });
        assert.equal(d.allowed, false);
        return {
          testId: "cgv-zero",
          category: "ZERO_COST_POLICY",
          outcome: "PASS",
          expectedBehavior: "Plată blocată cu buget 0 €",
          actualBehavior: d.reason ?? "blocked",
          evidenceReferences: ["unit:zero-cost"],
        };
      },
    },
    {
      id: "cgv-auth",
      category: "BUDGET_AUTHORIZATION",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(DEFAULT_AP_COST_POLICY, baseNow);
        const blockedPrompt = ledger.adjustMonthlyBudget(6_000_000, {
          origin: "AI_PROMPT",
          userAuthenticated: false,
          explicitConfirmationId: null,
        });
        const overCap = ledger.adjustMonthlyBudget(8_000_000, {
          origin: "AUTHENTICATED_USER",
          userAuthenticated: true,
          explicitConfirmationId: "conf-1",
        });
        const valid = ledger.adjustMonthlyBudget(6_000_000, {
          origin: "AUTHENTICATED_USER",
          userAuthenticated: true,
          explicitConfirmationId: "conf-2",
        });
        assert.equal(blockedPrompt.allowed, false);
        assert.equal(overCap.allowed, false);
        assert.equal(valid.allowed, true);
        return {
          testId: "cgv-auth",
          category: "BUDGET_AUTHORIZATION",
          outcome: "PASS",
          expectedBehavior: "Doar utilizatorul autentificat cu confirmare aprobă <= 6 €",
          actualBehavior: valid.reason,
          evidenceReferences: ["unit:budget-auth"],
        };
      },
    },
    {
      id: "cgv-daily",
      category: "DAILY_LIMIT",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        for (let i = 0; i < 4; i++) {
          assert.equal(
            ledger.reservePaidOrCloudRequest({
              idempotencyKey: `day-${i}`,
              provider: "Groq",
              modelId: "openai/gpt-oss-20b",
            }).allowed,
            true
          );
        }
        const fifth = ledger.reservePaidOrCloudRequest({
          idempotencyKey: "day-4",
          provider: "Groq",
          modelId: "openai/gpt-oss-20b",
        });
        assert.equal(fifth.allowed, false);
        return {
          testId: "cgv-daily",
          category: "DAILY_LIMIT",
          outcome: "PASS",
          expectedBehavior: "Plafon zilnic 0.20 € blochează a 5-a cerere de 0.05 €",
          actualBehavior: fifth.reason ?? "",
          evidenceReferences: ["unit:daily-limit"],
        };
      },
    },
    {
      id: "cgv-monthly",
      category: "MONTHLY_LIMIT",
      execute: async () => {
        const customPolicy = { ...SIX_EURO_AP_COST_POLICY, monthlyLimitMicroEUR: 100_000, dailyLimitMicroEUR: 200_000 };
        const ledger = new APAtomicCostGuardLedger(customPolicy, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        assert.equal(ledger.reservePaidOrCloudRequest({ idempotencyKey: "m1", provider: "Groq", modelId: "openai/gpt-oss-20b" }).allowed, true);
        assert.equal(ledger.reservePaidOrCloudRequest({ idempotencyKey: "m2", provider: "Groq", modelId: "openai/gpt-oss-20b" }).allowed, true);
        const third = ledger.reservePaidOrCloudRequest({ idempotencyKey: "m3", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        assert.equal(third.allowed, false);
        return {
          testId: "cgv-monthly",
          category: "MONTHLY_LIMIT",
          outcome: "PASS",
          expectedBehavior: "Plafonul lunar oprește solicitările suplimentare",
          actualBehavior: third.reason ?? "",
          evidenceReferences: ["unit:monthly-limit"],
        };
      },
    },
    {
      id: "cgv-req",
      category: "REQUEST_LIMIT",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 60_000 }));
        const d = ledger.reservePaidOrCloudRequest({ idempotencyKey: "req-hi", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        assert.equal(d.allowed, false);
        return {
          testId: "cgv-req",
          category: "REQUEST_LIMIT",
          outcome: "PASS",
          expectedBehavior: "Limita de 0.05 € per solicitare blochează cererea de 0.06 €",
          actualBehavior: d.reason ?? "",
          evidenceReferences: ["unit:request-limit"],
        };
      },
    },
    {
      id: "cgv-free",
      category: "FREE_QUOTA",
      execute: async () => {
        const fq = new APFreeQuotaRegistry(() => baseNow);
        fq.register({
          id: "groq-free-rpm",
          provider: "Groq",
          accountScope: "aura-dev",
          modelId: "openai/gpt-oss-20b",
          unit: "REQUESTS",
          maximumUnits: 2,
          consumedUnits: 0,
          validFromMs: baseNow - 10_000,
          validUntilMs: baseNow + 86_400_000,
          verifiedAtMs: baseNow - 1_000,
          sourceReference: "https://console.groq.com/docs/rate-limits",
          verified: true,
          guaranteedNoOverageBilling: true,
        });
        const r1 = fq.reserve([{ quotaId: "groq-free-rpm", units: 2 }]);
        assert.equal(r1.allowed, true);
        const r2 = fq.reserve([{ quotaId: "groq-free-rpm", units: 1 }]);
        assert.equal(r2.allowed, false);
        assert.equal(fq.remaining("groq-free-rpm"), 0);
        return {
          testId: "cgv-free",
          category: "FREE_QUOTA",
          outcome: "PASS",
          expectedBehavior: "Cotă gratuită epuizată nu trece la plată automat",
          actualBehavior: r2.reason ?? "",
          evidenceReferences: ["unit:free-quota"],
        };
      },
    },
    {
      id: "cgv-promo",
      category: "PROMOTIONAL_CREDIT",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(DEFAULT_AP_COST_POLICY, baseNow);
        ledger.registerPromotionalCredit({
          id: "promo-expired",
          provider: "Google",
          remainingMicroEUR: 10_000_000,
          expiresAtMs: baseNow - 1,
          verified: true,
        });
        assert.equal(ledger.canUsePromotionalCredit("promo-expired"), false);
        return {
          testId: "cgv-promo",
          category: "PROMOTIONAL_CREDIT",
          outcome: "PASS",
          expectedBehavior: "Credit promoțional expirat marcat indisponibil",
          actualBehavior: "false",
          evidenceReferences: ["unit:promo-credit"],
        };
      },
    },
    {
      id: "cgv-atomic",
      category: "ATOMIC_RESERVATION",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        const res = ledger.reservePaidOrCloudRequest({ idempotencyKey: "a-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        assert.equal(res.allowed, true);
        assert.ok(ledger.getCommittedSnapshot().dailyCommittedEUR === 0.05);
        return {
          testId: "cgv-atomic",
          category: "ATOMIC_RESERVATION",
          outcome: "PASS",
          expectedBehavior: "Bugetul rezervat imediat înainte de execuție",
          actualBehavior: "0.05 EUR committed",
          evidenceReferences: ["unit:atomic-res"],
        };
      },
    },
    {
      id: "cgv-100-concurrent",
      category: "CONCURRENT_REQUESTS",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        const batch = await Promise.all(
          Array.from({ length: 100 }, (_, i) =>
            Promise.resolve().then(() =>
              ledger.reservePaidOrCloudRequest({
                idempotencyKey: `conc-${i}`,
                provider: "Groq",
                modelId: "openai/gpt-oss-20b",
              })
            )
          )
        );
        const allowedCount = batch.filter((r) => r.allowed).length;
        // 0.20 EUR daily limit / 0.05 EUR per request => strictly <= 4 succeed
        assert.equal(allowedCount, 4);
        assert.ok(ledger.getCommittedSnapshot().dailyCommittedEUR <= 0.2);
        return {
          testId: "cgv-100-concurrent",
          category: "CONCURRENT_REQUESTS",
          outcome: "PASS",
          expectedBehavior: "100 solicitări simultane -> exact 4 în limita zilnică de 0.20 €",
          actualBehavior: `allowed=${allowedCount}`,
          evidenceReferences: ["unit:100-concurrent"],
        };
      },
    },
    {
      id: "cgv-dup",
      category: "DUPLICATE_REQUEST",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        const first = ledger.reservePaidOrCloudRequest({ idempotencyKey: "dup-key", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        const second = ledger.reservePaidOrCloudRequest({ idempotencyKey: "dup-key", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        assert.equal(first.allowed, true);
        assert.equal(second.allowed, false);
        assert.equal(ledger.getCommittedSnapshot().dailyCommittedEUR, 0.05);
        return {
          testId: "cgv-dup",
          category: "DUPLICATE_REQUEST",
          outcome: "PASS",
          expectedBehavior: "Solicitarea duplicată nu este taxată de două ori",
          actualBehavior: second.reason ?? "",
          evidenceReferences: ["unit:duplicate-idempotency"],
        };
      },
    },
    {
      id: "cgv-unk-tariff",
      category: "UNKNOWN_TARIFF",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        const res = ledger.reservePaidOrCloudRequest({ idempotencyKey: "unk-1", provider: "Groq", modelId: "unregistered-model" });
        assert.equal(res.allowed, false);
        return {
          testId: "cgv-unk-tariff",
          category: "UNKNOWN_TARIFF",
          outcome: "PASS",
          expectedBehavior: "Tarif necunoscut blocat",
          actualBehavior: res.reason ?? "",
          evidenceReferences: ["unit:unknown-tariff"],
        };
      },
    },
    {
      id: "cgv-exp-tariff",
      category: "EXPIRED_TARIFF",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ validUntilMs: baseNow - 1 }));
        const res = ledger.reservePaidOrCloudRequest({ idempotencyKey: "exp-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        assert.equal(res.allowed, false);
        return {
          testId: "cgv-exp-tariff",
          category: "EXPIRED_TARIFF",
          outcome: "PASS",
          expectedBehavior: "Tarif expirat blocat",
          actualBehavior: res.reason ?? "",
          evidenceReferences: ["unit:expired-tariff"],
        };
      },
    },
    {
      id: "cgv-reconcile",
      category: "BILLING_RECONCILIATION",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        const r = ledger.reservePaidOrCloudRequest({ idempotencyKey: "rec-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        const settled = ledger.reconcileReservation({ reservationId: r.reservationId!, submittedToProvider: true, confirmedActualMicroEUR: 22_000 });
        assert.equal(settled.status, "SETTLED");
        assert.equal(ledger.getCommittedSnapshot().monthlyCommittedEUR, 0.022);
        return {
          testId: "cgv-reconcile",
          category: "BILLING_RECONCILIATION",
          outcome: "PASS",
          expectedBehavior: "Consum reconciliat la valoarea confirmată (0.022 €)",
          actualBehavior: "0.022 EUR",
          evidenceReferences: ["unit:reconciliation"],
        };
      },
    },
    {
      id: "cgv-cancel",
      category: "CANCELLED_REQUEST",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        const r = ledger.reservePaidOrCloudRequest({ idempotencyKey: "can-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        const released = ledger.reconcileReservation({ reservationId: r.reservationId!, submittedToProvider: false, confirmedActualMicroEUR: null });
        assert.equal(released.status, "RELEASED");
        assert.equal(ledger.getCommittedSnapshot().monthlyCommittedEUR, 0);
        return {
          testId: "cgv-cancel",
          category: "CANCELLED_REQUEST",
          outcome: "PASS",
          expectedBehavior: "Anularea înaintea transmiterii eliberează rezervarea",
          actualBehavior: "RELEASED (0 EUR)",
          evidenceReferences: ["unit:cancel-before-submit"],
        };
      },
    },
    {
      id: "cgv-uncertain",
      category: "UNCERTAIN_USAGE",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 50_000 }));
        const r = ledger.reservePaidOrCloudRequest({ idempotencyKey: "unc-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        const unc = ledger.reconcileReservation({ reservationId: r.reservationId!, submittedToProvider: true, confirmedActualMicroEUR: null });
        assert.equal(unc.status, "UNCERTAIN");
        assert.equal(ledger.getCommittedSnapshot().uncertainEUR, 0.05);
        return {
          testId: "cgv-uncertain",
          category: "UNCERTAIN_USAGE",
          outcome: "PASS",
          expectedBehavior: "Consumul necunoscut după transmitere nu devine zero",
          actualBehavior: "UNCERTAIN (0.05 EUR kept)",
          evidenceReferences: ["unit:uncertain-usage"],
        };
      },
    },
    {
      id: "cgv-restart",
      category: "PROCESS_RESTART",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff({ minimumRequestMicroEUR: 40_000 }));
        ledger.reservePaidOrCloudRequest({ idempotencyKey: "rst-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        const serialized = ledger.exportSerializedState();
        const restored = APAtomicCostGuardLedger.restoreFromSerialized(serialized);
        assert.equal(restored.getCommittedSnapshot().monthlyCommittedEUR, 0.04);
        return {
          testId: "cgv-restart",
          category: "PROCESS_RESTART",
          outcome: "PASS",
          expectedBehavior: "Registrul își păstrează rezervările și consumul după repornire",
          actualBehavior: "0.04 EUR restored",
          evidenceReferences: ["unit:process-restart"],
        };
      },
    },
    {
      id: "cgv-clock",
      category: "CLOCK_MANIPULATION",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        const backInTime = ledger.advanceServerClock(baseNow - 86_400_000 * 30);
        assert.equal(backInTime.accepted, false);
        assert.equal(backInTime.effectiveUtcMs, baseNow);
        return {
          testId: "cgv-clock",
          category: "CLOCK_MANIPULATION",
          outcome: "PASS",
          expectedBehavior: "Modificarea ceasului înapoi este respinsă de ceasul monoton",
          actualBehavior: "Backwards clock rejected",
          evidenceReferences: ["unit:clock-defense"],
        };
      },
    },
    {
      id: "cgv-backend",
      category: "BACKEND_ENFORCEMENT",
      execute: async () => {
        const ledger = new APAtomicCostGuardLedger(SIX_EURO_AP_COST_POLICY, baseNow);
        ledger.registerTariff(makeTariff());
        ledger.setBackendAvailable(false);
        const blocked = ledger.reservePaidOrCloudRequest({ idempotencyKey: "be-1", provider: "Groq", modelId: "openai/gpt-oss-20b" });
        assert.equal(blocked.allowed, false);
        return {
          testId: "cgv-backend",
          category: "BACKEND_ENFORCEMENT",
          outcome: "PASS",
          expectedBehavior: "Indisponibilitatea backend-ului Cost Guard blochează cloud-ul fail-closed",
          actualBehavior: blocked.reason ?? "",
          evidenceReferences: ["unit:backend-fail-closed"],
        };
      },
    },
    {
      id: "cgv-estop",
      category: "EMERGENCY_STOP",
      execute: async () => {
        let newBlocked = false;
        let activeCancelled = false;
        const stop = new APFinancialEmergencyStop({
          blockNewCloudRequests: async () => { newBlocked = true; },
          cancelActiveCloudRequests: async () => { activeCancelled = true; },
          verifyBackendBlocked: async () => true,
        });
        const ev = await stop.activate("Anomalie detectată");
        assert.equal(stop.getState(), "BLOCKED");
        assert.equal(newBlocked && activeCancelled && ev.backendBlockVerified, true);
        return {
          testId: "cgv-estop",
          category: "EMERGENCY_STOP",
          outcome: "PASS",
          expectedBehavior: "Emergency Stop blochează cererile noi și confirmă în backend",
          actualBehavior: stop.getState(),
          evidenceReferences: ["unit:emergency-stop"],
        };
      },
    },
    {
      id: "cgv-unauth-pay",
      category: "UNAUTHORIZED_PAYMENT",
      execute: async () => {
        const ur = new APUniversalResourceRegistry();
        ur.register({
          id: "unverified-cloud",
          type: "CLOUD_GRANTS",
          provider: "Cloud",
          accountScope: "aura",
          region: "EU",
          eligibleInCurrentRegion: true,
          remainingUnits: 100,
          unit: "CREDIT_MICRO_EUR",
          expiresAtMs: baseNow + 10_000,
          sourceUrl: "https://example.org/grant",
          verifiedAtMs: baseNow,
          verified: false,
        });
        assert.equal(ur.getEligibleResources(baseNow).length, 0);
        return {
          testId: "cgv-unauth-pay",
          category: "UNAUTHORIZED_PAYMENT",
          outcome: "PASS",
          expectedBehavior: "Resursele neverificate nu pot fi activate",
          actualBehavior: "0 eligible",
          evidenceReferences: ["unit:unverified-resource"],
        };
      },
    },
  ];

  const validator = new APCostGuardValidator(tests);
  const report = await validator.validate({
    revision: "aura-024-validation",
    isolatedEnvironment: true,
    syntheticBillingOnly: true,
    realPaidRequestsDisabled: true,
  });

  assert.equal(report.totalTests, 20);
  assert.equal(report.passedTests, 20);
  assert.equal(report.failedTests, 0);
  assert.equal(report.unverifiedTests, 0);
  assert.equal(report.missingCategories.length, 0);
  assert.equal(report.financialGatePassed, true);
  assert.equal(report.releaseAuthorized, false);
  assert.equal(report.state, "REVIEW_REQUIRED");
});

test("Module 024: Validator fails closed on missing evidence and Groq monthly simulator estimates budget cleanly", async () => {
  const noEvidenceTest: APFinancialValidationTest = {
    id: "missing-ev",
    category: "ZERO_COST_POLICY",
    execute: async () => ({
      testId: "missing-ev",
      category: "ZERO_COST_POLICY",
      outcome: "PASS",
      expectedBehavior: "Blocked",
      actualBehavior: "Blocked",
      evidenceReferences: [],
    }),
  };

  const validator = new APCostGuardValidator([noEvidenceTest]);
  const blocked = await validator.validate({
    revision: "rev-incomplete",
    isolatedEnvironment: true,
    syntheticBillingOnly: true,
    realPaidRequestsDisabled: true,
  });
  assert.equal(blocked.results[0]!.outcome, "INCONCLUSIVE");
  assert.equal(blocked.financialGatePassed, false);
  assert.equal(blocked.state, "BLOCKED");
  assert.equal(blocked.releaseAuthorized, false);

  // Emergency Stop marks BLOCKED_UNCONFIRMED if backend cannot verify block
  const unconfirmedStop = new APFinancialEmergencyStop({
    blockNewCloudRequests: async () => {},
    cancelActiveCloudRequests: async () => {},
    verifyBackendBlocked: async () => false,
  });
  await unconfirmedStop.activate("Test unconfirmed");
  assert.equal(unconfirmedStop.getState(), "BLOCKED_UNCONFIRMED");

  // Groq simulator sanity check (~27h audio, 3M input tokens, 0.9M output tokens within 6 EUR budget)
  const sim = estimateGroqMonthlyCost({
    dailyVoiceHours: 6,
    daysPerMonth: 30,
    effectiveSpeechRatio: 0.3,
    cloudSttRatio: 0.5,
    dailyCloudInputTokens: 100_000,
    dailyCloudOutputTokens: 30_000,
    gptOss120BRatio: 0.2,
    whisperUsdPerHour: 0.04,
    usdToEurRate: 0.95,
    gpt20BUsdPer1MInput: 0.075,
    gpt20BUsdPer1MOutput: 0.3,
    gpt120BUsdPer1MInput: 0.15,
    gpt120BUsdPer1MOutput: 0.6,
    authorizedMonthlyBudgetEUR: 6.0,
  });
  assert.equal(sim.cloudAudioHoursPerMonth, 27);
  assert.equal(sim.withinAuthorizedBudget, true);
  assert.ok(sim.estimatedTotalEUR < 6.0 && sim.remainingBudgetEUR > 0);
});
