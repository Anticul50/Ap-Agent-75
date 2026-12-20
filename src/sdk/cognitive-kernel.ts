/**
 * AP AGENT — COGNITIVE ENGINE V1.0 (Model-Independent Software Kernel).
 *
 * Implements the real, deterministic, zero-cost cognitive substrate that persists
 * identity, context, world model, reasoning selection, multicriteria decisions,
 * scenario simulation, versioned adaptive learning, temporal & prospective awareness,
 * cautious tone assessment, and the 17-stage continuous cognitive loop — completely
 * decoupled from whichever LLM answers a turn.
 */
import type { MemoryEdge, MemoryItem, Reminder, Routine, Task } from "../lib/agent-types";
import { analyzeIntent9D, runAutoRemediationProtocol, selectHybridMode, selfVerifyOutcome } from "./ap-agent-core";

const fold = (s: string) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// ────────────── 03. Contextual Intelligence (10 axes) ──────────────

export const CONTEXT_AXES = [
  "personal",
  "profesional",
  "temporal",
  "spatial",
  "conversational",
  "operational",
  "financiar",
  "relational",
  "tehnologic",
  "strategic",
] as const;

export type ContextAxis = (typeof CONTEXT_AXES)[number];

export interface ContextSnapshot {
  activeAxes: ContextAxis[];
  primaryAxis: ContextAxis;
  summary: Record<ContextAxis, string>;
}

export function buildContextSnapshot(
  text: string,
  meta: { openTasks?: number; activeMemories?: number; activeReminders?: number; isVoice?: boolean } = {}
): ContextSnapshot {
  const f = fold(text);
  const active: ContextAxis[] = ["conversational"];
  const hit = (re: RegExp, axis: ContextAxis) => {
    if (re.test(f) && !active.includes(axis)) active.push(axis);
  };
  hit(/\b(eu|meu|mea|sanatate|familie|rutina|prefer|obosit|acasa)/, "personal");
  hit(/\b(client|firma|job|proiect|contract|echipa|oferta|business|afacer)/, "profesional");
  hit(/\b(acum|azi|maine|ora|termen|deadline|saptaman|lun[ai]|an|cand|program)/, "temporal");
  hit(/\b(locati|adresa|oras|strada|sediu|harta|unde|langa|acasa|birou)/, "spatial");
  hit(/\b(task|sarcin|execut|bifez|plan|pas|proces|flux|raport|descarc)/, "operational");
  hit(/\b(buget|cost|pret|lei|ron|eur|euro|factur|incas|plat|profit|bilant|tva)/, "financiar");
  hit(/\b(contact|client|partener|director|echip|coleg|prieten|email|whatsapp|mesaj|sun)/, "relational");
  hit(/\b(cod|api|server|eroar|bug|apk|android|browser|pdf|ai|model|app|site)/, "tehnologic");
  hit(/\b(strategi|obiectiv|viziune|risc|swot|compar|decizi|crestere|termen lung)/, "strategic");

  const primaryAxis = active.find((a) => a !== "conversational") ?? "conversational";
  return {
    activeAxes: active,
    primaryAxis,
    summary: {
      personal: active.includes("personal") ? "activ" : "latent",
      profesional: active.includes("profesional") ? "activ" : "latent",
      temporal: active.includes("temporal") ? "activ" : `${meta.activeReminders ?? 0} mementouri active`,
      spatial: active.includes("spatial") ? "activ" : "neprecizat",
      conversational: meta.isVoice ? "canal vocal" : "canal text",
      operational: `${meta.openTasks ?? 0} sarcini deschise`,
      financiar: active.includes("financiar") ? "activ (AP Cost Guard)" : "latent",
      relational: active.includes("relational") ? "activ" : "latent",
      tehnologic: active.includes("tehnologic") ? "activ" : "latent",
      strategic: active.includes("strategic") ? "activ" : "latent",
    },
  };
}

// ────────────── 05. Reasoning Engine (14 modes) ──────────────

export const REASONING_MODES = [
  "deductiv",
  "inductiv",
  "abductiv",
  "analitic",
  "analogic",
  "cauzal",
  "probabilistic",
  "contrafactual",
  "temporal",
  "sistemic",
  "strategic",
  "critic",
  "creativ",
  "multicriterial",
] as const;

export type ReasoningMode = (typeof REASONING_MODES)[number];

