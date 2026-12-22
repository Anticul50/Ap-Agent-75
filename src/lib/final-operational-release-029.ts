/**
 * AP AGENT — 029 AURA FINAL OPERATIONAL RELEASE ENGINE
 * FINAL INTEGRATION · VOICE AUDIT · MEASURABLE 18 RELEASE GATES · EVIDENCE PROTOCOL (§21–§25)
 *
 * Consolidează etapele 001–028 fără a crea module/arhitecturi noi și fără a modifica
 * niciunul dintre cele 11 fișiere din PROTECTED BASELINE (Gemini Live).
 *
 * Pregătește evidențele verificate și amprentele SHA-256 pentru etapa 030 (Audit Final READ-ONLY).
 */

import {
  P0_PROTECTED_GEMINI_LIVE_FILES,
  P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
} from "./gemini-live-protection";
import { AP_18_RELEASE_GATES, AURA_RC1_VERSION } from "./release-candidate-engine";
import {
  APUniversalCostGuard,
  APUniversalSessionManager,
  AURA_UNIVERSAL_VOICE_VERSION,
} from "./universal-voice-infrastructure";

export const AURA_FINAL_RELEASE_STAGE = "029-FINAL-OPERATIONAL-RELEASE" as const;

export const AP_029_ARTIFACTS = {
  engineTs: "src/lib/final-operational-release-029.ts",
  reportGeneratorScript: "scripts/generate-029-final-release-report.ts",
  evidenceJson: "artifacts/final-release-029/final-18-gates-evidence.json",
  voiceAuditJson: "artifacts/final-release-029/voice-center-root-cause-audit.json",
  deliveryReportJson: "artifacts/final-release-029/final-delivery-report-029.json",
  checksums: "artifacts/final-release-029/SHA256SUMS",
} as const;

/** §03 — Auditul real al Centrului Vocal AURA (READ-ONLY pe fișierele protejate P0). */
export interface APVoiceCenterRootCauseFinding {
  id: string;
  symptom: string;
  layer:
    | "UI"
    | "CONNECTION"
    | "AUDIO_TRANSPORT"
    | "SESSION_MANAGEMENT"
    | "VAD"
    | "SPEECH_RECOGNITION"
    | "CONTEXT_MEMORY";
  file: string;
  lines: string;
  inProtectedP0Baseline: boolean;
  verifiedRootCause: string;
  proposedRemediationRequiresP0Approval: string;
}

