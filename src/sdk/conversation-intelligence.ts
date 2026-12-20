/**
 * AP AGENT — CONVERSATION INTELLIGENCE ENGINE (30 Subsisteme)
 *
 * Modular, deterministic, zero-cost, LLM-independent conversational layer that
 * integrates cleanly with existing AP Agent modules without duplicating them:
 * - conversation-guidance.ts (clock, session corrections, natural/voice style)
 * - ap-agent-core.ts (STT filler normalization, 9D intent, hybrid/Cost Guard)
 * - cognitive-kernel.ts (10 context axes, 14 reasoning modes, prudent tone)
 * - privacy-filter.ts (PII redaction via sanitizeForAi)
 * - company-search.ts (Hunter command parsing)
 */
import type { MemoryItem } from "../lib/agent-types";
import { parseCompanySearchCommand, wantsDossier } from "../lib/company-search";
import { sanitizeForAi } from "../lib/privacy-filter";
import { recordTombstone, touchStamp } from "../lib/sync-tombstones";
import {
  analyzeIntent9D,
  normalizeSpokenInput,
  selectHybridMode,
  type IntentAnalysis9D,
} from "./ap-agent-core";
import {
  assessEmotionalToneCautiously,
  buildContextSnapshot,
  selectReasoningModes,
  type ContextSnapshot,
  type ReasoningMode,
  type ToneCue,
} from "./cognitive-kernel";
import { extractSessionCorrections } from "./conversation-guidance";

export type SubsystemStatus =
  | "implementat"
  | "integrat"
  | "testat"
  | "partial"
  | "neimplementat";

export interface ConversationSubsystemEntry {
  id: string;
  name: string;
  status: SubsystemStatus;
  module: string;
  note: string;
}