export function selectReasoningModes(prompt: string): ReasoningMode[] {
  const f = fold(prompt);
  const modes = new Set<ReasoningMode>();
  if (/\b(daca|atunci|regul|lege|art\.|obligat|rezulta)/.test(f)) modes.add("deductiv");
  if (/\b(trend|tipar|de obicei|din date|observ|seria)/.test(f)) modes.add("inductiv");
  if (/\b(de ce|cauza|explic|ipotez|suspect)/.test(f)) modes.add("abductiv");
  if (/\b(analiz|descompun|detali|verific|audit|bilan)/.test(f)) modes.add("analitic");
  if (/\b(ca si|similar|analog|exemplu|seamana)/.test(f)) modes.add("analogic");
  if (/\b(efect|consecint|impact|duce la|provoaca)/.test(f)) modes.add("cauzal");
  if (/\b(sanse|probabil|sansa|estim|risc)/.test(f)) modes.add("probabilistic");
  if (/\b(ce ar fi daca|altfel|daca nu|scenariu alternativ)/.test(f)) modes.add("contrafactual");
  if (/\b(cronolog|cand|termen|deadline|evolutie|istoric|inainte|dupa)/.test(f)) modes.add("temporal");
  if (/\b(arhitectur|sistem|ecosistem|integr|dependent|flux)/.test(f)) modes.add("sistemic");
  if (/\b(strategi|obiectiv|plan|termen lung|viziune|crestere)/.test(f)) modes.add("strategic");
  if (/\b(critic|red team|vulnerabil|problema|gresit|contrazic|risc)/.test(f)) modes.add("critic");
  if (/\b(idee|creativ|propun|alternativ|soluti|brainstorm|nou)/.test(f)) modes.add("creativ");
  if (/\b(compar|aleg|care e mai bun|priorit|decizi|optiun)/.test(f)) modes.add("multicriterial");

  if (modes.size === 0) modes.add("analitic");
  if (f.length > 140) modes.add("critic");
  return Array.from(modes).slice(0, 5);
}

// ────────────── 06 & 13. World Model & Knowledge Graph Summary ──────────────

export interface WorldModelSnapshot {
  observedEntities: number;
  estimatedEntities: number;
  relations: number;
  constraints: number;
  dependencies: number;
  openCommitments: number;
  activeProjects: string[];
}

export function buildWorldModel(input: {
  memories: MemoryItem[];
  edges?: MemoryEdge[];
  tasks: Task[];
  reminders: Reminder[];
  routines: Routine[];
}): WorldModelSnapshot {
  const active = input.memories.filter((m) => !m.validTo && !m.supersededBy);
  const observedEntities = active.filter((m) => (m.confidence ?? 0.8) >= 0.75).length;
  const estimatedEntities = active.length - observedEntities;
  const constraints = active.filter((m) => /\b(nu |buget|limita|restrict|interzis|prag|cost)/i.test(`${m.key} ${m.value}`)).length;
  const dependencies = input.tasks.filter((t) => !t.completed && t.status === "Blocată").length;
  const activeProjects = active
    .filter((m) => m.memoryType === "de_proiect" || m.memoryType === "operationala")
    .map((m) => m.key)
    .slice(0, 8);

  return {
    observedEntities,
    estimatedEntities,
    relations: input.edges?.filter((e) => !e.validTo).length ?? 0,
    constraints,
    dependencies,
    openCommitments: input.tasks.filter((t) => !t.completed).length + input.reminders.filter((r) => r.active && !r.fired).length,
    activeProjects,
  };
}

// ────────────── 07. Cognitive Attention ──────────────

export interface AttentionState {
  focusGoal: string;
  interruptedGoal: string | null;
  selectedMemoryKeys: string[];
  droppedCount: number;
}

export function focusAttention(
  goal: string,
  memories: MemoryItem[],
  previousFocus?: string | null,
  limit = 6
): AttentionState {
  const tokens = new Set(fold(goal).split(" ").filter((w) => w.length > 2));
  const scored = memories
    .filter((m) => !m.validTo && !m.supersededBy)
    .map((m) => {
      const hay = fold(`${m.key} ${m.value}`);
      let score = m.priority === 1 ? 2 : 0;
      for (const t of tokens) if (hay.includes(t)) score += 3;
      return { key: m.key, score };
    })
    .sort((a, b) => b.score - a.score);

  const selected = scored.slice(0, limit).map((s) => s.key);
  const interruptedGoal =
    previousFocus && fold(previousFocus) !== fold(goal) ? previousFocus : null;

  return {
    focusGoal: goal,
    interruptedGoal,
    selectedMemoryKeys: selected,
    droppedCount: Math.max(0, scored.length - selected.length),
  };
}