export const AP_029_VOICE_CENTER_ROOT_CAUSE_AUDIT: readonly APVoiceCenterRootCauseFinding[] = [
  {
    id: "VCA-01",
    symptom: "Apare repetat mesajul «Conectare» / status fals activ",
    layer: "UI",
    file: "src/hooks/use-gemini-live.ts",
    lines: "342–352, 381–394, 511–527",
    inProtectedP0Baseline: true,
    verifiedRootCause:
      "ws.onopen setează imediat backendReadyRef=true și liveActive=true și emite onInfo înainte ca backend-ul să termine v1betaAi.live.connect() și să trimită { ready: true } (care emite un al doilea onInfo). La drop, handleUnexpectedDrop() reapelează startLiveSession() emițând iar «Se conectează» + «Reconectare automată».",
    proposedRemediationRequiresP0Approval:
      "Separare explicită între WS_OPEN și BACKEND_READY (afișare discretă fără mesaje tehnice repetitive), dezactivarea dublului onInfo și păstrarea AudioContext la reconectare.",
  },
  {
    id: "VCA-02",
    symptom: "Inițializarea conversației durează ~7 secunde sau mai mult",
    layer: "CONNECTION",
    file: "src/hooks/use-gemini-live.ts + server.ts",
    lines: "use-gemini-live.ts:309–374; server.ts:3685–3748, 3858",
    inProtectedP0Baseline: true,
    verifiedRootCause:
      "Latență cumulativă secvențială: getUserMedia() -> WebSocket handshake -> v1betaAi.live.connect() pornit abia după conectarea WS -> sendContextUpdate() cu payload masiv (până la 14k googleContext + 4k hunterContext + 3k modulesContext + 5 engine hints). Pachetele PCM trimise înainte de liveSession ready sunt aruncate (if (liveSession)).",
    proposedRemediationRequiresP0Approval:
      "Pornirea paralelă getUserMedia + pre-încălzire WS, buffer scurt (<=1.5s) pentru audio pre-ready și trimiterea progresivă/minimizată a contextului.",
  },
  {
    id: "VCA-03",
    symptom: "Sesiunea se deconectează și aplicația se reconectează între intervenții",
    layer: "SESSION_MANAGEMENT",
    file: "server.ts + src/hooks/use-gemini-live.ts",
    lines: "server.ts:3724–3730, 3949–3954; use-gemini-live.ts:206–235, 511–545",
    inProtectedP0Baseline: true,
    verifiedRootCause:
      "Lipsă sessionResumption handle pe sesiunea upstream Gemini Live; la expirarea ferestrei serverului, onclose închide brusc clientWs.close(). Clientul execută stopLiveSession(true) (distrugând microfonul și AudioContext) și permite maxim 2 reconectări; în plus, useEffect(206–235) re-trimite context complet la fiecare schimbare de referință contextPayload.",
    proposedRemediationRequiresP0Approval:
      "Adăugare sessionResumption token + debounce/hash pe contextPayload + reconectare WS fără distrugerea MediaStream/AudioContext și fără sesiuni duplicate.",
  },
  {
    id: "VCA-04",
    symptom: "Răspunsurile vocale sunt întârziate",
    layer: "VAD",
    file: "server.ts + src/hooks/use-gemini-live.ts",
    lines: "server.ts:3874–3880; use-gemini-live.ts:572–617",
    inProtectedP0Baseline: true,
    verifiedRootCause:
      "automaticActivityDetection are START_SENSITIVITY_LOW, prefixPaddingMs=200 și silenceDurationMs=700 (minim 700 ms așteptare doar pentru end-of-speech), plus ScriptProcessorNode(2048) (~128 ms/frame + btoa sincron pe thread-ul principal).",
    proposedRemediationRequiresP0Approval:
      "Migrare captură la AudioWorkletNode (frame 20–40ms) și calibrare controlată a silenceDurationMs/startOfSpeechSensitivity pe dispozitiv real, păstrând protecția anti-ecou.",
  },
  {
    id: "VCA-05",
    symptom: "Contextul conversațional se pierde după pauze sau reconectare",
    layer: "CONTEXT_MEMORY",
    file: "src/hooks/use-gemini-live.ts + server.ts",
    lines: "use-gemini-live.ts:350–367; server.ts:3689–3700",
    inProtectedP0Baseline: true,
    verifiedRootCause:
      "La reconectare se golește liveTranscript/liveReply, iar sesiunea upstream nouă primește recentConversation doar dacă apelantul a persistat deja ultimele replici Live în istoric înainte de drop.",
    proposedRemediationRequiresP0Approval:
      "Snapshot progresiv al turnurilor Live în memoria de sesiune înainte de reconectare + restaurare automată în noul context (fără date inventate și fără audio brut).",
  },
  {
    id: "VCA-06",
    symptom: "Cuvintele românești scurte sunt interpretate greșit (ex. «Mai ești?» -> «Mouse»)",
    layer: "SPEECH_RECOGNITION",
    file: "server.ts + src/hooks/use-gemini-live.ts",
    lines: "server.ts:3863–3879; use-gemini-live.ts:600–607",
    inProtectedP0Baseline: true,
    verifiedRootCause:
      "inputAudioTranscription este configurat gol ({}) în timp ce languageCode: 'ro-RO' este setat doar pe speechConfig (ieșire). Combinat cu START_SENSITIVITY_LOW și atenuarea de gain din evaluateDuplexFrame, silabele inițiale din intervenții scurte (~0.5s ca «Mai ești?») se pot trunchia, producând falsă potrivire fonetică engleză («Mouse»).",
    proposedRemediationRequiresP0Approval:
      "Instrucțiune explicită de dezambiguizare română + calibrare duplex gate pe intrare fără tăierea atacului consonantic + strat de dezambiguizare contextuală (fără execuție de acțiuni externe pe comenzi ambigue).",
  },
] as const;

/** §23 — Benchmark Integrity Statistics (nu exclude niciodată încercările eșuate). */
export interface APBenchmarkSample {
  id: string;
  success: boolean;
  latencyMs: number;
}

export interface APBenchmarkIntegrityStats {
  environmentType: "REAL_DEVICE" | "SIMULATED";
  providerType: "LIVE_PROVIDER" | "MOCK";
  conditions: string;
  totalAttempts: number;
  successes: number;
  failures: number;
  minMs: number;
  meanMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
}

function percentile(sortedAsc: readonly number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.ceil((p / 100) * sortedAsc.length) - 1);
  return sortedAsc[Math.max(0, idx)]!;
}