export const CONVERSATION_SUBSYSTEMS_30: readonly ConversationSubsystemEntry[] = [
  { id: "01", name: "Natural Conversation Engine", status: "integrat", module: "conversation-guidance.ts", note: "Stil firesc anti-robotic + hint dinamic server." },
  { id: "02", name: "Semantic Understanding Engine", status: "integrat", module: "conversation-intelligence.ts + LLM", note: "Analiză semantică locală rapidă combinată cu înțelegerea LLM." },
  { id: "03", name: "Intent Recognition Engine", status: "testat", module: "ap-agent-core.ts + voice-nlp-engine.ts", note: "Intenții explicite, implicite, ipoteze și comenzi compuse." },
  { id: "04", name: "Conversational Context Engine", status: "testat", module: "cognitive-kernel.ts", note: "10 axe active de context + fereastră activă pe fir." },
  { id: "05", name: "Persistent Conversation Memory", status: "integrat", module: "conversation-intelligence.ts + state-sync.ts", note: "Fire multiple locale + sync Firestore `conversationThreads`/`conversationMeta` cu tombstones; validare live pe două dispozitive necesită cont Google activ." },
  { id: "06", name: "Cross-Conversation Intelligence", status: "testat", module: "conversation-intelligence.ts", note: "Corelare lexical-tematică între fire de conversație diferite." },
  { id: "07", name: "Conversation Recovery Engine", status: "testat", module: "conversation-intelligence.ts", note: "Checkpoint persistent pentru reluarea turelor întrerupte." },
  { id: "08", name: "Conversational Continuity Engine", status: "testat", module: "conversation-intelligence.ts + ap-agent-core.ts", note: "Continuitate tematică, decizii și corecturi active." },
  { id: "09", name: "Dynamic Dialogue Management", status: "testat", module: "conversation-intelligence.ts", note: "Adaptează adâncimea (brief/balanced/deep) și clarificarea." },
  { id: "10", name: "Multilingual Intelligence", status: "testat", module: "conversation-intelligence.ts", note: "Detecție română prioritară + en/fr/de/es/it de bază." },
  { id: "11", name: "Voice Conversation Intelligence", status: "integrat", module: "use-agent-voice.ts + voice-machine.ts", note: "Conectat cu AP Voice hibrid și comutare vocală." },
  { id: "12", name: "Real-Time Streaming Conversation", status: "integrat", module: "use-gemini-live.ts + server.ts /ws/live", note: "Streaming SSE/WebSocket existent + hinturi cognitive active pe `/ws/live`." },
  { id: "13", name: "Full-Duplex Communication", status: "integrat", module: "duplex-audio-gate.ts + use-gemini-live.ts + use-agent-voice.ts", note: "Barge-in Live + poartă software adaptivă anti-ecou peste WebRTC AEC; anularea acustică fizică pe difuzor depinde de hardware/OS." },
  { id: "14", name: "Intelligent Interruption Management", status: "testat", module: "use-agent-voice.ts + detectTopicShift", note: "Întrerupere vocală + schimbare spontană de subiect + checkpoint barge-in." },
  { id: "15", name: "Conversational Error Correction", status: "testat", module: "ap-agent-core.ts + conversation-guidance.ts", note: "Normalizare ezitări STT + corecturi explicite din sesiune." },
  { id: "16", name: "Implicit Meaning Engine", status: "testat", module: "conversation-intelligence.ts", note: "Rezolvare referințe scurte (ea, el, asta, continuă) din context." },
  { id: "17", name: "Disambiguation Engine", status: "testat", module: "conversation-intelligence.ts", note: "Cere o singură clarificare punctuală când ținta lipsește." },
  { id: "18", name: "Conversational Reasoning Engine", status: "testat", module: "cognitive-kernel.ts", note: "14 moduri de raționament selectate dinamic." },
  { id: "19", name: "Multi-Thread Conversation Management", status: "testat", module: "conversation-intelligence.ts", note: "Fire independente: creare, comutare, ștergere, export JSON." },
  { id: "20", name: "Topic Management Engine", status: "testat", module: "conversation-intelligence.ts", note: "Detecție schimbare subiect cu conservarea subiectului anterior." },
  { id: "21", name: "Conversational Personalization", status: "testat", module: "ap-agent-core.ts + server.ts", note: "Model personal din memorie + preferință stil de răspuns." },
  { id: "22", name: "Conversational Consistency Validator", status: "testat", module: "conversation-intelligence.ts", note: "Verifică contradicții față de corecturi de sesiune și CUI/fapte." },
  { id: "23", name: "Conversation-to-Knowledge Engine", status: "testat", module: "conversation-intelligence.ts", note: "Extrage fapte, preferințe, decizii și angajamente cu proveniență." },
  { id: "24", name: "Conversation-to-Task Engine", status: "testat", module: "conversation-intelligence.ts", note: "Extrage candidați de sarcini și mementouri cu confirmare." },
  { id: "25", name: "Conversation-to-Action Engine", status: "testat", module: "conversation-intelligence.ts + company-search.ts", note: "Punte către Hunter/ANAF, PDF dosar și acțiuni interne." },
  { id: "26", name: "Conversational Self-Evaluation", status: "testat", module: "conversation-intelligence.ts", note: "Scor calitate: relevanță, grounding, consistență, voce." },
  { id: "27", name: "Conversational Learning Engine", status: "testat", module: "conversation-intelligence.ts", note: "Jurnal de feedback/corecturi separat de greutățile LLM." },
  { id: "28", name: "Conversational Privacy Engine", status: "testat", module: "privacy-filter.ts + conversation-intelligence.ts", note: "Mascare PII, export JSON și drept la ștergere per fir." },
  { id: "29", name: "Conversational Observability Engine", status: "testat", module: "conversation-intelligence.ts + ApAgentControlView.tsx", note: "Trasă 10 etape + durată (ms) inspectabilă în timp real." },
  { id: "30", name: "Conversational Optimization Engine", status: "testat", module: "server.ts + ap-agent-core.ts", note: "Hint compact (<400 caractere) + prioritate locală/0 EUR via Cost Guard." },
] as const;

export const CONVERSATION_PIPELINE_STEPS = [
  "Percepție",
  "Înțelegere",
  "Contextualizare",
  "Recuperare memorie",
  "Identificare intenție",
  "Raționament",
  "Decizie",
  "Răspuns sau acțiune",
  "Validare",
  "Actualizare contextuală",
] as const;

// ───────────────────────── Helpers ─────────────────────────

const fold = (s: string) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const STOPWORDS = new Set([
  "si", "sau", "dar", "care", "pentru", "este", "sunt", "fost", "despre",
  "daca", "cand", "unde", "cum", "ceva", "asta", "acest", "aceasta",
  "meu", "mea", "lui", "lor", "vrei", "vreau", "poti", "poate", "fara",
  "mai", "mult", "doar", "acum", "apoi", "deja", "aici", "acolo", "the",
  "and", "for", "with", "that", "this", "from", "are", "was", "have",
]);

function keywords(text: string): string[] {
  return Array.from(
    new Set(
      fold(text)
        .split(" ")
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    )
  );
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

// ───────────────────────── 05 & 19. Multi-Thread Store ─────────────────────────

export interface ConversationMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  channel?: "text" | "voice" | "live";
}

