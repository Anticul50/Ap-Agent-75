import React, { useEffect, useMemo, useState } from "react";
import {
  Brain,
  Search,
  Plus,
  Trash2,
  GitBranch,
  Sparkles,
  ShieldCheck,
  Download,
  Upload,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  X,
  Cpu,
  Zap,
  Database,
  Activity,
  BookOpen,
} from "lucide-react";
import { APKnowledgeWorkspace } from "../modules/ap-knowledge-workspace/APKnowledgeWorkspace";
import type {
  AgentScope,
  MemoryEdge,
  MemoryItem,
  MemoryType,
} from "../lib/agent-types";
import {
  AGENT_SCOPES,
  MEMORY_TYPES,
  MEMORY_TYPE_BY_ID,
  consolidateMemories,
  decryptMemoryBackup,
  encryptMemoryBackup,
  searchMemories,
  upsertMemory,
  type UpsertMemoryInput,
} from "../lib/agent-memory";
import { LocalVectorIndex } from "../lib/vector-index";
import { memoryLevelCache } from "../lib/level-cache";

interface AgentMemoryEngineProps {
  assistantName: string;
  memoryActive: boolean;
  onToggleMemoryActive: () => void;
  items: MemoryItem[];
  edges: MemoryEdge[];
  onUpdateStore: (nextItems: MemoryItem[], nextEdges: MemoryEdge[]) => void;
  onLogJournal: (actionType: string, outcome: string) => void;
  onBackHome: () => void;
}