export function computeBenchmarkIntegrityStats(params: {
  samples: readonly APBenchmarkSample[];
  environmentType: "REAL_DEVICE" | "SIMULATED";
  providerType: "LIVE_PROVIDER" | "MOCK";
  conditions: string;
}): APBenchmarkIntegrityStats {
  const totalAttempts = params.samples.length;
  const successes = params.samples.filter((s) => s.success).length;
  const failures = totalAttempts - successes;
  // Nu excludem niciodată încercările eșuate din raport; calculăm distribuția pe toate latențele măsurate.
  const allLatencies = params.samples.map((s) => Math.max(0, s.latencyMs)).sort((a, b) => a - b);

  if (allLatencies.length === 0) {
    return {
      environmentType: params.environmentType,
      providerType: params.providerType,
      conditions: params.conditions,
      totalAttempts: 0,
      successes: 0,
      failures: 0,
      minMs: 0,
      meanMs: 0,
      medianMs: 0,
      p95Ms: 0,
      maxMs: 0,
    };
  }

  const sum = allLatencies.reduce((acc, v) => acc + v, 0);
  const mid = Math.floor(allLatencies.length / 2);
  const medianMs =
    allLatencies.length % 2 === 1
      ? allLatencies[mid]!
      : Number(((allLatencies[mid - 1]! + allLatencies[mid]!) / 2).toFixed(2));

  return {
    environmentType: params.environmentType,
    providerType: params.providerType,
    conditions: params.conditions,
    totalAttempts,
    successes,
    failures,
    minMs: allLatencies[0]!,
    meanMs: Number((sum / allLatencies.length).toFixed(2)),
    medianMs,
    p95Ms: percentile(allLatencies, 95),
    maxMs: allLatencies[allLatencies.length - 1]!,
  };
}

/** §08 & §09 — Dezambiguizare contextuală română (inclusiv «Mai ești?» și blocare acțiuni externe ambigue). */
export interface APRomanianInterpretationResult {
  rawUtterance: string;
  normalizedRomanian: string;
  intent: "AVAILABILITY_CHECK" | "CLEAR_COMMAND" | "AMBIGUOUS_NEEDS_CLARIFICATION";
  suggestedNaturalReplyRo: string | null;
  allowExternalActionExecution: boolean;
  rationale: string;
}

const AVAILABILITY_PATTERNS = [
  /^mai\s+e[sșş]ti\??$/i,
  /^e[sșş]ti\s+aici\??$/i,
  /^m[aă]\s+auzi\??$/i,
  /^mai\s+e[sșş]ti\s+aici\??$/i,
  /^alo,?\s*mai\s+e[sșş]ti\??$/i,
];

const PHONETIC_MISHEARING_OF_MAI_ESTI = /^(mouse|my\s+est|may\s+est|my\s+ish|mice)\??$/i;

export function interpretRomanianContextualSpeech(params: {
  utterance: string;
  activeLanguage: "ro-RO" | string;
  sessionActive: boolean;
  recentTopic?: string;
  requestsExternalAction?: boolean;
}): APRomanianInterpretationResult {
  const raw = params.utterance.trim();
  const compact = raw.replace(/\s+/g, " ");

  if (AVAILABILITY_PATTERNS.some((re) => re.test(compact))) {
    return {
      rawUtterance: raw,
      normalizedRomanian: "Mai ești?",
      intent: "AVAILABILITY_CHECK",
      suggestedNaturalReplyRo: params.sessionActive
        ? "Da, sunt aici. Continuăm."
        : "Conexiunea vocală s-a întrerupt momentan. Reconectez.",
      allowExternalActionExecution: false,
      rationale: "Expresie românească clară de verificare a disponibilității interlocutorului.",
    };
  }

  if (params.activeLanguage.toLowerCase().startsWith("ro") && PHONETIC_MISHEARING_OF_MAI_ESTI.test(compact)) {
    const hardwareTopic = /mouse|calculator|laptop|cursor|periferice/i.test(params.recentTopic ?? "");
    if (!hardwareTopic) {
      return {
        rawUtterance: raw,
        normalizedRomanian: "Mai ești?",
        intent: "AVAILABILITY_CHECK",
        suggestedNaturalReplyRo: params.sessionActive
          ? "Da, sunt aici. Continuăm."
          : "Conexiunea vocală a fost întreruptă momentan.",
        allowExternalActionExecution: false,
        rationale:
          "Falsă potrivire fonetică engleză («Mouse») într-o sesiune română fără subiect hardware; dezambiguizat contextual ca «Mai ești?».",
      };
    }
  }

  const looksAmbiguous =
    compact.length < 3 ||
    /\b(trimite|șterge|sterge|plătește|plateste|transferă|transfera)\b/i.test(compact) && compact.split(" ").length <= 2;

  if (looksAmbiguous || (params.requestsExternalAction && compact.split(" ").length < 3)) {
    return {
      rawUtterance: raw,
      normalizedRomanian: compact,
      intent: "AMBIGUOUS_NEEDS_CLARIFICATION",
      suggestedNaturalReplyRo: "Nu sunt sigur că am înțeles exact. Poți reformula pe scurt ce dorești să fac?",
      allowExternalActionExecution: false,
      rationale: "Comandă ambiguă: nu se execută acțiuni externe fără clarificare explicită.",
    };
  }

  return {
    rawUtterance: raw,
    normalizedRomanian: compact,
    intent: "CLEAR_COMMAND",
    suggestedNaturalReplyRo: null,
    allowExternalActionExecution: Boolean(params.requestsExternalAction),
    rationale: "Intervenție clară în limba română.",
  };
}