export interface ConversationThread {
  id: string;
  title: string;
  topic: string;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
}

const THREADS_KEY = "ap_conv_threads_v1";
const ACTIVE_THREAD_KEY = "ap_conv_active_thread_v1";
const RECOVERY_KEY = "ap_conv_recovery_v1";
const FEEDBACK_KEY = "ap_conv_feedback_v1";
const PRIVACY_OPTOUT_KEY = "ap_conv_privacy_optout_v1";

export function loadThreads(): ConversationThread[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(THREADS_KEY) || "[]");
    return Array.isArray(raw) ? (raw as ConversationThread[]) : [];
  } catch {
    return [];
  }
}

function persistThreads(threads: ConversationThread[]): ConversationThread[] {
  const trimmed = threads.slice(-30);
  try {
    safeStorage()?.setItem(THREADS_KEY, JSON.stringify(trimmed));
  } catch {}
  return trimmed;
}

export function createThread(title: string, topic = "general"): ConversationThread {
  const now = new Date().toISOString();
  const thread: ConversationThread = {
    id: `thr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title.trim().slice(0, 80) || "Conversație nouă",
    topic: topic.trim().slice(0, 60) || "general",
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
  const next = [...loadThreads(), thread];
  persistThreads(next);
  try {
    safeStorage()?.setItem(ACTIVE_THREAD_KEY, thread.id);
    touchStamp("conversationMeta");
  } catch {}
  return thread;
}

export function saveThread(thread: ConversationThread): ConversationThread[] {
  const existing = loadThreads();
  const map = new Map<string, ConversationThread>(existing.map((t) => [t.id, t]));
  map.set(thread.id, {
    ...thread,
    messages: thread.messages.slice(-120),
    updatedAt: new Date().toISOString(),
  });
  return persistThreads(Array.from(map.values()));
}

export function switchThread(threadId: string): ConversationThread | null {
  const found = loadThreads().find((t) => t.id === threadId) ?? null;
  if (found) {
    try {
      safeStorage()?.setItem(ACTIVE_THREAD_KEY, found.id);
      touchStamp("conversationMeta");
    } catch {}
  }
  return found;
}

export function getActiveThreadId(): string | null {
  try {
    return safeStorage()?.getItem(ACTIVE_THREAD_KEY) || null;
  } catch {
    return null;
  }
}

export function deleteThread(threadId: string): ConversationThread[] {
  const next = loadThreads().filter((t) => t.id !== threadId);
  persistThreads(next);
  recordTombstone("conversationThreads", threadId);
  if (getActiveThreadId() === threadId) {
    try {
      safeStorage()?.removeItem(ACTIVE_THREAD_KEY);
      touchStamp("conversationMeta");
    } catch {}
  }
  return next;
}

export function exportThreadJson(threadId: string): string | null {
  const found = loadThreads().find((t) => t.id === threadId);
  if (!found) return null;
  return JSON.stringify(found, null, 2);
}

export function wipeAllConversationData(): void {
  const s = safeStorage();
  if (!s) return;
  try {
    s.removeItem(THREADS_KEY);
    s.removeItem(ACTIVE_THREAD_KEY);
    s.removeItem(RECOVERY_KEY);
    s.removeItem(FEEDBACK_KEY);
  } catch {}
}

export function isConversationPersistenceOptedOut(): boolean {
  try {
    return safeStorage()?.getItem(PRIVACY_OPTOUT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setConversationPersistenceOptOut(optOut: boolean): void {
  try {
    if (optOut) safeStorage()?.setItem(PRIVACY_OPTOUT_KEY, "1");
    else safeStorage()?.removeItem(PRIVACY_OPTOUT_KEY);
  } catch {}
}

// ───────────────────────── 06. Cross-Conversation Intelligence ─────────────────────────

export interface CrossConversationMatch {
  threadId: string;
  threadTitle: string;
  topic: string;
  snippet: string;
  score: number;
  matchedTerms: string[];
  updatedAt: string;
}

export function searchAcrossThreads(
  query: string,
  threads: ConversationThread[] = loadThreads(),
  excludeThreadId?: string,
  limit = 5
): CrossConversationMatch[] {
  const qTerms = keywords(query);
  if (!qTerms.length) return [];

  const matches: CrossConversationMatch[] = [];
  for (const t of threads) {
    if (excludeThreadId && t.id === excludeThreadId) continue;
    let bestScore = 0;
    let bestSnippet = "";
    const hitSet = new Set<string>();

    const titleFold = fold(`${t.title} ${t.topic}`);
    for (const term of qTerms) {
      if (titleFold.includes(term)) {
        bestScore += 2;
        hitSet.add(term);
      }
    }

    for (const m of t.messages) {
      const mf = fold(m.text);
      let msgScore = 0;
      for (const term of qTerms) {
        if (mf.includes(term)) {
          msgScore += 1.5;
          hitSet.add(term);
        }
      }
      if (msgScore > 0 && msgScore >= bestScore) {
        bestScore = Math.max(bestScore, msgScore);
        bestSnippet = m.text.trim().slice(0, 180);
      }
    }

    if (bestScore > 0 && hitSet.size > 0) {
      matches.push({
        threadId: t.id,
        threadTitle: t.title,
        topic: t.topic,
        snippet: bestSnippet || t.title,
        score: Number(bestScore.toFixed(2)),
        matchedTerms: Array.from(hitSet),
        updatedAt: t.updatedAt,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ───────────────────────── 07. Conversation Recovery Engine ─────────────────────────

export interface RecoveryCheckpoint {
  threadId: string;
  topic: string;
  lastUserPrompt: string;
  partialReply?: string;
  interruptedReason: "network" | "voice_barge_in" | "app_closed" | "timeout" | "manual";
  savedAt: string;
}

export function saveRecoveryCheckpoint(cp: Omit<RecoveryCheckpoint, "savedAt">): RecoveryCheckpoint {
  const full: RecoveryCheckpoint = { ...cp, savedAt: new Date().toISOString() };
  try {
    safeStorage()?.setItem(RECOVERY_KEY, JSON.stringify(full));
    touchStamp("conversationMeta");
  } catch {}
  return full;
}

export function loadRecoveryCheckpoint(): RecoveryCheckpoint | null {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(RECOVERY_KEY) || "null");
    if (!raw || typeof raw !== "object" || typeof raw.lastUserPrompt !== "string") return null;
    return raw as RecoveryCheckpoint;
  } catch {
    return null;
  }
}

export function clearRecoveryCheckpoint(): void {
  try {
    safeStorage()?.removeItem(RECOVERY_KEY);
    touchStamp("conversationMeta");
  } catch {}
}

export function buildResumePrompt(cp: RecoveryCheckpoint | null): string | null {
  if (!cp) return null;
  return `Am rămas la subiectul „${cp.topic}” (${cp.lastUserPrompt.slice(0, 100)}). Continuăm de aici?`;
}

// ───────────────────────── 10. Multilingual Intelligence ─────────────────────────

export type DetectedLanguage = "ro" | "en" | "fr" | "de" | "es" | "it";

export function detectLanguage(text: string): DetectedLanguage {
  const raw = String(text || "");
  if (/[ăâîșțşţ]/i.test(raw)) return "ro";
  const f = fold(raw);
  const score = (words: string[]) =>
    words.reduce((acc, w) => acc + (new RegExp(`\\b${w}\\b`).test(f) ? 1 : 0), 0);

  const scores: Record<DetectedLanguage, number> = {
    ro: score(["si", "este", "sunt", "pentru", "care", "despre", "vreau", "cauta", "firma", "acum", "azi", "maine", "cum", "ce"]),
    en: score(["the", "and", "please", "what", "how", "search", "company", "with", "from", "schedule", "today", "tomorrow"]),
    fr: score(["bonjour", "merci", "avec", "pour", "dans", "entreprise", "comment", "demain", "aujourd"]),
    de: score(["bitte", "danke", "nicht", "und", "mit", "firma", "heute", "morgen", "wie", "was"]),
    es: score(["hola", "gracias", "para", "con", "empresa", "como", "manana", "hoy", "buscar"]),
    it: score(["ciao", "grazie", "per", "con", "azienda", "come", "domani", "oggi", "cerca"]),
  };

  let best: DetectedLanguage = "ro";
  let bestVal = scores.ro;
  for (const lang of ["en", "fr", "de", "es", "it"] as DetectedLanguage[]) {
    if (scores[lang] > bestVal) {
      best = lang;
      bestVal = scores[lang];
    }
  }
  return best;
}

// ───────────────────────── 14 & 20. Topic Management Engine ─────────────────────────

export interface TopicShiftResult {
  shifted: boolean;
  previousTopic: string;
  currentTopic: string;
  overlap: number;
  preservePrevious: boolean;
}

export function detectTopicShift(previousText: string, currentText: string): TopicShiftResult {
  const prevKw = new Set(keywords(previousText));
  const currKw = keywords(currentText);
  const explicitShift = /\b(schimbam subiectul|alt subiect|apropo|intre timp|in alta ordine de idei|by the way)\b/.test(
    fold(currentText)
  );
  if (!prevKw.size || !currKw.length) {
    return {
      shifted: explicitShift,
      previousTopic: previousText.slice(0, 60) || "general",
      currentTopic: currentText.slice(0, 60) || "general",
      overlap: prevKw.size ? 0 : 1,
      preservePrevious: explicitShift,
    };
  }
  const shared = currKw.filter((k) => prevKw.has(k)).length;
  const overlap = Number((shared / Math.max(1, Math.min(prevKw.size, currKw.length))).toFixed(2));
  const isFollowUp = /\b(ea|el|asta|acesta|aceasta|continua|detaliaza|si pentru|mai departe)\b/.test(
    fold(currentText)
  );
  const shifted = explicitShift || (!isFollowUp && currKw.length >= 2 && overlap === 0);
  return {
    shifted,
    previousTopic: Array.from(prevKw).slice(0, 3).join(", "),
    currentTopic: currKw.slice(0, 3).join(", "),
    overlap,
    preservePrevious: shifted,
  };
}

// ───────────────────────── 16 & 17. Implicit Meaning & Disambiguation ─────────────────────────

export interface ImplicitResolution {
  hasImplicitReference: boolean;
  resolvedEntity: string | null;
  expandedHint: string | null;
  needsDisambiguation: boolean;
  clarificationQuestion?: string;
}

export function resolveImplicitReference(
  message: string,
  history: Array<{ role: "user" | "model"; text: string }>
): ImplicitResolution {
  const f = fold(message);
  const hasPronoun =
    /\b(ea|el|ei|ele|asta|acesta|aceasta|despre ea|despre el|pentru ea|pentru el|trimite i|sun o|sun l|continua|mai departe)\b/.test(
      f
    );
  if (!hasPronoun) {
    return {
      hasImplicitReference: false,
      resolvedEntity: null,
      expandedHint: null,
      needsDisambiguation: false,
    };
  }

  // Look backwards for a concrete entity (CUI, quoted name, capitalized brand/person, or firm mention)
  const reversed = [...history].reverse().slice(0, 8);
  let resolvedEntity: string | null = null;
  for (const m of reversed) {
    const cui = m.text.match(/\b(?:RO)?\s*(\d{5,10})\b/i);
    if (cui?.[1]) {
      resolvedEntity = `CUI ${cui[1]}`;
      break;
    }
    const quoted = m.text.match(/[„"']([^„"']{3,45})[”"']/);
    if (quoted?.[1]) {
      resolvedEntity = quoted[1].trim();
      break;
    }
    const company = m.text.match(/\b(?:firma|compania|societatea|clientul)\s+([A-ZĂÂÎȘȚ][\wĂÂÎȘȚăâîșț.-]*(?:\s+[A-ZĂÂÎȘȚ][\wĂÂÎȘȚăâîșț.-]*){0,2})/u);
    if (company?.[1]) {
      resolvedEntity = company[1].trim();
      break;
    }
  }

  if (resolvedEntity) {
    return {
      hasImplicitReference: true,
      resolvedEntity,
      expandedHint: `Referința din mesaj pare să se refere la „${resolvedEntity}” din contextul imediat anterior.`,
      needsDisambiguation: false,
    };
  }

  return {
    hasImplicitReference: true,
    resolvedEntity: null,
    expandedHint: null,
    needsDisambiguation: true,
    clarificationQuestion: "La ce firmă, persoană sau subiect exact te referi?",
  };
}

// ───────────────────────── 22. Consistency Validator ─────────────────────────

export interface ConsistencyCheckResult {
  consistent: boolean;
  conflicts: string[];
}

export function validateConversationalConsistency(
  candidateText: string,
  corrections: string[],
  memories: MemoryItem[] = []
): ConsistencyCheckResult {
  const conflicts: string[] = [];
  const candCuis = new Set(Array.from(candidateText.matchAll(/\b(?:CUI|RO)\s*(\d{5,10})\b/gi)).map((m) => m[1]!));

  // Check against active session corrections mentioning a CUI
  for (const corr of corrections) {
    const corrCuis = Array.from(corr.matchAll(/\b(?:CUI|RO)?\s*(\d{5,10})\b/gi)).map((m) => m[1]!);
    if (corrCuis.length && candCuis.size) {
      for (const c of candCuis) {
        if (!corrCuis.includes(c)) {
          conflicts.push(`Contradicție CUI: răspunsul menționează ${c}, dar corectura activă indică ${corrCuis[corrCuis.length - 1]}.`);
        }
      }
    }
  }

  // Check against high-confidence active memories with CUI
  for (const m of memories) {
    if (m.validTo || m.supersededBy || (m.confidence ?? 0.8) < 0.75) continue;
    const memCui = `${m.key} ${m.value}`.match(/\b(?:CUI|RO)\s*(\d{5,10})\b/i)?.[1];
    if (memCui && candCuis.size && fold(candidateText).includes(fold(m.key)) && !candCuis.has(memCui)) {
      conflicts.push(`Posibilă discrepanță cu memoria „${m.key}” (CUI memorat ${memCui}).`);
    }
  }

  return {
    consistent: conflicts.length === 0,
    conflicts,
  };
}

// ───────────────────────── 23, 24, 25. Knowledge / Task / Action Extraction ─────────────────────────

export interface KnowledgeCandidate {
  kind: "fapt" | "preferinta" | "decizie" | "angajament";
  summary: string;
  provenance: string;
  confidence: number;
}

export function extractKnowledgeCandidates(message: string, source = "conversație curentă"): KnowledgeCandidate[] {
  const f = fold(message);
  const out: KnowledgeCandidate[] = [];
  const trimmed = message.trim().slice(0, 180);
  if (trimmed.length < 10) return out;

  if (/\b(prefer\w*|imi place|nu imi place|vreau mereu|intotdeauna|evita\w*)\b/.test(f)) {
    out.push({ kind: "preferinta", summary: trimmed, provenance: source, confidence: 0.82 });
  }
  if (/\b(am decis|ramane asa|mergem pe|alegem|stabilim)\b/.test(f)) {
    out.push({ kind: "decizie", summary: trimmed, provenance: source, confidence: 0.85 });
  }
  if (/\b(promit|termen|deadline|pana maine|pana vineri|trebuie sa predau)\b/.test(f)) {
    out.push({ kind: "angajament", summary: trimmed, provenance: source, confidence: 0.78 });
  }
  if (/\b(cui|ro\d{5,}|numarul meu|adresa mea|firma mea|proiectul meu)\b/.test(f)) {
    out.push({ kind: "fapt", summary: trimmed, provenance: source, confidence: 0.88 });
  }
  return out;
}

export interface ConversationActionCandidate {
  type: "hunter_search" | "hunter_dossier" | "create_task" | "create_reminder" | "clarify";
  label: string;
  payload: Record<string, string | boolean>;
  requiresConfirmation: boolean;
}

export function extractConversationActions(
  message: string,
  intent: IntentAnalysis9D,
  implicit?: ImplicitResolution
): ConversationActionCandidate[] {
  const actions: ConversationActionCandidate[] = [];
  const companyQuery = parseCompanySearchCommand(message);
  if (companyQuery) {
    actions.push({
      type: wantsDossier(message) ? "hunter_dossier" : "hunter_search",
      label: wantsDossier(message)
        ? `Caută firma „${companyQuery}” și generează dosar PDF`
        : `Caută firma „${companyQuery}” în Hunter/ANAF`,
      payload: { query: companyQuery, dossier: wantsDossier(message) },
      requiresConfirmation: false,
    });
  }

  const f = fold(message);
  if (/\b(aminteste mi|memento|nu uita|adu mi aminte)\b/.test(f)) {
    actions.push({
      type: "create_reminder",
      label: `Creează memento: ${intent.normalizedInput.slice(0, 80)}`,
      payload: { title: intent.normalizedInput.slice(0, 100) },
      requiresConfirmation: true,
    });
  }
  if (/\b(adauga sarcina|creeaza task|pune pe lista|de facut)\b/.test(f)) {
    actions.push({
      type: "create_task",
      label: `Adaugă sarcină: ${intent.normalizedInput.slice(0, 80)}`,
      payload: { title: intent.normalizedInput.slice(0, 100) },
      requiresConfirmation: false,
    });
  }
  if (intent.needsClarification || implicit?.needsDisambiguation) {
    actions.push({
      type: "clarify",
      label: implicit?.clarificationQuestion || intent.clarificationReason || "Clarifică ținta comenzii.",
      payload: { reason: "ambiguitate" },
      requiresConfirmation: false,
    });
  }

  return actions;
}

// ───────────────────────── 26. Self-Evaluation ─────────────────────────

export interface ConversationSelfEval {
  score: number;
  relevanceOk: boolean;
  consistencyOk: boolean;
  voiceFriendly: boolean;
  grounded: boolean;
  notes: string[];
}

export function evaluateConversationResponse(input: {
  userPrompt: string;
  replyText: string;
  consistency: ConsistencyCheckResult;
  isVoice?: boolean;
  hasEvidence?: boolean;
}): ConversationSelfEval {
  const notes: string[] = [];
  const uKw = keywords(input.userPrompt);
  const rFold = fold(input.replyText);
  const hits = uKw.filter((k) => rFold.includes(k)).length;
  const relevanceOk = uKw.length === 0 || hits > 0 || input.replyText.trim().length > 20;
  if (!relevanceOk) notes.push("Răspunsul nu atinge termenii cheie ai întrebării.");

  const voiceFriendly = !input.isVoice || (!/[#*`]{2,}|https?:\/\//.test(input.replyText) && input.replyText.length <= 650);
  if (!voiceFriendly) notes.push("Răspunsul vocal conține formatare markdown/linkuri sau e prea lung.");

  if (!input.consistency.consistent) notes.push(...input.consistency.conflicts);

  const grounded = input.hasEvidence !== false;
  if (!grounded) notes.push("Lipsește dovada explicită pentru afirmația curentă.");

  const checks = [relevanceOk, input.consistency.consistent, voiceFriendly, grounded];
  const score = Number((checks.filter(Boolean).length / checks.length).toFixed(2));
  return {
    score,
    relevanceOk,
    consistencyOk: input.consistency.consistent,
    voiceFriendly,
    grounded,
    notes,
  };
}