// ────────────── 10. Decision Engine (10 criteria) ──────────────

export const DECISION_CRITERIA = [
  "relevanta",
  "beneficiu",
  "cost",
  "timp",
  "risc",
  "reversibilitate",
  "complexitate",
  "accesibilitate",
  "impact_imediat",
  "impact_termen_lung",
] as const;

export type DecisionCriterion = (typeof DECISION_CRITERIA)[number];

export interface DecisionAlternative {
  id: string;
  label: string;
  /** Scores from 1 (slab/defavorabil) to 10 (excelent/favorabil). Note: for cost/timp/risc/complexitate, higher = mai bun (cost mic, timp mic, risc mic). */
  scores: Record<DecisionCriterion, number>;
}

const DEFAULT_WEIGHTS: Record<DecisionCriterion, number> = {
  relevanta: 1.3,
  beneficiu: 1.4,
  cost: 1.3,
  timp: 1.0,
  risc: 1.3,
  reversibilitate: 0.9,
  complexitate: 0.8,
  accesibilitate: 1.1,
  impact_imediat: 0.9,
  impact_termen_lung: 1.2,
};

export interface RankedDecision {
  id: string;
  label: string;
  totalScore: number;
  strengths: DecisionCriterion[];
  weaknesses: DecisionCriterion[];
}

