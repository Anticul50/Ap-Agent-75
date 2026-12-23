import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  FileDown,
  History,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Workflow,
} from "lucide-react";
import {
  FLOW_ACTION_CATALOG,
  type AutomationFlow,
  type AutomationFlowRunLog,
  type FlowActionType,
  type FlowSchedulePreset,
  type FlowStepConfig,
  type FlowTriggerType,
} from "./contracts";
import { getSharedKnowledgeWorkspaceStore } from "../ap-knowledge-workspace/crdt-workspace-store";
import { saveBusinessArchiveRecord } from "../ap-google-expansion/business-archive-firestore";
import { downloadAccessibleReportHtml } from "../ap-google-expansion/accessible-report-export";

type PanelTab = "flows" | "builder" | "runs";

interface CostGuardInfo {
  active: boolean;
  dailySpentEur: number;
  monthlySpentEur: number;
  remainingDailyEur: number;
  remainingMonthlyEur: number;
  withinBudget: boolean;
}

const TRIGGER_LABELS: Record<FlowTriggerType, string> = {
  manual: "Manual (la cerere)",
  schedule: "Programat (local)",
  voice_keyword: "Cuvânt-cheie vocal",
  webhook_in: "Webhook extern",
};

const SCHEDULE_LABELS: Record<FlowSchedulePreset, string> = {
  every_15m: "La fiecare 15 minute",
  hourly: "Orar",
  daily_0900: "Zilnic",
  weekly_monday: "Săptămânal",
};

const RUN_STATUS_LABELS: Record<AutomationFlowRunLog["status"], string> = {
  success: "Reușit",
  partial: "Parțial (pași opționali omiși)",
  skipped: "Oprit controlat",
  error: "Eroare",
};

