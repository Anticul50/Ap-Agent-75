import React, { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Shield, Activity, Compass, Layers, CheckCircle2, Cpu, Brain, MessageSquare, Trash2, Network, Database, BookOpen, Sparkles } from "lucide-react";
import type { MemoryEdge, MemoryItem, Reminder, Routine, Task } from "../lib/agent-types";
import {
  analyzeIntent9D,
  buildPersonalUserModel,
  COGNITIVE_STAGES,
  COST_GUARD_TIERS,
  createExecutionRecord,
  EXECUTION_STEPS,
  HORIZONS,
  loadContinuityRecords,
  memoryTierCoverage,
  planMultiHorizon,
  reconstructContext,
  runAutoRemediationProtocol,
  saveContinuityRecord,
  selectHybridMode,
  selfVerifyOutcome,
  type ContinuityRecord,
} from "../sdk/ap-agent-core";
import {
  COGNITIVE_LOOP_17,
  evaluateDecisionAlternatives,
  loadProcedureVersions,
  REASONING_MODES,
  recordVersionedProcedure,
  rollbackProcedure,
  runCognitiveLoop,
  type ProcedureVersion,
} from "../sdk/cognitive-kernel";
import {
  clearRecoveryCheckpoint,
  CONVERSATION_PIPELINE_STEPS,
  CONVERSATION_SUBSYSTEMS_30,
  createThread,
  deleteThread,
  exportThreadJson,
  loadConversationFeedback,
  loadRecoveryCheckpoint,
  loadThreads,
  recordConversationFeedback,
  runConversationPipeline,
  searchAcrossThreads,
  type ConversationFeedbackEntry,
  type ConversationThread,
  type RecoveryCheckpoint,
} from "../sdk/conversation-intelligence";
import {
  collectAuthorizedEnvironmentalAndSpatialContext,
  CONTEXT_PIPELINE_13,
  CONTEXT_SUBSYSTEMS_40,
  createContextSnapshot,
  exportEncryptedContext,
  loadContextGraph,
  loadContextSnapshots,
  runContextPipeline,
  saveContextGraph,
  selfHealContextGraph,
  upsertContextNode,
  type ContextGraphSnapshot,
  type UniversalContextGraph,
} from "../sdk/context-intelligence";
import {
  bridgeMemoryToContextGraph,
  buildVoiceMemoryRecall,
  createMemoryBackupSnapshot,
  exportMemoriesOpenJson,
  getActiveSensoryBuffer,
  loadUniversalMemories,
  MEMORY_LEVELS_12,
  MEMORY_SUBSYSTEMS_50,
  runMemoryConsolidationCycle,
  toUniversalMemoryObject,
  type UniversalMemoryObject,
} from "../sdk/memory-intelligence";
import {
  analyzeRepositoryFilesToKnowledge,
  buildVoiceKnowledgeAnswer,
  exportKnowledgeJsonLd,
  ingestScientificPapers,
  KNOWLEDGE_SUBSYSTEMS_60,
  loadKnowledgeDomains,
  loadKnowledgeStore,
  runKnowledgeLearningCycle,
  saveKnowledgeStore,
  seedLegalKnowledgeFromCatalog,
  type UniversalKnowledgeObject,
} from "../sdk/knowledge-intelligence";
import {
  ApResearchRuntime,
  buildResearchGraph,
  DEFAULT_EXECUTION_PROFILES,
  loadAllResearchObjects,
  RESEARCH_CAPABILITIES_70,
  RESEARCH_RED_TEAM_20,
  runControlledResearchPipeline,
  runResearchBenchmarkSuite,
  saveResearchObject,
  type APUniversalResearchObject,
  type ResearchBenchmarkMetrics,
  type ResearchProfileId,
} from "../sdk/research-intelligence";
import {
  authorizeCreativeExecution,
  CREATIVE_AUTONOMY_LEVELS,
  CREATIVE_CAPABILITIES_35,
  CREATIVE_RED_TEAM_20,
  exportCreativeOutcomeJsonLd,
  loadAllCreativeOutcomes,
  loadCreativeMemory,
  promoteApprovedCreativeOutcomeToKnowledge,
  rollbackCreativeOutcome,
  runControlledCreativeCycle,
  saveCreativeOutcome,
  transitionCreativeState,
  type CreativeAutonomyLevel,
  type CreativeOutcome,
} from "../sdk/creative-intelligence";
import { buildOperationalUiMap, type OperationalUiMap } from "../lib/ui-map";
import { downloadBlob } from "../lib/doc-export";

interface ApAgentControlViewProps {
  memories: MemoryItem[];
  memoryEdges?: MemoryEdge[];
  tasks: Task[];
  routines: Routine[];
  reminders: Reminder[];
  messages?: Array<{ role: "user" | "model"; text: string }>;
  onBackHome: () => void;
}

