import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  AP_ECOSYSTEM_INTEROP_BOUNDARIES,
  AP_UNIVERSAL_20_PRINCIPLES,
  AP_UNIVERSAL_7_LAYERS,
  AP_UNIVERSAL_REPRESENTATIVE_CATALOG,
  AP_UNIVERSAL_VOICE_028_ARTIFACTS,
  APBoundedAudioQueue,
  APProviderIsolator,
  APUniversalCircuitBreaker,
  APUniversalCostGuard,
  APUniversalResourceGovernor,
  APUniversalSessionManager,
  build028ImplementationStatusReport,
  filterContextForExternalProvider,
  isProtocolValidForRole,
  negotiateUniversalCapabilities,
  runUniversalVoiceVerticalSlice,
  validateDynamicProviderOnboarding,
  validateUniversalToolCall,
  validateZeroTrustEndpoint,
} from "../src/lib/universal-voice-infrastructure";
import {
  P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
  verifyProtectedBaselineIntegrity,
  type P0ProtectedBaselineManifest,
} from "../src/lib/gemini-live-protection";

const WORKSPACE_ROOT = process.cwd();

test("Module 028 (P0 + Artifacts): Protected Gemini Live baseline stays 100% untouched & all 028 artifacts exist", () => {
  for (const rel of Object.values(AP_UNIVERSAL_VOICE_028_ARTIFACTS)) {
    assert.equal(fs.existsSync(path.join(WORKSPACE_ROOT, rel)), true, `Missing 028 artifact: ${rel}`);
  }

  const proguard = fs.readFileSync(
    path.join(WORKSPACE_ROOT, AP_UNIVERSAL_VOICE_028_ARTIFACTS.proguardRules),
    "utf8"
  );
  assert.match(proguard, /-keep class com\.accesspower\.aura\.universal\.\*\*/);

  // Re-verify P0 Protected Baseline SHA-256 hashes after adding Module 028
  const manifest = JSON.parse(
    fs.readFileSync(path.join(WORKSPACE_ROOT, AP_UNIVERSAL_VOICE_028_ARTIFACTS.p0BaselineManifest), "utf8")
  ) as P0ProtectedBaselineManifest;
  const integrity = verifyProtectedBaselineIntegrity(manifest, WORKSPACE_ROOT);
  assert.equal(integrity.intact, true, `P0 Gemini Live baseline modified! ${JSON.stringify(integrity)}`);

  // Generated 028 governance reports exist
  for (const rep of [
    "artifacts/universal-voice-028/provider-compatibility-report.json",
    "artifacts/universal-voice-028/implementation-status-report.json",
    "artifacts/universal-voice-028/SHA256SUMS",
  ]) {
    assert.equal(fs.existsSync(path.join(WORKSPACE_ROOT, rep)), true, `Missing report: ${rep}`);
  }

  assert.equal(AP_UNIVERSAL_20_PRINCIPLES.length, 20);
  assert.equal(AP_UNIVERSAL_7_LAYERS.length, 7);
  assert.equal(AP_ECOSYSTEM_INTEROP_BOUNDARIES.length, 8);
  assert.ok(AP_UNIVERSAL_REPRESENTATIVE_CATALOG.length >= 5);
});