export function AgentMemoryEngine({
  assistantName,
  memoryActive,
  onToggleMemoryActive,
  items,
  edges,
  onUpdateStore,
  onLogJournal,
  onBackHome,
}: AgentMemoryEngineProps) {
  const [subTab, setSubTab] = useState<"browse" | "add" | "security" | "vector" | "workspace">("browse");

  // Index Vectorial Local & LevelDB Cache & gemini-embedding-2 state
  const [vectorQuery, setVectorQuery] = useState("fondator");
  const [engineType, setEngineType] = useState<"gemini-embedding-2" | "local-vector">("gemini-embedding-2");
  const [geminiMatches, setGeminiMatches] = useState<
    Array<{ id: string; text: string; score: number; metadata: any }>
  >([]);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiDims, setGeminiDims] = useState<number>(0);
  const [geminiLatencyMs, setGeminiLatencyMs] = useState<number>(0);
  const [benchStats, setBenchStats] = useState<{ totalRuns: number; avgLatencyMs: number; qps: number } | null>(null);
  const [levelSyncNotice, setLevelSyncNotice] = useState("");

  const vectorIndex = useMemo(() => {
    const idx = new LocalVectorIndex<MemoryItem>(64);
    for (const m of items) {
      if (!m.validTo) {
        idx.add(m.id, `${m.key} ${m.value}`, m);
      }
    }
    return idx;
  }, [items]);

  const vectorSearchResults = useMemo(() => {
    if (!vectorQuery.trim()) return { results: [], latencyMs: 0 };
    return vectorIndex.search(vectorQuery.trim(), 8, 0.1);
  }, [vectorIndex, vectorQuery]);

  useEffect(() => {
    if (subTab !== "vector" || engineType !== "gemini-embedding-2" || !vectorQuery.trim()) return;

    let active = true;
    const timer = setTimeout(async () => {
      setGeminiLoading(true);
      try {
        const payloadItems = items
          .filter((m) => !m.validTo)
          .map((m) => ({
            id: m.id,
            text: `${m.key}: ${m.value}`,
            metadata: m,
          }));
        const res = await fetch("/api/embeddings/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: vectorQuery.trim(),
            items: payloadItems,
            topK: 8,
            threshold: 0.05,
          }),
        });
        const data = await res.json();
        if (active && data.ok) {
          setGeminiMatches(data.matches || []);
          setGeminiDims(data.dimensions || 0);
          setGeminiLatencyMs(data.latencyMs || 0);
        }
      } catch (err) {
        console.warn("Eroare la căutarea prin gemini-embedding-2:", err);
      } finally {
        if (active) setGeminiLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [subTab, engineType, vectorQuery, items]);

  const handleRunVectorBenchmark = () => {
    const testQueries = [
      "fondator", "accesibilitate", "Legea 448", "buget", "echipa",
      "prioritate", "partajare", "eveniment", "strategie", "audit"
    ];
    const runs = 100;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) {
      const q = testQueries[i % testQueries.length]!;
      vectorIndex.search(q, 5);
    }
    const elapsed = performance.now() - t0;
    const avgLatencyMs = Number((elapsed / runs).toFixed(3));
    const qps = Math.round(1000 / avgLatencyMs);
    setBenchStats({ totalRuns: runs, avgLatencyMs, qps });
  };

  const handleSyncLevelDb = () => {
    for (const it of items) {
      memoryLevelCache.put(`memory:${it.id}`, it, false);
    }
    setLevelSyncNotice(`MemTable sincronizată: ${items.length} amintiri stocate în cache-ul local cheie-valoare.`);
    setTimeout(() => setLevelSyncNotice(""), 3500);
  };

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<MemoryType | "ALL">("ALL");
  const [filterScope, setFilterScope] = useState<AgentScope | "ALL">("ALL");
  const [includeHistorical, setIncludeHistorical] = useState(false);

  // Add / Edit form state
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newType, setNewType] = useState<MemoryType>("semantica");
  const [newPriority, setNewPriority] = useState<1 | 2 | 3>(2);
  const [newScopes, setNewScopes] = useState<AgentScope[]>(["AP Agent"]);
  const [relName, setRelName] = useState("");
  const [relTarget, setRelTarget] = useState("");

  // Inline Edit state (creates temporal update if key kept)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  // Edge creation state
  const [edgeFromId, setEdgeFromId] = useState("");
  const [edgeRel, setEdgeRel] = useState("");
  const [edgeToLabel, setEdgeToLabel] = useState("");

  // Encrypted Backup / Restore state
  const [passphrase, setPassphrase] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const activeCount = useMemo(() => items.filter((m) => !m.validTo).length, [items]);
  const historicalCount = items.length - activeCount;

  const filteredItems = useMemo(
    () =>
      searchMemories(items, searchQuery, {
        memoryType: filterType,
        agentScope: filterScope,
        includeHistorical,
      }),
    [items, searchQuery, filterType, filterScope, includeHistorical]
  );

  const itemById = useMemo(
    () => new Map(items.map((m) => [m.id, m])),
    [items]
  );

  const toggleScope = (scope: AgentScope) => {
    setNewScopes((prev) => {
      if (prev.includes(scope)) {
        const next = prev.filter((s) => s !== scope);
        return next.length > 0 ? next : ["AP Agent"];
      }
      return [...prev, scope];
    });
  };

  const handleSaveMemory = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!newKey.trim() || !newValue.trim()) {
      setError("Completează atât cheia/titlul, cât și conținutul informației.");
      return;
    }

    const input: UpsertMemoryInput = {
      key: newKey,
      value: newValue,
      memoryType: newType,
      priority: newPriority,
      source: "Utilizator (Manual)",
      sharedWith: newScopes,
      relation:
        relName.trim() && relTarget.trim()
          ? { relation: relName.trim(), toLabel: relTarget.trim() }
          : undefined,
    };

    const outcome = upsertMemory(items, edges, input);
    onUpdateStore(outcome.items, outcome.edges);

    if (outcome.status === "duplicate_merged") {
      setNotice("Informație similară detectată — amintirea existentă a fost consolidată fără duplicare.");
      onLogJournal("memory_deduplicated", input.key);
    } else if (outcome.status === "contradiction_superseded") {
      setNotice(
        `Actualizare temporală: vechea valoare pentru „${input.key}” a fost arhivată în istoric (validTo setat), iar noua informație este activă.`
      );
      onLogJournal("memory_superseded", input.key);
    } else {
      setNotice(`Salvat în memoria ${MEMORY_TYPE_BY_ID[outcome.savedItem.memoryType].label}.`);
      onLogJournal("memory_saved", `${input.key} [${outcome.savedItem.memoryType}]`);
    }

    setNewKey("");
    setNewValue("");
    setRelName("");
    setRelTarget("");
    setSubTab("browse");
  };

  const handleConfirmInlineEdit = (target: MemoryItem) => {
    if (!editValue.trim() || editValue.trim() === target.value) {
      setEditingId(null);
      return;
    }
    const outcome = upsertMemory(items, edges, {
      key: target.key,
      value: editValue.trim(),
      memoryType: target.memoryType,
      priority: target.priority,
      source: "Editare utilizator",
      sharedWith: target.sharedWith,
    });
    onUpdateStore(outcome.items, outcome.edges);
    setEditingId(null);
    setNotice(`Actualizat cu păstrarea istoricului temporal pentru „${target.key}”.`);
    onLogJournal("memory_updated", target.key);
  };

  const handleDeleteMemory = (id: string) => {
    const nextItems = items.filter((m) => m.id !== id);
    const nextEdges = edges.filter((e) => e.fromId !== id && e.toId !== id);
    onUpdateStore(nextItems, nextEdges);
    onLogJournal("memory_deleted", id);
  };

  const handleAddEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!edgeFromId || !edgeRel.trim() || !edgeToLabel.trim()) return;
    const newEdge: MemoryEdge = {
      id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromId: edgeFromId,
      relation: edgeRel.trim(),
      toLabel: edgeToLabel.trim(),
      createdAt: new Date().toISOString(),
      validTo: null,
    };
    onUpdateStore(items, [newEdge, ...edges]);
    setEdgeRel("");
    setEdgeToLabel("");
    setNotice("Relație adăugată în graful de cunoștințe.");
    onLogJournal("memory_edge_added", `${edgeRel.trim()} -> ${edgeToLabel.trim()}`);
  };

  const handleRunConsolidation = () => {
    setError("");
    const report = consolidateMemories(items, edges);
    onUpdateStore(report.items, report.edges);
    setNotice(
      `Consolidare Mem0 finalizată: ${report.mergedDuplicates} duplicate unite, ${report.supersededConflicts} conflicte actualizate temporal, ${report.edgesCreated} muchii noi în graf.`
    );
    onLogJournal(
      "memory_consolidated",
      `${report.mergedDuplicates} duplicate, ${report.supersededConflicts} conflicte`
    );
  };

  const handleExportEncrypted = async () => {
    setError("");
    setNotice("");
    try {
      const encrypted = await encryptMemoryBackup({ items, edges }, passphrase);
      const blob = new Blob([encrypted], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ap-memory-backup-${new Date().toISOString().slice(0, 10)}.apmem.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice("Backup criptat AES-256-GCM generat și descărcat local.");
      onLogJournal("memory_backup_exported", `${items.length} amintiri criptate`);
    } catch (err: any) {
      setError(err?.message || "Eroare la criptarea backup-ului.");
    }
  };

  const handleImportEncrypted = async (file: File) => {
    setError("");
    setNotice("");
    if (!restorePassphrase) {
      setError("Introdu parola de decriptare înainte să selectezi fișierul backup.");
      return;
    }
    try {
      const text = await file.text();
      const restored = await decryptMemoryBackup(text, restorePassphrase);
      onUpdateStore(restored.items, restored.edges);
      setNotice(
        `Restaurare reușită: ${restored.items.length} amintiri și ${restored.edges.length} relații decriptate.`
      );
      onLogJournal("memory_backup_restored", `${restored.items.length} amintiri`);
    } catch (err: any) {
      setError(err?.message || "Nu am putut decripta fișierul selectat.");
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-5 py-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Brain className="w-5 h-5 text-purple-400" />
            <span>AP Persistent Memory Engine</span>
          </h2>
          <p className="text-xs text-purple-300/75 mt-0.5">
            15 tipuri de memorie · Căutare semantică locală · Graf temporal · Partajare autorizată între agenți
          </p>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl border border-purple-800/50 text-xs font-medium text-purple-300 hover:text-white hover:border-purple-500 transition-colors whitespace-nowrap shrink-0"
        >
          Înapoi
        </button>
      </div>

      {/* Engine Status Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-3.5">
          <span className="text-purple-300/75">Amintiri active</span>
          <p className="text-lg font-bold text-white mt-0.5">{activeCount}</p>
        </div>
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-3.5">
          <span className="text-purple-300/75">Istoric temporal</span>
          <p className="text-lg font-bold text-purple-200 mt-0.5">{historicalCount}</p>
        </div>
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-3.5">
          <span className="text-purple-300/75">Relații graf</span>
          <p className="text-lg font-bold text-indigo-300 mt-0.5">{edges.length}</p>
        </div>
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-purple-300/75 block">Context AI</span>
            <span className="text-sm font-semibold text-white">
              {memoryActive ? "Activ" : "Oprit"}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMemoryActive}
            aria-label="Comută memoria activă"
            className={`w-11 h-6 rounded-full transition-colors p-1 shrink-0 ${
              memoryActive ? "bg-purple-600" : "bg-purple-950"
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-white transition-transform ${
                memoryActive ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#120f24] border border-purple-900/40 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setSubTab("browse")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "browse"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span>Căutare Semantică ({items.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("add")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "add"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>Adaugă & Graf Relații</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("security")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "security"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Consolidare & Backup AES</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("vector")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "vector"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>Index Vectorial & Cache</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("workspace")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            subTab === "workspace"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Knowledge Workspace</span>
        </button>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice("")} className="underline shrink-0">
            Închide
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {subTab === "browse" && (
        <div className="flex flex-col gap-4">
          {/* Semantic Search + 15-Type & MCP Scope Filters */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="relative md:col-span-1">
                <Search className="w-4 h-4 text-purple-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Caută după semnificație..."
                  className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
              </div>

              <select aria-label="Filtrează după tipul memoriei"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as MemoryType | "ALL")}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
              >
                <option value="ALL">Toate cele 15 tipuri de memorie</option>
                {MEMORY_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}. {t.label} — {t.description}
                  </option>
                ))}
              </select>

              <select aria-label="Filtrează după agent"
                value={filterScope}
                onChange={(e) => setFilterScope(e.target.value as AgentScope | "ALL")}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
              >
                <option value="ALL">Toți agenții autorizați</option>
                {AGENT_SCOPES.map((sc) => (
                  <option key={sc} value={sc}>
                    Autorizat: {sc}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <label className="flex items-center gap-2 text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHistorical}
                  onChange={(e) => setIncludeHistorical(e.target.checked)}
                  className="w-4 h-4 accent-purple-600 rounded"
                />
                <span>Include istoricul temporal (amintiri înlocuite)</span>
              </label>

              <span className="text-purple-300/75 tabular-nums">
                {filteredItems.length} înregistrări afișate
              </span>
            </div>
          </div>

          {/* Memory Items */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-900/40">
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-purple-300/70">
                Nicio amintire nu corespunde căutării sau filtrelor selectate.
              </div>
            ) : (
              filteredItems.map((m) => {
                const typeMeta = MEMORY_TYPE_BY_ID[m.memoryType];
                const isHistorical = Boolean(m.validTo);
                const isEditing = editingId === m.id;
                const itemEdges = edges.filter(
                  (e) => e.fromId === m.id || e.toId === m.id
                );

                return (
                  <div
                    key={m.id}
                    className={`p-4 flex flex-col gap-2 ${
                      isHistorical ? "opacity-60 bg-[#0d0a1a]" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-purple-300/80 tabular-nums">
                        <span className="font-mono font-bold text-purple-300">
                          #{typeMeta.code} {typeMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-white uppercase tracking-wide">
                          {m.key}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          P{m.priority} · Sursă: {m.source}
                        </span>
                        {isHistorical && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Înlocuit la {new Date(m.validTo!).toLocaleDateString("ro-RO")}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!isHistorical && !isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(m.id);
                              setEditValue(m.value);
                            }}
                            className="p-1.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-purple-300 hover:text-white hover:bg-purple-900/40"
                            title="Actualizează (păstrează istoric temporal)"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(m.id)}
                          className="p-1.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-purple-400 hover:text-rose-400 hover:bg-purple-900/40"
                          title="Șterge definitiv"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="flex flex-col sm:flex-row gap-2 mt-1">
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="flex-1 bg-[#1a1533] border border-purple-500 rounded-xl px-3 py-2 text-sm text-white focus:outline-hidden"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleConfirmInlineEdit(m)}
                            className="px-3 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold"
                          >
                            Salvează versiune nouă
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-2 rounded-xl bg-[#1a1533] text-purple-300"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-100 leading-relaxed">{m.value}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-purple-300/85 pt-1">
                      <span>MCP autorizat: {m.sharedWith.join(", ")}</span>
                      <span className="tabular-nums">
                        Actualizat: {new Date(m.updatedAt).toLocaleString("ro-RO")}
                        {searchQuery.trim() ? ` · Relevanță ${(m.score * 100).toFixed(0)}%` : ""}
                      </span>
                    </div>

                    {itemEdges.length > 0 && (
                      <div className="mt-1 pt-2 border-t border-purple-900/30 flex flex-col gap-1 text-xs text-indigo-300/90">
                        {itemEdges.map((edge) => (
                          <div key={edge.id} className="flex items-center gap-1.5">
                            <GitBranch className="w-3 h-3 shrink-0" />
                            <span>
                              {itemById.get(edge.fromId)?.key || "Entitate"} —{" "}
                              <strong className="text-indigo-200">{edge.relation}</strong> →{" "}
                              {edge.toLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === "add" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Add Memory Form */}
          <form
            onSubmit={handleSaveMemory}
            className="lg:col-span-7 bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-3.5"
          >
            <h3 className="text-sm font-bold text-white">
              Adaugă în AP Persistent Memory Engine
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-purple-200">Tip memorie (01–15)</label>
                <select aria-label="Tipul memoriei"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as MemoryType)}
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {MEMORY_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code}. {t.label} ({t.description})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs text-purple-200">Prioritate</label>
                <select aria-label="Prioritatea memoriei"
                  value={String(newPriority)}
                  onChange={(e) => setNewPriority(Number(e.target.value) as 1 | 2 | 3)}
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="1">1 — Critică (mereu în context)</option>
                  <option value="2">2 — Normală (recuperare semantică)</option>
                  <option value="3">3 — Arhivă / Secundară</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-purple-200">Cheie / Concept</label>
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Ex: Partener UPA Ilfov, Regula ofertare, Decizie preț..."
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-hidden focus:border-purple-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-purple-200">Conținut de reținut</label>
              <textarea
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder={`Detaliu pe care ${assistantName} îl va corela semantic și temporal...`}
                rows={3}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-hidden focus:border-purple-500 resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-purple-900/30">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-purple-300/80">Relație graf (opțional)</label>
                <input
                  type="text"
                  value={relName}
                  onChange={(e) => setRelName(e.target.value)}
                  placeholder="Ex: colaborează_cu / are_CUI"
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-purple-300/80">Entitate țintă (opțional)</label>
                <input
                  type="text"
                  value={relTarget}
                  onChange={(e) => setRelTarget(e.target.value)}
                  placeholder="Ex: Makita Romania SRL"
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 pt-1">
              <span className="text-xs text-purple-300/80">
                Partajare selectivă autorizată între agenți (MCP):
              </span>
              <div className="flex flex-wrap gap-3 text-xs text-purple-100">
                {AGENT_SCOPES.map((sc) => (
                  <label key={sc} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newScopes.includes(sc)}
                      onChange={() => toggleScope(sc)}
                      className="w-3.5 h-3.5 accent-purple-600 rounded"
                    />
                    <span>{sc}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Salvează cu verificare duplicate/conflicte</span>
              </button>
            </div>
          </form>

          {/* Knowledge Graph Panel */}
          <div className="lg:col-span-5 bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-indigo-400" />
                <span>Graf Relațional & Temporal</span>
              </h3>
              <p className="text-xs text-purple-300/75 mt-0.5">
                Conectează persoane, companii, proiecte și actualizări istorice.
              </p>
            </div>

            <form onSubmit={handleAddEdge} className="flex flex-col gap-2.5 border-b border-purple-900/30 pb-3">
              <select aria-label="Memoria de la care pleacă legătura"
                value={edgeFromId}
                onChange={(e) => setEdgeFromId(e.target.value)}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="">Alege amintirea sursă...</option>
                {items
                  .filter((m) => !m.validTo)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.key}: {m.value.slice(0, 42)}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                value={edgeRel}
                onChange={(e) => setEdgeRel(e.target.value)}
                placeholder="Relație (ex: responsabil_pentru, depinde_de)"
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={edgeToLabel}
                onChange={(e) => setEdgeToLabel(e.target.value)}
                placeholder="Țintă (companie, persoană, proiect)"
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="py-2 rounded-xl bg-[#1a1533] border border-purple-700/60 hover:border-purple-400 text-xs font-semibold text-purple-100"
              >
                Adaugă relație în graf
              </button>
            </form>

            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto text-xs">
              {edges.length === 0 ? (
                <p className="text-purple-300/80 text-center py-4">
                  Încă nu există relații în graf.
                </p>
              ) : (
                edges.map((edge) => (
                  <div
                    key={edge.id}
                    className="p-2.5 rounded-xl bg-[#1a1533] border border-purple-900/40 flex items-center justify-between gap-2"
                  >
                    <div className="text-purple-100 leading-snug">
                      <span className="font-semibold">
                        {itemById.get(edge.fromId)?.key || "Nod"}
                      </span>{" "}
                      <span className="text-indigo-300">[{edge.relation}]</span>{" "}
                      <span>{edge.toLabel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStore(
                          items,
                          edges.filter((e) => e.id !== edge.id)
                        )
                      }
                      className="text-purple-400 hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === "security" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Mem0 Periodic Consolidation */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" />
                <span>Consolidare Mem0</span>
              </h3>
              <p className="text-xs text-purple-300/75 mt-1 leading-relaxed">
                Scanează toate amintirile active pentru a uni duplicatele semantice și a rezolva contradicțiile prin arhivare temporală.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunConsolidation}
              className="mt-auto py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>Rulează consolidarea acum</span>
            </button>
          </div>

          {/* AES-256-GCM Encrypted Backup & Restore */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Backup & Restaurare Criptată (AES-256-GCM)</span>
              </h3>
              <p className="text-xs text-purple-300/75 mt-1 leading-relaxed">
                Memoria ta personală nu este urcată în clar pe GitHub. Criptează local cu PBKDF2 + AES-256-GCM înainte de export.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs text-purple-200">Parolă criptare export</label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Minim 4 caractere..."
                  className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleExportEncrypted()}
                  className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export criptat</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-purple-900/30">
              <label className="text-xs text-purple-200">Restaurare din fișier `.apmem.json`</label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Parolă decriptare..."
                  className="flex-1 bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white"
                />
                <label className="px-3.5 py-2 rounded-xl bg-[#1a1533] border border-purple-700/60 hover:border-purple-400 text-purple-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importă</span>
                  <input
                    type="file"
                    accept=".json,.apmem.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportEncrypted(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === "vector" && (
        <div className="flex flex-col gap-6">
          {/* Header Info Banner */}
          <div className="bg-gradient-to-r from-purple-950/70 via-[#181236] to-indigo-950/70 border border-purple-800/50 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center shrink-0 text-purple-300">
                <Cpu className="w-5 h-5 text-purple-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">Index Vectorial Local & Cache Cheie-Valoare</h3>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 border border-indigo-800/60 font-semibold">
                    64-dim Cosinus · Exhaustiv
                  </span>
                </div>
                <p className="text-xs text-purple-300/80 mt-1 max-w-2xl leading-relaxed">
                  Motor local compus din <strong>Index Vectorial 64-dim</strong> (proiecție deterministă FNV-1a/djb2 și similaritate cosinus exhaustivă, fără Google ScaNN) și <strong>Cache local cheie-valoare</strong> (stocare rapidă în memorie + browser).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSyncLevelDb}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-900/60 hover:bg-purple-800/80 border border-purple-700/60 text-purple-200 text-xs font-semibold transition-colors"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Sincronizează Cache</span>
              </button>
              <button
                type="button"
                onClick={handleRunVectorBenchmark}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow-sm"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Rulează Benchmark (100x)</span>
              </button>
            </div>
          </div>

          {levelSyncNotice && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{levelSyncNotice}</span>
            </div>
          )}

          {/* Engine Metrics Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-xs text-purple-300/70 font-mono">Vectori Indexați Local</span>
              <span className="text-xl font-bold font-mono text-white">{vectorIndex.size()} vectori</span>
              <span className="text-xs text-purple-300/80">64 dimensiuni / float32</span>
            </div>
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-xs text-purple-300/70 font-mono">Latență Ultima Interogare</span>
              <span className="text-xl font-bold font-mono text-emerald-400">
                {vectorSearchResults.latencyMs > 0 ? `${vectorSearchResults.latencyMs} ms` : "< 0.20 ms"}
              </span>
              <span className="text-xs text-purple-300/80">Scanare cosinus exhaustivă</span>
            </div>
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-xs text-purple-300/70 font-mono">Cache Cheie-Valoare</span>
              <span className="text-xl font-bold font-mono text-indigo-300">
                {memoryLevelCache.size()} chei
              </span>
              <span className="text-xs text-purple-300/80">In-memory O(1) Cache</span>
            </div>
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-xs text-purple-300/70 font-mono">Benchmark Index Local</span>
              <span className="text-xl font-bold font-mono text-purple-200">
                {benchStats ? `${benchStats.qps.toLocaleString()} QPS` : "Gata de test"}
              </span>
              <span className="text-xs text-purple-300/80">
                {benchStats ? `Medie: ${benchStats.avgLatencyMs} ms` : "100 interogări"}
              </span>
            </div>
          </div>

          {/* Interactive Semantic Vector Retrieval (gemini-embedding-2 + Index Vectorial Local) */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-purple-900/40 pb-3">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Search className="w-4 h-4 text-purple-400" />
                  Căutare Semantică Vectorială & Potrivire Similaritate
                </h4>
                <p className="text-xs text-purple-300/70">
                  Embeddings dense generate cu <span className="text-purple-300 font-mono">gemini-embedding-2</span> și potrivire cosinus pe indexul vectorial local.
                </p>
              </div>

              {/* Engine Toggle Buttons */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#181433] border border-purple-800/40 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setEngineType("gemini-embedding-2")}
                  className={`text-xs font-mono px-2.5 py-1 rounded-lg transition-all ${
                    engineType === "gemini-embedding-2"
                      ? "bg-purple-600 text-white font-bold shadow-[0_0_12px_rgba(168,85,247,0.4)]"
                      : "text-purple-300/70 hover:text-white"
                  }`}
                >
                  gemini-embedding-2
                </button>
                <button
                  type="button"
                  onClick={() => setEngineType("local-vector")}
                  className={`text-xs font-mono px-2.5 py-1 rounded-lg transition-all ${
                    engineType === "local-vector"
                      ? "bg-purple-600 text-white font-bold shadow-[0_0_12px_rgba(168,85,247,0.4)]"
                      : "text-purple-300/70 hover:text-white"
                  }`}
                >
                  Cosinus Local
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs font-mono text-purple-300">
              <span className="text-xs text-purple-300/70">
                {engineType === "gemini-embedding-2"
                  ? geminiDims > 0
                    ? `Vectori ${geminiDims}D · Latență ${geminiLatencyMs} ms`
                    : "Motor neuronal multimodal"
                  : `Latență similaritate cosinus: ${vectorSearchResults.latencyMs} ms`}
              </span>
              {geminiLoading && (
                <span className="text-xs text-purple-300 animate-pulse">Se calculează vectorul embedding...</span>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                value={vectorQuery}
                onChange={(e) => setVectorQuery(e.target.value)}
                placeholder="Introdu un concept semantic (ex: fondator, accesibilitate, buget, partajare)..."
                className="w-full bg-[#181433] border border-purple-900/60 rounded-xl px-4 py-2.5 text-xs text-white placeholder:text-purple-400/40 focus:outline-hidden focus:border-purple-500"
              />
            </div>

            <div className="flex flex-col gap-2.5">
              {engineType === "gemini-embedding-2" ? (
                geminiMatches.length === 0 ? (
                  <div className="p-4 rounded-xl bg-purple-950/20 border border-purple-900/40 text-purple-300/80 text-xs text-center">
                    {geminiLoading
                      ? "Calculez vectorii cu gemini-embedding-2..."
                      : `Niciun rezultat peste pragul de similaritate pentru „${vectorQuery}”.`}
                  </div>
                ) : (
                  geminiMatches.map((res, idx) => (
                    <div
                      key={res.id}
                      className="p-3.5 rounded-xl bg-[#181433] border border-purple-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-purple-700/60 transition-colors"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-lg bg-purple-900/40 border border-purple-700/50 flex items-center justify-center shrink-0 text-xs font-bold font-mono text-purple-300">
                          #{idx + 1}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">{res.metadata?.key || res.id}</span>
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/50">
                              {res.metadata?.memoryType || "gemini-2"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                            {res.metadata?.value || res.text}
                          </p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-purple-900/30">
                        <span className="text-xs text-purple-400 font-mono">Similaritate cosinus</span>
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 rounded-full bg-purple-950 overflow-hidden border border-purple-900/60">
                            <div
                              className="h-full bg-gradient-to-r from-purple-500 to-emerald-400"
                              style={{ width: `${Math.min(100, Math.round(res.score * 100))}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold font-mono text-emerald-300">
                            {(res.score * 100).toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )
              ) : vectorSearchResults.results.length === 0 ? (
                <div className="p-4 rounded-xl bg-purple-950/20 border border-purple-900/40 text-purple-300/80 text-xs text-center">
                  Niciun rezultat peste pragul minim de similaritate cosinus pentru „{vectorQuery}”.
                </div>
              ) : (
                vectorSearchResults.results.map((res, idx) => (
                  <div
                    key={res.id}
                    className="p-3.5 rounded-xl bg-[#181433] border border-purple-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-purple-700/60 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-7 h-7 rounded-lg bg-purple-900/40 border border-purple-700/50 flex items-center justify-center shrink-0 text-xs font-bold font-mono text-purple-300">
                        #{idx + 1}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{res.metadata?.key || res.id}</span>
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/50">
                            {res.metadata?.memoryType || "vector"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1 line-clamp-2">{res.metadata?.value || res.textSnippet}</p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-purple-900/30">
                      <span className="text-xs text-purple-400 font-mono">Similaritate cosinus</span>
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 rounded-full bg-purple-950 overflow-hidden border border-purple-900/60">
                          <div
                            className="h-full bg-gradient-to-r from-purple-500 to-emerald-400"
                            style={{ width: `${Math.round(res.score * 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold font-mono text-emerald-300">
                          {(res.score * 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {subTab === "workspace" && (
        <APKnowledgeWorkspace
          memoryItems={items}
          memoryEdges={edges}
          onUpdateMemoryStore={onUpdateStore}
          onLogJournal={onLogJournal}
        />
      )}
    </div>
  );
}