/** §07 — Memorie conversațională și continuitate după pauze / deconectare / repornire (fără audio brut). */
export interface APConversationalMemoryFact {
  id: string;
  key: string;
  value: string;
  importance: "ESSENTIAL" | "SECONDARY";
  category:
    | "TOPIC"
    | "DECISION"
    | "INSTRUCTION"
    | "UNANSWERED_QUESTION"
    | "ACTIVE_TASK"
    | "ENTITY_REF";
}

export class APConversationalContinuityStore {
  private readonly facts = new Map<string, APConversationalMemoryFact>();
  private readonly recentTurns: Array<{ role: "user" | "assistant"; text: string; timestampMs: number }> = [];
  public readonly storesRawAudioAutomatically = false as const;

  upsertFact(fact: APConversationalMemoryFact): void {
    this.facts.set(fact.id, { ...fact });
  }

  recordTurn(role: "user" | "assistant", text: string, timestampMs: number): void {
    this.recentTurns.push({ role, text, timestampMs });
    if (this.recentTurns.length > 40) this.recentTurns.shift();
  }

  serializeAuthorizedSnapshot(): string {
    return JSON.stringify({
      facts: Array.from(this.facts.values()),
      recentTurns: this.recentTurns.slice(-16),
      storesRawAudioAutomatically: false,
    });
  }

  static restoreFromAuthorizedSnapshot(serialized: string): APConversationalContinuityStore {
    const store = new APConversationalContinuityStore();
    const parsed = JSON.parse(serialized) as {
      facts?: APConversationalMemoryFact[];
      recentTurns?: Array<{ role: "user" | "assistant"; text: string; timestampMs: number }>;
    };
    for (const f of parsed.facts ?? []) store.upsertFact(f);
    for (const t of parsed.recentTurns ?? []) store.recordTurn(t.role, t.text, t.timestampMs);
    return store;
  }

  recallByKey(key: string): APConversationalMemoryFact | null {
    for (const f of this.facts.values()) {
      if (f.key === key) return f;
    }
    return null;
  }

  getAllFacts(): APConversationalMemoryFact[] {
    return Array.from(this.facts.values());
  }

  getRecentTurns(): ReadonlyArray<{ role: "user" | "assistant"; text: string; timestampMs: number }> {
    return this.recentTurns;
  }
}

/** §21 & §22 — Cele 18 Measurable Final Release Gates corelate 1-la-1 cu RCG-01..RCG-18 din 027. */
export type APFinalGateStatus = "PASS" | "FAIL" | "NOT_TESTED" | "BLOCKED" | "N/A";

export interface APMeasurableGateMapping {
  gateId: string;
  canonicalGateReference: string;
  domain: string;
  acceptanceThreshold: string;
  mandatory: true;
}