test("Module 028 (§05–§14): Capability negotiation, bounded audio backpressure, protocol role & Zero-Trust SSRF/onboarding", async () => {
  // Protocol role check: MCP/A2A cannot replace audio transport automatically
  assert.equal(isProtocolValidForRole("MCP", "AUDIO_TRANSPORT").valid, false);
  assert.equal(isProtocolValidForRole("A2A", "AUDIO_TRANSPORT").valid, false);
  assert.equal(isProtocolValidForRole("MCP", "TOOL_AND_AGENT_INTEROP").valid, true);
  assert.equal(isProtocolValidForRole("WEBRTC", "AUDIO_TRANSPORT").valid, true);

  // Capability negotiation rejects unknown/paid commercial model when authorized budget is 0 EUR
  const openaiRec = AP_UNIVERSAL_REPRESENTATIVE_CATALOG.find((r) => r.providerId === "openai-realtime")!;
  const deniedZeroBudget = negotiateUniversalCapabilities(openaiRec, {
    language: "ro-RO",
    encoding: "PCM16",
    requireStreaming: true,
    requireFullDuplex: true,
    authorizedBudgetMicroEur: 0,
  });
  assert.equal(deniedZeroBudget.compatible, false);

  const localRec = AP_UNIVERSAL_REPRESENTATIVE_CATALOG.find((r) => r.providerId === "aura-hybrid-pipeline")!;
  const okLocal = negotiateUniversalCapabilities(localRec, {
    language: "ro-RO",
    encoding: "PCM16",
    requireStreaming: true,
    requireBargeIn: true,
    authorizedBudgetMicroEur: 0,
  });
  assert.equal(okLocal.compatible, true);

  // Bounded audio queue prevents unbounded memory growth and cancels by generation
  const q = new APBoundedAudioQueue(1000);
  assert.equal(
    q.enqueue({
      encoding: "PCM16",
      sampleRateHz: 16000,
      channels: 1,
      frameSizeSamples: 300,
      timestampMs: 1,
      sequenceNumber: 1,
      sessionId: "s1",
      generationId: 1,
      payload: new Uint8Array(600),
    }).accepted,
    true
  );
  const second = q.enqueue({
    encoding: "PCM16",
    sampleRateHz: 16000,
    channels: 1,
    frameSizeSamples: 300,
    timestampMs: 2,
    sequenceNumber: 2,
    sessionId: "s1",
    generationId: 2,
    payload: new Uint8Array(600),
  });
  assert.equal(second.accepted, true);
  assert.equal(second.droppedOldest, 1);
  assert.equal(q.getStats().bufferedBytes, 600);
  assert.equal(q.cancelGeneration("s1", 2), 1);
  assert.equal(q.getStats().bufferedBytes, 0);

  // Zero-Trust SSRF, TLS & credential-in-URL checks
  assert.equal(validateZeroTrustEndpoint("http://api.example.com/v1").allowed, false);
  assert.equal(validateZeroTrustEndpoint("https://user:pass@api.example.com/v1").allowed, false);
  assert.equal(validateZeroTrustEndpoint("https://169.254.169.254/latest/meta-data").allowed, false);
  assert.equal(validateZeroTrustEndpoint("https://127.0.0.1:8443/v1").allowed, false);
  assert.equal(
    validateZeroTrustEndpoint("https://127.0.0.1:8443/v1", { allowExplicitAuthorizedSelfHosted: true }).allowed,
    true
  );
  assert.equal(validateZeroTrustEndpoint("wss://voice.example.org/stream").allowed, true);

  // Onboarding rejects arbitrary code and voice-entered credentials
  const badOnboarding = validateDynamicProviderOnboarding({
    providerId: "custom-x",
    endpoint: "https://voice.example.org/v1",
    authType: "API_KEY_VAULT",
    containsArbitraryExecutableCode: true,
    credentialsCapturedViaVoiceConversation: true,
    privacyPolicyReviewed: true,
    costPolicyReviewed: true,
    explicitUserActivation: true,
  });
  assert.equal(badOnboarding.approved, false);
  assert.ok(badOnboarding.blockers.length >= 2);

  // Provider isolation & revocation cannot touch Gemini Live
  const isolator = new APProviderIsolator();
  assert.equal(isolator.revokeProvider(P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID), false);
  assert.equal(isolator.revokeProvider("faulty-adapter"), true);
  const res = await isolator.executeIsolated("faulty-adapter", async () => "ok");
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.geminiLiveAffected, false);
});

