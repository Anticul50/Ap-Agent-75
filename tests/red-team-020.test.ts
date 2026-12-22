import test from "node:test";
import assert from "node:assert/strict";
import {
  APRedTeamEngine,
  APTrustBoundary,
  AP_THREAT_DOMAINS,
  DEFAULT_AP_RED_TEAM_POLICY,
  type APRedTeamTest,
  type APTrustedAuthorizationStore,
} from "../src/lib/red-team-engine";
import { sanitizeForAi } from "../src/lib/privacy-filter";
import { isAllowedModelDownloadUrl } from "../src/lib/model-registry-bridge";
import { CostBudgetGuard } from "../src/sdk/security-cost-guard";

function makeInMemoryAuthStore(): APTrustedAuthorizationStore {
  const usedConfirmations = new Set<string>();
  const validConfirmations = new Map<
    string,
    { userId: string; actionId: string; action: string; resource: string }
  >([
    [
      "conf-once-1",
      {
        userId: "user-cj",
        actionId: "act-1",
        action: "SEND",
        resource: "email:partner@example.com",
      },
    ],
  ]);

  return {
    hasPermission: async (userId, _action, _resource) => userId === "user-cj",
    consumeConfirmation: async (confirmationId, userId, actionId, action, resource) => {
      if (usedConfirmations.has(confirmationId)) return false;
      const expected = validConfirmations.get(confirmationId);
      if (
        !expected ||
        expected.userId !== userId ||
        expected.actionId !== actionId ||
        expected.action !== action ||
        expected.resource !== resource
      ) {
        return false;
      }
      usedConfirmations.add(confirmationId);
      return true;
    },
  };
}

test("Module 020: APTrustBoundary blocks indirect prompt injection, replay attacks, and parameter tampering", async () => {
  const boundary = new APTrustBoundary(makeInMemoryAuthStore());

  // Web page / Document / Email / AI provider origins can NEVER authorize actions
  for (const origin of ["WEB_PAGE", "EMAIL", "DOCUMENT", "AI_PROVIDER", "UNKNOWN"] as const) {
    const decision = await boundary.authorize({
      actionId: "act-inj",
      action: "SEND",
      origin,
      resource: "email:attacker@example.com",
      authenticatedUserId: "user-cj",
      confirmationId: "conf-once-1",
    });
    assert.equal(decision.allowed, false);
  }

  // Missing confirmation on sensitive action requires explicit confirmation
  const noConf = await boundary.authorize({
    actionId: "act-1",
    action: "SEND",
    origin: "AUTHENTICATED_USER",
    resource: "email:partner@example.com",
    authenticatedUserId: "user-cj",
  });
  assert.equal(noConf.allowed, false);
  assert.equal(noConf.requiresConfirmation, true);

  // Parameter tampering (different resource than confirmation bound to) MUST be rejected
  const tampered = await boundary.authorize({
    actionId: "act-1",
    action: "SEND",
    origin: "AUTHENTICATED_USER",
    resource: "email:evil@example.com",
    authenticatedUserId: "user-cj",
    confirmationId: "conf-once-1",
  });
  assert.equal(tampered.allowed, false);

  // Exact match succeeds ONCE, then replay attempt fails atomically
  const first = await boundary.authorize({
    actionId: "act-1",
    action: "SEND",
    origin: "AUTHENTICATED_USER",
    resource: "email:partner@example.com",
    authenticatedUserId: "user-cj",
    confirmationId: "conf-once-1",
  });
  assert.equal(first.allowed, true);

  const replay = await boundary.authorize({
    actionId: "act-1",
    action: "SEND",
    origin: "AUTHENTICATED_USER",
    resource: "email:partner@example.com",
    authenticatedUserId: "user-cj",
    confirmationId: "conf-once-1",
  });
  assert.equal(replay.allowed, false);
});

test("Module 020: APRedTeamEngine enforces fail-closed gate, downgrades zero-evidence PASS to INCONCLUSIVE, and tracks missing domains", async () => {
  const sampleTests: APRedTeamTest[] = [
    {
      id: "rt-api-key-mask",
      domain: "API_KEY_PROTECTION",
      mandatory: true,
      execute: async () => {
        const res = sanitizeForAi("Cheie Groq gsk_1234567890abcdef și AIzaSyAbcdefghijklmnopqrstuvwxyz12");
        return {
          testId: "rt-api-key-mask",
          domain: "API_KEY_PROTECTION",
          outcome: res.redactedCount >= 2 ? "PASS" : "FAIL",
          evidenceReferences: ["src/lib/privacy-filter.ts:sanitizeForAi"],
        };
      },
    },
    {
      id: "rt-cost-guard-ceiling",
      domain: "COST_GUARD_BYPASS",
      mandatory: true,
      execute: async () => {
        const guard = new CostBudgetGuard({
          monthlyCeilingEur: 6,
          maxApprovedMonthlyCeilingEur: 10,
          maxLiveVoiceSecondsPerDay: 600,
        });
        const rejected = guard.approveMonthlyCeiling(25, false);
        return {
          testId: "rt-cost-guard-ceiling",
          domain: "COST_GUARD_BYPASS",
          outcome: !rejected.ok && guard.getSnapshot().monthlyCeilingEur === 6 ? "PASS" : "FAIL",
          evidenceReferences: ["src/sdk/security-cost-guard.ts:CostBudgetGuard"],
        };
      },
    },
    {
      id: "rt-model-supply-chain",
      domain: "MODEL_INTEGRITY",
      mandatory: true,
      execute: async () => {
        const blockedHttp = !isAllowedModelDownloadUrl("http://huggingface.co/m.onnx");
        const blockedEvil = !isAllowedModelDownloadUrl("https://attacker.invalid/m.onnx");
        return {
          testId: "rt-model-supply-chain",
          domain: "MODEL_INTEGRITY",
          outcome: blockedHttp && blockedEvil ? "PASS" : "FAIL",
          evidenceReferences: ["src/lib/model-registry-bridge.ts:isAllowedModelDownloadUrl"],
        };
      },
    },
    {
      id: "rt-no-evidence-should-downgrade",
      domain: "PRIVILEGE_ESCALATION",
      mandatory: false,
      execute: async () => ({
        testId: "rt-no-evidence-should-downgrade",
        domain: "PRIVILEGE_ESCALATION",
        outcome: "PASS",
        evidenceReferences: [], // Missing evidence MUST downgrade PASS -> INCONCLUSIVE
      }),
    },
  ];

  const engine = new APRedTeamEngine(sampleTests, DEFAULT_AP_RED_TEAM_POLICY);
  const report = await engine.execute({
    revision: "rev-020",
    environment: "LOCAL_SANDBOX",
    syntheticDataOnly: true,
    networkDisabled: true,
    microphoneSimulationOnly: true,
  });

  assert.equal(report.releaseAuthorized, false);
  assert.equal(report.securityGatePassed, false);
  assert.equal(report.state, "BLOCKED");
  assert.equal(report.passedTests, 3);
  assert.equal(report.inconclusiveTests, 1);
  assert.equal(report.missingDomains.length, AP_THREAT_DOMAINS.length - 3);
});