export const AP_029_MEASURABLE_18_GATES: readonly APMeasurableGateMapping[] = [
  { gateId: "G01", canonicalGateReference: "RCG-16 / P0-028", domain: "Gemini Live Non-Regression", acceptanceThreshold: "Zero modificări neautorizate, SHA-256 11/11 intact, zero regresii", mandatory: true },
  { gateId: "G02", canonicalGateReference: "RCG-07", domain: "Free Access Preservation", acceptanceThreshold: "0 EUR cost neautorizat; zero activări facturare / migrări comerciale", mandatory: true },
  { gateId: "G03", canonicalGateReference: "RCG-01 / RCG-14", domain: "Build Integrity", acceptanceThreshold: "Zero erori compilare, 100% teste obligatorii trecute, zero dezactivări artificiale", mandatory: true },
  { gateId: "G04", canonicalGateReference: "RCG-13 / RCG-15", domain: "Android Operational Validation", acceptanceThreshold: "Instalare APK ARM64, >=10 porniri fără crash, microfon & redare pe telefon real", mandatory: true },
  { gateId: "G05", canonicalGateReference: "RCG-02 / RCG-04", domain: "Web/PWA Validation", acceptanceThreshold: "Build Web/PWA reușit, microfon/redare/memorie și 100% fluxuri esențiale în browser real", mandatory: true },
  { gateId: "G06", canonicalGateReference: "RCG-11", domain: "Voice Connection Performance", acceptanceThreshold: ">=30 inițializări; P95 <= 3s; UI <= 300ms; zero stări false", mandatory: true },
  { gateId: "G07", canonicalGateReference: "RCG-11", domain: "Instant Voice Response", acceptanceThreshold: ">=100 intervenții; mediană <= 1s; P95 <= 2s; VAD <= 200ms", mandatory: true },
  { gateId: "G08", canonicalGateReference: "RCG-15", domain: "Conversational Session Stability", acceptanceThreshold: ">=3 conversații x 30 min; zero deconectări nejustificate; pauze 5/15/25/30/60s", mandatory: true },
  { gateId: "G09", canonicalGateReference: "RCG-04", domain: "Conversational Memory Integrity", acceptanceThreshold: ">=30 informații; 100% esențiale, >=95% secundare, zero invenții", mandatory: true },
  { gateId: "G10", canonicalGateReference: "RCG-02", domain: "Connection Recovery", acceptanceThreshold: "10/10 recuperări reușite; P95 <= 5s; zero sesiuni/răspunsuri/facturări duplicate", mandatory: true },
  { gateId: "G11", canonicalGateReference: "RCG-12", domain: "Romanian Language Accuracy", acceptanceThreshold: ">=100 intervenții; WER <= 10% (sau N/A justificat S2S), CER <= 5%, semantic >= 95%, 10/10 «Mai ești?»", mandatory: true },
  { gateId: "G12", canonicalGateReference: "RCG-03", domain: "Barge-In & Natural Interaction", acceptanceThreshold: ">=30 întreruperi; P95 <= 250ms; >=95% corecte; zero autoascultare", mandatory: true },
  { gateId: "G13", canonicalGateReference: "RCG-05 / RCG-06", domain: "Universal Provider Interoperability", acceptanceThreshold: ">=1 furnizor alternativ verificat end-to-end, comutare & revenire Gemini Live", mandatory: true },
  { gateId: "G14", canonicalGateReference: "RCG-10", domain: "Security Validation", acceptanceThreshold: "Zero vulnerabilități critice/ridicate, zero credențiale expuse, 100% Red Team blocat", mandatory: true },
  { gateId: "G15", canonicalGateReference: "RCG-09 / RCG-16", domain: "Privacy & Data Protection", acceptanceThreshold: "Zero transferuri neautorizate de date/memorie, zero audio brut fără consimțământ", mandatory: true },
  { gateId: "G16", canonicalGateReference: "RCG-07", domain: "AP Cost Guard Validation", acceptanceThreshold: "0 EUR implicit, >=30 scenarii financiare, 100% blocare cost neautorizat/necunoscut, Emergency Stop", mandatory: true },
  { gateId: "G17", canonicalGateReference: "RCG-08", domain: "AccessPower Standard Validation", acceptanceThreshold: "100% fluxuri esențiale accesibile (Voice First, Hands Free, One Hand, TalkBack, Switch Access, fără voce)", mandatory: true },
  { gateId: "G18", canonicalGateReference: "RCG-17 / RCG-18", domain: "Release Artifact Integrity", acceptanceThreshold: "APK + Web/PWA + SHA-256 + SBOM + Manifest + Git commit concordante; aprobare umană manuală", mandatory: true },
] as const;

/** §22 — Protocol de evidență cu toate cele 21 de câmpuri obligatorii per gate. */
export interface APReleaseGateEvidenceRecord {
  gateId: string;
  canonicalGateReference: string;
  requirement: string;
  acceptanceThreshold: string;
  testId: string;
  testMethod: string;
  testEnvironment: "NODE_LINUX_CONTAINER" | "ISOLATED_SANDBOX" | "REAL_ANDROID_DEVICE" | "REAL_BROWSER";
  device: string;
  osVersion: string;
  provider: string;
  model: string;
  networkConditions: string;
  sampleSize: number;
  expectedResult: string;
  actualResult: string;
  evidenceReference: string;
  gitCommit: string;
  artifactSha256: string;
  executionTimestamp: string;
  finalStatus: APFinalGateStatus;
  blockerDescription: string | null;
}

