import React, { useEffect, useState } from "react";
import {
  FileText,
  Download,
  Send,
  Sparkles,
  CheckCircle2,
  DollarSign,
  Cpu,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface ExecutiveReportRecord {
  id: string;
  type: "operational" | "financial" | "engineering" | "marketing";
  title: string;
  content: string;
  createdAt: string;
  sentTo?: string[];
}

export const APExecutiveReportGenerator: React.FC = () => {
  const [reportType, setReportType] = useState<"operational" | "financial" | "engineering" | "marketing">(
    "operational"
  );
  const [channel, setChannel] = useState<"webhook" | "telegram" | "slack">("webhook");
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [activeReport, setActiveReport] = useState<ExecutiveReportRecord | null>(null);
  const [history, setHistory] = useState<ExecutiveReportRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReports = async () => {
    try {
      const res = await fetch("/api/integrations/executive/reports");
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.reports)) {
        setHistory(data.reports);
        if (!activeReport && data.reports.length > 0) {
          setActiveReport(data.reports[0]);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadReports();
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/integrations/executive/reports/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: reportType }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Nu s-a putut genera raportul.");
      }
      setActiveReport(data.report);
      setHistory((prev) => [data.report, ...prev]);
      setStatusMsg("Raport generat din datele reale ale serverului și salvat persistent.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la generarea raportului.");
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!activeReport) return;
    const blob = new Blob([`${activeReport.title}\n\n${activeReport.content}`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Raport_${activeReport.type}_${activeReport.createdAt.slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSend = async () => {
    if (!activeReport) return;
    setSending(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/integrations/executive/reports/${activeReport.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Canalul selectat nu este configurat.");
      }
      setActiveReport(data.report);
      setHistory((prev) => prev.map((r) => (r.id === data.report.id ? data.report : r)));
      setStatusMsg(`Raportul a fost trimis real prin ${channel.toUpperCase()}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la trimiterea raportului.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-indigo-500/30 rounded-2xl p-6 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-indigo-400 text-sm font-semibold tracking-wide uppercase">
            <FileText className="w-4 h-4" />
            Generator de Rapoarte Executive Reale
          </div>
          <h2 className="text-xl font-bold text-white mt-1">
            Sinteză din Date Live, Salvare Firestore &amp; Distribuție
          </h2>
        </div>
      </div>

      <div className="my-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { id: "operational", label: "Operațional", icon: Sparkles },
          { id: "financial", label: "Financiar", icon: DollarSign },
          { id: "engineering", label: "Inginerie Jules", icon: Cpu },
          { id: "marketing", label: "Marketing", icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          const active = reportType === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setReportType(item.id as any)}
              className={`p-4 rounded-xl border text-left transition flex flex-col justify-between gap-2 ${
                active
                  ? "bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/20"
                  : "bg-slate-800/50 border-slate-700/60 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? "text-indigo-400" : "text-slate-400"}`} />
              <span className="font-semibold text-sm">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating}
          className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl transition shadow-lg shadow-indigo-600/30 flex items-center gap-2 disabled:opacity-50"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {generating ? "Generez Raportul Real..." : "Generează Raport din Date Live"}
        </button>

        {activeReport && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl transition flex items-center gap-2 font-medium text-sm"
            >
              <Download className="w-4 h-4" /> Descarcă TXT
            </button>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as any)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-slate-200"
            >
              <option value="webhook">Webhook Automations</option>
              <option value="telegram">Telegram Bot</option>
              <option value="slack">Slack Webhook</option>
            </select>
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition flex items-center gap-2 font-medium text-sm shadow-lg shadow-emerald-600/20 disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Trimite Real
            </button>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="mb-4 p-3 bg-emerald-950/60 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 bg-rose-950/60 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {activeReport && (
        <div className="bg-slate-950/85 border border-slate-800 rounded-xl p-5 font-mono text-xs text-indigo-200 whitespace-pre-wrap leading-relaxed shadow-inner mb-6">
          <div className="text-indigo-400 font-bold mb-2">{activeReport.title}</div>
          {activeReport.content}
        </div>
      )}

      {history.length > 1 && (
        <div>
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
            Rapoarte Salvate ({history.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {history.slice(0, 6).map((r) => (
              <button
                type="button"
                key={r.id}
                onClick={() => setActiveReport(r)}
                className={`p-3 rounded-xl border text-left text-xs transition ${
                  activeReport?.id === r.id
                    ? "bg-indigo-950/60 border-indigo-500/50 text-white"
                    : "bg-slate-800/40 border-slate-700/50 text-slate-300 hover:bg-slate-800"
                }`}
              >
                <div className="font-semibold">{r.title}</div>
                <div className="text-[10px] text-slate-400 mt-1">
                  {new Date(r.createdAt).toLocaleString("ro-RO")}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
