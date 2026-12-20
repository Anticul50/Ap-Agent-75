import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  buildConversationIntelHint,
  buildResumePrompt,
  clearRecoveryCheckpoint,
  CONVERSATION_PIPELINE_STEPS,
  CONVERSATION_SUBSYSTEMS_30,
  createThread,
  deleteThread,
  detectLanguage,
  detectTopicShift,
  evaluateConversationResponse,
  exportThreadJson,
  extractKnowledgeCandidates,
  loadConversationFeedback,
  loadRecoveryCheckpoint,
  loadThreads,
  recordConversationFeedback,
  resolveImplicitReference,
  runConversationPipeline,
  saveRecoveryCheckpoint,
  saveThread,
  searchAcrossThreads,
  switchThread,
  validateConversationalConsistency,
  wipeAllConversationData,
} from "../src/sdk/conversation-intelligence";
import type { MemoryItem } from "../src/lib/agent-types";
import { mergeBundle, SYNC_KEYS } from "../src/lib/state-sync";
import { createDuplexGateState, evaluateDuplexFrame } from "../src/sdk/duplex-audio-gate";

// Minimal in-memory localStorage mock for Node test runner
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v);
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => {
    store.clear();
  },
};

beforeEach(() => {
  store.clear();
});

describe("AP Conversation Intelligence Engine (30 subsisteme)", () => {
  it("păstrează registrul onest pentru toate cele 30 de subsisteme", () => {
    assert.equal(CONVERSATION_SUBSYSTEMS_30.length, 30);
    const ids = new Set(CONVERSATION_SUBSYSTEMS_30.map((s) => s.id));
    assert.equal(ids.size, 30);
    assert.equal(CONVERSATION_PIPELINE_STEPS.length, 10);
    assert.equal(
      CONVERSATION_SUBSYSTEMS_30.filter((s) => s.status === "partial" || s.status === "neimplementat").length,
      0
    );
  });

  it("rulează fluxul complet pe 10 etape pentru o conversație complexă în română sub 100 ms", () => {
    const res = runConversationPipeline({
      message: "ăăă caută firma Dedeman și și descarcă-mi dosarul PDF pentru bugetul de mâine",
      history: [
        { role: "user", text: "Lucrăm la evaluarea furnizorilor de construcții." },
        { role: "model", text: "Bine, am notat evaluarea furnizorilor." },
      ],
      isVoice: true,
      online: true,
    });
    assert.equal(res.stepsExecuted.length, 10);
    assert.equal(res.language, "ro");
    assert.ok(!res.normalizedPrompt.includes("ăăă"));
    assert.ok(res.actionCandidates.some((a) => a.type === "hunter_dossier"));
    assert.ok(res.durationMs < 100, `Latență prea mare: ${res.durationMs} ms`);
  });

  it("recuperează o conversație întreruptă din checkpoint", () => {
    saveRecoveryCheckpoint({
      threadId: "thr-1",
      topic: "Oferta ANAF",
      lastUserPrompt: "Verifică CUI 14399840 și fă o comparație",
      interruptedReason: "voice_barge_in",
    });
    const cp = loadRecoveryCheckpoint();
    assert.ok(cp);
    assert.equal(cp.topic, "Oferta ANAF");
    const prompt = buildResumePrompt(cp);
    assert.ok(prompt?.includes("Oferta ANAF"));
    clearRecoveryCheckpoint();
    assert.equal(loadRecoveryCheckpoint(), null);
  });

  it("gestionează fire multiple izolate, export JSON, corelare cross-conversație și ștergere", () => {
    const t1 = createThread("Furnizor Dedeman", "achiziții");
    saveThread({
      ...t1,
      messages: [
        {
          id: "m1",
          role: "user",
          text: "Firma Dedeman are sediul în Bacău și buget aprobat de 50000 lei.",
          timestamp: new Date().toISOString(),
        },
      ],
    });
    const t2 = createThread("Plan marketing", "promovare");
    saveThread({
      ...t2,
      messages: [
        {
          id: "m2",
          role: "user",
          text: "Campania video pentru luna următoare pornește luni.",
          timestamp: new Date().toISOString(),
        },
      ],
    });
    assert.equal(loadThreads().length, 2);
    assert.equal(switchThread(t1.id)?.id, t1.id);

    const cross = searchAcrossThreads("ce buget aprobat avem pentru Dedeman", loadThreads(), t2.id);
    assert.ok(cross.length >= 1);
    assert.equal(cross[0]!.threadId, t1.id);

    const exported = exportThreadJson(t1.id);
    assert.ok(exported && exported.includes("Dedeman"));

    deleteThread(t1.id);
    assert.equal(loadThreads().length, 1);

    wipeAllConversationData();
    assert.equal(loadThreads().length, 0);
  });

  it("detectează schimbarea spontană de subiect și păstrează firul anterior", () => {
    const shift = detectTopicShift(
      "Analizăm bilanțul contabil ANAF pentru firma Dante",
      "Apropo, programează o întâlnire la dentist mâine dimineață"
    );
    assert.equal(shift.shifted, true);
    assert.equal(shift.preservePrevious, true);

    const cont = detectTopicShift(
      "Caută firma Dedeman în Hunter",
      "și pentru ea verifică și profitul?"
    );
    assert.equal(cont.shifted, false);
  });

  it("rezolvă referințele implicite și cere dezambiguizare doar când lipsește ținta", () => {
    const resolved = resolveImplicitReference("și pentru ea descarcă bilanțul?", [
      { role: "user", text: "Verifică firma Dante International cu CUI 14399840." },
    ]);
    assert.equal(resolved.hasImplicitReference, true);
    assert.equal(resolved.resolvedEntity, "CUI 14399840");
    assert.equal(resolved.needsDisambiguation, false);

    const ambiguous = resolveImplicitReference("trimite-i asta acum", []);
    assert.equal(ambiguous.hasImplicitReference, true);
    assert.equal(ambiguous.needsDisambiguation, true);
    assert.ok(ambiguous.clarificationQuestion);
  });

  it("detectează contradicțiile față de corecturile de sesiune și memoria verificată", () => {
    const nowIso = new Date().toISOString();
    const memories: MemoryItem[] = [
      {
        id: "mem-1",
        key: "Dante",
        value: "CUI 14399840",
        memoryType: "semantica",
        source: "utilizator",
        confidence: 0.95,
        priority: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        validFrom: nowIso,
        sharedWith: ["AP Agent"],
      },
    ];
    const check = validateConversationalConsistency(
      "Firma Dante are CUI 99999999.",
      ["De fapt, corectez: CUI 14399840."],
      memories
    );
    assert.equal(check.consistent, false);
    assert.ok(check.conflicts.length >= 1);
  });

  it("extrage candidați de cunoștințe și respectă confidențialitatea + modul offline", () => {
    const k = extractKnowledgeCandidates("Am decis să preferăm rapoarte scurte cu termen până vineri pentru CUI 14399840.");
    assert.ok(k.some((x) => x.kind === "decizie"));
    assert.ok(k.some((x) => x.kind === "preferinta"));
    assert.ok(k.some((x) => x.kind === "fapt"));

    const offline = runConversationPipeline({
      message: "Trimite IBAN RO49AAAA1B31007593840000 și verifică bugetul",
      online: false,
    });
    assert.ok(!offline.sanitizedPrompt.includes("RO49AAAA1B31007593840000"));
    assert.ok(offline.redactedTypes.includes("IBAN"));
    assert.equal(offline.hybridMode.mode, "LOCAL");
  });

  it("detectează limba (română prioritară), autoevaluează răspunsul vocal și salvează feedback", () => {
    assert.equal(detectLanguage("Bună ziua, verifică factura de azi"), "ro");
    assert.equal(detectLanguage("Please search the company schedule for tomorrow"), "en");

    const ev = evaluateConversationResponse({
      userPrompt: "Care este termenul pentru factura?",
      replyText: "Termenul pentru factura este mâine la ora 12.",
      consistency: { consistent: true, conflicts: [] },
      isVoice: true,
      hasEvidence: true,
    });
    assert.equal(ev.score, 1);

    const hint = buildConversationIntelHint("De fapt, caută firma Dedeman", [], [], true);
    assert.ok(hint.includes("Conversation Intel"));
    assert.ok(hint.includes("Limbă: ro"));

    recordConversationFeedback({ rating: "pozitiv", note: "Răspuns precis" });
    assert.equal(loadConversationFeedback().length, 1);
  });

  it("validează axele contextuale, adâncimea dialogului, raționamentul, observabilitatea și optimizarea", () => {
    const nowIso = new Date().toISOString();
    const userMem: MemoryItem[] = [
      {
        id: "mem-style",
        key: "Preferință răspuns",
        value: "Preferă răspunsuri scurte cu cifre clare",
        memoryType: "preferentiala",
        source: "utilizator",
        confidence: 0.95,
        priority: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        validFrom: nowIso,
        sharedWith: ["AP Agent"],
      },
    ];
    const res = runConversationPipeline({
      message: "Compară strategic două opțiuni pentru lansarea produsului și explică riscurile",
      history: [{ role: "user", text: "Avem două variante de tarifare B2B." }],
      memories: userMem,
      online: true,
    });
    assert.ok(res.context.activeAxes.length >= 1);
    assert.ok(["brief", "balanced", "deep"].includes(res.intent.recommendedDepth));
    assert.ok(res.reasoningModes.length >= 1);
    assert.equal(res.stepsExecuted.length, 10);
    assert.ok(res.durationMs >= 0);

    const compactHint = buildConversationIntelHint("Compară strategic două opțiuni", [], userMem, true);
    assert.ok(compactHint.length > 0 && compactHint.length < 400, `Hint prea lung: ${compactHint.length}`);

    // Interruption recovery checkpoint roundtrip for barge-in
    const cp = saveRecoveryCheckpoint({
      threadId: "thr-barge",
      topic: "Tarifare B2B",
      lastUserPrompt: "Continuă comparația",
      interruptedReason: "voice_barge_in",
    });
    assert.equal(loadRecoveryCheckpoint()?.interruptedReason, "voice_barge_in");
    assert.equal(cp.threadId, "thr-barge");
  });

  it("sincronizează firele și metadatele conversaționale prin state-sync cu conflict-resolution și tombstones", () => {
    assert.ok(SYNC_KEYS.includes("conversationThreads"));
    assert.ok(SYNC_KEYS.includes("conversationFeedback"));
    assert.ok(SYNC_KEYS.includes("conversationMeta"));

    const merged = mergeBundle(
      "conversationThreads",
      {
        data: [
          { id: "t1", title: "Vechi", updatedAt: "2026-01-01T10:00:00.000Z" },
          { id: "t2", title: "Șters local", updatedAt: "2026-01-01T08:00:00.000Z" },
        ],
        tombstones: { t2: "2026-01-01T09:00:00.000Z" },
      },
      {
        data: [
          { id: "t1", title: "Nou de pe telefon", updatedAt: "2026-01-01T12:00:00.000Z" },
          { id: "t2", title: "Readus vechi", updatedAt: "2026-01-01T08:30:00.000Z" },
          { id: "t3", title: "Doar pe telefon", updatedAt: "2026-01-01T11:00:00.000Z" },
        ],
        tombstones: {},
      }
    );
    assert.equal(merged.data.length, 2);
    assert.equal(merged.data.find((x: any) => x.id === "t1")?.title, "Nou de pe telefon");
    assert.ok(merged.data.some((x: any) => x.id === "t3"));
    assert.ok(!merged.data.some((x: any) => x.id === "t2"));
  });

  it("atenuează ecoul difuzorului în full-duplex și declanșează barge-in la vorbirea susținută a utilizatorului", () => {
    const state = createDuplexGateState();
    const makeVoiceWave = (amp: number) => {
      const buf = new Float32Array(512);
      for (let i = 0; i < buf.length; i++) {
        // ~125 Hz at 16 kHz -> ZCR ~ 0.0156..0.0625 inside speech band
        buf[i] = amp * Math.sin((2 * Math.PI * 300 * i) / 16000);
      }
      return buf;
    };

    // Low speaker bleed during output playback -> attenuated, no barge-in
    const bleed = makeVoiceWave(0.015);
    const rBleed = evaluateDuplexFrame(bleed, state, { isOutputPlaying: true, nowMs: 1000 });
    assert.equal(rBleed.isBargeIn, false);
    assert.equal(rBleed.shouldAttenuate, true);
    assert.ok(rBleed.gain < 1);

    // Sustained louder user speech while output plays -> barge-in triggers after onset frames with gain = 1
    const userVoice = makeVoiceWave(0.16);
    evaluateDuplexFrame(userVoice, state, { isOutputPlaying: true, nowMs: 1050 });
    const rBarge = evaluateDuplexFrame(userVoice, state, { isOutputPlaying: true, nowMs: 1100 });
    assert.equal(rBarge.isBargeIn, true);
    assert.equal(rBarge.shouldAttenuate, false);
    assert.equal(rBarge.gain, 1);
  });
});