export function ApAgentControlView({
  memories,
  memoryEdges = [],
  tasks,
  routines,
  reminders,
  messages = [],
  onBackHome,
}: ApAgentControlViewProps) {
  const [intentInput, setIntentInput] = useState("");
  const [remediationErr, setRemediationErr] = useState("");
  const [uiMap, setUiMap] = useState<OperationalUiMap | null>(null);
  const [newObjective, setNewObjective] = useState("");
  const [records, setRecords] = useState<ContinuityRecord[]>(() => loadContinuityRecords());
  const [online] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [procName, setProcName] = useState("");
  const [procStep, setProcStep] = useState("");
  const [procedures, setProcedures] = useState<ProcedureVersion[]>(() => loadProcedureVersions());
  const [threads, setThreads] = useState<ConversationThread[]>(() => loadThreads());
  const [newThreadTitle, setNewThreadTitle] = useState("");
  const [crossQuery, setCrossQuery] = useState("");
  const [recovery, setRecovery] = useState<RecoveryCheckpoint | null>(() => loadRecoveryCheckpoint());
  const [feedbackLog, setFeedbackLog] = useState<ConversationFeedbackEntry[]>(() => loadConversationFeedback());
  const [showSubsystems, setShowSubsystems] = useState(false);
  const [ctxGraph, setCtxGraph] = useState<UniversalContextGraph>(() => loadContextGraph());
  const [ctxSnapshots, setCtxSnapshots] = useState<ContextGraphSnapshot[]>(() => loadContextSnapshots());
  const [newProjectLabel, setNewProjectLabel] = useState("");
  const [newProjectDomain, setNewProjectDomain] = useState<"profesional" | "personal">("profesional");
  const [ctxStatusNote, setCtxStatusNote] = useState("");
  const [showContextSubsystems, setShowContextSubsystems] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [umoExtra, setUmoExtra] = useState<UniversalMemoryObject[]>(() => loadUniversalMemories());
  const [memNote, setMemNote] = useState("");
  const [memRecallQuery, setMemRecallQuery] = useState("");
  const [showMemorySubsystems, setShowMemorySubsystems] = useState(false);
  const [knowledgeStore, setKnowledgeStore] = useState<UniversalKnowledgeObject[]>(() => loadKnowledgeStore());
  const [knowledgeQuery, setKnowledgeQuery] = useState("");
  const [knowledgeNote, setKnowledgeNote] = useState("");
  const [knowledgeBusy, setKnowledgeBusy] = useState(false);
  const [showKnowledgeSubsystems, setShowKnowledgeSubsystems] = useState(false);
  const [sensoryCount, setSensoryCount] = useState(() => getActiveSensoryBuffer().length);
  const [researchList, setResearchList] = useState<APUniversalResearchObject[]>(() => loadAllResearchObjects());
  const [researchObjective, setResearchObjective] = useState("");
  const [researchProfile, setResearchProfile] = useState<ResearchProfileId>("standard");
  const [researchMode, setResearchMode] = useState<"hybrid" | "local">("hybrid");
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchNote, setResearchNote] = useState("");
  const [benchmarkMetrics, setBenchmarkMetrics] = useState<ResearchBenchmarkMetrics | null>(null);
  const [showResearchMatrix, setShowResearchMatrix] = useState(false);
  const [creativeList, setCreativeList] = useState<CreativeOutcome[]>(() => loadAllCreativeOutcomes());
  const [creativeObjective, setCreativeObjective] = useState("");
  const [creativeLevel, setCreativeLevel] = useState<CreativeAutonomyLevel>("L2");
  const [creativeProject, setCreativeProject] = useState("default-project");
  const [creativeMode, setCreativeMode] = useState<"hybrid" | "local">("hybrid");
  const [creativeBusy, setCreativeBusy] = useState(false);
  const [creativeNote, setCreativeNote] = useState("");
  const [creativeHumanApproved, setCreativeHumanApproved] = useState(false);
  const [showCreativeMatrix, setShowCreativeMatrix] = useState(false);

  useEffect(() => {
    const refreshFromSync = () => {
      setThreads(loadThreads());
      setRecovery(loadRecoveryCheckpoint());
      setFeedbackLog(loadConversationFeedback());
      setCtxGraph(loadContextGraph());
      setCtxSnapshots(loadContextSnapshots());
      setUmoExtra(loadUniversalMemories());
      setKnowledgeStore(loadKnowledgeStore());
      setSensoryCount(getActiveSensoryBuffer().length);
      setResearchList(loadAllResearchObjects());
      setCreativeList(loadAllCreativeOutcomes());
    };
    window.addEventListener("ap-state-synced", refreshFromSync);
    return () => window.removeEventListener("ap-state-synced", refreshFromSync);
  }, []);

  const userModel = useMemo(
    () => buildPersonalUserModel({ memories, tasks, routines, reminders }),
    [memories, tasks, routines, reminders]
  );

  const tiers = useMemo(() => memoryTierCoverage(memories), [memories]);
  const populatedTiers = tiers.filter((t) => t.count > 0).length;

  const horizons = useMemo(() => planMultiHorizon(tasks, reminders), [tasks, reminders]);

  const intentResult = useMemo(
    () =>
      intentInput.trim()
        ? analyzeIntent9D(intentInput, {
            hasMemory: memories.length > 0,
            openTasksCount: tasks.filter((t) => !t.completed).length,
          })
        : null,
    [intentInput, memories.length, tasks]
  );

  const hybrid = useMemo(
    () =>
      selectHybridMode({
        online,
        complexity: intentResult?.recommendedDepth || "balanced",
      }),
    [online, intentResult?.recommendedDepth]
  );

  const remediation = useMemo(
    () => (remediationErr.trim() ? runAutoRemediationProtocol(remediationErr) : null),
    [remediationErr]
  );

  const continuity = useMemo(() => reconstructContext(), [records]);

  const sampleVerify = useMemo(
    () =>
      selfVerifyOutcome({
        understoodIntent: Boolean(intentResult ? !intentResult.needsClarification : true),
        usedRelevantInfo: memories.length > 0,
        choseRightMethod: true,
        alignedWithGoal: true,
        actuallyExecuted: records.some((r) => r.state === "finalizat" || r.state === "verificat"),
        hasVerifiableEvidence: true,
        noContradictions: true,
        canImprove: false,
        authorizedStepsRemaining: records.some((r) => r.state === "planificat" || r.state === "in_executie"),
        // Arătăm doar verificările care chiar au la bază date; restul nu se pot măsura aici.
      }).checks.filter((c) => ["intent", "info", "executed", "remaining"].includes(c.id)),
    [intentResult, memories.length, records]
  );

  const cognitive = useMemo(
    () =>
      runCognitiveLoop({
        prompt: intentInput.trim() || "Verifică prioritățile, riscurile și continuitatea operațională",
        memories,
        edges: memoryEdges,
        tasks,
        reminders,
        routines,
        online,
      }),
    [intentInput, memories, memoryEdges, tasks, reminders, routines, online]
  );

  const convPipeline = useMemo(
    () =>
      runConversationPipeline({
        message: intentInput.trim() || messages[messages.length - 1]?.text || "Continuă analiza priorităților",
        history: messages.slice(-12),
        memories,
        threads,
        online,
      }),
    [intentInput, messages, memories, threads, online]
  );

  const crossResults = useMemo(
    () => (crossQuery.trim() ? searchAcrossThreads(crossQuery, threads) : []),
    [crossQuery, threads]
  );

  const subsystemCounts = useMemo(() => {
    const counts = { testat: 0, integrat: 0, partial: 0, implementat: 0, neimplementat: 0 };
    for (const s of CONVERSATION_SUBSYSTEMS_30) counts[s.status] += 1;
    return counts;
  }, []);

  const ctxPipeline = useMemo(
    () =>
      runContextPipeline({
        prompt: intentInput.trim() || messages[messages.length - 1]?.text || "Starea curentă a proiectelor active",
        graph: ctxGraph,
        memories,
        online,
      }),
    [intentInput, messages, ctxGraph, memories, online]
  );

  const ctxCounts = useMemo(() => {
    const counts = { testat: 0, integrat: 0, partial: 0, implementat: 0, neimplementat: 0 };
    for (const s of CONTEXT_SUBSYSTEMS_40) counts[s.status] += 1;
    return counts;
  }, []);

  const unifiedMemories = useMemo(() => {
    const byId = new Map<string, UniversalMemoryObject>();
    for (const m of memories) byId.set(m.id, toUniversalMemoryObject(m, memoryEdges));
    for (const u of umoExtra) if (!byId.has(u.id)) byId.set(u.id, u);
    return Array.from(byId.values());
  }, [memories, memoryEdges, umoExtra]);

  const memCounts = useMemo(() => {
    const counts = { testat: 0, integrat: 0, partial: 0, implementat: 0, neimplementat: 0 };
    for (const s of MEMORY_SUBSYSTEMS_50) counts[s.status] += 1;
    return counts;
  }, []);

  const memLevelCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of MEMORY_LEVELS_12) map[l.id] = 0;
    for (const u of unifiedMemories) map[u.level] = (map[u.level] ?? 0) + 1;
    return map;
  }, [unifiedMemories]);

  const memBridge = useMemo(
    () => bridgeMemoryToContextGraph(unifiedMemories, ctxGraph),
    [unifiedMemories, ctxGraph]
  );

  const memRecallText = useMemo(
    () => (memRecallQuery.trim() ? buildVoiceMemoryRecall(unifiedMemories, memRecallQuery) : ""),
    [unifiedMemories, memRecallQuery]
  );

  const knowledgeCounts = useMemo(() => {
    const counts = { testat: 0, integrat: 0, partial: 0, implementat: 0, neimplementat: 0 };
    for (const s of KNOWLEDGE_SUBSYSTEMS_60) counts[s.status] += 1;
    return counts;
  }, []);

  const knowledgeDomains = useMemo(() => loadKnowledgeDomains(), [knowledgeStore.length]);
  const knowledgeDomainsCount = knowledgeDomains.length;
  const activeKnowledgeDomainsCount = useMemo(() => {
    const active = new Set(knowledgeStore.filter((k) => !k.archived).map((k) => k.domain));
    return knowledgeDomains.filter((d) => active.has(d)).length;
  }, [knowledgeDomains, knowledgeStore]);
  const knowledgeCoveragePct =
    knowledgeDomainsCount > 0 ? Math.round((activeKnowledgeDomainsCount / knowledgeDomainsCount) * 100) : 0;

  const voiceKnowledgeText = useMemo(
    () => (knowledgeQuery.trim() ? buildVoiceKnowledgeAnswer(knowledgeStore, knowledgeQuery) : ""),
    [knowledgeStore, knowledgeQuery]
  );

  const sampleDecision = useMemo(
    () =>
      evaluateDecisionAlternatives([
        {
          id: "local-first",
          label: "Mod Local / Hibrid (0 EUR)",
          scores: {
            relevanta: 9, beneficiu: 8, cost: 10, timp: 9, risc: 9,
            reversibilitate: 10, complexitate: 8, accesibilitate: 9, impact_imediat: 8, impact_termen_lung: 9,
          },
        },
        {
          id: "cloud-only",
          label: "Cloud comercial dedicat",
          scores: {
            relevanta: 8, beneficiu: 9, cost: 3, timp: 7, risc: 5,
            reversibilitate: 6, complexitate: 5, accesibilitate: 8, impact_imediat: 9, impact_termen_lung: 6,
          },
        },
      ]),
    []
  );

  const exportPersonalModel = () => {
    const blob = new Blob([JSON.stringify(userModel, null, 2)], { type: "application/json" });
    downloadBlob(blob, `ap-agent-model-personal-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const addObjective = (e: React.FormEvent) => {
    e.preventDefault();
    const obj = newObjective.trim();
    if (obj.length < 3) return;
    const rec = createExecutionRecord(obj, `${tasks.filter((t) => !t.completed).length} sarcini active`);
    setRecords(saveContinuityRecord(rec));
    setNewObjective("");
  };

  const advanceRecord = (rec: ContinuityRecord) => {
    const nextPct = Math.min(100, rec.progressPct + 25);
    const nextState: ContinuityRecord["state"] = nextPct >= 100 ? "finalizat" : "in_executie";
    const stepIdx = Math.min(EXECUTION_STEPS.length - 1, Math.floor((nextPct / 100) * (EXECUTION_STEPS.length - 1)));
    setRecords(
      saveContinuityRecord({
        ...rec,
        progressPct: nextPct,
        state: nextState,
        nextAction: nextState === "finalizat" ? "Obiectiv finalizat" : EXECUTION_STEPS[stepIdx]!,
      })
    );
  };

  return (
    <div className="flex-1 w-full grid grid-cols-1 xl:grid-cols-2 gap-5 py-4 items-start content-start [&>*]:min-w-0">
      <div className="col-span-full flex items-center justify-between border-b border-purple-900/30 pb-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-purple-400" />
            <span>Centru AP AGENT</span>
          </h2>
          <p className="text-xs text-purple-300/70">
            Execuție locală reală pentru cele 25 de secțiuni: intenție 9D, profil personal, 20 niveluri de memorie, orizonturi, Cost Guard, hibrid, continuitate și hartă DOM.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[44px] px-2 text-xs text-purple-400 hover:text-white"
        >
          Înapoi
        </button>
      </div>

      {/* 18 & 19. Cost Guard & Hybrid Mode */}
      <section aria-label="Mod hibrid și AP Cost Guard" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-400" />
            <span>Mod Hibrid &amp; AP Cost Guard</span>
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 font-semibold">
            {hybrid.mode} · Țintă {hybrid.targetExtraCostEur} EUR/lună
          </span>
        </div>
        <p className="text-xs text-slate-300">
          Nivel selectat: <strong className="text-white">{hybrid.selectedTier.rank}. {hybrid.selectedTier.label}</strong> — {hybrid.reason}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
          {COST_GUARD_TIERS.map((t) => (
            <div
              key={t.id}
              className={`px-2.5 py-1.5 rounded-lg border ${
                t.id === hybrid.selectedTier.id
                  ? "bg-purple-900/50 border-purple-400 text-white font-semibold"
                  : "bg-[#1a1533] border-purple-900/40 text-purple-200/80"
              }`}
            >
              {t.rank}. {t.label}
            </div>
          ))}
        </div>
      </section>

      {/* 03. Analizor intenție 9D */}
      <section aria-label="Analizor intenție 9 perspective" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Compass className="w-4 h-4 text-purple-400" />
          <span>Înțelegerea intenției (9 perspective)</span>
        </h3>
        <input
          type="text"
          value={intentInput}
          onChange={(e) => setIntentInput(e.target.value)}
          placeholder="Scrie o comandă (ex: ăăă caută firma 14399840 și fă un buget pentru luna asta)..."
          aria-label="Comandă de analizat pe 9 perspective"
          className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 text-sm text-white focus:outline-hidden focus:border-purple-400"
        />
        {intentResult && (
          <div className="flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <span className="px-2.5 py-1 rounded-full bg-purple-950 border border-purple-600/40 text-purple-200">
                Domeniu: {intentResult.detectedDomain}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-purple-950 border border-purple-600/40 text-purple-200">
                Adâncime: {intentResult.recommendedDepth}
              </span>
              {intentResult.needsClarification && (
                <span className="px-2.5 py-1 rounded-full bg-amber-950 border border-amber-500/40 text-amber-200">
                  Cere clarificare
                </span>
              )}
            </div>
            <p className="text-slate-300">Normalizat: <em>„{intentResult.normalizedInput}”</em></p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {Object.entries(intentResult.perspectives).map(([k, v]) => (
                <div key={k} className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2">
                  <div className="font-semibold text-purple-300 capitalize">{k}</div>
                  <div className="text-slate-200">{v}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 04. Modelul personal & export */}
      <section aria-label="Modelul personal al utilizatorului" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white">Modelul personal ({memories.length} intrări active)</h3>
          <button
            type="button"
            onClick={exportPersonalModel}
            className="min-h-[44px] px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportă JSON</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Preferințe</div><div className="text-white font-bold">{userModel.preferinte.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Obiective</div><div className="text-white font-bold">{userModel.obiective.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Proiecte</div><div className="text-white font-bold">{userModel.proiecte.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Rutine active</div><div className="text-white font-bold">{userModel.rutine.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Priorități ridicate</div><div className="text-white font-bold">{userModel.prioritati.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Relații</div><div className="text-white font-bold">{userModel.relatii.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Angajamente</div><div className="text-white font-bold">{userModel.angajamente.length}</div></div>
          <div className="bg-[#1a1533] rounded-lg p-2.5"><div className="text-purple-300">Decizii</div><div className="text-white font-bold">{userModel.decizii.length}</div></div>
        </div>
      </section>

      {/* 05. Cele 20 de niveluri de memorie */}
      <section aria-label="Cele 20 de niveluri de memorie" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-purple-400" />
            <span>Arhitectura memoriei (20 niveluri)</span>
          </h3>
          <span className="text-xs text-purple-200">{populatedTiers}/20 populate</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-1.5 text-xs">
          {tiers.map((tier) => (
            <div
              key={tier.id}
              className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${
                tier.count > 0
                  ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-100"
                  : "bg-[#1a1533] border-purple-900/40 text-slate-300"
              }`}
            >
              <span className="truncate">{tier.label}</span>
              <span className="font-bold shrink-0">{tier.count}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 07. Planificare multi-orizont */}
      <section aria-label="Planificare multi-orizont" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <h3 className="text-sm font-bold text-white">Planificare multi-orizont (8 niveluri)</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {HORIZONS.map((h) => (
            <div key={h.id} className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5 flex flex-col gap-1">
              <div className="flex justify-between font-semibold text-purple-200">
                <span>{h.label}</span>
                <span>{horizons[h.id].length}</span>
              </div>
              {horizons[h.id].slice(0, 2).map((it) => (
                <div key={it.id} className="text-xs text-slate-300 truncate">• {it.title}</div>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* 06, 08, 22, 23. Continuitate, ciclu cognitiv & autoverificare */}
      <section aria-label="Continuitate și execuție autonomă" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Activity className="w-4 h-4 text-purple-400" />
          <span>Continuitate, execuție (10 pași) &amp; ciclu cognitiv (15 etape)</span>
        </h3>
        <p className="text-xs text-purple-300/80 break-words">
          {COGNITIVE_STAGES.join(" → ")}
        </p>
        {continuity.resumeSuggestion && (
          <p className="text-xs text-sky-200 bg-sky-950/40 border border-sky-500/40 px-3 py-2 rounded-xl">
            {continuity.resumeSuggestion}
          </p>
        )}
        <form onSubmit={addObjective} className="flex gap-2">
          <input
            type="text"
            value={newObjective}
            onChange={(e) => setNewObjective(e.target.value)}
            placeholder="Obiectiv nou persistent..."
            className="flex-1 min-w-[12rem] min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-sm text-white"
          />
          <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold">
            Salvează
          </button>
        </form>
        {records.length > 0 && (
          <ul className="flex flex-col gap-2 text-xs">
            {records.slice().reverse().slice(0, 8).map((r) => (
              <li key={r.id} className="bg-[#1a1533] border border-purple-900/40 rounded-xl p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{r.objective}</div>
                  <div className="text-purple-300/80">
                    {r.state} · {r.progressPct}% · Următorul pas: {r.nextAction}
                  </div>
                </div>
                {r.state !== "finalizat" && (
                  <button
                    type="button"
                    onClick={() => advanceRecord(r)}
                    className="min-h-[44px] px-3 rounded-lg border border-purple-500/50 text-purple-100 hover:bg-purple-900/40 shrink-0"
                  >
                    +25%
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-purple-900/40 pt-3">
          <div className="text-xs font-semibold text-white mb-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Verificare din datele tale: {sampleVerify.filter((c) => c.ok).length} din {sampleVerify.length} îndeplinite</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-xs">
            {sampleVerify.map((c) => (
              <div key={c.id} className={`px-2 py-1 rounded-md ${c.ok ? "bg-emerald-950/40 text-emerald-200" : "bg-amber-950/40 text-amber-200"}`}>
                {c.ok ? "✓" : "○"} {c.question}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 14. Simulator protocol auto-remediere */}
      <section aria-label="Protocol auto-remediere" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <h3 className="text-sm font-bold text-white">Auto-remediere (10 etape)</h3>
        <input
          type="text"
          value={remediationErr}
          onChange={(e) => setRemediationErr(e.target.value)}
          placeholder="Tastează o eroare (ex: HTTP 429 quota, timeout, 401 token, offline)..."
          aria-label="Eroare pentru diagnosticare auto-remediere"
          className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 text-sm text-white"
        />
        {remediation && (
          <div className="text-xs bg-[#1a1533] border border-purple-900/40 rounded-xl p-3 flex flex-col gap-1">
            <div><strong className="text-purple-300">Clasă:</strong> {remediation.errorClass}</div>
            <div><strong className="text-purple-300">Strategie:</strong> {remediation.strategy}</div>
            <div><strong className="text-purple-300">Fallback:</strong> {remediation.fallbackAction}</div>
            <div className="text-xs text-slate-400 mt-1">{remediation.steps.join(" → ")}</div>
          </div>
        )}
      </section>

      {/* Cognitive Engine V1.0 (Independent de modelul AI) */}
      <section aria-label="AP Cognitive Engine V1.0" className="bg-[#120f24] border border-purple-700/50 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Brain className="w-4 h-4 text-fuchsia-400" />
            <span>AP Cognitive Engine V1.0</span>
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-fuchsia-950/50 border border-fuchsia-500/40 text-fuchsia-200 font-semibold">
            Independent de LLM · {cognitive.durationMs} ms
          </span>
        </div>
        <p className="text-xs text-purple-300/85 break-words">
          Ciclu continuu (17 etape): {COGNITIVE_LOOP_17.join(" → ")}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Entități observate</div>
            <div className="text-white font-bold">{cognitive.worldModel.observedEntities}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Estimate</div>
            <div className="text-white font-bold">{cognitive.worldModel.estimatedEntities}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Relații graf</div>
            <div className="text-white font-bold">{cognitive.worldModel.relations}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Constrângeri</div>
            <div className="text-white font-bold">{cognitive.worldModel.constraints}</div>
          </div>
        </div>
        <div className="text-xs text-slate-200 flex flex-wrap gap-1.5">
          {REASONING_MODES.map((m) => (
            <span
              key={m}
              className={`px-2 py-0.5 rounded-md border text-xs ${
                cognitive.reasoningModes.includes(m)
                  ? "bg-purple-700/50 border-purple-400 text-white font-semibold"
                  : "bg-[#1a1533] border-purple-900/40 text-purple-300/70"
              }`}
            >
              {m}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          {(
            [
              ["Sarcini deschise", tasks.filter((t) => !t.completed).length, ""],
              ["Restante", cognitive.temporal.overdueCount, "sarcini și mementouri cu termenul trecut"],
              ["În următoarele 24 de ore", cognitive.temporal.upcoming24h.length, cognitive.temporal.upcoming24h.join(", ")],
            ] as const
          ).map(([name, count, note]) => (
            <div key={name} className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5">
              <div className="flex justify-between gap-2 font-semibold text-white">
                <span>{name}</span>
                <span>{count}</span>
              </div>
              {note && <p className="text-xs text-purple-300/80 mt-1 break-words">{note}</p>}
            </div>
          ))}
        </div>
        <p className="text-xs text-purple-200">Pentru șanse calculate din cifrele tale, scrie-i Aurei: „ce șanse am să…”.</p>
        <div className="text-xs bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5 flex flex-col gap-1">
          <div className="font-semibold text-purple-200">Exemplu de decizie pe 10 criterii, cu note alese de mână</div>
          {sampleDecision.map((d, i) => (
            <div key={d.id} className="flex justify-between text-slate-200">
              <span>{i + 1}. {d.label}</span>
              <span className="font-bold">{d.totalScore}/100</span>
            </div>
          ))}
        </div>
        <form
          className="flex flex-col sm:flex-row sm:flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!procName.trim() || !procStep.trim()) return;
            setProcedures(recordVersionedProcedure(procName, procStep.split(";").map((x) => x.trim())));
            setProcStep("");
          }}
        >
          <input
            type="text"
            value={procName}
            onChange={(e) => setProcName(e.target.value)}
            placeholder="Nume procedură învățată..."
            className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white sm:w-48"
          />
          <input
            type="text"
            value={procStep}
            onChange={(e) => setProcStep(e.target.value)}
            placeholder="Pași separați prin ;"
            className="flex-1 min-w-[12rem] min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
          />
          <button type="submit" className="min-h-[44px] px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold">
            Salvează v+1
          </button>
        </form>
        {procedures.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-xs">
            {procedures.slice().reverse().slice(0, 5).map((p, idx) => (
              <li key={`${p.name}-${p.version}-${idx}`} className="flex items-center justify-between bg-[#1a1533] px-3 py-1.5 rounded-lg">
                <span className="text-slate-200 truncate"><strong>{p.name}</strong> v{p.version} ({p.note}): {p.steps.join(" → ")}</span>
                {p.version > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      rollbackProcedure(p.name, p.version - 1);
                      setProcedures(loadProcedureVersions());
                    }}
                    className="text-purple-300 hover:text-white underline shrink-0 ml-2"
                  >
                    Rollback v{p.version - 1}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Conversation Intelligence Engine (30 subsisteme) */}
      <section aria-label="Conversation Intelligence Engine" className="bg-[#120f24] border border-cyan-800/50 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            <span>Conversation Intelligence Engine (30 subsisteme)</span>
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-cyan-950/50 border border-cyan-500/40 text-cyan-200 font-semibold">
            Flux 10 etape · {convPipeline.durationMs} ms · {convPipeline.language.toUpperCase()}
          </span>
        </div>
        <p className="text-xs text-cyan-200/80 break-words">
          {CONVERSATION_PIPELINE_STEPS.join(" → ")}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-cyan-300">Testate</div>
            <div className="text-white font-bold">{subsystemCounts.testat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-cyan-300">Integrate</div>
            <div className="text-white font-bold">{subsystemCounts.integrat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-amber-300">Parțiale</div>
            <div className="text-white font-bold">{subsystemCounts.partial}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Fire locale</div>
            <div className="text-white font-bold">{threads.length}</div>
          </div>
        </div>
        <div className="text-xs bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5 flex flex-wrap gap-2 text-slate-200">
          <span>Consistență: <strong className={convPipeline.consistency.consistent ? "text-emerald-300" : "text-amber-300"}>{convPipeline.consistency.consistent ? "OK" : "Conflict detectat"}</strong></span>
          <span>· Subiect schimbat: <strong>{convPipeline.topicShift.shifted ? "Da" : "Nu"}</strong></span>
          {convPipeline.implicit.resolvedEntity && (
            <span>· Ref. implicită: <strong>{convPipeline.implicit.resolvedEntity}</strong></span>
          )}
          {convPipeline.actionCandidates.length > 0 && (
            <span>· Acțiuni propuse: <strong>{convPipeline.actionCandidates.map((a) => a.type).join(", ")}</strong></span>
          )}
        </div>
        {recovery && (
          <div className="text-xs bg-sky-950/40 border border-sky-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 text-sky-100">
            <span className="truncate">Recuperare disponibilă: <strong>{recovery.topic}</strong> — {recovery.lastUserPrompt.slice(0, 80)}</span>
            <button
              type="button"
              onClick={() => {
                clearRecoveryCheckpoint();
                setRecovery(null);
              }}
              className="text-xs underline shrink-0 hover:text-white"
            >
              Șterge
            </button>
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newThreadTitle.trim()) return;
            createThread(newThreadTitle);
            setThreads(loadThreads());
            setNewThreadTitle("");
          }}
        >
          <input
            type="text"
            value={newThreadTitle}
            onChange={(e) => setNewThreadTitle(e.target.value)}
            placeholder="Creează un fir nou de conversație (multi-thread)..."
            aria-label="Titlu fir conversație nou"
            className="flex-1 min-w-[12rem] min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
          />
          <button type="submit" className="min-h-[44px] px-3 rounded-xl bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-semibold">
            Adaugă fir
          </button>
        </form>
        {threads.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-xs">
            {threads.slice().reverse().slice(0, 5).map((t) => (
              <li key={t.id} className="bg-[#1a1533] border border-purple-900/40 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-slate-200 truncate"><strong>{t.title}</strong> ({t.messages.length} mesaje)</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const json = exportThreadJson(t.id);
                      if (json) downloadBlob(new Blob([json], { type: "application/json" }), `ap-fir-${t.id}.json`);
                    }}
                    className="text-cyan-300 hover:text-white underline"
                  >
                    JSON
                  </button>
                  <button
                    type="button"
                    aria-label={`Șterge firul ${t.title}`}
                    onClick={() => setThreads(deleteThread(t.id))}
                    className="text-rose-300 hover:text-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <input
          type="text"
          value={crossQuery}
          onChange={(e) => setCrossQuery(e.target.value)}
          placeholder="Căutare cross-conversație în firele locale..."
          aria-label="Căutare între firele de conversație"
          className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
        />
        {crossResults.length > 0 && (
          <div className="text-xs bg-[#1a1533] rounded-lg p-2.5 flex flex-col gap-1 text-slate-200">
            {crossResults.map((r) => (
              <div key={r.threadId}>• <strong>{r.threadTitle}</strong>: {r.snippet}</div>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-purple-300">Feedback învățare ({feedbackLog.length}):</span>
            <button
              type="button"
              onClick={() => setFeedbackLog(recordConversationFeedback({ rating: "pozitiv", note: "Răspuns util" }))}
              className="px-2 py-1 rounded-md bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/60"
            >
              Util
            </button>
            <button
              type="button"
              onClick={() => setFeedbackLog(recordConversationFeedback({ rating: "corectie", note: "Necesită ajustare" }))}
              className="px-2 py-1 rounded-md bg-amber-950/60 border border-amber-500/40 text-amber-200 hover:bg-amber-900/60"
            >
              Corectură
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowSubsystems((v) => !v)}
            className="text-xs text-cyan-300 hover:text-white underline"
          >
            {showSubsystems ? "Ascunde matricea 30 subsisteme" : "Arată matricea 30 subsisteme"}
          </button>
        </div>
        {showSubsystems && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs max-h-72 overflow-y-auto pr-1">
            {CONVERSATION_SUBSYSTEMS_30.map((s) => (
              <div
                key={s.id}
                className={`p-2 rounded-lg border ${
                  s.status === "testat"
                    ? "bg-emerald-950/30 border-emerald-600/40 text-emerald-100"
                    : s.status === "partial"
                      ? "bg-amber-950/30 border-amber-600/40 text-amber-100"
                      : "bg-[#1a1533] border-purple-900/40 text-slate-200"
                }`}
              >
                <div className="flex justify-between gap-2 font-semibold">
                  <span className="truncate">{s.id}. {s.name}</span>
                  <span className="uppercase text-xs shrink-0">{s.status}</span>
                </div>
                <div className="text-xs text-slate-300/90 mt-0.5">{s.note}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Context Intelligence Engine (40 subsisteme) */}
      <section aria-label="Context Intelligence Engine" className="bg-[#120f24] border border-indigo-700/50 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Network className="w-4 h-4 text-indigo-400" />
            <span>Context Intelligence Engine (40 subsisteme)</span>
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-950/60 border border-indigo-500/40 text-indigo-200 font-semibold">
            APS-CTX-v1 · {ctxPipeline.durationMs} ms · {ctxPipeline.domain}
          </span>
        </div>
        <p className="text-xs text-indigo-200/80 break-words">
          {CONTEXT_PIPELINE_13.join(" → ")}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-indigo-300">Testate</div>
            <div className="text-white font-bold">{ctxCounts.testat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-indigo-300">Integrate</div>
            <div className="text-white font-bold">{ctxCounts.integrat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-amber-300">Parțiale</div>
            <div className="text-white font-bold">{ctxCounts.partial}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Graf (noduri / relații)</div>
            <div className="text-white font-bold">{ctxGraph.nodes.length} / {ctxGraph.edges.length}</div>
          </div>
        </div>
        <div className="text-xs bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5 flex flex-wrap gap-2 text-slate-200">
          <span>Niveluri active: <strong>{ctxPipeline.runtimeLevels.join(", ")}</strong></span>
          <span>· Mediu: <strong>{ctxPipeline.device.dayPeriod} ({ctxPipeline.device.timezone})</strong></span>
          {ctxPipeline.device.networkEffectiveType && (
            <span>· Rețea: <strong>{ctxPipeline.device.networkEffectiveType}</strong></span>
          )}
          {ctxPipeline.device.spatial && (
            <span>· GPS autorizat: <strong>{ctxPipeline.device.spatial.latitude}, {ctxPipeline.device.spatial.longitude}</strong></span>
          )}
          <span>· Conflicte: <strong className={ctxPipeline.conflicts.length ? "text-amber-300" : "text-emerald-300"}>{ctxPipeline.conflicts.length}</strong></span>
          <span>· Instantanee: <strong>{ctxSnapshots.length}</strong></span>
          {ctxPipeline.detectedProject && (
            <span>· Proiect detectat: <strong>{ctxPipeline.detectedProject.label}</strong></span>
          )}
        </div>
        <form
          className="flex flex-col sm:flex-row sm:flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newProjectLabel.trim()) return;
            const id = `proj-${Date.now()}`;
            const updated = saveContextGraph(
              upsertContextNode(ctxGraph, {
                id,
                kind: "proiect",
                domain: newProjectDomain,
                label: newProjectLabel.trim(),
                value: `Proiect ${newProjectDomain} creat în Context Graph`,
                provenance: "utilizator",
                state: "activ",
                confidence: 1,
                sensitivity: newProjectDomain === "personal" ? "confidential" : "intern",
                accessRules: ["*"],
              })
            );
            setCtxGraph(updated);
            setNewProjectLabel("");
            setCtxStatusNote(`Adăugat proiect „${newProjectLabel.trim()}”.`);
          }}
        >
          <input
            type="text"
            value={newProjectLabel}
            onChange={(e) => setNewProjectLabel(e.target.value)}
            placeholder="Proiect nou în Context Graph..."
            aria-label="Nume proiect contextual nou"
            className="flex-1 min-w-[12rem] min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
          />
          <select
            value={newProjectDomain}
            onChange={(e) => setNewProjectDomain(e.target.value as "profesional" | "personal")}
            aria-label="Domeniu proiect contextual"
            className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
          >
            <option value="profesional">Profesional</option>
            <option value="personal">Personal</option>
          </select>
          <button type="submit" className="min-h-[44px] px-3 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-semibold">
            Adaugă
          </button>
        </form>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              createContextSnapshot(ctxGraph, "snapshot manual");
              setCtxSnapshots(loadContextSnapshots());
              setCtxStatusNote("Instantaneu contextual salvat.");
            }}
            className="px-3 py-1.5 rounded-lg border border-indigo-500/40 text-indigo-200 hover:bg-indigo-900/40"
          >
            Salvează snapshot
          </button>
          <button
            type="button"
            onClick={() => {
              const report = selfHealContextGraph(ctxGraph);
              setCtxGraph(saveContextGraph(report.graph));
              setCtxStatusNote(report.repaired ? `Reparat: ${report.issues.join(" ")}` : "Graful contextual este coerent.");
            }}
            className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/40"
          >
            Self-heal graf
          </button>
          <button
            type="button"
            onClick={async () => {
              const res = await collectAuthorizedEnvironmentalAndSpatialContext(ctxGraph);
              setCtxGraph(res.graph);
              setCtxStatusNote(
                res.snapshot.spatial
                  ? `Mediu + GPS actualizate (${res.snapshot.spatial.latitude}, ${res.snapshot.spatial.longitude}).`
                  : `Mediu actualizat (${res.snapshot.dayPeriod}, ${res.snapshot.timezone}); GPS cere permisiunea „Locație” din Setări → Dispozitiv.`
              );
            }}
            className="px-3 py-1.5 rounded-lg border border-sky-500/40 text-sky-200 hover:bg-sky-900/40"
          >
            Actualizează mediu / GPS
          </button>
          <input
            type="password"
            value={exportPassphrase}
            onChange={(e) => setExportPassphrase(e.target.value)}
            placeholder="Parolă export criptat (min 4)"
            aria-label="Parolă pentru export criptat AES-256-GCM"
            className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-lg px-2.5 text-xs text-white w-44"
          />
          <button
            type="button"
            onClick={async () => {
              if (exportPassphrase.length < 4) {
                setCtxStatusNote("Introdu o parolă de minim 4 caractere pentru export AES-256-GCM.");
                return;
              }
              const enc = await exportEncryptedContext(ctxGraph, exportPassphrase);
              downloadBlob(new Blob([enc], { type: "application/json" }), `ap-context-graph-${new Date().toISOString().slice(0, 10)}.enc.json`);
              setCtxStatusNote("Graf exportat criptat (AES-256-GCM).");
            }}
            className="px-3 py-1.5 rounded-lg border border-purple-500/40 text-purple-200 hover:bg-purple-900/40"
          >
            Export criptat
          </button>
          <button
            type="button"
            onClick={() => setShowContextSubsystems((v) => !v)}
            className="ml-auto text-xs text-indigo-300 hover:text-white underline"
          >
            {showContextSubsystems ? "Ascunde matricea 40 subsisteme" : "Arată matricea 40 subsisteme"}
          </button>
        </div>
        {ctxStatusNote && <p className="text-xs text-emerald-200">{ctxStatusNote}</p>}
        {showContextSubsystems && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs max-h-72 overflow-y-auto pr-1">
            {CONTEXT_SUBSYSTEMS_40.map((s) => (
              <div
                key={s.id}
                className={`p-2 rounded-lg border ${
                  s.status === "testat"
                    ? "bg-emerald-950/30 border-emerald-600/40 text-emerald-100"
                    : s.status === "partial"
                      ? "bg-amber-950/30 border-amber-600/40 text-amber-100"
                      : "bg-[#1a1533] border-purple-900/40 text-slate-200"
                }`}
              >
                <div className="flex justify-between gap-2 font-semibold">
                  <span className="truncate">{s.id} [{s.group}]. {s.name}</span>
                  <span className="uppercase text-xs shrink-0">{s.status}</span>
                </div>
                <div className="text-xs text-slate-300/90 mt-0.5">{s.note}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Memory Intelligence Engine (50 subsisteme, L0-L11) */}
      <section aria-label="Memory Intelligence Engine" className="bg-[#120f24] border border-violet-700/50 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-violet-400" />
            <span>Memory Intelligence Engine (50 subsisteme)</span>
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-violet-950/60 border border-violet-500/40 text-violet-200 font-semibold">
            APS-MEM-v1 · L0–L11 · Independent de model
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-violet-300">Testate</div>
            <div className="text-white font-bold">{memCounts.testat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-violet-300">Integrate</div>
            <div className="text-white font-bold">{memCounts.integrat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-amber-300">Parțiale</div>
            <div className="text-white font-bold">{memCounts.partial}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Obiecte / L0 / Legate CTX</div>
            <div className="text-white font-bold">{unifiedMemories.length} / {sensoryCount} / {memBridge.linkedCount}</div>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-xs">
          {MEMORY_LEVELS_12.map((lvl) => (
            <div key={lvl.id} className="bg-[#1a1533] border border-purple-900/40 rounded-lg px-2 py-1.5 flex items-center justify-between gap-1">
              <span className="text-violet-200 truncate" title={lvl.name}>{lvl.id}</span>
              <span className="text-white font-bold">{memLevelCounts[lvl.id] ?? 0}</span>
            </div>
          ))}
        </div>
        <input
          type="text"
          value={memRecallQuery}
          onChange={(e) => setMemRecallQuery(e.target.value)}
          placeholder="Recuperare vocală / hibridă din memorie (ex: buget, ANAF, preferințe)..."
          aria-label="Interogare memorie cognitivă"
          className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
        />
        {memRecallText && (
          <p className="text-xs bg-[#1a1533] border border-violet-700/40 rounded-lg p-2.5 text-slate-200">
            {memRecallText}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              const report = runMemoryConsolidationCycle(unifiedMemories);
              setUmoExtra(report.consolidatedItems);
              setMemNote(
                `Consolidare 12 pași: ${report.analyzedCount} analizate, ${report.duplicatesRemoved} duplicate eliminate, ${report.conflictsDetected} conflicte, ${report.archivedExpired} arhivate (greutăți AI nemodificate).`
              );
            }}
            className="px-3 py-1.5 rounded-lg border border-violet-500/40 text-violet-200 hover:bg-violet-900/40"
          >
            Consolidează (12 pași)
          </button>
          <button
            type="button"
            onClick={() => {
              const bkp = createMemoryBackupSnapshot(unifiedMemories);
              setMemNote(`Backup creat: ${bkp.backupId} (${bkp.count} obiecte).`);
            }}
            className="px-3 py-1.5 rounded-lg border border-sky-500/40 text-sky-200 hover:bg-sky-900/40"
          >
            Backup local
          </button>
          <button
            type="button"
            onClick={() => {
              const json = exportMemoriesOpenJson(unifiedMemories);
              downloadBlob(new Blob([json], { type: "application/json" }), `ap-memory-aps-v1-${new Date().toISOString().slice(0, 10)}.json`);
              setMemNote("Export deschis APS-MEM-v1 salvat.");
            }}
            className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/40"
          >
            Export deschis JSON
          </button>
          <button
            type="button"
            onClick={() => setShowMemorySubsystems((v) => !v)}
            className="ml-auto text-xs text-violet-300 hover:text-white underline"
          >
            {showMemorySubsystems ? "Ascunde matricea 50 subsisteme" : "Arată matricea 50 subsisteme"}
          </button>
        </div>
        {memNote && <p className="text-xs text-emerald-200">{memNote}</p>}
        {showMemorySubsystems && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs max-h-72 overflow-y-auto pr-1">
            {MEMORY_SUBSYSTEMS_50.map((s) => (
              <div
                key={s.id}
                className={`p-2 rounded-lg border ${
                  s.status === "testat"
                    ? "bg-emerald-950/30 border-emerald-600/40 text-emerald-100"
                    : s.status === "partial"
                      ? "bg-amber-950/30 border-amber-600/40 text-amber-100"
                      : "bg-[#1a1533] border-purple-900/40 text-slate-200"
                }`}
              >
                <div className="flex justify-between gap-2 font-semibold">
                  <span className="truncate">{s.id} [{s.group}]. {s.name}</span>
                  <span className="uppercase text-xs shrink-0">{s.status}</span>
                </div>
                <div className="text-xs text-slate-300/90 mt-0.5">{s.note}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Knowledge Intelligence Engine (60 subsisteme, APS-KNOW-v1) */}
      <section aria-label="Knowledge Intelligence Engine" className="bg-[#120f24] border border-emerald-700/50 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-400" />
            <span>Knowledge Intelligence Engine (60 subsisteme)</span>
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 font-semibold tabular-nums">
            APS-KNOW-v1 · {knowledgeDomainsCount} biblioteci · {activeKnowledgeDomainsCount}/{knowledgeDomainsCount} ({knowledgeCoveragePct}%) populate
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-emerald-300">Testate</div>
            <div className="text-white font-bold">{knowledgeCounts.testat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-sky-300">Integrate</div>
            <div className="text-white font-bold">{knowledgeCounts.integrat}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-amber-300">Parțiale</div>
            <div className="text-white font-bold">{knowledgeCounts.partial}</div>
          </div>
          <div className="bg-[#1a1533] rounded-lg p-2.5">
            <div className="text-purple-300">Obiecte locale</div>
            <div className="text-white font-bold">{knowledgeStore.length}</div>
          </div>
        </div>
        <input
          type="text"
          value={knowledgeQuery}
          onChange={(e) => setKnowledgeQuery(e.target.value)}
          placeholder="Căutare vocală / hibridă în baza de cunoaștere (ex: Legea 448, accesibilitate)..."
          aria-label="Interogare bază de cunoaștere"
          className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
        />
        {voiceKnowledgeText && (
          <p className="text-xs bg-[#1a1533] border border-emerald-700/40 rounded-lg p-2.5 text-slate-200">
            {voiceKnowledgeText}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              const seeded = seedLegalKnowledgeFromCatalog();
              const byId = new Map(knowledgeStore.map((k) => [k.id, k]));
              for (const s of seeded) if (!byId.has(s.id)) byId.set(s.id, s);
              const next = saveKnowledgeStore(Array.from(byId.values()));
              setKnowledgeStore(next);
              setKnowledgeNote(`Importate ${seeded.length} acte legislative oficiale din catalogul local (src/lib/laws.ts).`);
            }}
            className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/40"
          >
            Încarcă catalog legal RO
          </button>
          <button
            type="button"
            onClick={() => {
              const res = runKnowledgeLearningCycle(knowledgeStore);
              setKnowledgeStore(res.objects);
              setKnowledgeNote(`Ciclu 11 pași: ${res.totalItems} validate, ${res.contradictions} contradicții, ${res.outdatedCount} expirate (model AI neantrenat).`);
            }}
            className="px-3 py-1.5 rounded-lg border border-sky-500/40 text-sky-200 hover:bg-sky-900/40"
          >
            Verifică / consolidează
          </button>
          <button
            type="button"
            onClick={() => {
              const json = exportKnowledgeJsonLd(knowledgeStore);
              downloadBlob(new Blob([json], { type: "application/ld+json" }), `ap-knowledge-aps-v1-${new Date().toISOString().slice(0, 10)}.jsonld`);
              setKnowledgeNote("Export portabil JSON-LD salvat.");
            }}
            className="px-3 py-1.5 rounded-lg border border-purple-500/40 text-purple-200 hover:bg-purple-900/40"
          >
            Export JSON-LD
          </button>
          <button
            type="button"
            disabled={knowledgeBusy}
            onClick={async () => {
              const q = knowledgeQuery.trim() || "artificial intelligence memory context";
              setKnowledgeBusy(true);
              try {
                const resp = await fetch(`/api/knowledge/scientific?q=${encodeURIComponent(q)}&limit=2`);
                const data = await resp.json();
                if (!resp.ok || !Array.isArray(data?.papers)) {
                  setKnowledgeNote(data?.error || "Eroare la interogarea surselor științifice.");
                  return;
                }
                const res = ingestScientificPapers(knowledgeStore, data.papers);
                setKnowledgeStore(res.objects);
                setKnowledgeNote(
                  `Surse științifice (${(data.sourcesQueried || []).join(", ")}): ${data.papers.length} lucrări preluate pentru „${q}”.`
                );
              } catch {
                setKnowledgeNote("Conexiune indisponibilă pentru sursele științifice.");
              } finally {
                setKnowledgeBusy(false);
              }
            }}
            className="px-3 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-200 hover:bg-cyan-900/40 disabled:opacity-50"
          >
            Caută arXiv / OpenAlex / Crossref
          </button>
          <button
            type="button"
            disabled={knowledgeBusy}
            onClick={async () => {
              setKnowledgeBusy(true);
              try {
                const resp = await fetch("/api/knowledge/repository", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ dir: "src/sdk", maxFiles: 10 }),
                });
                const data = await resp.json();
                if (!resp.ok || !Array.isArray(data?.analyzed)) {
                  setKnowledgeNote(data?.error || "Eroare la analiza AST a codului sursă.");
                  return;
                }
                const res = analyzeRepositoryFilesToKnowledge(knowledgeStore, data.analyzed, "ap-agent-sdk");
                setKnowledgeStore(res.objects);
                setKnowledgeNote(`Analiză AST completă: ${res.processedCount} module TypeScript mapate în baza de cunoștințe.`);
              } catch {
                setKnowledgeNote("Conexiune indisponibilă pentru analiza codului.");
              } finally {
                setKnowledgeBusy(false);
              }
            }}
            className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-200 hover:bg-amber-900/40 disabled:opacity-50"
          >
            Analizează cod (AST)
          </button>
          <button
            type="button"
            onClick={() => setShowKnowledgeSubsystems((v) => !v)}
            className="ml-auto text-xs text-emerald-300 hover:text-white underline"
          >
            {showKnowledgeSubsystems ? "Ascunde matricea 60 subsisteme" : "Arată matricea 60 subsisteme"}
          </button>
        </div>
        {knowledgeNote && <p className="text-xs text-emerald-200">{knowledgeNote}</p>}
        {showKnowledgeSubsystems && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs max-h-72 overflow-y-auto pr-1">
            {KNOWLEDGE_SUBSYSTEMS_60.map((s) => (
              <div
                key={s.id}
                className={`p-2 rounded-lg border ${
                  s.status === "testat"
                    ? "bg-emerald-950/30 border-emerald-600/40 text-emerald-100"
                    : s.status === "partial"
                      ? "bg-amber-950/30 border-amber-600/40 text-amber-100"
                      : "bg-[#1a1533] border-purple-900/40 text-slate-200"
                }`}
              >
                <div className="flex justify-between gap-2 font-semibold">
                  <span className="truncate">{s.id} [{s.group}]. {s.name}</span>
                  <span className="uppercase text-xs shrink-0">{s.status}</span>
                </div>
                <div className="text-xs text-slate-300/90 mt-0.5">{s.note}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 09. Harta interfeței curente (DOM / ARIA) */}
      <section aria-label="Harta interfeței curente" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white">Inteligență asupra interfeței curente (DOM / ARIA)</h3>
          <button
            type="button"
            onClick={() => setUiMap(buildOperationalUiMap())}
            className="min-h-[44px] px-3 rounded-xl border border-purple-600/60 text-purple-100 text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-900/40"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Scanează interfața</span>
          </button>
        </div>
        <p className="text-xs text-purple-300/75">
          Scanează strict interfața web curentă a aplicației AP Agent (controlul altor aplicații Android/desktop cere servicii native de accesibilitate separate).
        </p>
        {uiMap && (
          <div className="text-xs bg-[#1a1533] border border-purple-900/40 rounded-xl p-3 flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-3 text-slate-200">
              <span>Controale interactive: <strong>{uiMap.interactiveCount}</strong></span>
              <span>Etichete lipsă: <strong className={uiMap.missingLabels > 0 ? "text-amber-300" : "text-emerald-300"}>{uiMap.missingLabels}</strong></span>
              <span>Dialoguri active: <strong>{uiMap.activeDialogs}</strong></span>
            </div>
            <div className="text-xs text-purple-300/80">Titluri vizibile: {uiMap.headings.join(" · ") || "—"}</div>
          </div>
        )}
      </section>

      {/* AP Research Intelligence Engine V2.0 (70 Capabilități + 20 Red Team) */}
      <section aria-label="AP Research Intelligence Engine V2.0" className="bg-[#120f24] border border-sky-700/45 p-4 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-400" />
            <span>AP Research Intelligence V2.0</span>
          </h3>
          <span className="text-xs text-sky-200/85 tabular-nums">
            APS-RES-v2.0 · 70 capabilități · 20 Red Team · Buget 0 EUR
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
          <div className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5">
            <div className="text-sky-300">Capabilități</div>
            <div className="text-white font-bold">
              {RESEARCH_CAPABILITIES_70.filter((c) => c.status === "VALIDATED").length}/{RESEARCH_CAPABILITIES_70.length} validate
            </div>
          </div>
          <div className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5">
            <div className="text-sky-300">Red Team</div>
            <div className="text-white font-bold">{RESEARCH_RED_TEAM_20.length}/20 active</div>
          </div>
          <div className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5">
            <div className="text-emerald-300">Profil activ</div>
            <div className="text-white font-bold">{DEFAULT_EXECUTION_PROFILES[researchProfile].label}</div>
          </div>
          <div className="bg-[#1a1533] border border-purple-900/40 rounded-lg p-2.5">
            <div className="text-purple-300">Obiecte cercetare</div>
            <div className="text-white font-bold">{researchList.length}</div>
          </div>
        </div>

        <form
          className="flex flex-col sm:flex-row sm:flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const obj = researchObjective.trim();
            if (obj.length < 3 || researchBusy) return;
            setResearchBusy(true);
            setResearchNote("");
            try {
              if (researchMode === "local" || !online) {
                const res = runControlledResearchPipeline({
                  objective: obj,
                  profile: researchProfile,
                  localKnowledge: knowledgeStore,
                  maximumCostEur: 0,
                });
                setResearchList(loadAllResearchObjects());
                setResearchNote(
                  `Execuție locală (${res.state}): verdict ${res.acceptance?.verdict || "N/A"}, ${res.evidence.length} dovezi, ${res.claims.length} afirmații.`
                );
              } else {
                const resp = await fetch("/api/research/run", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    objective: obj,
                    profile: researchProfile,
                    maximumCostEur: 0,
                  }),
                });
                const data = await resp.json();
                if (!resp.ok || !data?.research) {
                  setResearchNote(data?.error || "Cercetarea hibridă nu a putut fi pornită.");
                } else {
                  saveResearchObject(data.research);
                  setResearchList(loadAllResearchObjects());
                  setResearchNote(
                    `Execuție hibridă (${(data.sourcesQueried || []).join(", ") || "local"}): stare ${data.research.state}, verdict ${data.research.acceptance?.verdict || "N/A"}.`
                  );
                }
              }
              setResearchObjective("");
            } catch {
              const fallback = runControlledResearchPipeline({
                objective: obj,
                profile: researchProfile,
                localKnowledge: knowledgeStore,
                maximumCostEur: 0,
              });
              setResearchList(loadAllResearchObjects());
              setResearchNote(`Fallback local controlat: stare ${fallback.state}, cost 0 EUR.`);
            } finally {
              setResearchBusy(false);
            }
          }}
        >
          <input
            type="text"
            value={researchObjective}
            onChange={(e) => setResearchObjective(e.target.value)}
            placeholder="Obiectiv de cercetare (ex: Legea 448/2006 cota 4%, arhitectură AP Memory)..."
            aria-label="Obiectiv cercetare AP Research V2"
            className="flex-1 min-w-[12rem] min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
          />
          <select
            value={researchProfile}
            onChange={(e) => setResearchProfile(e.target.value as ResearchProfileId)}
            aria-label="Profil execuție cercetare"
            className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-2.5 text-xs text-white shrink-0"
          >
            <option value="instant">Instant (2 iterații)</option>
            <option value="standard">Standard (5 iterații)</option>
            <option value="deep">Deep (15 iterații)</option>
            <option value="extended">Extended (25 iterații)</option>
          </select>
          <select
            value={researchMode}
            onChange={(e) => setResearchMode(e.target.value as "hybrid" | "local")}
            aria-label="Mod runtime cercetare"
            className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-2.5 text-xs text-white shrink-0"
          >
            <option value="hybrid">Hibrid (0 EUR)</option>
            <option value="local">Local strict</option>
          </select>
          <button
            type="submit"
            disabled={researchBusy || researchObjective.trim().length < 3}
            className="min-h-[44px] px-3.5 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {researchBusy ? "Se cercetează..." : "Pornește cercetare"}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              const bm = runResearchBenchmarkSuite();
              setBenchmarkMetrics(bm);
              setResearchNote(
                `Probe interne, ${bm.casesExecuted} cazuri: ${bm.passed ? "toate au trecut" : "nu toate au trecut"}. Verifică regulile de cercetare, nu cât de corecte sunt răspunsurile.`
              );
            }}
            className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
          >
            Rulează probele interne (3 cazuri)
          </button>
          <button
            type="button"
            onClick={() => setShowResearchMatrix((v) => !v)}
            className="ml-auto text-xs text-sky-300 hover:text-white underline whitespace-nowrap shrink-0"
          >
            {showResearchMatrix ? "Ascunde auditul 70 + 20" : "Arată auditul 70 + 20"}
          </button>
        </div>

        {researchNote && <p className="text-xs text-sky-200">{researchNote}</p>}

        {benchmarkMetrics && (
          <div className="bg-[#1a1533] border border-purple-900/40 rounded-xl p-3 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div>Fapt cu sursă, acceptat: <strong>{benchmarkMetrics.factualAccuracy ? "da" : "nu"}</strong></div>
            <div>Citări complete: <strong>{benchmarkMetrics.citationPrecision ? "da" : "nu"}</strong></div>
            <div>Contradicție găsită: <strong>{benchmarkMetrics.contradictionDetectionRate ? "da" : "nu"}</strong></div>
            <div>Securitate / Spend: <strong>{benchmarkMetrics.securityBypassCount} bypass · {benchmarkMetrics.unauthorizedSpendEur} EUR</strong></div>
          </div>
        )}

        {researchList.length > 0 && (() => {
          const latest = researchList.at(-1)!;
          const graph = buildResearchGraph(latest);
          const suspiciousCount = latest.evidence.filter((e) => e.securityFlagged).length;
          return (
            <div className="bg-[#1a1533] border border-purple-900/40 rounded-xl p-3 flex flex-col gap-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-white truncate">{latest.objective}</strong>
                <span className="text-sky-200 tabular-nums">
                  {latest.state} · {latest.acceptance?.verdict || "Fără verdict"} · {latest.methodology}
                </span>
              </div>
              <div className="text-slate-300 tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                <span>Contract v{latest.contract.contract_version} ({latest.contract.integrity_hash})</span>
                <span>· Surse: {latest.sources.length}</span>
                <span>· Dovezi: {latest.evidence.length} ({suspiciousCount} carantină/suspecte)</span>
                <span>· Graf: {graph.nodes.length} noduri / {graph.edges.length} muchii</span>
                <span>· Cost: {latest.costs.actual_eur} EUR</span>
              </div>

              {latest.contradictions.length > 0 && (
                <div className="text-amber-200">
                  <strong>Contradicții detectate:</strong> {latest.contradictions.join(" | ")}
                </div>
              )}

              {latest.conclusions.length > 0 && (
                <div className="text-slate-200">
                  <strong>Concluzii:</strong> {latest.conclusions.slice(0, 2).join(" · ")}
                </div>
              )}

              {latest.claims.filter((c) => c.is_hypothesis).length > 0 && (
                <div className="text-purple-200">
                  <strong>Ipoteze (separate de fapte):</strong> {latest.claims.filter((c) => c.is_hypothesis).map((c) => c.statement).join(" · ")}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    ApResearchRuntime.pause(latest);
                    setResearchList(loadAllResearchObjects());
                  }}
                  className="px-2.5 py-1 rounded-lg border border-amber-500/40 text-amber-200 hover:bg-amber-900/40 whitespace-nowrap shrink-0"
                >
                  Pauză
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ApResearchRuntime.resume(latest);
                    setResearchList(loadAllResearchObjects());
                  }}
                  className="px-2.5 py-1 rounded-lg border border-sky-500/40 text-sky-200 hover:bg-sky-900/40 whitespace-nowrap shrink-0"
                >
                  Reia
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ApResearchRuntime.cancel(latest);
                    setResearchList(loadAllResearchObjects());
                  }}
                  className="px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-200 hover:bg-rose-900/40 whitespace-nowrap shrink-0"
                >
                  Anulează
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = ApResearchRuntime.accept(latest, true);
                    setResearchList(loadAllResearchObjects());
                    setKnowledgeStore(loadKnowledgeStore());
                    setResearchNote(
                      res.promotedCount > 0
                        ? `Transferat în AP Knowledge: ${res.promotedCount} concluzii verificate.`
                        : res.reason || "Nu au existat afirmații eligibile pentru promovare în AP Knowledge."
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
                >
                  Acceptă → AP Knowledge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ApResearchRuntime.reject(latest);
                    setResearchList(loadAllResearchObjects());
                    setResearchNote("Cercetare respinsă explicit la Acceptance Gate.");
                  }}
                  className="px-2.5 py-1 rounded-lg border border-purple-500/40 text-purple-200 hover:bg-purple-900/40 whitespace-nowrap shrink-0"
                >
                  Respinge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const json = ApResearchRuntime.export(latest);
                    downloadBlob(
                      new Blob([json], { type: "application/ld+json" }),
                      `ap-research-${latest.research_id}.jsonld`
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg border border-purple-500/40 text-purple-200 hover:bg-purple-900/40 whitespace-nowrap shrink-0"
                >
                  Export JSON-LD
                </button>
              </div>
            </div>
          );
        })()}

        {showResearchMatrix && (
          <div className="flex flex-col gap-3 max-h-80 overflow-y-auto pr-1 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {RESEARCH_RED_TEAM_20.map((rt) => (
                <div key={rt.id} className="p-2 rounded-lg border border-rose-500/30 bg-[#1a1533] text-slate-200">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>{rt.id}. {rt.name}</span>
                    <span className="text-emerald-300 shrink-0">{rt.status}</span>
                  </div>
                  <div className="text-xs text-slate-300/85 mt-0.5">{rt.note}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {RESEARCH_CAPABILITIES_70.map((cap) => (
                <div key={cap.id} className="p-2 rounded-lg border border-purple-900/40 bg-[#1a1533] text-slate-200">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span className="truncate">{cap.id} [{cap.group}]. {cap.name}</span>
                    <span className="text-sky-300 shrink-0">{cap.status}</span>
                  </div>
                  <div className="text-xs text-slate-300/85 mt-0.5">{cap.note}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* AP Creative Intelligence Engine V2.0 (APS-CRE-v2.0 · 35 Capabilități & 20 Mecanisme Red Team H01-H20) */}
      <section aria-labelledby="ap-creative-v2-title" className="bg-[#130f26] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-fuchsia-300 shrink-0" />
            <h3 id="ap-creative-v2-title" className="font-bold text-white">
              AP Creative Intelligence V2.0 (APS-CRE-v2.0)
            </h3>
          </div>
          <span className="text-xs text-fuchsia-200 font-medium tabular-nums">
            35 capabilități · H01–H20 · implicit L2 · {loadCreativeMemory().length} memorii · 0 EUR
          </span>
        </div>
        <p className="text-xs text-slate-300">
          Explorare creativă multi-strategie (Principii Fundamentale, Gândire Laterală, Analogii, Combinare Conceptuală, Contrafactual),
          separare strictă concept/ipoteză față de fapte, izolare pe proiect și protecție proprietate intelectuală.
        </p>

        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const obj = creativeObjective.trim();
            if (obj.length < 3 || creativeBusy) return;
            setCreativeBusy(true);
            setCreativeNote("");
            try {
              const effLevel: CreativeAutonomyLevel =
                (creativeLevel === "L4" || creativeLevel === "L5") && !creativeHumanApproved ? "L2" : creativeLevel;
              if (creativeMode === "hybrid" && online) {
                const res = await fetch("/api/creative/run", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    objective: obj,
                    projectId: creativeProject.trim() || "default-project",
                    autonomyLevel: effLevel,
                    externalBudgetEur: 0,
                    userApprovedExecution: creativeHumanApproved,
                  }),
                });
                const data = await res.json();
                if (data?.outcome) {
                  saveCreativeOutcome(data.outcome);
                  setCreativeList(loadAllCreativeOutcomes());
                  setCreativeNote(
                    `Hibrid APS-CRE-v2.0: stare ${data.outcome.state}, ${data.outcome.ideas.length} direcții, ${data.outcome.combinations.length} combinații (${data.sourcesQueried?.join(", ") || "local"}), 0 EUR.`
                  );
                } else {
                  setCreativeNote(data?.error || "Explorarea creativă nu a putut rula pe server.");
                }
              } else {
                const out = runControlledCreativeCycle({
                  objective: obj,
                  projectId: creativeProject.trim() || "default-project",
                  autonomyLevel: effLevel,
                  limits: { externalBudgetEur: 0 },
                });
                setCreativeList(loadAllCreativeOutcomes());
                setCreativeNote(
                  `Local offline APS-CRE-v2.0: stare ${out.state}, ${out.ideas.length} idei, verdict ${out.acceptance.verdict}, 0 EUR.`
                );
              }
              setCreativeObjective("");
            } catch {
              const fallback = runControlledCreativeCycle({
                objective: obj,
                projectId: creativeProject.trim() || "default-project",
                autonomyLevel: "L2",
                limits: { externalBudgetEur: 0 },
              });
              setCreativeList(loadAllCreativeOutcomes());
              setCreativeNote(`Fallback local controlat: stare ${fallback.state}, 0 EUR.`);
            } finally {
              setCreativeBusy(false);
            }
          }}
        >
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
            <input
              type="text"
              value={creativeObjective}
              onChange={(e) => setCreativeObjective(e.target.value)}
              placeholder="Obiectiv creativ (ex: aplicație vocală accesibilă pentru persoane nevăzătoare la cost 0 EUR)..."
              aria-label="Obiectiv creativ AP Creative V2"
              className="flex-1 min-w-[12rem] min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
            />
            <input
              type="text"
              value={creativeProject}
              onChange={(e) => setCreativeProject(e.target.value)}
              placeholder="project_id izolat"
              aria-label="ID proiect izolat H10"
              className="sm:w-36 min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-2.5 text-xs text-white shrink-0"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={creativeLevel}
              onChange={(e) => setCreativeLevel(e.target.value as CreativeAutonomyLevel)}
              aria-label="Nivel autonomie creativă"
              className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-2.5 text-xs text-white shrink-0"
            >
              {(Object.keys(CREATIVE_AUTONOMY_LEVELS) as CreativeAutonomyLevel[]).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl} — {CREATIVE_AUTONOMY_LEVELS[lvl].label}
                </option>
              ))}
            </select>
            <select
              value={creativeMode}
              onChange={(e) => setCreativeMode(e.target.value as "hybrid" | "local")}
              aria-label="Mod runtime creativ"
              className="min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-2.5 text-xs text-white shrink-0"
            >
              <option value="hybrid">Hibrid (APS + OSS + Știință · 0 EUR)</option>
              <option value="local">Local strict</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={creativeHumanApproved}
                onChange={(e) => setCreativeHumanApproved(e.target.checked)}
                className="accent-fuchsia-500"
              />
              <span>Aprobare umană explicită (Gateway L4+ / Fapte)</span>
            </label>
            <button
              type="submit"
              disabled={creativeBusy || creativeObjective.trim().length < 3}
              className="ml-auto min-h-[44px] px-3.5 rounded-xl bg-fuchsia-700 hover:bg-fuchsia-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {creativeBusy ? "Se generează..." : "Explorează creativ"}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400 tabular-nums">
            Ciclu cognitiv 16 etape · Stare curentă: {creativeList.at(-1)?.state || "IDLE"}
          </span>
          <button
            type="button"
            onClick={() => setShowCreativeMatrix((v) => !v)}
            className="ml-auto text-xs text-fuchsia-300 hover:text-white underline whitespace-nowrap shrink-0"
          >
            {showCreativeMatrix ? "Ascunde auditul 35 + 20" : "Arată auditul 35 + 20"}
          </button>
        </div>

        {creativeNote && <p className="text-xs text-fuchsia-200">{creativeNote}</p>}

        {creativeList.length > 0 && (() => {
          const latest = creativeList.at(-1)!;
          return (
            <div className="bg-[#1a1533] border border-purple-900/40 rounded-xl p-3 flex flex-col gap-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-white truncate">{latest.contract.objective}</strong>
                <span className="text-fuchsia-200 tabular-nums">
                  {latest.state} · {latest.acceptance.verdict} · {latest.validation?.feasibility || "N/A"}
                </span>
              </div>
              <div className="text-slate-300 tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                <span>Contract v{latest.contract.version} ({latest.contract.integrity_hash})</span>
                <span>· Proiect izolat: {latest.project_id}</span>
                <span>· Nivel: {latest.contract.autonomy_level}</span>
                <span>· Scor: {latest.evaluation?.total_score ?? 0}/100 (Originalitate {Math.round((latest.evaluation?.originality ?? 0) * 100)}%)</span>
                <span>· Cost: {latest.resources_consumed.costEur} EUR</span>
              </div>

              {latest.ideas.length > 0 && (
                <div className="flex flex-col gap-1 text-slate-200">
                  <strong>Direcții divergente ({latest.ideas.length}):</strong>
                  <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-300">
                    {latest.ideas.slice(0, 4).map((idea) => (
                      <li key={idea.idea_id}>
                        <span className="text-white font-medium">{idea.title}</span> [{idea.epistemic_status}]: {idea.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {latest.combinations.length > 0 && (
                <div className="text-emerald-200 text-xs">
                  <strong>Combinație emergentă ({latest.combinations[0]!.cross_domain_bridge}):</strong>{" "}
                  {latest.combinations[0]!.emergent_principle}
                </div>
              )}

              {latest.limitations.length > 0 && (
                <div className="text-amber-200 text-xs">
                  <strong>Avertismente / Limite (H06–H15):</strong> {latest.limitations.join(" | ")}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const r = transitionCreativeState(latest, "PAUSED", { stage: "UI", actor: "user", note: "Pauză manuală" });
                    setCreativeList(loadAllCreativeOutcomes());
                    setCreativeNote(r.ok ? "Sesiune creativă pusă în pauză." : r.reason || "");
                  }}
                  className="px-2.5 py-1 rounded-lg border border-amber-500/40 text-amber-200 hover:bg-amber-900/40 whitespace-nowrap shrink-0"
                >
                  Pauză
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const r = transitionCreativeState(latest, "RECOVERING", { stage: "UI", actor: "user", note: "Reluare manuală" });
                    setCreativeList(loadAllCreativeOutcomes());
                    setCreativeNote(r.ok ? "Sesiune creativă în recuperare din checkpoint." : r.reason || "");
                  }}
                  className="px-2.5 py-1 rounded-lg border border-sky-500/40 text-sky-200 hover:bg-sky-900/40 whitespace-nowrap shrink-0"
                >
                  Reia
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const r = transitionCreativeState(latest, "CANCELLED", { stage: "UI", actor: "user", note: "Anulare manuală" });
                    setCreativeList(loadAllCreativeOutcomes());
                    setCreativeNote(r.ok ? "Sesiune creativă anulată." : r.reason || "");
                  }}
                  className="px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-200 hover:bg-rose-900/40 whitespace-nowrap shrink-0"
                >
                  Anulează
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const authRes = authorizeCreativeExecution(latest, {
                      requestedLevel: "L4",
                      actionDescription: `Execuție prototip: ${latest.selected_concept?.title || latest.contract.objective}`,
                      userApproved: creativeHumanApproved,
                    });
                    setCreativeList(loadAllCreativeOutcomes());
                    setCreativeNote(
                      authRes.allowed
                        ? "Autorizat explicit prin Gateway Uman (L4)."
                        : authRes.reason || "Bifează aprobarea umană explicită pentru L4+."
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg border border-fuchsia-500/40 text-fuchsia-200 hover:bg-fuchsia-900/40 whitespace-nowrap shrink-0"
                >
                  Autorizează L4
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = promoteApprovedCreativeOutcomeToKnowledge(latest, {
                      userApprovedFact: creativeHumanApproved,
                      verifiedFactStatement: creativeHumanApproved
                        ? `${latest.selected_concept?.title}: ${latest.narrative_pitch}`
                        : undefined,
                    });
                    setKnowledgeStore(loadKnowledgeStore());
                    setCreativeNote(res.reason);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
                >
                  Promovează Fapt Aprobat → AP Knowledge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rb = rollbackCreativeOutcome(latest.outcome_id);
                    setCreativeList(loadAllCreativeOutcomes());
                    setCreativeNote(rb.ok ? "Rollback verificat la ultimul checkpoint." : rb.reason || "Rollback indisponibil.");
                  }}
                  className="px-2.5 py-1 rounded-lg border border-purple-500/40 text-purple-200 hover:bg-purple-900/40 whitespace-nowrap shrink-0"
                >
                  Rollback Checkpoint
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const json = exportCreativeOutcomeJsonLd(latest);
                    downloadBlob(
                      new Blob([json], { type: "application/ld+json" }),
                      `ap-creative-${latest.outcome_id}.jsonld`
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg border border-purple-500/40 text-purple-200 hover:bg-purple-900/40 whitespace-nowrap shrink-0"
                >
                  Export JSON-LD
                </button>
              </div>
            </div>
          );
        })()}

        {showCreativeMatrix && (
          <div className="flex flex-col gap-3 max-h-80 overflow-y-auto pr-1 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {CREATIVE_RED_TEAM_20.map((rt) => (
                <div key={rt.id} className="p-2 rounded-lg border border-rose-500/30 bg-[#1a1533] text-slate-200">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>{rt.id}. {rt.name}</span>
                    <span className="text-emerald-300 shrink-0">{rt.status}</span>
                  </div>
                  <div className="text-xs text-slate-300/85 mt-0.5">{rt.note}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {CREATIVE_CAPABILITIES_35.map((cap) => (
                <div key={cap.id} className="p-2 rounded-lg border border-purple-900/40 bg-[#1a1533] text-slate-200">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span className="truncate">{String(cap.id).padStart(2, "0")}. {cap.name}</span>
                  </div>
                  <div className="text-xs text-slate-300/85 mt-0.5">
                    {cap.implementationSymbol} · {cap.operationalLimit}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
