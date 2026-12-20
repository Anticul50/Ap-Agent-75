/**
 * AP AGENT Core Operational Engine (Sections 03, 04, 05, 06, 07, 08, 14, 18, 19, 22, 23).
 *
 * Pure, deterministic, local-first, 0 EUR runtime module that powers:
 * - 9-perspective intent analysis (normalize hesitations/STT glitches, detect ambiguity)
 * - Personal user model built dynamically from real stored memory/tasks/routines/reminders
 * - 20-tier memory coverage report
 * - 15-stage cognitive cycle & 10-step autonomous execution plans
 * - 8-horizon multi-horizon planning & priority scoring
 * - 10-step auto-remediation protocol
 * - 8-tier AP Cost Guard (default 0 EUR extra monthly ceiling) & LOCAL/CLOUD/HYBRID selector
 * - Persistent continuity ledger (prevents lost progress & duplicate actions)
 * - 9-point self-verification audit
 */
import type { MemoryItem, MemoryType, Reminder, Routine, Task } from "../lib/agent-types";

// ──────────────────── 03. Înțelegerea intenției (9 perspective) ────────────────────

export type IntentPerspectiveKey =
  | "semantica"
  | "contextuala"
  | "temporala"
  | "strategica"
  | "operationala"
  | "relationala"
  | "financiara"
  | "tehnica"
  | "comportamentala";

