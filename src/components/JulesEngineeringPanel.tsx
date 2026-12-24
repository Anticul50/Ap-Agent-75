import React, { useEffect, useState } from "react";
import {
  Bot,
  GitBranch,
  GitPullRequest,
  Code2,
  CheckCircle2,
  AlertCircle,
  Play,
  Layers,
  ShieldCheck,
  Send,
  Loader2,
  ExternalLink,
  Cpu,
  RefreshCw,
  FolderGit2,
  Zap,
} from "lucide-react";

interface JulesStatus {
  ok: boolean;
  jules: {
    name: string;
    summary: string;
    modes: {
      github_integration: {
        available: boolean;
        status: string;
        description: string;
        features: string[];
      };
      reconstructed_engine: {
        available: boolean;
        status: string;
        description: string;
        features: string[];
      };
    };
  };
}

interface JulesPlan {
  id: string;
  title: string;
  mode: string;
  filesToInspect: string[];
  plannedSteps: {
    step: number;
    title: string;
    description: string;
    type: string;
  }[];
  predictedDiffSnippet?: string;
  securityChecks: string[];
  createdAt: string;
  executionResult?: {
    success: boolean;
    modifiedFile?: string;
    diffApplied?: string;
    buildOutput?: string;
    error?: string;
  };
}

