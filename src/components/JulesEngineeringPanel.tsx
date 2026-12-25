import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Eye,
  GitPullRequest,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Undo2,
  Zap,
} from "lucide-react";
import { apiFetch } from "../lib/access-key";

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
  securityChecks: string[];
  createdAt: string;
}

interface JulesPreview {
  id: string;
  filePath: string;
  before: string;
  after: string;
  modelUsed: string;
  createdAt: string;
}

export function JulesEngineeringPanel() {
  const [status, setStatus] = useState<any | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [taskPrompt, setTaskPrompt] = useState("");
  const [subdir, setSubdir] = useState("src");
  const [targetFile, setTargetFile] = useState("");
  const [githubRepo, setGithubRepo] = useState("");
  const [planning, setPlanning] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [creatingPr, setCreatingPr] = useState(false);

  const [plan, setPlan] = useState<JulesPlan | null>(null);
  const [preview, setPreview] = useState<JulesPreview | null>(null);
  const [appliedPreviewId, setAppliedPreviewId] = useState<string | null>(null);
  const [executionResult, setExecutionResult] = useState<any | null>(null);
  const [prResult, setPrResult] = useState<any | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/integrations/jules/status");
      const data = await res.json();
      setStatus(data);
    } catch {
      setErrorMessage("Nu s-a putut citi starea motorului Jules.");
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
  }, []);

  const handlePlan = async () => {
    if (!taskPrompt.trim()) {
      setErrorMessage("Introdu o cerință pentru Jules.");
      return;
    }
    setPlanning(true);
    setErrorMessage(null);
    setNotice(null);
    setPreview(null);
    setExecutionResult(null);
    setPrResult(null);
    try {
      const res = await fetch("/api/integrations/jules/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: taskPrompt.trim(), subdir }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare la planificare.");
      setPlan(data.plan);
      if (Array.isArray(data.plan?.filesToInspect) && data.plan.filesToInspect.length > 0 && !targetFile.trim()) {
        setTargetFile(data.plan.filesToInspect[0]);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la generarea planului.");
    } finally {
      setPlanning(false);
    }
  };

  const handlePreview = async () => {
    const file = targetFile.trim() || plan?.filesToInspect?.[0] || "";
    if (!taskPrompt.trim() || !file) {
      setErrorMessage("Specifică cerința și fișierul țintă din src/ pentru previzualizare.");
      return;
    }
    setPreviewing(true);
    setErrorMessage(null);
    setNotice(null);
    setPreview(null);
    setAppliedPreviewId(null);
    setExecutionResult(null);
    setPrResult(null);
    try {
      const res = await apiFetch("/api/integrations/jules/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: taskPrompt.trim(), filePath: file, planId: plan?.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare la generarea previzualizării.");
      setPreview(data.preview);
      setNotice("Previzualizare pregătită! Verifică fișierul înainte și după — nimic nu a fost scris încă.");
    } catch (err: any) {
      setErrorMessage(err?.message || "Nu am putut genera previzualizarea.");
    } finally {
      setPreviewing(false);
    }
  };

  const handleApply = async () => {
    if (!preview) return;
    setApplying(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/integrations/jules/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previewId: preview.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare la aplicarea modificării.");
      setExecutionResult(data.executionResult);
      if (data.canRollback) {
        setAppliedPreviewId(preview.id);
        setNotice("Modificarea a fost aplicată și verificată cu tsc. Poți apăsa «Anulează modificarea» oricând.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Nu am putut aplica modificarea.");
    } finally {
      setApplying(false);
    }
  };

  const handleRollback = async () => {
    if (!appliedPreviewId) return;
    setRollingBack(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/integrations/jules/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previewId: appliedPreviewId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare la anularea modificării.");
      setAppliedPreviewId(null);
      setNotice(data.message || "Modificarea a fost anulată.");
    } catch (err: any) {
      setErrorMessage(err?.message || "Nu am putut anula modificarea.");
    } finally {
      setRollingBack(false);
    }
  };

  const handleCreatePr = async () => {
    if (!preview || !githubRepo.trim()) {
      setErrorMessage("Introdu depozitul GitHub în format owner/repo pentru a deschide Pull Request.");
      return;
    }
    setCreatingPr(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/integrations/jules/github-pr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          previewId: preview.id,
          repo: githubRepo.trim(),
          title: plan?.title || taskPrompt.trim().slice(0, 80),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Nu am putut crea Pull Request-ul.");
      setPrResult(data.pullRequest);
      setNotice(`Pull Request #${data.pullRequest?.number || ""} deschis pe ramură separată (nu direct în main).`);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la crearea Pull Request-ului.");
    } finally {
      setCreatingPr(false);
    }
  };

  return (
    <section
      aria-label="Jules — Inginer software controlat cu previzualizare, Aplică, Anulează și Pull Request"
      className="p-4 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white text-sm overflow-x-hidden"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white">Google Jules (doar la comanda ta)</h3>
            <p className="text-sm text-purple-200/85">
              Arată întâi fișierul înainte și după. Scrie doar după ce apeși „Aplică”, cere <code>AP_ACCESS_KEY</code> și trimite pe GitHub doar ca Pull Request.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchStatus()}
          disabled={loadingStatus}
          className="min-h-[44px] px-4 rounded-xl border border-purple-800/60 bg-[#16122d] hover:bg-purple-950 text-sm text-purple-100 flex items-center gap-2 self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loadingStatus ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Verifică starea</span>
        </button>
      </div>

      {status?.jules && !status.jules.accessKeyConfigured && (
        <div role="alert" className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-sm flex items-start gap-2">
          <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Configurează <code>AP_ACCESS_KEY</code> în Settings → Secrets (și introdu cheia în Setări → Confidențialitate) înainte de a previzualiza, aplica sau trimite modificări cu Jules.
          </span>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-sm flex items-start gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}

      {notice && (
        <div role="status" className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{notice}</span>
        </div>
      )}

      <div className="p-4 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="jules-prompt" className="text-sm font-semibold text-purple-100">
            Ce modificare vrei să propună Jules?
          </label>
          <textarea
            id="jules-prompt"
            rows={3}
            value={taskPrompt}
            onChange={(e) => setTaskPrompt(e.target.value)}
            placeholder="Ex.: Îmbunătățește accesibilitatea butonului de salvare..."
            className="bg-[#1b1538] border border-purple-900/60 rounded-xl p-3 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="jules-file" className="text-sm text-purple-200">Fișier țintă (în src/)</label>
            <input
              id="jules-file"
              type="text"
              value={targetFile}
              onChange={(e) => setTargetFile(e.target.value)}
              placeholder="src/components/..."
              className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm font-mono text-white"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="jules-subdir" className="text-sm text-purple-200">Subdirector plan</label>
            <input
              id="jules-subdir"
              type="text"
              value={subdir}
              onChange={(e) => setSubdir(e.target.value)}
              className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm font-mono text-white"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="jules-repo" className="text-sm text-purple-200">Repo GitHub (pentru PR)</label>
            <input
              id="jules-repo"
              type="text"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="owner/repo"
              className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm font-mono text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={planning || !taskPrompt.trim()}
            onClick={() => void handlePlan()}
            className="min-h-[44px] px-4 rounded-xl border border-purple-700/60 text-purple-100 hover:bg-purple-950/60 text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {planning ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            <span>Planifică (gemini-4-neon)</span>
          </button>

          <button
            type="button"
            disabled={previewing || !taskPrompt.trim() || !(targetFile.trim() || plan?.filesToInspect?.[0])}
            onClick={() => void handlePreview()}
            className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {previewing ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            <span>Previzualizează înainte / după</span>
          </button>
        </div>
      </div>

      {plan && (
        <div className="p-4 bg-[#141029] border border-purple-700/40 rounded-xl flex flex-col gap-2">
          <h4 className="font-bold text-white">{plan.title}</h4>
          {plan.filesToInspect.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {plan.filesToInspect.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTargetFile(f)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#1b1538] border border-purple-800/60 font-mono text-sm text-purple-100 hover:border-cyan-400"
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {preview && (
        <div className="p-4 bg-[#141029] border border-indigo-500/40 rounded-2xl flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-bold text-white">Previzualizare: {preview.filePath}</h4>
            <span className="text-sm text-indigo-300 font-mono">{preview.modelUsed}</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-semibold text-rose-300">Înainte (fișierul curent)</span>
              <pre className="p-3 bg-slate-950 border border-rose-500/30 rounded-xl text-sm font-mono text-rose-100 overflow-x-auto max-h-80">
                {preview.before}
              </pre>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-semibold text-emerald-300">După (propunerea Jules)</span>
              <pre className="p-3 bg-slate-950 border border-emerald-500/30 rounded-xl text-sm font-mono text-emerald-100 overflow-x-auto max-h-80">
                {preview.after}
              </pre>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-purple-900/40">
            <button
              type="button"
              disabled={applying}
              onClick={() => void handleApply()}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
            >
              {applying ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Zap className="w-4 h-4" aria-hidden="true" />}
              <span>Aplică</span>
            </button>

            {appliedPreviewId && (
              <button
                type="button"
                disabled={rollingBack}
                onClick={() => void handleRollback()}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
              >
                {rollingBack ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Undo2 className="w-4 h-4" aria-hidden="true" />}
                <span>Anulează modificarea</span>
              </button>
            )}

            <button
              type="button"
              disabled={creatingPr}
              onClick={() => void handleCreatePr()}
              className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
            >
              {creatingPr ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <GitPullRequest className="w-4 h-4" aria-hidden="true" />}
              <span>Trimite ca Pull Request pe GitHub</span>
            </button>
          </div>
        </div>
      )}

      {executionResult && (
        <div className="p-3 rounded-xl bg-[#0e0a1d] border border-purple-900/50 text-sm">
          <div className="font-semibold text-white">{executionResult.diffApplied}</div>
          {executionResult.buildOutput && (
            <pre className="mt-2 font-mono text-sm text-purple-200 overflow-x-auto max-h-40">
              {executionResult.buildOutput}
            </pre>
          )}
        </div>
      )}

      {prResult && (
        <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/40 text-sm">
          PR #{prResult.number} deschis pe ramura <code>{prResult.branch}</code> → <code>{prResult.baseBranch}</code>.{" "}
          {prResult.url && (
            <a href={prResult.url} target="_blank" rel="noopener noreferrer" className="underline text-cyan-300">
              Deschide pe GitHub
            </a>
          )}
        </div>
      )}
    </section>
  );
}