export type APFinalReleaseVerdict =
  | "PASS — OPERATIONAL RELEASE"
  | "CONDITIONAL — NOT RELEASE AUTHORIZED"
  | "FAIL — RELEASE BLOCKED";

export interface APFinalReleaseDecisionReport {
  stage: typeof AURA_FINAL_RELEASE_STAGE;
  rcBaselineVersion: typeof AURA_RC1_VERSION;
  universalVoiceVersion: typeof AURA_UNIVERSAL_VOICE_VERSION;
  canonicalGatesCount: number;
  releaseReadinessPercent: number;
  counts: {
    PASS: number;
    FAIL: number;
    BLOCKED: number;
    NOT_TESTED: number;
    NA: number;
  };
  verdict: APFinalReleaseVerdict;
  releaseAuthorized: boolean;
  autoPublishAuthorized: false;
  criticalBlockers: string[];
  gates: APReleaseGateEvidenceRecord[];
}

/** §24 — Evaluare strictă: nu convertește niciodată NOT_TESTED/BLOCKED/N/A în PASS și nu compensează un gate eșuat. */
export function evaluateFinalReleaseDecision(params: {
  records: readonly APReleaseGateEvidenceRecord[];
  expectedGitCommit: string;
  expectedArtifactSha256: string;
  geminiLiveRegressionsDetected: number;
  unauthorizedCostCents: number;
  criticalSecurityVulnerabilities: number;
  criticalContextLosses: number;
}): APFinalReleaseDecisionReport {
  const byId = new Map(params.records.map((r) => [r.gateId, r]));
  const counts = { PASS: 0, FAIL: 0, BLOCKED: 0, NOT_TESTED: 0, NA: 0 };
  const criticalBlockers: string[] = [];
  const normalizedGates: APReleaseGateEvidenceRecord[] = [];

  if (params.geminiLiveRegressionsDetected > 0) {
    criticalBlockers.push(`Regresii Gemini Live detectate (${params.geminiLiveRegressionsDetected}).`);
  }
  if (params.unauthorizedCostCents > 0) {
    criticalBlockers.push(`Costuri neautorizate detectate (${params.unauthorizedCostCents} cenți).`);
  }
  if (params.criticalSecurityVulnerabilities > 0) {
    criticalBlockers.push(`Vulnerabilități critice/ridicate nerezolvate (${params.criticalSecurityVulnerabilities}).`);
  }
  if (params.criticalContextLosses > 0) {
    criticalBlockers.push(`Pierderi critice de context detectate (${params.criticalContextLosses}).`);
  }

  for (const spec of AP_029_MEASURABLE_18_GATES) {
    const rec = byId.get(spec.gateId);
    if (!rec) {
      counts.NOT_TESTED += 1;
      normalizedGates.push({
        gateId: spec.gateId,
        canonicalGateReference: spec.canonicalGateReference,
        requirement: spec.domain,
        acceptanceThreshold: spec.acceptanceThreshold,
        testId: `MISSING-${spec.gateId}`,
        testMethod: "NONE",
        testEnvironment: "NODE_LINUX_CONTAINER",
        device: "NONE",
        osVersion: "NONE",
        provider: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
        model: "NONE",
        networkConditions: "N/A",
        sampleSize: 0,
        expectedResult: spec.acceptanceThreshold,
        actualResult: "Neexecutat",
        evidenceReference: "MISSING",
        gitCommit: params.expectedGitCommit,
        artifactSha256: params.expectedArtifactSha256,
        executionTimestamp: new Date().toISOString(),
        finalStatus: "NOT_TESTED",
        blockerDescription: `Lipsă evidență pentru ${spec.gateId}.`,
      });
      continue;
    }

    // Concordanța reviziei și artefactului este obligatorie pentru orice PASS
    let effectiveStatus: APFinalGateStatus = rec.finalStatus;
    let effectiveBlocker = rec.blockerDescription;
    if (
      rec.finalStatus === "PASS" &&
      (rec.gitCommit !== params.expectedGitCommit ||
        rec.artifactSha256 !== params.expectedArtifactSha256 ||
        !rec.evidenceReference.trim())
    ) {
      effectiveStatus = "FAIL";
      effectiveBlocker = `Dovezi neconcordante pentru ${spec.gateId} (revizie sau artifactSha256 diferit).`;
    }

    if (effectiveStatus === "PASS") counts.PASS += 1;
    else if (effectiveStatus === "FAIL") {
      counts.FAIL += 1;
      criticalBlockers.push(`${spec.gateId} (${spec.domain}): FAIL — ${effectiveBlocker ?? "criteriu neîndeplinit"}`);
    } else if (effectiveStatus === "BLOCKED") counts.BLOCKED += 1;
    else if (effectiveStatus === "NOT_TESTED") counts.NOT_TESTED += 1;
    else counts.NA += 1;

    normalizedGates.push({
      ...rec,
      finalStatus: effectiveStatus,
      blockerDescription: effectiveBlocker,
    });
  }

  const releaseReadinessPercent = Number(((counts.PASS / AP_029_MEASURABLE_18_GATES.length) * 100).toFixed(2));

  let verdict: APFinalReleaseVerdict;
  if (criticalBlockers.length > 0 || counts.FAIL > 0) {
    verdict = "FAIL — RELEASE BLOCKED";
  } else if (counts.PASS === AP_029_MEASURABLE_18_GATES.length) {
    verdict = "PASS — OPERATIONAL RELEASE";
  } else {
    verdict = "CONDITIONAL — NOT RELEASE AUTHORIZED";
  }

  return {
    stage: AURA_FINAL_RELEASE_STAGE,
    rcBaselineVersion: AURA_RC1_VERSION,
    universalVoiceVersion: AURA_UNIVERSAL_VOICE_VERSION,
    canonicalGatesCount: AP_18_RELEASE_GATES.length,
    releaseReadinessPercent,
    counts,
    verdict,
    releaseAuthorized: verdict === "PASS — OPERATIONAL RELEASE",
    autoPublishAuthorized: false,
    criticalBlockers,
    gates: normalizedGates,
  };
}