export function JulesEngineeringPanel() {
  const [status, setStatus] = useState<JulesStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [activeMode, setActiveMode] = useState<"reconstructed_engine" | "github_integration">(
    "reconstructed_engine"
  );
  const [taskPrompt, setTaskPrompt] = useState("");
  const [subdir, setSubdir] = useState("src");
  const [githubRepo, setGithubRepo] = useState("");
  const [history, setHistory] = useState<JulesPlan[]>([]);
  const [planning, setPlanning] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [plan, setPlan] = useState<JulesPlan | null>(null);
  const [dispatchResult, setDispatchResult] = useState<any | null>(null);
  const [executionResult, setExecutionResult] = useState<any | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchStatus = async () => {
    setLoadingStatus(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/integrations/jules/status");
      const data = await res.json();
      setStatus(data);
      if (Array.isArray(data.history)) {
        setHistory(data.history);
      }
    } catch {
      setErrorMessage("Nu s-a putut citi starea motorului Jules.");
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
  }, []);

  const handlePlanTask = async (promptOverride?: string) => {
    const p = promptOverride || taskPrompt;
    if (!p.trim()) {
      setErrorMessage("Introduceți o sarcină de cod pentru Jules.");
      return;
    }
    setPlanning(true);
    setErrorMessage(null);
    setDispatchResult(null);
    setExecutionResult(null);
    try {
      const res = await fetch("/api/integrations/jules/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: p, mode: activeMode, subdir }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la planificarea sarcinii Jules.");
      }
      setPlan(data.plan);
      setHistory((prev) => [data.plan, ...prev.filter((item) => item.id !== data.plan.id)].slice(0, 10));
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la generarea planului.");
    } finally {
      setPlanning(false);
    }
  };

  const handleExecuteTask = async () => {
    if (!plan) return;
    setExecuting(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/integrations/jules/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          prompt: taskPrompt || plan.title,
          filesToInspect: plan.filesToInspect,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la execuția autonomă Jules.");
      }
      setExecutionResult(data.executionResult);
      setHistory((prev) =>
        prev.map((item) => (item.id === plan.id ? { ...item, executionResult: data.executionResult } : item))
      );
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la execuția patch-ului.");
    } finally {
      setExecuting(false);
    }
  };

  const handleDispatchGitHub = async () => {
    if (!plan) return;
    setErrorMessage(null);
    try {
      const res = await fetch("/api/integrations/jules/github-dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: plan.title,
          prompt: taskPrompt || plan.title,
          repo: githubRepo.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la dispatch-ul GitHub.");
      }
      setDispatchResult(data.githubDispatch);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la pregătirea dispatch-ului GitHub.");
    }
  };

  const QUICK_TEMPLATES = [
    { label: "Refactorizare Cod", prompt: "Refactorizează componentele pentru claritate și modularitate, păstrând toate funcționalitățile." },
    { label: "Corectare Bug-uri", prompt: "Identifică și rezolvă posibile erori de tipuri TypeScript și cazuri de eroare netratate." },
    { label: "Generare Teste", prompt: "Scrie teste unitare pentru funcțiile de transformare de date și rutele de server." },
    { label: "Audit Securitate", prompt: "Verifică securitatea manipulării datelor de intrare și sanitizarea împotriva injecțiilor." },
    { label: "Optimizare UI", prompt: "Optimizează designul vizual și spațierea elementelor pe telefon." },
    { label: "Revizuire PR & Diff", prompt: "Analizează ultimele modificări din cod și sintetizează un rezumat de PR cu impactul arhitectural." },
  ];

  return (
    <section
      aria-label="Jules Autonomous Software Engineer"
      className="p-3 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>Google Jules &amp; Autonomous Engineering</span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-purple-950 text-purple-300 border border-purple-800/50">
                AI Coding Agent
              </span>
            </h3>
            <p className="text-xs text-purple-200/80">
              Jules este gata să planifice și să execute modificări de cod direct pe server cu validare TypeScript.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchStatus}
          disabled={loadingStatus}
          className="min-h-[44px] px-3 rounded-xl border border-purple-800/50 bg-[#16122d] hover:bg-purple-950 text-xs text-purple-200 flex items-center gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
          <span>Verifică Starea</span>
        </button>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Comutator Mod: Reconstruit Local vs. Integrare GitHub Cloud */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setActiveMode("reconstructed_engine")}
          className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
            activeMode === "reconstructed_engine"
              ? "bg-purple-950/80 border-purple-400 text-white shadow-md ring-1 ring-purple-400/30"
              : "bg-[#141029] border-purple-900/40 text-purple-300 hover:bg-[#1b1636]"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm">
              <Cpu className="w-4 h-4 text-purple-400" />
              <span>Motor Reconstituit Local</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-950 text-emerald-300 border border-emerald-500/30">
              Execuție Activă
            </span>
          </div>
          <span className="text-[11px] text-purple-300/80">
            Aplică patch-uri direct în fișierele serverului și rulează `tsc` pentru validare.
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode("github_integration")}
          className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
            activeMode === "github_integration"
              ? "bg-purple-950/80 border-purple-400 text-white shadow-md ring-1 ring-purple-400/30"
              : "bg-[#141029] border-purple-900/40 text-purple-300 hover:bg-[#1b1636]"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm">
              <GitPullRequest className="w-4 h-4 text-indigo-400" />
              <span>Integrare GitHub (Jules Cloud)</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-950 text-indigo-300 border border-indigo-500/30">
              GitHub App
            </span>
          </div>
          <span className="text-[11px] text-purple-300/80">
            Comenzi /jules în Issues &amp; Pull Request-uri asincrone în repo-uri remote.
          </span>
        </button>
      </div>

      {/* Șabloane Rapide — STRICT 2 sau 3 pe rând pe telefon */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
          Șabloane de lucru Jules (Alege pentru execuție rapidă)
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {QUICK_TEMPLATES.map((tmpl) => (
            <button
              key={tmpl.label}
              type="button"
              onClick={() => {
                setTaskPrompt(tmpl.prompt);
                void handlePlanTask(tmpl.prompt);
              }}
              className="p-2.5 rounded-xl border border-purple-900/40 bg-[#141029] hover:bg-purple-950/60 hover:border-purple-600/50 text-left flex flex-col justify-between transition-colors min-h-[64px]"
            >
              <span className="text-xs font-bold text-white">{tmpl.label}</span>
              <span className="text-[10px] text-purple-300/70 line-clamp-1 mt-1">{tmpl.prompt}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Editor sarcină Jules */}
      <div className="p-3.5 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-2.5">
        <label className="text-xs font-bold text-purple-200 flex items-center justify-between">
          <span>Descriere sarcină inginerie software</span>
          <span className="text-[11px] text-purple-400 font-normal">Subdirector țintă: {subdir}</span>
        </label>
        <textarea
          rows={3}
          value={taskPrompt}
          onChange={(e) => setTaskPrompt(e.target.value)}
          placeholder="Ex: Refactorizează modulul de integrare pentru a reduce duplicarea de cod..."
          className="w-full bg-[#1b1538] border border-purple-900/60 rounded-xl p-3 text-xs sm:text-sm text-white focus:outline-hidden focus:border-purple-500 placeholder-purple-400/40 resize-none"
        />

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-purple-300/80">Folder:</span>
              <input
                type="text"
                value={subdir}
                onChange={(e) => setSubdir(e.target.value)}
                className="bg-[#1b1538] border border-purple-900/60 rounded-lg px-2.5 py-1 text-xs text-white font-mono w-24"
              />
            </div>
            {activeMode === "github_integration" && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-purple-300/80">Repo:</span>
                <input
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="owner/repo"
                  className="bg-[#1b1538] border border-purple-900/60 rounded-lg px-2.5 py-1 text-xs text-white font-mono w-36"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={planning || !taskPrompt.trim()}
            onClick={() => handlePlanTask()}
            className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center gap-2 shadow-md disabled:opacity-50"
          >
            {planning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Planifică cu Jules</span>
          </button>
        </div>
      </div>

      {/* Planul de lucru generat de Jules */}
      {plan && (
        <div className="p-4 bg-[#141029] border border-purple-600/40 rounded-2xl flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-purple-900/40 pb-2">
            <div>
              <span className="text-[10px] uppercase font-mono text-purple-400 font-bold">
                Jules Execution Plan
              </span>
              <h4 className="text-sm font-bold text-white">{plan.title}</h4>
            </div>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-950 text-purple-300 border border-purple-800">
              {plan.plannedSteps.length} Pași planificați
            </span>
          </div>

          {/* Fișiere identificate de Jules */}
          {plan.filesToInspect.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-purple-300">Fișiere vizate pentru modificare:</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {plan.filesToInspect.map((file) => (
                  <div
                    key={file}
                    className="p-1.5 px-2 rounded-lg bg-[#1a1438] border border-purple-900/50 text-[11px] font-mono text-purple-200 truncate flex items-center gap-1.5"
                  >
                    <Code2 className="w-3 h-3 text-purple-400 shrink-0" />
                    <span className="truncate">{file}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pașii de execuție autonomă */}
          <div className="flex flex-col gap-2 mt-1">
            <span className="text-xs font-semibold text-purple-300">Etape de lucru autonome:</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {plan.plannedSteps.map((st) => (
                <div
                  key={st.step}
                  className="p-2.5 rounded-xl bg-[#1b1538] border border-purple-900/40 flex items-start gap-2.5"
                >
                  <div className="w-5 h-5 rounded-full bg-purple-950 border border-purple-600 flex items-center justify-center text-[10px] font-bold text-purple-300 shrink-0 mt-0.5">
                    {st.step}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">{st.title}</p>
                    <p className="text-[11px] text-purple-300/75 mt-0.5">{st.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Verificări de Securitate */}
          {plan.securityChecks.length > 0 && (
            <div className="p-2.5 rounded-xl bg-purple-950/40 border border-purple-900/40 flex flex-col gap-1">
              <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Garanții de Securitate Jules</span>
              </span>
              <ul className="text-[11px] text-purple-200/80 list-disc list-inside">
                {plan.securityChecks.map((sc, idx) => (
                  <li key={idx}>{sc}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Acțiune: Execuție autonomă locală vs GitHub Dispatch */}
          <div className="pt-2 border-t border-purple-900/40 flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] text-purple-400">
              {activeMode === "reconstructed_engine"
                ? "Motorul local poate aplica modificarea direct și rula tsc."
                : "Pregătește payload-ul pentru GitHub App."}
            </span>

            <div className="flex items-center gap-2">
              {activeMode === "reconstructed_engine" ? (
                <button
                  type="button"
                  disabled={executing}
                  onClick={handleExecuteTask}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-2 shadow-md disabled:opacity-50"
                >
                  {executing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>Execută Autonom în Cod (Jules Engine)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDispatchGitHub}
                  className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-2 shadow-sm"
                >
                  <GitPullRequest className="w-3.5 h-3.5" />
                  <span>Pregătește Comandă /jules &amp; GitHub Issue</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rezultat Execuție Autonomă */}
      {executionResult && (
        <div className={`p-4 rounded-xl border flex flex-col gap-2.5 ${
          executionResult.success ? "bg-emerald-950/40 border-emerald-500/40" : "bg-rose-950/40 border-rose-500/40"
        }`}>
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            {executionResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400" />
            )}
            <span>
              {executionResult.success ? "Execuție reușită cu validare tsc!" : "Eroare la compilare tsc (fișierul a fost restaurat)."}
            </span>
          </div>
          <p className="text-xs text-purple-200">
            {executionResult.diffApplied} {executionResult.modifiedFile ? `(Fișier: ${executionResult.modifiedFile})` : ""}
          </p>
          {executionResult.buildOutput && (
            <div className="p-2.5 rounded-lg bg-[#0e0a1d] font-mono text-[11px] text-purple-200 border border-purple-900/60 overflow-x-auto whitespace-pre-wrap max-h-40">
              {executionResult.buildOutput}
            </div>
          )}
        </div>
      )}

      {/* Rezultat Dispatch GitHub */}
      {dispatchResult && (
        <div className="p-3.5 bg-[#1b1538] border border-indigo-500/40 rounded-xl flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>
                {dispatchResult.status === "posted_to_github"
                  ? `Issue #${dispatchResult.issueNumber || ""} creat real pe GitHub`
                  : "Payload pregătit pentru GitHub & Jules:"}
              </span>
            </div>
            {dispatchResult.issueUrl && (
              <a
                href={dispatchResult.issueUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-indigo-300 hover:text-white underline flex items-center gap-1"
              >
                <span>Deschide Issue</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <div className="p-2.5 rounded-lg bg-[#0e0a1d] font-mono text-xs text-purple-200 border border-purple-900/60 overflow-x-auto whitespace-pre-wrap">
            {dispatchResult.issueBody}
          </div>
          <p className="text-[11px] text-purple-300/80">
            {dispatchResult.tip}
          </p>
        </div>
      )}

      {/* Istoric Planuri & Execuții Persistate */}
      {history.length > 0 && (
        <div className="flex flex-col gap-2 pt-2 border-t border-purple-900/40">
          <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
            Istoric Sarcini Jules ({history.length})
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {history.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPlan(item);
                  setExecutionResult(item.executionResult || null);
                }}
                className="p-2.5 rounded-xl bg-[#141029] hover:bg-[#1b1538] border border-purple-900/40 text-left flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">{item.title}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                      item.executionResult?.success
                        ? "bg-emerald-950 text-emerald-300"
                        : item.executionResult
                        ? "bg-rose-950 text-rose-300"
                        : "bg-purple-950 text-purple-300"
                    }`}
                  >
                    {item.executionResult ? (item.executionResult.success ? "tsc OK" : "Restaurat") : "Planificat"}
                  </span>
                </div>
                <span className="text-[10px] text-purple-300/70 truncate">
                  {item.filesToInspect?.join(", ") || "src"}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
