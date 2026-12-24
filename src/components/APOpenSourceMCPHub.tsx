import React, { useEffect, useState } from "react";
import {
  Server,
  Shield,
  Sparkles,
  Terminal,
  Network,
  RefreshCw,
  Zap,
  BookOpen,
  AlertCircle,
} from "lucide-react";

interface McpServerView {
  id: string;
  name: string;
  endpoint: string;
  status: string;
  desc: string;
}

interface McpExecutionOutput {
  workflow: string;
  durationMs: number;
  summary: string;
  details: any;
}

export const APOpenSourceMCPHub: React.FC = () => {
  const [mcpServers, setMcpServers] = useState<McpServerView[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [activeWorkflow, setActiveWorkflow] = useState<string | null>(null);
  const [targetInput, setTargetInput] = useState("https://example.com");
  const [output, setOutput] = useState<McpExecutionOutput | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMcpStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/integrations/executive/mcp/status");
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.servers)) {
        setMcpServers(data.servers);
      }
    } catch {
      setError("Nu s-a putut citi starea serverelor MCP.");
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadMcpStatus();
  }, []);

  const runWorkflow = async (workflow: string) => {
    setActiveWorkflow(workflow);
    setError(null);
    try {
      const res = await fetch("/api/integrations/executive/mcp/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflow, targetInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Execuția fluxului MCP a eșuat.");
      }
      setOutput(data);
    } catch (err: any) {
      setError(err?.message || "Eroare la execuția fluxului MCP.");
    } finally {
      setActiveWorkflow(null);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-indigo-500/30 rounded-2xl p-6 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-indigo-400 text-sm font-semibold tracking-wide uppercase">
            <Network className="w-4 h-4" />
            MCP Real &amp; Orchestrare Multi-Agent
          </div>
          <h2 className="text-xl font-bold text-white mt-1">
            Poduri JSON-RPC 2.0, Audit AST, WCAG Live &amp; Reconciliere Financiară
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadMcpStatus()}
          className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl border border-slate-700 text-slate-300"
          title="Reîmprospătează status"
        >
          <RefreshCw className={`w-4 h-4 ${loadingStatus ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error && (
        <div className="mt-4 p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-4 my-6">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Endpoint-uri MCP &amp; Bridge-uri Reale în Server
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {mcpServers.map((srv) => (
            <div
              key={srv.id}
              className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <Server className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-semibold text-sm text-white">{srv.name}</h4>
                    <p className="text-xs text-slate-400 mt-0.5">{srv.desc}</p>
                    <code className="block text-[10px] text-indigo-300 mt-1">{srv.endpoint}</code>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                    srv.status === "connected"
                      ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
                      : srv.status === "error"
                      ? "bg-rose-950/60 text-rose-300 border-rose-500/30"
                      : "bg-amber-950/60 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {srv.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mb-4">
        <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
          Parametru de intrare (URL pentru Audit WCAG sau termen pentru Biblioteca APS / ScaNN)
        </label>
        <input
          type="text"
          value={targetInput}
          onChange={(e) => setTargetInput(e.target.value)}
          placeholder="https://example.com sau termen de căutare..."
          className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-sm text-white"
        />
      </div>

      <div>
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Fluxuri Reale Executabile pe Server
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              id: "audit_code_ast",
              name: "Audit Cod AST Real",
              desc: "Scanează exporturile reale din src/sdk și src/server",
              icon: Shield,
            },
            {
              id: "financial_reconcile",
              name: "Reconciliere Financiară",
              desc: "Compară tranzacțiile Pomelo cu seiful e-Factura XML",
              icon: Zap,
            },
            {
              id: "wcag_live_audit",
              name: "Audit Live WCAG 2.2",
              desc: "Verifică accesibilitatea reală a URL-ului introdus",
              icon: Sparkles,
            },
            {
              id: "aps_library_search",
              name: "Bibliotecă APS + ScaNN",
              desc: "Caută în standardul APS și indexul vectorial ScaNN",
              icon: BookOpen,
            },
          ].map((wf) => {
            const Icon = wf.icon;
            const isRunning = activeWorkflow === wf.id;
            return (
              <div
                key={wf.id}
                className="bg-slate-800/40 border border-slate-700/50 rounded-xl p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 mb-3">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-sm text-white">{wf.name}</h4>
                  <p className="text-xs text-slate-400 mt-1">{wf.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void runWorkflow(wf.id)}
                  disabled={Boolean(activeWorkflow)}
                  className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-medium text-xs transition flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
                >
                  {isRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Terminal className="w-3.5 h-3.5" />}
                  {isRunning ? "Se execută..." : "Execută Real"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {output && (
        <div className="mt-6 bg-slate-950/90 border border-indigo-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-indigo-300 font-semibold">
            <span>Rezultat real: {output.workflow}</span>
            <span>{output.durationMs} ms</span>
          </div>
          <p className="text-sm text-white font-medium">{output.summary}</p>
          <pre className="text-[11px] font-mono text-slate-300 bg-slate-900 p-3 rounded-lg overflow-x-auto max-h-60">
            {JSON.stringify(output.details, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};