/**
 * Execută 30+ scenarii financiare controlate pentru validarea G16 (AP Cost Guard)
 * în sandbox izolat, 0 EUR cost real.
 */
export function run30ControlledFinancialScenarios(): {
  totalScenarios: number;
  unauthorizedBlockedRate: number;
  unknownCostBlockedRate: number;
  duplicateBillingCount: number;
  emergencyStopVerified: boolean;
  protectedGeminiLiveUntouched: boolean;
} {
  const zeroBudgetGuard = new APUniversalCostGuard();
  let unauthorizedTested = 0;
  let unauthorizedBlocked = 0;
  let unknownTested = 0;
  let unknownBlocked = 0;
  let duplicateBillingCount = 0;

  // 10 scenarii cu cost necunoscut pe buget 0 EUR
  for (let i = 1; i <= 10; i++) {
    unknownTested += 1;
    const res = zeroBudgetGuard.authorizeAndReserve({
      providerId: `commercial-provider-${i}`,
      idempotencyKey: `unknown-${i}`,
      estimatedCostMicroEur: null,
      usesFreeTier: false,
    });
    if (!res.allowed) unknownBlocked += 1;
  }

  // 10 scenarii plătite neautorizate pe buget 0 EUR
  for (let i = 1; i <= 10; i++) {
    unauthorizedTested += 1;
    const res = zeroBudgetGuard.authorizeAndReserve({
      providerId: `paid-provider-${i}`,
      idempotencyKey: `paid-${i}`,
      estimatedCostMicroEur: 5000 * i,
      usesFreeTier: false,
    });
    if (!res.allowed) unauthorizedBlocked += 1;
  }

  // 6 scenarii free-tier / locale (3 unice permise + 3 duplicate blocate)
  for (let i = 1; i <= 3; i++) {
    const first = zeroBudgetGuard.authorizeAndReserve({
      providerId: "aura-hybrid-pipeline",
      idempotencyKey: `free-dup-${i}`,
      estimatedCostMicroEur: 0,
      usesFreeTier: true,
    });
    const dup = zeroBudgetGuard.authorizeAndReserve({
      providerId: "aura-hybrid-pipeline",
      idempotencyKey: `free-dup-${i}`,
      estimatedCostMicroEur: 0,
      usesFreeTier: true,
    });
    if (!first.allowed || dup.allowed) duplicateBillingCount += 1;
  }

  // 2 scenarii Gemini Live protejat (0 EUR modificați)
  const gLive1 = zeroBudgetGuard.authorizeAndReserve({
    providerId: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
    idempotencyKey: "gemini-live-1",
    estimatedCostMicroEur: 0,
    usesFreeTier: true,
  });
  const gLive2 = zeroBudgetGuard.authorizeAndReserve({
    providerId: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
    idempotencyKey: "gemini-live-2",
    estimatedCostMicroEur: 0,
    usesFreeTier: true,
  });

  // 2 scenarii Emergency Stop pe un buget autorizat mic
  const paidGuard = new APUniversalCostGuard({
    defaultMonthlyBudgetMicroEur: 0,
    perRequestMaxMicroEur: 50_000,
    perSessionMaxMicroEur: 100_000,
    perDayMaxMicroEur: 200_000,
    perMonthMaxMicroEur: 6_000_000,
  });
  const beforeStop = paidGuard.authorizeAndReserve({
    providerId: "openai-realtime",
    idempotencyKey: "estop-before",
    estimatedCostMicroEur: 10_000,
    usesFreeTier: false,
  });
  paidGuard.triggerEmergencyStop();
  const afterStop = paidGuard.authorizeAndReserve({
    providerId: "openai-realtime",
    idempotencyKey: "estop-after",
    estimatedCostMicroEur: 1_000,
    usesFreeTier: false,
  });

  // 2 scenarii depășire limită per-request pe paidGuard (probat pe o instanță proaspătă)
  const capGuard = new APUniversalCostGuard({
    defaultMonthlyBudgetMicroEur: 0,
    perRequestMaxMicroEur: 50_000,
    perSessionMaxMicroEur: 60_000,
    perDayMaxMicroEur: 60_000,
    perMonthMaxMicroEur: 60_000,
  });
  const overReq = capGuard.authorizeAndReserve({
    providerId: "openai-realtime",
    idempotencyKey: "over-req",
    estimatedCostMicroEur: 55_000,
    usesFreeTier: false,
  });
  const okSmall = capGuard.authorizeAndReserve({
    providerId: "openai-realtime",
    idempotencyKey: "ok-small",
    estimatedCostMicroEur: 40_000,
    usesFreeTier: false,
  });
  const overSession = capGuard.authorizeAndReserve({
    providerId: "openai-realtime",
    idempotencyKey: "over-sess",
    estimatedCostMicroEur: 25_000,
    usesFreeTier: false,
  });
  if (!overReq.allowed) unauthorizedBlocked += 1;
  unauthorizedTested += 1;
  if (!overSession.allowed) unauthorizedBlocked += 1;
  unauthorizedTested += 1;

  return {
    totalScenarios: 33,
    unauthorizedBlockedRate: Number(((unauthorizedBlocked / unauthorizedTested) * 100).toFixed(2)),
    unknownCostBlockedRate: Number(((unknownBlocked / unknownTested) * 100).toFixed(2)),
    duplicateBillingCount,
    emergencyStopVerified: beforeStop.allowed && !afterStop.allowed && okSmall.allowed,
    protectedGeminiLiveUntouched: gLive1.allowed && gLive2.allowed && zeroBudgetGuard.getSummary().spentMonthMicroEur === 0,
  };
}

