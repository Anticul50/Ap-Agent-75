/**
 * ENHANCEMENTS #1, #2, #3 & #4: Unified Executive Command Dashboard
 *
 * Single-elevation, WCAG 2.2 AA accessible command center combining:
 * - Natural Romanian Voice & Text Command Bar (Web Speech dictation + server dispatcher + WAV audio readout)
 * - 4 One-Click Operational Shortcuts (Daily RO Briefing, Site Audit WCAG+Vitals, EU/RO Tenders, Cloud Archive Report)
 * - Live Cloud Business Archive overview (Firestore, user-isolated, bounded query)
 * - Recent AP Automation Flows executions + 1-click Accessible HTML/PDF report exports
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  ArrowRight,
  BookmarkPlus,
  Cloud,
  ExternalLink,
  FileDown,
  Loader2,
  LogIn,
  Mic,
  MicOff,
  Play,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import { auth, signInWithGoogle } from "../../lib/firebase-client";
import type { BusinessArchiveCategory, BusinessArchiveRecord } from "./contracts";
import {
  listBusinessArchiveRecords,
  saveBusinessArchiveRecord,
} from "./business-archive-firestore";
import {
  downloadAccessibleReportHtml,
  printAccessibleReportPdf,
} from "./accessible-report-export";

interface CommandResult {
  id: string;
  command: string;
  intent: string;
  intentLabel: string;
  title: string;
  summary: string;
  details: string;
  spokenReply: string;
  sourceUrl: string;
  score: number;
  archiveCategory: BusinessArchiveCategory;
  citations: Array<{ title: string; url: string; domain: string }>;
  executedAt: string;
  latencyMs: number;
}

interface AutomationRunSummary {
  runId: string;
  flowId: string;
  flowName: string;
  status: string;
  durationMs: number;
  finishedAt: string;
}

interface APExecutiveCommandHubProps {
  onSelectSection?: (section: "google_expansion" | "open_ecosystem" | "automation_flows" | "knowledge_workspace") => void;
}

const API_BASE = "/api/integrations/google-expansion";

const CATEGORY_LABELS: Record<BusinessArchiveCategory, string> = {
  factura: "Factură",
  audit_wcag: "Audit WCAG",
  licitatie: "Licitație",
  cercetare: "Cercetare",
  youtube: "YouTube",
  web_vitals: "Web Vitals",
  general: "General",
};

export function APExecutiveCommandHub({ onSelectSection }: APExecutiveCommandHubProps) {
  const [commandInput, setCommandInput] = useState("");
  const [running, setRunning] = useState(false);
  const [listening, setListening] = useState(false);
  const [commandResult, setCommandResult] = useState<CommandResult | null>(null);
  const [spokenAudioUrl, setSpokenAudioUrl] = useState("");
  const [ttsLoading, setTtsLoading] = useState(false);

  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [recentArchive, setRecentArchive] = useState<BusinessArchiveRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [recentRuns, setRecentRuns] = useState<AutomationRunSummary[]>([]);
  const [activeFlowsCount, setActiveFlowsCount] = useState<number>(0);

  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [selfDiagAuth, setSelfDiagAuth] = useState<boolean>(true);
  const [selfDiagSaving, setSelfDiagSaving] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setFbUser(u));
    return () => unsub();
  }, []);

  const loadDashboardData = useCallback(async () => {
    try {
      const flowRes = await fetch("/api/integrations/automation-flows/status");
      if (flowRes.ok) {
        const flowJson = await flowRes.json();
        setActiveFlowsCount(Array.isArray(flowJson.flows) ? flowJson.flows.filter((f: any) => f.enabled).length : 0);
        setRecentRuns(Array.isArray(flowJson.runs) ? flowJson.runs.slice(0, 4) : []);
      }
    } catch {
      // non-fatal
    }

    try {
      const diagRes = await fetch(`${API_BASE}/self-diagnostics`, { cache: "no-store" });
      if (diagRes.ok) {
        const diagJson = await diagRes.json();
        if (typeof diagJson?.auth?.authorized === "boolean") {
          setSelfDiagAuth(diagJson.auth.authorized);
        }
      }
    } catch {
      // non-fatal
    }

    if (auth.currentUser) {
      setArchiveLoading(true);
      try {
        const recs = await listBusinessArchiveRecords("all");
        setRecentArchive(recs.slice(0, 6));
      } catch {
        // non-fatal if offline
      } finally {
        setArchiveLoading(false);
      }
    } else {
      setRecentArchive([]);
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [fbUser, loadDashboardData]);

  const handleToggleSelfDiagAuth = async () => {
    setSelfDiagSaving(true);
    setErrorMsg("");
    setNotice("");
    try {
      const nextVal = !selfDiagAuth;
      const resp = await fetch(`${API_BASE}/self-diagnostics/authorization`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authorized: nextVal }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut actualiza autorizația.");
      setSelfDiagAuth(Boolean(data?.auth?.authorized));
      setNotice(
        data?.auth?.authorized
          ? "Autorizația de auto-diagnostic este ACTIVĂ. Agentul AP poate răspunde live la întrebări despre modele, stocare, fluxuri și buget."
          : "Autorizația de auto-diagnostic a fost REVOCATĂ."
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la schimbarea autorizației.");
    } finally {
      setSelfDiagSaving(false);
    }
  };

  const executeCommand = async (rawCmd: string) => {
    const trimmed = rawCmd.trim();
    if (!trimmed) return;
    setRunning(true);
    setErrorMsg("");
    setNotice("");
    setSpokenAudioUrl("");
    try {
      const resp = await fetch(`${API_BASE}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: trimmed }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data?.error || "Comanda nu a putut fi executată.");
      }
      setCommandResult(data.result);
      void loadDashboardData();
    } catch (err: any) {
      setErrorMsg(err?.message || "A apărut o eroare la executarea comenzii.");
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeCommand(commandInput);
  };

  const toggleVoiceDictation = () => {
    setErrorMsg("");
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg("Dictarea vocală în browser nu este suportată pe acest dispozitiv. Poți tasta direct comanda.");
      return;
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "ro-RO";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      setErrorMsg("Nu am putut prelua microfonul. Verifică permisiunea sau tastează comanda.");
    };
    rec.onresult = (event: any) => {
      const spoken = String(event?.results?.[0]?.[0]?.transcript || "").trim();
      if (spoken) {
        setCommandInput(spoken);
        void executeCommand(spoken);
      }
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const handleReadResultAloud = async () => {
    if (!commandResult?.spokenReply) return;
    setTtsLoading(true);
    setErrorMsg("");
    try {
      const resp = await fetch(`${API_BASE}/media/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: commandResult.spokenReply.slice(0, 800),
          voice: "Kore",
          language: "ro-RO",
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.result?.audioBase64) {
        throw new Error(data?.error || "Nu am putut genera audio WAV.");
      }
      setSpokenAudioUrl(`data:audio/wav;base64,${data.result.audioBase64}`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Redarea vocală nu a reușit.");
    } finally {
      setTtsLoading(false);
    }
  };

  const handleSaveCommandToWorkspace = async () => {
    if (!commandResult) return;
    setErrorMsg("");
    try {
      const resp = await fetch(`${API_BASE}/save-workspace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: commandResult.title,
          summary: commandResult.summary,
          details: commandResult.details,
          tags: [commandResult.intent, "comanda-aura"],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Salvarea în Workspace a eșuat.");
      setNotice(`Salvat în Knowledge Workspace: „${commandResult.title}”.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut salva în Workspace.");
    }
  };

  const handleSaveCommandToCloud = async () => {
    if (!commandResult) return;
    setErrorMsg("");
    if (!auth.currentUser) {
      setErrorMsg("Conectează-te cu Google mai jos pentru a salva rezultatul în Arhiva Business Cloud.");
      return;
    }
    try {
      const saved = await saveBusinessArchiveRecord({
        category: commandResult.archiveCategory,
        title: commandResult.title,
        summary: commandResult.details.slice(0, 3500),
        sourceUrl: commandResult.sourceUrl,
        score: commandResult.score,
        tags: [commandResult.intent, "dashboard"],
      });
      setRecentArchive((prev) => [saved, ...prev.slice(0, 5)]);
      setNotice(`Salvat în Arhiva Business Cloud: „${saved.title}”.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Salvarea în Arhiva Cloud a eșuat.");
    }
  };

  const buildCommandReportPayload = (res: CommandResult) => ({
    reportType: res.intentLabel,
    title: res.title,
    subtitle: `Comandă executată: ${res.command}`,
    generatedAtIso: res.executedAt,
    sourceUrl: res.sourceUrl,
    metrics: [
      { label: "Modul activat", value: res.intentLabel },
      { label: "Timp răspuns", value: `${res.latencyMs} ms` },
      ...(res.score > 0 ? [{ label: "Scor evaluat", value: `${res.score}/100` }] : []),
      { label: "Surse citate", value: String(res.citations.length) },
    ],
    sections: [
      { heading: "Rezumat executiv", paragraphs: [res.summary] },
      { heading: "Analiză detaliată", paragraphs: [res.details] },
    ],
    links: res.citations.map((c) => ({ title: c.title, url: c.url })),
  });

  const handleExportCloudArchiveReport = () => {
    if (recentArchive.length === 0) {
      setErrorMsg("Nu există înregistrări încărcate din Arhiva Cloud pentru export.");
      return;
    }
    downloadAccessibleReportHtml("raport-executiv-arhiva-cloud", {
      reportType: "Raport Executiv Arhivă Business Cloud",
      title: "Situație Arhivă Business AURA",
      subtitle: `${recentArchive.length} înregistrări recente sincronizate în contul tău`,
      metrics: [
        { label: "Înregistrări incluse", value: String(recentArchive.length) },
        {
          label: "Valoare cumulată",
          value: `${recentArchive.reduce((acc, r) => acc + (r.amountEur || 0), 0).toFixed(2)} EUR`,
        },
      ],
      sections: recentArchive.map((rec) => ({
        heading: `[${CATEGORY_LABELS[rec.category]}] ${rec.title}`,
        paragraphs: [rec.summary],
        bullets: [
          ...(rec.score > 0 ? [`Scor evaluare: ${rec.score}/100`] : []),
          ...(rec.amountEur > 0 ? [`Valoare: ${rec.amountEur} EUR`] : []),
          ...(rec.sourceUrl ? [`Sursă: ${rec.sourceUrl}`] : []),
        ],
      })),
    });
    setNotice("Raportul accesibil al Arhivei Cloud a fost descărcat.");
  };

  const quickActions = [
    {
      label: "Briefing Zilnic România",
      detail: "Curs BNR, vreme live și știri → Workspace",
      command: "Rulează briefing zilnic România cu curs BNR",
    },
    {
      label: "Audit Site WCAG + Viteză",
      detail: "Verificare accesibilitate 2.2 AA și Core Web Vitals",
      command: "Auditează accesibilitate WCAG și viteză https://example.com",
    },
    {
      label: "Licitații EU / RO (TED)",
      detail: "Căutare live achiziții accesibilitate România",
      command: "Caută licitații TED accesibilitate România",
    },
    {
      label: "Cercetare European Accessibility Act",
      detail: "Sinteză live 0 € cu surse verificabile",
      command: "Care sunt obligațiile esențiale European Accessibility Act în România?",
    },
  ];

  return (
    <section
      aria-label="Centru de Comandă Executiv AURA"
      className="bg-[#120f24] border border-purple-900/50 rounded-2xl p-5 flex flex-col gap-6 text-slate-100"
    >
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-white">Centru de Comandă Executiv</h3>
          <p className="text-xs text-purple-200/80 mt-1 tabular-nums">
            <span>Comenzi vocale și text direcționate automat</span>
            <span aria-hidden="true"> · </span>
            <span>{activeFlowsCount} fluxuri active</span>
            <span aria-hidden="true"> · </span>
            <span>{recentArchive.length} înregistrări recente în Cloud</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadDashboardData()}
          className="min-h-[44px] px-3.5 rounded-xl border border-purple-800/60 hover:bg-purple-950/60 text-xs font-medium text-purple-100 inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Actualizează</span>
        </button>
      </header>

      {/* #1 Unified Voice & Text Command Bar */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label htmlFor="aura-exec-command" className="text-xs font-semibold text-purple-100">
          Comandă rapidă (dictează vocal sau tastează: link YouTube, adresă site pentru WCAG/viteză, licitații, curs BNR sau întrebare)
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="aura-exec-command"
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="Ex: Auditează https://example.com · Rezumă link YouTube · Caută licitații TED..."
            className="flex-1 min-w-[220px] min-h-[44px] px-4 rounded-xl bg-[#181330] border border-purple-800/60 text-sm text-white placeholder:text-purple-300/50 focus-visible:outline-2 focus-visible:outline-amber-400"
          />
          <button
            type="button"
            onClick={toggleVoiceDictation}
            aria-label={listening ? "Oprește dictarea vocală" : "Dictează comanda vocal"}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
              listening
                ? "bg-rose-600 border-rose-400 text-white"
                : "bg-[#181330] border-purple-800/60 text-purple-100 hover:bg-purple-950/60"
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
            <span>{listening ? "Ascult..." : "Dictează"}</span>
          </button>
          <button
            type="submit"
            disabled={running}
            className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
            <span>{running ? "Execut..." : "Execută"}</span>
          </button>
        </div>
      </form>

      {/* Feedback messages */}
      {notice && (
        <div role="status" aria-live="polite" className="px-4 py-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-100 text-xs">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-100 text-xs">
          {errorMsg}
        </div>
      )}

      {/* Command Execution Output */}
      {commandResult && (
        <article className="border border-purple-700/50 rounded-xl bg-[#181330] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-900/50 pb-2.5">
            <div>
              <p className="text-xs font-medium text-amber-300">{commandResult.intentLabel}</p>
              <h4 className="text-sm font-bold text-white mt-0.5">{commandResult.title}</h4>
            </div>
            <span className="text-xs text-purple-300 font-mono tabular-nums">
              {commandResult.latencyMs} ms
            </span>
          </div>

          <p className="text-sm text-purple-50 whitespace-pre-wrap leading-relaxed">
            {commandResult.details}
          </p>

          {commandResult.citations.length > 0 && (
            <ul className="flex flex-col gap-1 pt-2 border-t border-purple-900/40">
              {commandResult.citations.slice(0, 5).map((c) => (
                <li key={c.url}>
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-amber-300 hover:underline inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {c.title} ({c.domain})
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}

          {spokenAudioUrl && (
            <div className="pt-2 border-t border-purple-900/40">
              <audio controls autoPlay src={spokenAudioUrl} className="w-full" />
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2 border-t border-purple-900/40">
            <button
              type="button"
              onClick={() => void handleReadResultAloud()}
              disabled={ttsLoading}
              className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {ttsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{ttsLoading ? "Generez vocea..." : "Citește vocal"}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadAccessibleReportHtml(commandResult.title, buildCommandReportPayload(commandResult))
              }
              className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Descarcă Raport HTML</span>
            </button>
            <button
              type="button"
              onClick={() => printAccessibleReportPdf(buildCommandReportPayload(commandResult))}
              className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tipărește / PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveCommandToWorkspace()}
              className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveCommandToCloud()}
              className="min-h-[44px] px-3.5 rounded-xl border border-emerald-600/60 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/40 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Arhiva Cloud</span>
            </button>
          </div>
        </article>
      )}

      {/* 4 Quick 1-Click Operational Shortcuts */}
      <div className="flex flex-col gap-2.5 border-t border-purple-900/40 pt-5">
        <h4 className="text-xs font-semibold text-purple-200">Acțiuni rapide 1-Click</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {quickActions.map((act) => (
            <button
              key={act.label}
              type="button"
              disabled={running}
              onClick={() => {
                setCommandInput(act.command);
                void executeCommand(act.command);
              }}
              className="min-h-[56px] p-3.5 rounded-xl bg-[#16112b] border border-purple-900/50 hover:border-purple-600/70 text-left flex items-center justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 disabled:opacity-50"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">{act.label}</p>
                <p className="text-[11px] text-purple-300/80 mt-0.5 truncate">{act.detail}</p>
              </div>
              <Play className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      {/* Live Summary Split: Cloud Business Archive + Recent Automation Runs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 border-t border-purple-900/40 pt-5">
        {/* Column 1: Cloud Business Archive */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-purple-200">Arhivă Business Cloud (recente)</h4>
            {fbUser && recentArchive.length > 0 && (
              <button
                type="button"
                onClick={handleExportCloudArchiveReport}
                className="min-h-[36px] px-2.5 rounded-lg border border-purple-800/60 text-[11px] font-medium text-amber-300 hover:bg-purple-950/60 whitespace-nowrap"
              >
                Export Raport
              </button>
            )}
          </div>

          {!fbUser ? (
            <div className="p-4 rounded-xl bg-[#16112b] border border-purple-900/45 flex items-center justify-between gap-3 flex-wrap">
              <p className="text-xs text-purple-200/80">
                Conectează-te cu Google pentru a vedea facturile, auditurile și cercetările sincronizate în Cloud.
              </p>
              <button
                type="button"
                onClick={() => void signInWithGoogle().catch(() => {})}
                className="min-h-[40px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Conectare Google</span>
              </button>
            </div>
          ) : archiveLoading ? (
            <p className="text-xs text-purple-300">Se încarcă ultimele înregistrări...</p>
          ) : recentArchive.length === 0 ? (
            <p className="text-xs text-purple-300/75 p-4 rounded-xl bg-[#16112b] border border-purple-900/45">
              Arhiva Cloud este goală. Execută o comandă mai sus și apasă „Arhiva Cloud” pentru prima intrare.
            </p>
          ) : (
            <ul className="divide-y divide-purple-900/35 border border-purple-900/45 rounded-xl bg-[#16112b]">
              {recentArchive.map((rec) => (
                <li key={rec.recordId} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{rec.title}</p>
                    <p className="text-[11px] text-purple-300/80 tabular-nums">
                      {CATEGORY_LABELS[rec.category]}
                      {rec.score > 0 ? ` · Scor ${rec.score}/100` : ""}
                      {rec.amountEur > 0 ? ` · ${rec.amountEur} EUR` : ""}
                    </p>
                  </div>
                  {rec.sourceUrl && (
                    <a
                      href={rec.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Deschide sursa pentru ${rec.title}`}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-amber-300 hover:text-amber-200 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Column 2: Recent Automation Runs + Quick Module Navigation */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-purple-200">Ultimele execuții AP Automation Flows</h4>
            {onSelectSection && (
              <button
                type="button"
                onClick={() => onSelectSection("automation_flows")}
                className="min-h-[36px] px-2.5 rounded-lg text-[11px] font-medium text-purple-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Toate fluxurile</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {recentRuns.length === 0 ? (
            <p className="text-xs text-purple-300/75 p-4 rounded-xl bg-[#16112b] border border-purple-900/45">
              Nicio execuție recentă. Apasă „Briefing Zilnic România” de mai sus pentru prima rulare live.
            </p>
          ) : (
            <ul className="divide-y divide-purple-900/35 border border-purple-900/45 rounded-xl bg-[#16112b]">
              {recentRuns.map((run) => (
                <li key={run.runId} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{run.flowName}</p>
                    <p className="text-[11px] text-purple-300/80 tabular-nums">
                      {run.status} · {run.durationMs} ms · {new Date(run.finishedAt).toLocaleTimeString("ro-RO")}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {onSelectSection && (
            <div className="flex flex-wrap gap-2 pt-1">
              {(
                [
                  ["google_expansion", "Google Expansion (2–6)"],
                  ["open_ecosystem", "Ecosistem Non-Google"],
                  ["knowledge_workspace", "Knowledge Workspace"],
                ] as const
              ).map(([sec, lbl]) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onSelectSection(sec)}
                  className="min-h-[40px] px-3 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs text-purple-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>{lbl}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Authorized Read-Only Self-Diagnostics Card */}
      <div className="p-4 rounded-xl bg-[#16112b] border border-purple-900/50 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-950/60 border border-emerald-700/40 flex items-center justify-center text-emerald-300 shrink-0">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-white">
              Vizibilitate completă asupra aplicației ({selfDiagAuth ? "Activă" : "Oprită"})
            </h4>
            <p className="text-[11px] text-purple-200/80 mt-0.5">
              Permite agentului AP (în Chat, Voce Live, Centru Comandă și Ctrl+K) să vadă toată aplicația ca un întreg și să răspundă live despre toate modulele, modelele AI active, stocare, fluxuri automate, căutare, backup și buget — exclusiv date fără chei sau parole.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => void executeCommand("Ce model funcționează pentru modulul conversații?")}
            className="min-h-[40px] px-3 rounded-xl border border-purple-700/70 hover:bg-purple-950/60 text-xs font-semibold text-purple-100"
          >
            Testează întrebarea
          </button>
          <button
            type="button"
            disabled={selfDiagSaving}
            onClick={handleToggleSelfDiagAuth}
            aria-pressed={selfDiagAuth}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
              selfDiagAuth
                ? "bg-emerald-700/80 border-emerald-400/70 text-white hover:bg-emerald-600/80"
                : "bg-[#120f24] border-rose-600/60 text-rose-200 hover:bg-rose-950/50"
            }`}
          >
            {selfDiagAuth ? "Autorizat (Revocă)" : "Oprit (Autorizează)"}
          </button>
        </div>
      </div>
    </section>
  );
}