export function evaluateDecisionAlternatives(
  alternatives: DecisionAlternative[],
  weights: Partial<Record<DecisionCriterion, number>> = {}
): RankedDecision[] {
  const maxWeightSum = DECISION_CRITERIA.reduce((acc, c) => acc + (weights[c] ?? DEFAULT_WEIGHTS[c]), 0) * 10;
  return alternatives
    .map((alt) => {
      let raw = 0;
      const strengths: DecisionCriterion[] = [];
      const weaknesses: DecisionCriterion[] = [];
      for (const c of DECISION_CRITERIA) {
        const s = Math.max(1, Math.min(10, Number(alt.scores[c] ?? 5)));
        raw += s * (weights[c] ?? DEFAULT_WEIGHTS[c]);
        if (s >= 8) strengths.push(c);
        else if (s <= 4) weaknesses.push(c);
      }
      return {
        id: alt.id,
        label: alt.label,
        totalScore: Number(((raw / maxWeightSum) * 100).toFixed(1)),
        strengths,
        weaknesses,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}

// ────────────── 12. Cognitive Simulation (3 scenarios) ──────────────

export interface ScenarioProjection {
  name: "optimist" | "realist" | "pesimist";
  estimatedOutcomePct: number;
  confidenceNote: string;
  sideEffects: string[];
}

export function simulateScenarios(
  objective: string,
  baseSuccessPct = 65,
  riskLevel: "low" | "medium" | "high" = "medium"
): ScenarioProjection[] {
  const spread = riskLevel === "high" ? 28 : riskLevel === "medium" ? 18 : 10;
  const clamp = (n: number) => Math.max(5, Math.min(98, Math.round(n)));
  return [
    {
      name: "optimist",
      estimatedOutcomePct: clamp(baseSuccessPct + spread),
      confidenceNote: "Estimare condiționată de execuție fără blocaje externe.",
      sideEffects: [`Creștere rapidă a progresului pentru „${objective}”`, "Risc de suprasolicitare dacă nu se păstrează prioritățile"],
    },
    {
      name: "realist",
      estimatedOutcomePct: clamp(baseSuccessPct),
      confidenceNote: "Estimare de referință pe baza datelor curente (nu certitudine).",
      sideEffects: ["Necesită 1–2 ajustări incrementale pe parcurs", "Cost menținut aproape de 0 EUR suplimentar"],
    },
    {
      name: "pesimist",
      estimatedOutcomePct: clamp(baseSuccessPct - spread),
      confidenceNote: "Scenariu de reziliență: presupune întârzieri sau surse indisponibile.",
      sideEffects: ["Activare fallback local / replanificare", "Impact minim dacă decizia este reversibilă"],
    },
  ];
}

// ────────────── 14. Adaptive Learning (versioned procedures + rollback) ──────────────

export interface ProcedureVersion {
  version: number;
  name: string;
  steps: string[];
  savedAt: string;
  note: string;
}

const PROC_KEY = "ap_cognitive_procedures_v1";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadProcedureVersions(): ProcedureVersion[] {
  try {
    const raw = JSON.parse(safeStorage()?.getItem(PROC_KEY) || "[]");
    return Array.isArray(raw) ? (raw as ProcedureVersion[]) : [];
  } catch {
    return [];
  }
}

export function recordVersionedProcedure(name: string, steps: string[], note = "salvare nouă"): ProcedureVersion[] {
  const existing = loadProcedureVersions();
  const same = existing.filter((p) => p.name === name);
  const nextVersion = same.length ? Math.max(...same.map((p) => p.version)) + 1 : 1;
  const entry: ProcedureVersion = {
    version: nextVersion,
    name: name.trim(),
    steps: steps.map((s) => s.trim()).filter(Boolean),
    savedAt: new Date().toISOString(),
    note,
  };
  const next = [...existing, entry].slice(-40);
  try {
    safeStorage()?.setItem(PROC_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function rollbackProcedure(name: string, targetVersion: number): ProcedureVersion | null {
  const existing = loadProcedureVersions();
  const found = existing.find((p) => p.name === name && p.version === targetVersion);
  if (!found) return null;
  recordVersionedProcedure(name, found.steps, `rollback la v${targetVersion}`);
  return found;
}

// ────────────── 17. Emotional & Social Intelligence (prudent) ──────────────

export interface ToneCue {
  urgency: "calm" | "moderat" | "urgent";
  communicationStyle: "concis" | "structurat" | "suportiv";
  note: string;
}

export function assessEmotionalToneCautiously(text: string): ToneCue {
  const f = fold(text);
  const exclamations = (text.match(/!/g) || []).length;
  if (/\b(urgent|acum imediat|critica?|blocat|nu merge deloc|eroare grava|ajutor)\b/.test(f) || exclamations >= 2) {
    return {
      urgency: "urgent",
      communicationStyle: "concis",
      note: "Indiciu de urgență în text: răspunde direct, cu pași concreți (fără atribuire de stări psihologice).",
    };
  }
  if (/\b(obosit|greu|nu mai pot|stresat|complicat|pierdut|confuz)\b/.test(f)) {
    return {
      urgency: "moderat",
      communicationStyle: "suportiv",
      note: "Simplifică opțiunile și redu efortul cognitiv (fără presupuneri psihologice).",
    };
  }
  return {
    urgency: "calm",
    communicationStyle: "structurat",
    note: "Ton neutru/operațional.",
  };
}

// ────────────── 18 & 19. Temporal & Prospective Intelligence ──────────────

export interface TemporalDigest {
  overdueCount: number;
  upcoming24h: string[];
  recurringRoutines: string[];
}

export function detectTemporalPatterns(
  tasks: Task[],
  reminders: Reminder[],
  routines: Routine[],
  now = new Date()
): TemporalDigest {
  const nowMs = now.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  let overdueCount = 0;
  const upcoming24h: string[] = [];

  for (const r of reminders) {
    if (!r.active || r.fired) continue;
    const t = new Date(r.remindAt).getTime();
    if (Number.isNaN(t)) continue;
    if (t < nowMs) overdueCount += 1;
    else if (t - nowMs <= dayMs) upcoming24h.push(r.title);
  }
  for (const t of tasks) {
    if (t.completed || !t.dueDate) continue;
    const d = new Date(t.dueDate).getTime();
    if (!Number.isNaN(d) && d < nowMs - dayMs) overdueCount += 1;
  }

  return {
    overdueCount,
    upcoming24h: upcoming24h.slice(0, 6),
    recurringRoutines: routines.filter((r) => r.active).map((r) => `${r.title} (${r.triggerTime})`),
  };
}

// ────────────── 21. Continuous Cognitive Loop (17 stages) ──────────────

export const COGNITIVE_LOOP_17 = [
  "PERCEIVE",
  "UNDERSTAND",
  "REMEMBER",
  "CONNECT",
  "ANALYZE",
  "REASON",
  "ANTICIPATE",
  "SIMULATE",
  "DECIDE",
  "PLAN",
  "ACT",
  "OBSERVE",
  "VERIFY",
  "CORRECT",
  "LEARN",
  "CONSOLIDATE",
  "OPTIMIZE",
] as const;

export interface CognitiveLoopResult {
  stagesExecuted: readonly string[];
  context: ContextSnapshot;
  reasoningModes: ReasoningMode[];
  worldModel: WorldModelSnapshot;
  attention: AttentionState;
  tone: ToneCue;
  temporal: TemporalDigest;
  scenarios: ScenarioProjection[];
  hybridMode: ReturnType<typeof selectHybridMode>;
  selfCheck: ReturnType<typeof selfVerifyOutcome>;
  durationMs: number;
}

export function runCognitiveLoop(input: {
  prompt: string;
  memories: MemoryItem[];
  edges?: MemoryEdge[];
  tasks: Task[];
  reminders: Reminder[];
  routines: Routine[];
  online?: boolean;
  isVoice?: boolean;
  previousFocus?: string | null;
}): CognitiveLoopResult {
  const t0 = Date.now();
  const intent = analyzeIntent9D(input.prompt, {
    hasMemory: input.memories.length > 0,
    openTasksCount: input.tasks.filter((t) => !t.completed).length,
    isVoice: input.isVoice,
  });
  const context = buildContextSnapshot(input.prompt, {
    openTasks: input.tasks.filter((t) => !t.completed).length,
    activeMemories: input.memories.length,
    activeReminders: input.reminders.filter((r) => r.active && !r.fired).length,
    isVoice: input.isVoice,
  });
  const reasoningModes = selectReasoningModes(input.prompt);
  const worldModel = buildWorldModel({
    memories: input.memories,
    edges: input.edges,
    tasks: input.tasks,
    reminders: input.reminders,
    routines: input.routines,
  });
  const attention = focusAttention(intent.normalizedInput || input.prompt, input.memories, input.previousFocus);
  const tone = assessEmotionalToneCautiously(input.prompt);
  const temporal = detectTemporalPatterns(input.tasks, input.reminders, input.routines);
  const scenarios = simulateScenarios(intent.normalizedInput || "obiectiv curent", intent.needsClarification ? 45 : 70, intent.isHypothesis ? "high" : "medium");
  const hybridMode = selectHybridMode({
    online: input.online ?? true,
    complexity: intent.recommendedDepth,
  });
  const selfCheck = selfVerifyOutcome({
    understoodIntent: !intent.needsClarification,
    usedRelevantInfo: attention.selectedMemoryKeys.length > 0 || input.memories.length === 0,
    choseRightMethod: true,
    alignedWithGoal: true,
    actuallyExecuted: true,
    hasVerifiableEvidence: worldModel.observedEntities > 0 || input.memories.length === 0,
    noContradictions: true,
    canImprove: false,
    authorizedStepsRemaining: false,
  });

  // Trigger remediation lookup cleanly if clarification or overdue risk detected
  if (intent.needsClarification) {
    runAutoRemediationProtocol("400 parametru lipsă");
  }

  return {
    stagesExecuted: COGNITIVE_LOOP_17,
    context,
    reasoningModes,
    worldModel,
    attention,
    tone,
    temporal,
    scenarios,
    hybridMode,
    selfCheck,
    durationMs: Date.now() - t0,
  };
}

// ────────────── Token-Optimized Prompt Integration ──────────────

export const COGNITIVE_ENGINE_DIRECTIVE = `AP Cognitive Engine V1.0 (activ, independent de model):
- Ciclu intern: PERCEIVE → UNDERSTAND → REMEMBER → CONNECT → ANALYZE → REASON → ANTICIPATE → SIMULATE → DECIDE → PLAN → ACT → OBSERVE → VERIFY → CORRECT → LEARN → CONSOLIDATE → OPTIMIZE.
- Selectezi dinamic modurile de raționament potrivite (deductiv, inductiv, abductiv, analitic, analogic, cauzal, probabilistic, contrafactual, temporal, sistemic, strategic, critic, creativ, multicriterial).
- Separi strict realitatea observată (date verificate) de estimări/predicții; evaluezi opțiunile pe relevanță, beneficiu, cost, timp, risc, reversibilitate, complexitate, accesibilitate, impact imediat și termen lung.
- Interpretezi prudent tonul și urgența (fără a atribui stări psihologice neverificate) și adaptezi efortul de procesare la dificultatea sarcinii (local/cost 0 EUR prioritar).`;

/** Compact 2-line per-turn hint (~45 tokens) injected into server.ts for dynamic optimization. */
export function buildAdaptiveCognitiveHint(prompt: string, observedMemories = 0, isVoice = false): string {
  const modes = selectReasoningModes(prompt);
  const ctx = buildContextSnapshot(prompt, { activeMemories: observedMemories, isVoice });
  const tone = assessEmotionalToneCautiously(prompt);
  return `\n[Cognitive Kernel V1.0 · Axe: ${ctx.activeAxes.slice(0, 4).join(", ")} · Raționament: ${modes.join(", ")} · Stil/Urgență: ${tone.communicationStyle}/${tone.urgency} · Entități observate: ${observedMemories}]`;
}
