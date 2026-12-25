import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Wrench,
} from "lucide-react";

interface McpModuleStatus {
  id: string;
  label: string;
  description: string;
  ok: boolean;
  toolCount: number;
  latencyMs: number;
  error?: string;
}

interface McpToolItem {
  name: string;
  description?: string;
  moduleId?: string;
  moduleLabel?: string;
}

interface McpStatusResponse {
  ok: boolean;
  configured: boolean;
  tokenSource: "AP_MCP_TOKEN" | "AP_ACCESS_KEY" | "none";
  mcpPath: string;
  suggestedUrl: string;
  protocolVersion: string;
  totalTools: number;
  modules: McpModuleStatus[];
  tools: McpToolItem[];
}

export function ClaudeMcpConnectorPanel() {
  const [status, setStatus] = useState<McpStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeModule, setActiveModule] = useState("all");
  const [copiedKey, setCopiedKey] = useState<string>("");

  const loadStatus = useCallback(async (forceRefresh = false) => {
    setError("");
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const resp = await fetch(
        forceRefresh ? "/api/integrations/claude-mcp/refresh" : "/api/integrations/claude-mcp/status",
        { method: forceRefresh ? "POST" : "GET" }
      );
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || `HTTP ${resp.status}`);
      }
      setStatus(data);
    } catch (err: any) {
      setError(err?.message || "Nu am putut citi starea serverului MCP unificat.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadStatus(false);
  }, [loadStatus]);

  const mcpUrl = useMemo(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      return `${window.location.origin}/api/mcp`;
    }
    return status?.suggestedUrl || "/api/mcp";
  }, [status?.suggestedUrl]);

  const envVarLabel =
    status?.tokenSource === "AP_ACCESS_KEY" ? "AP_ACCESS_KEY" : "AP_MCP_TOKEN";

  const claudeDesktopConfig = useMemo(() => {
    return JSON.stringify(
      {
        mcpServers: {
          "ap-agent": {
            command: "npx",
            args: [
              "-y",
              "mcp-remote",
              mcpUrl,
              "--header",
              `Authorization: Bearer <VALOAREA_${envVarLabel}>`,
            ],
          },
        },
      },
      null,
      2
    );
  }, [mcpUrl, envVarLabel]);

  const filteredTools = useMemo(() => {
    const list = status?.tools || [];
    const q = search.trim().toLowerCase();
    return list.filter((tool) => {
      if (activeModule !== "all" && tool.moduleId !== activeModule) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        (tool.description || "").toLowerCase().includes(q) ||
        (tool.moduleLabel || "").toLowerCase().includes(q)
      );
    });
  }, [status?.tools, search, activeModule]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? "" : prev)), 2200);
    } catch {
      setError("Nu am putut copia în clipboard. Selectează textul manual.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header card */}
      <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-purple-950/70 border border-purple-800/40 text-purple-300 shrink-0">
              <Server className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Server MCP unificat pentru Claude (Pro / Max)
              </h3>
              <p className="text-xs text-purple-200/80 mt-1 max-w-2xl">
                Leagă <strong>Claude Desktop</strong> sau <strong>claude.ai</strong> direct la
                uneltele din AP Agent printr-un singur endpoint JSON-RPC 2.0. Conversațiile rulează
                pe abonamentul tău Claude, fără costuri API suplimentare.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadStatus(true)}
            disabled={loading || refreshing}
            className="min-h-[44px] px-4 rounded-xl border border-purple-700/60 bg-purple-950/50 hover:bg-purple-900/60 text-xs font-semibold text-white flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Reîmprospătează uneltele</span>
          </button>
        </div>

        {/* Auth status banner */}
        {status && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              status.configured
                ? "bg-emerald-950/40 border-emerald-500/30 text-emerald-200"
                : "bg-amber-950/40 border-amber-500/30 text-amber-200"
            }`}
          >
            {status.configured ? (
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
            )}
            <div className="flex flex-col gap-1">
              {status.configured ? (
                <>
                  <span className="font-semibold text-white">
                    Endpoint protejat și gata de conectare ({status.tokenSource})
                  </span>
                  <span>
                    Toate cererile externe către <code>/api/mcp</code> sunt validate pe server prin{" "}
                    <code>Authorization: Bearer</code> (comparare sigură + limitare la încercări
                    greșite). Tokenul rămâne exclusiv în Secrets și nu este afișat în interfață.
                  </span>
                </>
              ) : (
                <>
                  <span className="font-semibold text-white">
                    Necesită cheie de acces înainte de conectare externă
                  </span>
                  <span>
                    Adaugă o valoare aleatorie lungă în{" "}
                    <strong>Setări → Secrets → <code>AP_MCP_TOKEN</code></strong> (sau setează{" "}
                    <code>AP_ACCESS_KEY</code>). Până atunci, <code>/api/mcp</code> blochează
                    automat apelurile externe.
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Endpoint URL */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-purple-200">
            URL server MCP (Streamable HTTP)
          </label>
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <input
              type="text"
              readOnly
              value={mcpUrl}
              aria-label="URL server MCP"
              className="flex-1 min-w-0 bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white"
            />
            <button
              type="button"
              onClick={() => copyText("url", mcpUrl)}
              className="min-h-[44px] px-4 rounded-xl bg-purple-700 hover:bg-purple-600 text-white text-xs font-semibold flex items-center gap-2 shrink-0"
            >
              {copiedKey === "url" ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Copiat</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  <span>Copiază URL</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Setup instructions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-3">
          <h4 className="text-sm font-bold text-white">1. Conectare în claude.ai (web)</h4>
          <ol className="text-xs text-purple-200/85 space-y-2 list-decimal list-inside">
            <li>
              Setează în <strong>AI Studio → Secrets</strong> variabila{" "}
              <code className="text-white">AP_MCP_TOKEN</code> cu un token secret generat de tine.
            </li>
            <li>
              Publică aplicația la un URL HTTPS accesibil din internet (folosește URL-ul{" "}
              <code className="text-white">/api/mcp</code> afișat mai sus).
            </li>
            <li>
              În <strong>claude.ai → Settings → Connectors → Add custom connector</strong>, lipește
              URL-ul MCP și adaugă header-ul{" "}
              <code className="text-white">Authorization: Bearer &lt;AP_MCP_TOKEN&gt;</code>.
            </li>
          </ol>
          <a
            href="https://claude.ai/settings/connectors"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] self-start px-4 rounded-xl border border-purple-700/60 bg-purple-950/40 hover:bg-purple-900/50 text-xs font-semibold text-purple-100 inline-flex items-center gap-2 mt-1"
          >
            <span>Deschide claude.ai Connectors</span>
          </a>
        </section>

        <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-white">2. Configurație Claude Desktop (JSON)</h4>
            <button
              type="button"
              onClick={() => copyText("config", claudeDesktopConfig)}
              className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5"
            >
              {copiedKey === "config" ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiat</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiază JSON</span>
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-purple-200/75">
            Adaugă acest bloc în <code>claude_desktop_config.json</code> și înlocuiește{" "}
            <code className="text-white">&lt;VALOAREA_{envVarLabel}&gt;</code> cu secretul tău:
          </p>
          <pre className="bg-[#0b0918] border border-purple-900/50 rounded-xl p-3 text-[11px] font-mono text-purple-100 overflow-x-auto leading-relaxed">
            {claudeDesktopConfig}
          </pre>
        </section>
      </div>

      {/* Connected modules */}
      <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-white">
            Module agregate ({status?.modules.length ?? 0})
          </h4>
          <span className="text-xs text-purple-300">
            Total unelte active: <strong className="text-white">{status?.totalTools ?? 0}</strong>
          </span>
        </div>

        {loading && !status ? (
          <p className="text-xs text-purple-300/80">Se încarcă modulele MCP…</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(status?.modules || []).map((mod) => (
              <div
                key={mod.id}
                className="p-3.5 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{mod.label}</span>
                  {mod.ok ? (
                    <span className="text-[11px] text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {mod.toolCount} unelte
                    </span>
                  ) : (
                    <span className="text-[11px] text-rose-300">{mod.error || "Eroare"}</span>
                  )}
                </div>
                <p className="text-[11px] text-purple-200/75 leading-snug">{mod.description}</p>
                <span className="text-[10px] text-purple-400/80">{mod.latencyMs} ms</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tool catalog */}
      <section className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <h4 className="text-sm font-bold text-white">
              Catalog unelte disponibile pentru Claude ({filteredTools.length})
            </h4>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search
                className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Caută unealtă..."
                aria-label="Caută unealtă MCP"
                className="w-full min-h-[40px] bg-[#1a1533] border border-purple-900/60 rounded-xl pl-8 pr-3 text-xs text-white focus:outline-hidden"
              />
            </div>

            <select
              value={activeModule}
              onChange={(e) => setActiveModule(e.target.value)}
              aria-label="Filtrează după modul"
              className="min-h-[40px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 text-xs text-white focus:outline-hidden"
            >
              <option value="all">Toate modulele</option>
              {(status?.modules || []).map((mod) => (
                <option key={mod.id} value={mod.id}>
                  {mod.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredTools.length === 0 ? (
          <p className="text-xs text-purple-300/75">
            Nicio unealtă nu corespunde filtrului curent.
          </p>
        ) : (
          <ul className="divide-y divide-purple-900/30 border border-purple-900/40 rounded-xl bg-[#16122d]/60">
            {filteredTools.map((tool) => (
              <li key={tool.name} className="p-3 flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <code className="text-xs font-semibold text-purple-100">{tool.name}</code>
                  {tool.moduleLabel && (
                    <span className="text-[11px] text-purple-300/80">{tool.moduleLabel}</span>
                  )}
                </div>
                {tool.description && (
                  <p className="text-[11px] text-purple-200/75">{tool.description}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