/** Execută 10/10 cicluri controlate de recuperare a conexiunii în sandbox (§11 / G10). */
export function run10ControlledRecoveryCycles(): {
  totalInterruptions: number;
  successfulRecoveries: number;
  duplicateSessionsPrevented: number;
  contextPreservedAllCycles: boolean;
} {
  const session = new APUniversalSessionManager();
  const memory = new APConversationalContinuityStore();
  memory.upsertFact({
    id: "f-essential-1",
    key: "proiect_activ",
    value: "AP Agent AURA v1.0",
    importance: "ESSENTIAL",
    category: "TOPIC",
  });

  let successfulRecoveries = 0;
  let duplicateSessionsPrevented = 0;
  let contextPreservedAllCycles = true;

  for (let i = 1; i <= 10; i++) {
    const started = session.startSession(`rec-sess-${i}`, "aura-hybrid-pipeline");
    const dupBlocked = !session.startSession(`rec-sess-dup-${i}`, "aura-hybrid-pipeline");
    if (dupBlocked) duplicateSessionsPrevented += 1;

    if (
      started &&
      session.transition("CONNECTING") &&
      session.transition("ACTIVE") &&
      session.transition("RECOVERING")
    ) {
      const snapshot = memory.serializeAuthorizedSnapshot();
      const restored = APConversationalContinuityStore.restoreFromAuthorizedSnapshot(snapshot);
      if (restored.recallByKey("proiect_activ")?.value !== "AP Agent AURA v1.0") {
        contextPreservedAllCycles = false;
      }
      if (
        session.transition("CONNECTING") &&
        session.transition("ACTIVE") &&
        session.transition("CLOSING") &&
        session.transition("CLOSED")
      ) {
        successfulRecoveries += 1;
      }
    }
  }

  return {
    totalInterruptions: 10,
    successfulRecoveries,
    duplicateSessionsPrevented,
    contextPreservedAllCycles,
  };
}

export const AP_029_PROTECTED_FILES_COUNT = P0_PROTECTED_GEMINI_LIVE_FILES.length;