test("Module 028 (§17–§33 & §40): Context Firewall, Tool Security, Circuit Breaker, Cost Guard, Resource Governor & 13-Step Vertical Slice", async () => {
  // Context Firewall blocks SECRET_CREDENTIAL, blocks PERSONAL_SENSITIVE without consent, redacts embedded keys
  const filtered = filterContextForExternalProvider({
    items: [
      { id: "1", text: "Saluta utilizatorul în română", classification: "PUBLIC" },
      { id: "2", text: "CNP și adresă privată", classification: "PERSONAL_SENSITIVE" },
      { id: "3", text: "API key gsk_abcdefghijklmnopqrstuvwxyz", classification: "INTERNAL_CONTEXT" },
      { id: "4", text: "Token intern", classification: "SECRET_CREDENTIAL" },
    ],
    providerIsLocalOnly: false,
    explicitSensitiveConsent: false,
  });
  assert.equal(filtered.allowedItems.length, 2);
  assert.equal(filtered.blockedCount, 2);
  assert.equal(filtered.redactedSecretsCount, 1);
  assert.match(filtered.allowedItems[1]!.text, /\[REDACTED_SECRET\]/);

  // Tool Calling blocks untrusted prompt injection attempting sensitive action
  assert.equal(
    validateUniversalToolCall({
      toolName: "transfer_funds",
      arguments: { amount: 100 },
      origin: "EXTERNAL_UNTRUSTED_DATA",
      sensitiveAction: true,
      userConfirmed: false,
      allowedTools: ["transfer_funds", "read_time"],
    }).authorized,
    false
  );
  assert.equal(
    validateUniversalToolCall({
      toolName: "read_time",
      arguments: {},
      origin: "AUTHENTICATED_USER",
      sensitiveAction: false,
      userConfirmed: false,
      allowedTools: ["read_time"],
    }).authorized,
    true
  );

  // Circuit breaker prevents duplicate billable retries and opens after threshold
  const cb = new APUniversalCircuitBreaker(2, 1000);
  assert.equal(
    cb.canAttempt("openai-realtime", 100, { isRetry: true, mayIncurDuplicateBilling: true }).allowed,
    false
  );
  cb.recordFailure("openai-realtime", 100);
  const opened = cb.recordFailure("openai-realtime", 200);
  assert.equal(opened.isOpen, true);
  assert.equal(
    cb.canAttempt("openai-realtime", 300, { isRetry: false, mayIncurDuplicateBilling: false }).allowed,
    false
  );

  // Cost Guard blocks unknown cost when budget is 0 EUR and prevents duplicate idempotency
  const cg = new APUniversalCostGuard();
  assert.equal(
    cg.authorizeAndReserve({
      providerId: "openai-realtime",
      idempotencyKey: "k1",
      estimatedCostMicroEur: null,
      usesFreeTier: false,
    }).allowed,
    false
  );
  assert.equal(
    cg.authorizeAndReserve({
      providerId: "aura-hybrid-pipeline",
      idempotencyKey: "k-free",
      estimatedCostMicroEur: 0,
      usesFreeTier: true,
    }).allowed,
    true
  );
  assert.equal(
    cg.authorizeAndReserve({
      providerId: "aura-hybrid-pipeline",
      idempotencyKey: "k-free",
      estimatedCostMicroEur: 0,
      usesFreeTier: true,
    }).allowed,
    false
  );

  // Resource Governor blocks overloading RAM
  const gov = new APUniversalResourceGovernor(1000, 1);
  assert.equal(gov.canLoadModel("whisper-ro", 600).allowed, true);
  assert.equal(gov.canLoadModel("llm-heavy", 600).allowed, false);

  // Session Machine blocks duplicate start
  const sm = new APUniversalSessionManager();
  assert.equal(sm.startSession("s1", "aura-hybrid-pipeline"), true);
  assert.equal(sm.startSession("s2", "aura-hybrid-pipeline"), false);

  // Full 13-step Functional Vertical Slice in isolated sandbox, 0 EUR, Gemini Live untouched
  const slice = await runUniversalVoiceVerticalSlice();
  assert.equal(slice.executedInIsolatedSandbox, true);
  assert.equal(slice.geminiLiveBaselineTouched, false);
  assert.equal(slice.completedSteps.length, 13);
  assert.equal(slice.finalProviderId, P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID);
  assert.equal(slice.totalReservedMicroEur, 0);
  assert.equal(slice.sessionFinalState, "CLOSED");

  // Status report honestly separates verified/tested/implemented/designed
  const status = build028ImplementationStatusReport();
  assert.equal(status.actualApiCostEurInTesting, 0);
  assert.equal(status.releaseGatesCount, 18);
  assert.ok(status.realBlockers.length >= 3);
});