export interface IntentAnalysis9D {
  rawInput: string;
  normalizedInput: string;
  perspectives: Record<IntentPerspectiveKey, string>;
  detectedDomain: string;
  isHypothesis: boolean;
  needsClarification: boolean;
  clarificationReason?: string;
  recommendedDepth: "brief" | "balanced" | "deep";
  confidence: number;
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Curăță ezitările și artefactele uzuale de dictare vocală (ex. „ăăă”, „mmm”, cuvinte dublate). */
export function normalizeSpokenInput(input: string): string {
  return String(input || "")
    .replace(/(?:^|\s)(?:ă+|â+|î+|e+hm+|m+m+|h+m+|păi|gen)(?=\s|$)/giu, " ")
    .replace(/\b(\p{L}+)\s+\1\b/giu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function analyzeIntent9D(
  input: string,
  context: { hasMemory?: boolean; openTasksCount?: number; isVoice?: boolean } = {}
): IntentAnalysis9D {
  const normalizedInput = normalizeSpokenInput(input);
  const f = fold(normalizedInput);

  const isFinancial = /\b(buget|cost|pret|lei|ron|eur|euro|factur|incas|plat|profit|bilant|banca|taxe|tva)/.test(f);
  const isStrategic = /\b(strategi|obiectiv|plan|crestere|piat|risc|swot|compar|decizi|priorit|viitor|termen lung)/.test(f);
  const isTechnical = /\b(cod|api|server|eroar|bug|build|deploy|apk|android|browser|baza de date|pdf|fisier|integr|script)/.test(f);
  const isRelational = /\b(client|partener|echip|firm|director|email|whatsapp|mesaj|intalnir|contact|sun|trimit)/.test(f);
  const isTemporal = /\b(acum|urgent|azi|astazi|maine|poimaine|saptaman|lun[ai]|trimestr|anul|la ora|termen|deadline)/.test(f);
  const isOperational = /\b(adaug|sterg|bifez|caut|descarc|generez|trimit|rulez|fa\b|creeaz|actualizez|deschid|verific)/.test(f);
  const isQuestion = normalizedInput.includes("?") || /\b(ce|cum|unde|cand|de ce|care|cat|exista)\b/.test(f);
  const isHypothesis = /\b(poate|daca|presupun|oare|ma gandesc|ar fi bine|eventual)\b/.test(f);

  const ambiguousShort = f.length > 0 && f.length < 14 && /^(fa asta|rezolva|ajuta|verifica|vezi|asta|continua|da|ok)$/.test(f);
  const needsClarification = ambiguousShort || (isOperational && /\b(trimite|sterge|plateste)\b/.test(f) && f.split(" ").length <= 3);

  const detectedDomain = isTechnical
    ? "tehnic"
    : isFinancial
      ? "financiar"
      : isStrategic
        ? "strategic"
        : isRelational
          ? "relatii_comunicare"
          : isOperational
            ? "executie_operationala"
            : "general";

  const recommendedDepth: "brief" | "balanced" | "deep" =
    isStrategic || (isFinancial && isTechnical) || normalizedInput.length > 160
      ? "deep"
      : normalizedInput.length < 40 && !isQuestion
        ? "brief"
        : "balanced";

  const perspectives: Record<IntentPerspectiveKey, string> = {
    semantica: isQuestion ? "solicitare de informare / analiză" : isOperational ? "solicitare de acțiune directă" : "statement / context general",
    contextuala: context.hasMemory ? `corelabilă cu memoria activă (${context.openTasksCount ?? 0} sarcini deschise)` : "fără istoric extins încă",
    temporala: isTemporal ? "conține ancoră temporală / termen" : "fără termen explicit detectat",
    strategica: isStrategic ? "impact asupra direcției sau obiectivelor" : "impact tactic / punctual",
    operationala: isOperational ? "poate fi transformată în pași executabili" : "nu cere acțiune externă imediată",
    relationala: isRelational ? "implică persoane, clienți sau firme" : "individuală / internă",
    financiara: isFinancial ? "implică bani, buget sau impact de cost" : "fără impact financiar explicit",
    tehnica: isTechnical ? "implică sisteme, cod, API sau documente tehnice" : "non-tehnică",
    comportamentala: context.isVoice ? "intrare vocală (toleranță mărită la ezitări STT)" : isHypothesis ? "explorare / ipoteză neconfirmată" : "intenție directă",
  };

  const confidence = Number(
    Math.min(0.96, Math.max(0.35, 0.62 + (isOperational ? 0.1 : 0) + (isTemporal ? 0.08 : 0) + (isTechnical || isFinancial ? 0.08 : 0) - (needsClarification ? 0.25 : 0))).toFixed(2)
  );

  return {
    rawInput: input,
    normalizedInput,
    perspectives,
    detectedDomain,
    isHypothesis,
    needsClarification,
    ...(needsClarification
      ? { clarificationReason: "Comanda este prea scurtă sau sensibilă (trimitere/ștergere/plată); precizează ținta exactă." }
      : {}),
    recommendedDepth,
    confidence,
  };
}

// ──────────────────── 04. Modelul personal al utilizatorului ────────────────────

export interface PersonalUserModel {
  generatedAt: string;
  preferinte: string[];
  obiective: string[];
  proiecte: string[];
  prioritati: string[];
  stilComunicare: string[];
  rutine: string[];
  competente: string[];
  accesibilitate: string[];
  relatii: string[];
  angajamente: string[];
  decizii: string[];
  termenLung: string[];
  constrangeri: string[];
}

export function buildPersonalUserModel(input: {
  memories: MemoryItem[];
  tasks: Task[];
  routines: Routine[];
  reminders: Reminder[];
}): PersonalUserModel {
  const active = input.memories.filter((m) => !m.validTo && !m.supersededBy);
  const pick = (types: MemoryType[], re?: RegExp) =>
    active
      .filter((m) => types.includes(m.memoryType) || (re ? re.test(fold(`${m.key} ${m.value}`)) : false))
      .map((m) => `${m.key}: ${m.value}`);

  return {
    generatedAt: new Date().toISOString(),
    preferinte: pick(["preferentiala"]),
    obiective: pick(["strategica"], /\b(obiectiv|tinta|scop)\b/),
    proiecte: pick(["de_proiect", "operationala"]),
    prioritati: input.tasks.filter((t) => !t.completed && t.priority === "ridicată").map((t) => t.title),
    stilComunicare: pick(["preferentiala"], /\b(ton|stil|comunicare|limba)\b/),
    rutine: input.routines.filter((r) => r.active).map((r) => `${r.title} (${r.triggerTime}, ${r.days})`),
    competente: pick(["a_competentelor", "procedurala"]),
    accesibilitate: pick(["personala", "preferentiala"], /\b(accesibilitate|voce|talkback|contrast|dizabilit)\b/),
    relatii: pick(["relationala"]),
    angajamente: input.reminders.filter((r) => r.active && !r.fired).map((r) => `${r.title} (${r.remindAt})`),
    decizii: pick(["decizionala"]),
    termenLung: pick(["termen_lung", "strategica"], /\b(202[7-9]|2030|termen lung)\b/),
    constrangeri: pick(["preferentiala", "corectiva"], /\b(nu |buget|limita|restrict|interzis|evita)\b/),
  };
}

// ──────────────────── 05. Cele 20 de niveluri de memorie ────────────────────

export const REQUIRED_20_MEMORY_TIERS: Array<{ id: MemoryType; label: string }> = [
  { id: "senzoriala", label: "01. Memorie senzorială" },
  { id: "imediata", label: "02. Memorie imediată" },
  { id: "de_lucru", label: "03. Memorie de lucru" },
  { id: "conversationala", label: "04. Memorie conversațională" },
  { id: "contextuala", label: "05. Memorie contextuală" },
  { id: "episodica", label: "06. Memorie episodică" },
  { id: "semantica", label: "07. Memorie semantică" },
  { id: "procedurala", label: "08. Memorie procedurală" },
  { id: "prospectiva", label: "09. Memorie prospectivă" },
  { id: "temporala", label: "10. Memorie temporală" },
  { id: "relationala", label: "11. Memorie relațională" },
  { id: "strategica", label: "12. Memorie strategică" },
  { id: "decizionala", label: "13. Memorie decizională" },
  { id: "operationala", label: "14. Memorie operațională" },
  { id: "documentara", label: "15. Memorie documentară" },
  { id: "de_proiect", label: "16. Memorie de proiect" },
  { id: "preferentiala", label: "17. Memorie a preferințelor" },
  { id: "a_erorilor", label: "18. Memorie a erorilor" },
  { id: "a_competentelor", label: "19. Memorie a competențelor" },
  { id: "termen_lung", label: "20. Memorie pe termen lung" },
];

export function memoryTierCoverage(memories: MemoryItem[]) {
  const counts = new Map<string, number>();
  for (const m of memories) {
    if (m.validTo || m.supersededBy) continue;
    counts.set(m.memoryType, (counts.get(m.memoryType) ?? 0) + 1);
  }
  return REQUIRED_20_MEMORY_TIERS.map((tier) => ({
    ...tier,
    count: counts.get(tier.id) ?? 0,
  }));
}

// ──────────────────── 06 & 08. Ciclu cognitiv (15) & Execuție (10) ────────────────────

export const COGNITIVE_STAGES = [
  "PERCEIVE",
  "UNDERSTAND",
  "CONTEXTUALIZE",
  "RETRIEVE",
  "ANALYZE",
  "PLAN",
  "PRIORITIZE",
  "DECIDE",
  "ACT",
  "OBSERVE",
  "VERIFY",
  "CORRECT",
  "LEARN",
  "OPTIMIZE",
  "COMPLETE",
] as const;

export const EXECUTION_STEPS = [
  "Identifică rezultatul final",
  "Identifică resursele disponibile",
  "Verifică permisiunile",
  "Construiește planul",
  "Identifică dependențele",
  "Selectează instrumentele",
  "Execută acțiunile",
  "Verifică efectele",
  "Remediază erorile",
  "Livrează rezultatul",
] as const;

// ──────────────────── 07. Planificare multi-orizont (8 orizonturi) ────────────────────

export type HorizonId =
  | "imediat"
  | "minute"
  | "azi"
  | "saptamana"
  | "luna"
  | "trimestru"
  | "an"
  | "termen_lung";

export const HORIZONS: Array<{ id: HorizonId; label: string }> = [
  { id: "imediat", label: "Imediat" },
  { id: "minute", label: "Următoarele minute" },
  { id: "azi", label: "Ziua curentă" },
  { id: "saptamana", label: "Săptămâna curentă" },
  { id: "luna", label: "Luna curentă" },
  { id: "trimestru", label: "Trimestrul curent" },
  { id: "an", label: "Anul curent" },
  { id: "termen_lung", label: "Termen lung" },
];

export function classifyHorizon(text: string, dueDate?: string, now = new Date()): HorizonId {
  const f = fold(`${text} ${dueDate || ""}`);
  if (/\b(acum|imediat|urgent|critical)\b/.test(f)) return "imediat";
  if (/\b(\d+\s*min|in curand)\b/.test(f)) return "minute";
  if (dueDate) {
    const parsed = new Date(dueDate);
    if (!Number.isNaN(parsed.getTime())) {
      const diffDays = (parsed.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
      if (diffDays <= 0.1) return "imediat";
      if (diffDays <= 1) return "azi";
      if (diffDays <= 7) return "saptamana";
      if (diffDays <= 31) return "luna";
      if (diffDays <= 95) return "trimestru";
      if (diffDays <= 366) return "an";
      return "termen_lung";
    }
  }
  if (/\b(azi|astazi|today)\b/.test(f)) return "azi";
  if (/\b(maine|saptaman)\b/.test(f)) return "saptamana";
  if (/\b(luna|lunar)\b/.test(f)) return "luna";
  if (/\b(trimestr|q[1-4])\b/.test(f)) return "trimestru";
  if (/\b(anul|2026|2027)\b/.test(f)) return "an";
  if (/\b(2028|2029|2030|termen lung|viziune)\b/.test(f)) return "termen_lung";
  return "azi";
}

export interface HorizonItem {
  id: string;
  title: string;
  kind: "task" | "reminder";
  horizon: HorizonId;
  score: number;
}

export function planMultiHorizon(tasks: Task[], reminders: Reminder[], now = new Date()): Record<HorizonId, HorizonItem[]> {
  const out: Record<HorizonId, HorizonItem[]> = {
    imediat: [],
    minute: [],
    azi: [],
    saptamana: [],
    luna: [],
    trimestru: [],
    an: [],
    termen_lung: [],
  };

  for (const t of tasks) {
    if (t.completed) continue;
    const h = classifyHorizon(t.title, t.dueDate, now);
    const score = (t.priority === "ridicată" ? 30 : t.priority === "medie" ? 20 : 10) + (h === "imediat" ? 25 : h === "azi" ? 15 : 5);
    out[h].push({ id: t.id, title: t.title, kind: "task", horizon: h, score });
  }
  for (const r of reminders) {
    if (!r.active || r.fired) continue;
    const h = classifyHorizon(r.title, r.remindAt, now);
    const score = h === "imediat" ? 50 : h === "minute" ? 45 : h === "azi" ? 30 : 15;
    out[h].push({ id: r.id, title: r.title, kind: "reminder", horizon: h, score });
  }
  for (const key of Object.keys(out) as HorizonId[]) {
    out[key].sort((a, b) => b.score - a.score);
  }
  return out;
}

// ──────────────────── 14. Auto-remediere (10 etape) ────────────────────

export const REMEDIATION_STEPS = [
  "DETECT",
  "CLASSIFY",
  "DIAGNOSE",
  "ISOLATE",
  "PRESERVE",
  "REPAIR",
  "RETRY",
  "VALIDATE",
  "RESTORE",
  "DOCUMENT",
] as const;

export interface RemediationPlan {
  errorClass: "network" | "timeout" | "quota" | "auth" | "input" | "unknown";
  steps: typeof REMEDIATION_STEPS;
  strategy: string;
  shouldRetrySameMethod: boolean;
  fallbackAction: string;
  documentedAt: string;
}

export function runAutoRemediationProtocol(errorMessage: string): RemediationPlan {
  const f = fold(errorMessage);
  let errorClass: RemediationPlan["errorClass"] = "unknown";
  let strategy = "izolare și comutare la metodă alternativă verificabilă";
  let shouldRetrySameMethod = false;
  let fallbackAction = "comută la motorul local determinist sau salvează în coada offline";

  if (/429|quota|limit|buget|cost/.test(f)) {
    errorClass = "quota";
    strategy = "oprește apelul comercial și trece imediat pe nivel gratuit / local";
    fallbackAction = "mod LOCAL determinist (0 EUR)";
  } else if (/timeout|timed out|abort|504|503/.test(f)) {
    errorClass = "timeout";
    strategy = "un singur retry cu timeout extins, apoi fallback";
    shouldRetrySameMethod = true;
    fallbackAction = "cere versiune compactă sau folosește cache-ul local";
  } else if (/401|403|auth|token|permission|permisiun/.test(f)) {
    errorClass = "auth";
    strategy = "nu repeta apelul; cere re-autentificare sau permisiunea lipsă";
    fallbackAction = "continuă cu datele locale și notifică utilizatorul";
  } else if (/offline|network|fetch|econn|dns/.test(f)) {
    errorClass = "network";
    strategy = "păstrează cererea în coada offline pentru sincronizare ulterioară";
    fallbackAction = "răspunde din memoria și cache-ul local";
  } else if (/400|invalid|lips|minim/.test(f)) {
    errorClass = "input";
    strategy = "validează și corectează parametrii înainte de reîncercare";
    fallbackAction = "cere utilizatorului doar parametrul lipsă";
  }

  return {
    errorClass,
    steps: REMEDIATION_STEPS,
    strategy,
    shouldRetrySameMethod,
    fallbackAction,
    documentedAt: new Date().toISOString(),
  };
}

// ──────────────────── 18 & 19. AP Cost Guard (8 niveluri) & Mod Hibrid ────────────────────

export const COST_GUARD_TIERS = [
  { rank: 1, id: "local", label: "Procesare locală (dispozitiv)" },
  { rank: 2, id: "installed_model", label: "Modele instalate local" },
  { rank: 3, id: "open_source", label: "Biblioteci open-source" },
  { rank: 4, id: "existing_resources", label: "Resurse existente" },
  { rank: 5, id: "free_services", label: "Servicii gratuite" },
  { rank: 6, id: "paid_subscriptions", label: "Abonamente deja achitate" },
  { rank: 7, id: "promo_credits", label: "Credite promoționale" },
  { rank: 8, id: "commercial_authorized", label: "Servicii comerciale autorizate" },
] as const;

export type HybridMode = "LOCAL" | "CLOUD" | "HYBRID";

export interface HybridDecision {
  mode: HybridMode;
  selectedTier: (typeof COST_GUARD_TIERS)[number];
  targetExtraCostEur: number;
  reason: string;
}

export function selectHybridMode(params: {
  online: boolean;
  complexity: "brief" | "balanced" | "deep";
  sensitiveData?: boolean;
  batteryLow?: boolean;
  extraBudgetAuthorized?: boolean;
  localModelReady?: boolean;
}): HybridDecision {
  if (!params.online) {
    return {
      mode: "LOCAL",
      selectedTier: params.localModelReady ? COST_GUARD_TIERS[1] : COST_GUARD_TIERS[0],
      targetExtraCostEur: 0,
      reason: "Fără conexiune la internet: rulez local (Offline First).",
    };
  }
  if (params.sensitiveData) {
    return {
      mode: "LOCAL",
      selectedTier: COST_GUARD_TIERS[0],
      targetExtraCostEur: 0,
      reason: "Date sensibile detectate: procesare locală prioritară (Privacy by Design).",
    };
  }
  if (params.batteryLow && params.complexity === "deep") {
    return {
      mode: "CLOUD",
      selectedTier: COST_GUARD_TIERS[4],
      targetExtraCostEur: 0,
      reason: "Baterie redusă și sarcină complexă: deleg la nivel gratuit/existent pe server.",
    };
  }
  if (params.complexity === "brief") {
    return {
      mode: "LOCAL",
      selectedTier: COST_GUARD_TIERS[0],
      targetExtraCostEur: 0,
      reason: "Comandă scurtă: rezolvare deterministă locală cu cost 0 EUR.",
    };
  }
  if (params.extraBudgetAuthorized && params.complexity === "deep") {
    return {
      mode: "HYBRID",
      selectedTier: COST_GUARD_TIERS[7],
      targetExtraCostEur: 0,
      reason: "Analiză profundă cu acord explicit pentru resurse comerciale, combinată cu verificări locale.",
    };
  }
  return {
    mode: "HYBRID",
    selectedTier: COST_GUARD_TIERS[4],
    targetExtraCostEur: 0,
    reason: "Mod hibrid implicit (obiectiv 0 EUR cost suplimentar lunar): local + servicii gratuite/existente.",
  };
}

// ──────────────────── 22. Continuitate și persistență ────────────────────

export interface ContinuityRecord {
  id: string;
  objective: string;
  context: string;
  horizon: HorizonId;
  state: "planificat" | "in_executie" | "verificat" | "blocat" | "finalizat";
  progressPct: number;
  intermediateResults: string[];
  dependencies: string[];
  errors: string[];
  decisions: string[];
  nextAction: string;
  lastSyncedAt: string;
}

const CONTINUITY_KEY = "ap_agent_continuity_v1";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadContinuityRecords(): ContinuityRecord[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(CONTINUITY_KEY) || "[]");
    return Array.isArray(raw) ? (raw as ContinuityRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveContinuityRecord(rec: ContinuityRecord): ContinuityRecord[] {
  const existing = loadContinuityRecords();
  const byId = new Map<string, ContinuityRecord>(existing.map((r) => [r.id, r]));
  byId.set(rec.id, { ...rec, lastSyncedAt: new Date().toISOString() });
  const next = Array.from(byId.values()).slice(-50);
  try {
    safeStorage()?.setItem(CONTINUITY_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function createExecutionRecord(objective: string, context = ""): ContinuityRecord {
  const id = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    objective: objective.trim(),
    context,
    horizon: classifyHorizon(objective),
    state: "planificat",
    progressPct: 10,
    intermediateResults: [],
    dependencies: [],
    errors: [],
    decisions: [],
    nextAction: EXECUTION_STEPS[0],
    lastSyncedAt: new Date().toISOString(),
  };
}

export function reconstructContext(): {
  activeRecords: ContinuityRecord[];
  resumeSuggestion: string | null;
} {
  const all = loadContinuityRecords();
  const activeRecords = all.filter((r) => r.state !== "finalizat");
  const resumeSuggestion = activeRecords.length
    ? `Poți relua „${activeRecords[0]!.objective}” (pas următor: ${activeRecords[0]!.nextAction}).`
    : null;
  return { activeRecords, resumeSuggestion };
}

// ──────────────────── 23. Autoverificare (9 criterii) ────────────────────

export interface SelfVerificationResult {
  passed: boolean;
  score: number;
  checks: Array<{ id: string; question: string; ok: boolean }>;
}

export function selfVerifyOutcome(input: {
  understoodIntent: boolean;
  usedRelevantInfo: boolean;
  choseRightMethod: boolean;
  alignedWithGoal: boolean;
  actuallyExecuted: boolean;
  hasVerifiableEvidence: boolean;
  noContradictions: boolean;
  canImprove: boolean;
  authorizedStepsRemaining: boolean;
}): SelfVerificationResult {
  const checks = [
    { id: "intent", question: "Am înțeles corect solicitarea?", ok: input.understoodIntent },
    { id: "info", question: "Am folosit informațiile relevante disponibile?", ok: input.usedRelevantInfo },
    { id: "method", question: "Am ales metoda potrivită?", ok: input.choseRightMethod },
    { id: "goal", question: "Am respectat obiectivul utilizatorului?", ok: input.alignedWithGoal },
    { id: "executed", question: "Am executat efectiv acțiunea?", ok: input.actuallyExecuted },
    { id: "evidence", question: "Există dovezi verificabile ale rezultatului?", ok: input.hasVerifiableEvidence },
    { id: "consistency", question: "Lipsesc erorile și contradicțiile?", ok: input.noContradictions },
    { id: "improve", question: "Rezultatul este optimizat pentru context?", ok: !input.canImprove },
    { id: "remaining", question: "Toți pașii autorizați au fost încheiați?", ok: !input.authorizedStepsRemaining },
  ];
  const criticalOk = input.understoodIntent && input.actuallyExecuted && input.hasVerifiableEvidence && input.noContradictions;
  const score = Number((checks.filter((c) => c.ok).length / checks.length).toFixed(2));
  return { passed: criticalOk, score, checks };
}