export function APAutomationFlowsPanel() {
  const [tab, setTab] = useState<PanelTab>("flows");
  const [flows, setFlows] = useState<AutomationFlow[]>([]);
  const [runs, setRuns] = useState<AutomationFlowRunLog[]>([]);
  const [costGuard, setCostGuard] = useState<CostGuardInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningFlowId, setRunningFlowId] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<AutomationFlowRunLog | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Voice Trigger Tester
  const [voicePhrase, setVoicePhrase] = useState("urgent verifică oferta pentru clientul nou");
  const [voiceRunning, setVoiceRunning] = useState(false);

  // Builder State
  const [builderName, setBuilderName] = useState("");
  const [builderDesc, setBuilderDesc] = useState("");
  const [builderTriggerType, setBuilderTriggerType] = useState<FlowTriggerType>("manual");
  const [builderSchedule, setBuilderSchedule] = useState<FlowSchedulePreset>("daily_0900");
  const [builderVoiceKeyword, setBuilderVoiceKeyword] = useState("briefing");
  const [builderSteps, setBuilderSteps] = useState<FlowStepConfig[]>([
    {
      id: "s1",
      name: "Curs oficial BNR",
      action: "public_api_bnr_rates",
      params: { currencies: "EUR,USD" },
    },
    {
      id: "s2",
      name: "Salvează document în Knowledge Workspace",
      action: "workspace_create_note",
      params: {
        title: "Raport Automat {{now.date}}",
        space: "profesional",
        content: "{{steps.s1.summary}}",
      },
    },
  ]);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/automation-flows/status");
      const data = await res.json();
      if (res.ok && data.ok) {
        setFlows(data.flows || []);
        setRuns(data.runs || []);
        setCostGuard(data.costGuard || null);
      } else {
        setError(data.error || "Nu s-a putut încărca motorul AP Automation Flows.");
      }
    } catch {
      setError("Serverul local AP Automation Flows nu a răspuns.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const pullWorkspaceUpdatesFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/knowledge-workspace/sync/snapshot");
      const data = await res.json();
      if (res.ok && data.ok && data.stateBase64) {
        getSharedKnowledgeWorkspaceStore().applyCrdtUpdateBase64(data.stateBase64);
      }
    } catch {
      // Non-blocking sync pull
    }
  }, []);

  const handleRunFlow = async (flow: AutomationFlow) => {
    setRunningFlowId(flow.id);
    setNotice("");
    setError("");
    try {
      const triggerText =
        flow.trigger.type === "voice_keyword" && flow.trigger.voiceKeyword
          ? `Test ${flow.trigger.voiceKeyword}: verificare flux automat`
          : "";
      const res = await fetch(`/api/integrations/automation-flows/flows/${encodeURIComponent(flow.id)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ triggerText }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Execuția fluxului a eșuat.");
      }
      setLatestRun(data.run);
      if (data.run?.createdWorkspaceDocId || data.run?.createdWorkspaceTaskId) {
        await pullWorkspaceUpdatesFromServer();
      }
      await loadStatus();
      setNotice(
        `Fluxul „${flow.name}” a finalizat (${RUN_STATUS_LABELS[data.run.status as AutomationFlowRunLog["status"]]}) în ${data.run.durationMs} ms.`
      );
    } catch (err: any) {
      setError(err?.message || "Eroare la executarea fluxului.");
    } finally {
      setRunningFlowId(null);
    }
  };

  const handleToggleFlow = async (flow: AutomationFlow) => {
    try {
      const res = await fetch(`/api/integrations/automation-flows/flows/${encodeURIComponent(flow.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !flow.enabled }),
      });
      if (res.ok) {
        await loadStatus();
        setNotice(`Fluxul „${flow.name}” a fost ${!flow.enabled ? "activat" : "dezactivat"}.`);
      }
    } catch {
      setError("Nu s-a putut actualiza starea fluxului.");
    }
  };

  const handleDeleteFlow = async (flow: AutomationFlow) => {
    try {
      const res = await fetch(`/api/integrations/automation-flows/flows/${encodeURIComponent(flow.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadStatus();
        setNotice(`Fluxul „${flow.name}” a fost șters.`);
      }
    } catch {
      setError("Nu s-a putut șterge fluxul.");
    }
  };

  const handleVoiceTriggerTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voicePhrase.trim()) return;
    setVoiceRunning(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/integrations/automation-flows/voice-trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: voicePhrase.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la testul vocal.");
      }
      if (data.runs?.[0]) {
        setLatestRun(data.runs[0]);
        await pullWorkspaceUpdatesFromServer();
      }
      await loadStatus();
      setNotice(
        data.matchedCount > 0
          ? `Declanșate ${data.matchedCount} fluxuri vocale și sincronizate în Knowledge Workspace.`
          : "Niciun flux activ nu s-a potrivit cu fraza introdusă."
      );
    } catch (err: any) {
      setError(err?.message || "Testul vocal a eșuat.");
    } finally {
      setVoiceRunning(false);
    }
  };

  const handleAddBuilderStep = (action: FlowActionType) => {
    const meta = FLOW_ACTION_CATALOG.find((a) => a.action === action);
    if (!meta) return;
    const nextIdx = builderSteps.length + 1;
    setBuilderSteps((prev) => [
      ...prev,
      {
        id: `s${nextIdx}`,
        name: meta.label,
        action: meta.action,
        params: { ...meta.defaultParams },
      },
    ]);
  };

  const handleCreateCustomFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!builderName.trim() || builderSteps.length === 0) {
      setError("Introdu un nume de flux și cel puțin un pas.");
      return;
    }
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/integrations/automation-flows/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: builderName.trim(),
          description: builderDesc.trim() || "Flux automatizare personalizat AP Automation Flows.",
          enabled: true,
          trigger: {
            type: builderTriggerType,
            ...(builderTriggerType === "schedule" ? { schedulePreset: builderSchedule } : {}),
            ...(builderTriggerType === "voice_keyword"
              ? { voiceKeyword: builderVoiceKeyword.trim() || "urgent" }
              : {}),
          },
          steps: builderSteps,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Crearea fluxului a eșuat.");
      }
      setBuilderName("");
      setBuilderDesc("");
      await loadStatus();
      setTab("flows");
      setNotice(`Fluxul „${data.flow.name}” a fost salvat și activat.`);
    } catch (err: any) {
      setError(err?.message || "Eroare la crearea fluxului.");
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setNotice("Copiază adresa manual.");
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <section
      aria-label="AP Automation Flows"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-5 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-purple-900/35 pb-4">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Workflow className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <span>AP Automation Flows</span>
          </h3>
          <p className="text-xs text-purple-200/75 mt-1 tabular-nums">
            <span>Orchestrator DAG local-first (MIT / Clean-Room)</span>
            <span aria-hidden="true"> · </span>
            <span>{flows.length} fluxuri</span>
            <span aria-hidden="true"> · </span>
            <span>{runs.length} execuții recente</span>
            {costGuard && (
              <>
                <span aria-hidden="true"> · </span>
                <span>AP Cost Guard activ ({costGuard.remainingDailyEur} EUR buget zilnic rămas)</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          disabled={loading}
          className="min-h-[40px] px-3.5 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs font-medium text-purple-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Actualizează</span>
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Secțiuni AP Automation Flows"
        className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0b0917] border border-purple-900/40 w-fit"
      >
        {(
          [
            { id: "flows", label: `Fluxuri Active (${flows.length})`, icon: Play },
            { id: "builder", label: "Constructor Flux Nou", icon: Plus },
            { id: "runs", label: `Jurnal Execuții & Voce (${runs.length})`, icon: History },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              tab === id
                ? "bg-purple-600 text-white"
                : "text-purple-200/80 hover:text-white hover:bg-purple-950/40"
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Accessible Live Feedback */}
      {(notice || error) && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            error
              ? "bg-rose-950/40 border-rose-500/40 text-rose-100"
              : "bg-emerald-950/35 border-emerald-500/35 text-emerald-100"
          }`}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setNotice("");
              setError("");
            }}
            className="underline shrink-0"
          >
            Închide
          </button>
        </div>
      )}

      {/* ═══════════ TAB 1: ACTIVE FLOWS ═══════════ */}
      {tab === "flows" && (
        <div className="flex flex-col gap-4">
          {flows.length === 0 && !loading ? (
            <p className="text-xs text-purple-300/70 py-6 text-center">
              Nu există încă fluxuri salvate. Creează primul flux din tab-ul „Constructor Flux Nou”.
            </p>
          ) : (
            <div className="divide-y divide-purple-900/35 border border-purple-900/35 rounded-xl bg-[#0d0a1a]">
              {flows.map((flow) => {
                const webhookUrl = `${origin}/api/integrations/automation-flows/webhook/${flow.id}`;
                return (
                  <div key={flow.id} className="p-4 flex flex-col gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-semibold text-white">{flow.name}</h4>
                        <p className="text-xs text-purple-200/75 mt-0.5">{flow.description}</p>
                        <p className="text-[11px] text-purple-300/80 mt-1.5 tabular-nums">
                          <span>Declanșator: {TRIGGER_LABELS[flow.trigger.type]}</span>
                          {flow.trigger.voiceKeyword && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Cuvânt „{flow.trigger.voiceKeyword}”</span>
                            </>
                          )}
                          {flow.trigger.schedulePreset && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{SCHEDULE_LABELS[flow.trigger.schedulePreset]}</span>
                            </>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>{flow.steps.length} pași</span>
                          <span aria-hidden="true"> · </span>
                          <span>{flow.runCount} rulări</span>
                          <span aria-hidden="true"> · </span>
                          <span className={flow.enabled ? "text-emerald-400" : "text-amber-300"}>
                            {flow.enabled ? "Activ" : "Oprit"}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRunFlow(flow)}
                          disabled={runningFlowId === flow.id}
                          className="min-h-[40px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{runningFlowId === flow.id ? "Rulează..." : "Rulează acum"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFlow(flow)}
                          className="min-h-[40px] px-3 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs text-purple-100 whitespace-nowrap shrink-0"
                        >
                          {flow.enabled ? "Dezactivează" : "Activează"}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(flow.id, webhookUrl)}
                          className="min-h-[40px] px-3 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs text-purple-200 flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          {copiedId === flow.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                              <span>Copiat</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Webhook</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFlow(flow)}
                          aria-label={`Șterge fluxul ${flow.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg border border-rose-900/50 text-rose-300 hover:bg-rose-950/40 flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Step Chain Overview */}
                    <div className="text-[11px] text-purple-200/75 flex flex-wrap items-center gap-1.5">
                      {flow.steps.map((s, i) => (
                        <React.Fragment key={s.id}>
                          {i > 0 && <span aria-hidden="true" className="text-purple-500">→</span>}
                          <span>
                            {i + 1}. {s.name}
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Latest Real Execution Trace */}
          {latestRun && (
            <div className="rounded-xl border border-purple-800/50 bg-[#0b0917] p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-white">
                  Ultima execuție reală: {latestRun.flowName}
                </h4>
                <span className="text-[11px] text-purple-300/75 tabular-nums">
                  {RUN_STATUS_LABELS[latestRun.status]} · {latestRun.durationMs} ms
                </span>
              </div>
              <ol className="divide-y divide-purple-900/30 text-xs">
                {latestRun.steps.map((st) => (
                  <li key={st.stepId} className="py-2 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{st.stepName}</span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          st.status === "success"
                            ? "text-emerald-400"
                            : st.status === "error"
                            ? "text-rose-400"
                            : "text-amber-300"
                        }`}
                      >
                        {st.status} · {st.durationMs} ms
                      </span>
                    </div>
                    <p className="text-purple-200/80 whitespace-pre-line">{st.summary}</p>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-purple-900/35">
                <button
                  type="button"
                  onClick={() =>
                    downloadAccessibleReportHtml(`raport-flux-${latestRun.flowId}`, {
                      reportType: "Raport Execuție Flux Automat",
                      title: latestRun.flowName,
                      subtitle: `Executat în ${latestRun.durationMs} ms (${RUN_STATUS_LABELS[latestRun.status]})`,
                      generatedAtIso: latestRun.finishedAt,
                      sections: latestRun.steps.map((st) => ({
                        heading: `${st.stepName} (${st.status})`,
                        paragraphs: [st.summary],
                      })),
                    })
                  }
                  className="min-h-[40px] px-3 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs text-purple-100 inline-flex items-center gap-1.5"
                >
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Descarcă Raport Accesibil</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setError("");
                    try {
                      await saveBusinessArchiveRecord({
                        category: "general",
                        title: `Flux: ${latestRun.flowName}`,
                        summary: latestRun.steps
                          .map((st) => `${st.stepName}: ${st.summary}`)
                          .join("\n")
                          .slice(0, 3500),
                        tags: ["automation-flow", latestRun.status],
                      });
                      setNotice(`Execuția fluxului „${latestRun.flowName}” a fost salvată în Arhiva Cloud.`);
                    } catch (err: any) {
                      setError(err?.message || "Conectează-te cu Google în Arhiva Cloud pentru salvare.");
                    }
                  }}
                  className="min-h-[40px] px-3 rounded-lg border border-emerald-700/60 hover:bg-emerald-950/40 text-xs text-emerald-200 inline-flex items-center gap-1.5"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvează în Arhiva Cloud</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════ TAB 2: DAG BUILDER ═══════════ */}
      {tab === "builder" && (
        <form onSubmit={handleCreateCustomFlow} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="flow-name" className="text-xs font-medium text-purple-200">
                Nume flux
              </label>
              <input
                id="flow-name"
                type="text"
                value={builderName}
                onChange={(e) => setBuilderName(e.target.value)}
                placeholder="Ex: Alertă Curs EUR + Raport Workspace"
                className="min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="flow-desc" className="text-xs font-medium text-purple-200">
                Descriere
              </label>
              <input
                id="flow-desc"
                type="text"
                value={builderDesc}
                onChange={(e) => setBuilderDesc(e.target.value)}
                placeholder="Ce automatizează acest flux..."
                className="min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="flow-trigger" className="text-xs font-medium text-purple-200">
                Tip declanșator (Când X...)
              </label>
              <select
                id="flow-trigger"
                value={builderTriggerType}
                onChange={(e) => setBuilderTriggerType(e.target.value as FlowTriggerType)}
                className="min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
              >
                {Object.entries(TRIGGER_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            {builderTriggerType === "schedule" && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="flow-sched" className="text-xs font-medium text-purple-200">
                  Frecvență locală
                </label>
                <select
                  id="flow-sched"
                  value={builderSchedule}
                  onChange={(e) => setBuilderSchedule(e.target.value as FlowSchedulePreset)}
                  className="min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                >
                  {Object.entries(SCHEDULE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {builderTriggerType === "voice_keyword" && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="flow-kw" className="text-xs font-medium text-purple-200">
                  Cuvânt-cheie vocal
                </label>
                <input
                  id="flow-kw"
                  type="text"
                  value={builderVoiceKeyword}
                  onChange={(e) => setBuilderVoiceKeyword(e.target.value)}
                  placeholder="Ex: urgent, dosar, briefing"
                  className="min-h-[42px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 text-xs text-white"
                />
              </div>
            )}
          </div>

          {/* Add Action Steps from Real Catalog */}
          <div className="border-t border-purple-900/35 pt-4 flex flex-col gap-2.5">
            <p className="text-xs font-semibold text-white">
              Adaugă pași reali (→ Fă Y) · Poți folosi variabilele{" "}
              <code className="font-mono text-purple-300">{"{{last.summary}}"}</code>,{" "}
              <code className="font-mono text-purple-300">{"{{trigger.text}}"}</code>,{" "}
              <code className="font-mono text-purple-300">{"{{now.date}}"}</code>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {FLOW_ACTION_CATALOG.map((item) => (
                <button
                  key={item.action}
                  type="button"
                  onClick={() => handleAddBuilderStep(item.action)}
                  className="min-h-[38px] px-3 rounded-lg bg-[#0b0917] border border-purple-900/50 hover:border-purple-500 text-xs text-purple-100 whitespace-nowrap"
                >
                  + {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Ordered Steps Editor */}
          <div className="flex flex-col gap-2.5">
            {builderSteps.map((step, idx) => (
              <div
                key={`${step.id}-${idx}`}
                className="p-3.5 rounded-xl bg-[#0b0917] border border-purple-900/45 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white tabular-nums">
                    Pas {idx + 1} ({step.id}): {step.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setBuilderSteps((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-xs text-rose-300 hover:underline"
                  >
                    Elimină
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(step.params).map(([paramKey, paramVal]) => (
                    <label key={paramKey} className="flex flex-col gap-1 text-[11px] text-purple-300/80">
                      <span>{paramKey}</span>
                      <input
                        type="text"
                        value={paramVal}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setBuilderSteps((prev) =>
                            prev.map((s, i) =>
                              i === idx ? { ...s, params: { ...s.params, [paramKey]: nextVal } } : s
                            )
                          );
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#120f24] border border-purple-900/50 text-xs text-white"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white whitespace-nowrap"
            >
              Salvează și activează fluxul
            </button>
          </div>
        </form>
      )}

      {/* ═══════════ TAB 3: RUN LOGS & VOICE TRIGGER TESTER ═══════════ */}
      {tab === "runs" && (
        <div className="flex flex-col gap-4">
          <form
            onSubmit={handleVoiceTriggerTest}
            className="p-4 rounded-xl bg-[#0b0917] border border-purple-900/45 flex flex-col gap-2.5"
          >
            <label htmlFor="paf-voice-test" className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
              <span>Testează declanșarea fluxurilor prin comandă vocală / text</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="paf-voice-test"
                type="text"
                value={voicePhrase}
                onChange={(e) => setVoicePhrase(e.target.value)}
                placeholder="Ex: urgent revizuire contract UPA"
                className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-lg bg-[#120f24] border border-purple-900/50 text-xs text-white"
              />
              <button
                type="submit"
                disabled={voiceRunning}
                className="min-h-[42px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                {voiceRunning ? "Execută..." : "Declanșează flux vocal"}
              </button>
            </div>
          </form>

          {runs.length === 0 ? (
            <p className="text-xs text-purple-300/70 py-6 text-center">
              Nicio execuție înregistrată încă. Apasă „Rulează acum” pe un flux pentru a vedea rezultatele reale.
            </p>
          ) : (
            <div className="divide-y divide-purple-900/35 border border-purple-900/35 rounded-xl bg-[#0b0917]">
              {runs.map((run) => (
                <div key={run.runId} className="p-4 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{run.flowName}</span>
                    <span className="text-[11px] font-mono text-purple-300/75 tabular-nums">
                      {RUN_STATUS_LABELS[run.status]} · {run.durationMs} ms ·{" "}
                      {new Date(run.finishedAt).toLocaleString("ro-RO")}
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-200/75">
                    {run.steps.map((s) => `${s.stepName}: ${s.status}`).join(" · ")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