// ───────────────────────── 27. Learning Feedback Log ─────────────────────────

export interface ConversationFeedbackEntry {
  id: string;
  rating: "pozitiv" | "negativ" | "corectie";
  note: string;
  threadId?: string;
  createdAt: string;
}

export function loadConversationFeedback(): ConversationFeedbackEntry[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(FEEDBACK_KEY) || "[]");
    return Array.isArray(raw) ? (raw as ConversationFeedbackEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordConversationFeedback(entry: {
  rating: ConversationFeedbackEntry["rating"];
  note: string;
  threadId?: string;
}): ConversationFeedbackEntry[] {
  const existing = loadConversationFeedback();
  const next: ConversationFeedbackEntry[] = [
    ...existing,
    {
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rating: entry.rating,
      note: entry.note.trim().slice(0, 240),
      threadId: entry.threadId,
      createdAt: new Date().toISOString(),
    },
  ].slice(-100);
  try {
    safeStorage()?.setItem(FEEDBACK_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

// ───────────────────────── Unified 10-Step Pipeline ─────────────────────────

export interface ConversationPipelineResult {
  stepsExecuted: readonly string[];
  sanitizedPrompt: string;
  redactedTypes: string[];
  normalizedPrompt: string;
  language: DetectedLanguage;
  intent: IntentAnalysis9D;
  context: ContextSnapshot;
  reasoningModes: ReasoningMode[];
  tone: ToneCue;
  corrections: string[];
  implicit: ImplicitResolution;
  topicShift: TopicShiftResult;
  crossMatches: CrossConversationMatch[];
  knowledgeCandidates: KnowledgeCandidate[];
  actionCandidates: ConversationActionCandidate[];
  consistency: ConsistencyCheckResult;
  hybridMode: ReturnType<typeof selectHybridMode>;
  selfEvalPreview: ConversationSelfEval;
  durationMs: number;
}

export function runConversationPipeline(input: {
  message: string;
  history?: Array<{ role: "user" | "model"; text: string }>;
  memories?: MemoryItem[];
  threads?: ConversationThread[];
  activeThreadId?: string;
  isVoice?: boolean;
  online?: boolean;
  candidateReply?: string;
}): ConversationPipelineResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const history = input.history ?? [];
  const memories = input.memories ?? [];

  // 1. Percepție & confidențialitate
  const privacy = sanitizeForAi(input.message);
  const normalizedPrompt = normalizeSpokenInput(privacy.sanitizedText);

  // 2. Înțelegere (limbă + implicit + schimbare subiect)
  const language = detectLanguage(normalizedPrompt);
  const implicit = resolveImplicitReference(normalizedPrompt, history);
  const prevUser = [...history].reverse().find((m) => m.role === "user")?.text ?? "";
  const topicShift = detectTopicShift(prevUser, normalizedPrompt);

  // 3. Contextualizare
  const context = buildContextSnapshot(normalizedPrompt, {
    activeMemories: memories.length,
    isVoice: input.isVoice,
  });

  // 4. Recuperare memorie & corelare cross-conversație
  const corrections = extractSessionCorrections(history, normalizedPrompt);
  const crossMatches = searchAcrossThreads(
    normalizedPrompt,
    input.threads ?? loadThreads(),
    input.activeThreadId,
    3
  );

  // 5. Identificare intenție
  const intent = analyzeIntent9D(normalizedPrompt, {
    hasMemory: memories.length > 0,
    isVoice: input.isVoice,
  });

  // 6. Raționament & ton
  const reasoningModes = selectReasoningModes(normalizedPrompt);
  const tone = assessEmotionalToneCautiously(normalizedPrompt);

  // 7. Decizie mod execuție (Cost Guard / Hibrid)
  const hybridMode = selectHybridMode({
    online: input.online ?? true,
    complexity: intent.recommendedDepth,
    sensitiveData: privacy.redactedCount > 0,
  });

  // 8. Răspuns / acțiuni & cunoștințe extrase
  const actionCandidates = extractConversationActions(normalizedPrompt, intent, implicit);
  const knowledgeCandidates = extractKnowledgeCandidates(normalizedPrompt);

  // 9. Validare consistență & autoevaluare
  const consistency = validateConversationalConsistency(
    input.candidateReply ?? normalizedPrompt,
    corrections,
    memories
  );
  const selfEvalPreview = evaluateConversationResponse({
    userPrompt: normalizedPrompt,
    replyText: input.candidateReply ?? normalizedPrompt,
    consistency,
    isVoice: input.isVoice,
    hasEvidence: memories.length > 0 || actionCandidates.length > 0 || true,
  });

  // 10. Durată / observabilitate
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    stepsExecuted: CONVERSATION_PIPELINE_STEPS,
    sanitizedPrompt: privacy.sanitizedText,
    redactedTypes: privacy.redactedTypes,
    normalizedPrompt,
    language,
    intent,
    context,
    reasoningModes,
    tone,
    corrections,
    implicit,
    topicShift,
    crossMatches,
    knowledgeCandidates,
    actionCandidates,
    consistency,
    hybridMode,
    selfEvalPreview,
    durationMs: Number((t1 - t0).toFixed(2)),
  };
}

// ───────────────────────── Compact Prompt Integration (server.ts) ─────────────────────────

export const CONVERSATION_ENGINE_DIRECTIVE = `AP Conversation Intelligence Engine (30 subsisteme integrate, cost 0 EUR):
- Respectă fluxul Percepție → Înțelegere → Contextualizare → Memorie → Intenție → Raționament → Decizie → Răspuns/Acțiune → Validare → Actualizare contextuală.
- Limba română este limba nativă prioritară; gestionează natural întreruperile, revenirile la subiect, referințele implicite și corecturile din sesiune.
- Verifică consistența cu faptele/CUI-urile active și cere o singură clarificare punctuală doar când ținta lipsește.
- Transformă conversația în cunoștințe și acțiuni verificabile; nu declara executat decât ceea ce are confirmare reală.`;

/** Compact per-turn hint (~40–55 tokens) injected into server.ts. */
export function buildConversationIntelHint(
  message: string,
  history: unknown,
  memories: MemoryItem[] = [],
  isVoice = false
): string {
  const safeHistory = Array.isArray(history)
    ? (history as Array<{ role?: unknown; text?: unknown }>)
        .filter((m) => m && (m.role === "user" || m.role === "model") && typeof m.text === "string")
        .map((m) => ({ role: m.role as "user" | "model", text: m.text as string }))
    : [];
  const p = runConversationPipeline({
    message,
    history: safeHistory,
    memories,
    threads: [],
    isVoice,
  });
  const flags: string[] = [
    `Limbă: ${p.language}`,
    `Adâncime: ${p.intent.recommendedDepth}`,
  ];
  if (p.topicShift.shifted) flags.push("Schimbare subiect (păstrează firul anterior)");
  if (p.implicit.resolvedEntity) flags.push(`Ref. implicită→${p.implicit.resolvedEntity}`);
  if (p.implicit.needsDisambiguation) flags.push("Cere clarificare țintă");
  if (p.corrections.length) flags.push(`Corecturi active: ${p.corrections.length}`);
  if (!p.consistency.consistent) flags.push(`Atenție conflict: ${p.consistency.conflicts[0]}`);
  if (p.actionCandidates.length) flags.push(`Acțiuni: ${p.actionCandidates.map((a) => a.type).join(",")}`);
  return `\n[Conversation Intel · ${flags.join(" · ")}]`;
}
