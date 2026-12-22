import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  PlugZap,
  RefreshCw,
  ScrollText,
  Server,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import type {
  NangoAdapterHealthState,
  NangoAuditEntry,
  NangoCapabilityDescriptor,
  NangoIntegrationPermission,
  NangoLicenseComplianceInfo,
  NangoSanitizedConnection,
} from "./contracts";

interface NangoStatusResponse {
  moduleName: string;
  extractableTarget: string;
  optional: boolean;
  auraNonBlocking: boolean;
  configured: boolean;
  host: string;
  hostMode: "cloud" | "self-hosted-local" | "self-hosted-remote";
  webhookSigningConfigured: boolean;
  requiredEnv: string[];
  optionalEnv: string[];
  state: NangoAdapterHealthState;
  statusMessage: string;
  lastHealthCheck: {
    checkedAt: string;
    state: NangoAdapterHealthState;
    detail: string;
    latencyMs: number;
    integrationsCount: number;
    connectionsCount: number;
  } | null;
  licenseAudit: NangoLicenseComplianceInfo;
  capabilities: NangoCapabilityDescriptor[];
  permissions: NangoIntegrationPermission[];
  costGuard: {
    active: boolean;
    dailySpentEur: number;
    dailyCeilingEur: number;
    monthlySpentEur: number;
    monthlyCeilingEur: number;
    blockedCalls: number;
  };
  auditLog: NangoAuditEntry[];
}

const STATE_BADGE: Record<NangoAdapterHealthState, { label: string; cls: string }> = {
  conectat: { label: "Conectat", cls: "bg-emerald-950/70 text-emerald-300 border-emerald-500/40" },
  neconfigurat: { label: "Neconfigurat", cls: "bg-purple-950/70 text-purple-300/85 border-purple-800/50" },
  indisponibil: { label: "Indisponibil", cls: "bg-amber-950/60 text-amber-300 border-amber-500/40" },
  eroare: { label: "Eroare", cls: "bg-rose-950/70 text-rose-300 border-rose-500/40" },
};

export function APNangoAdapterPanel() {
  const [status, setStatus] = useState<NangoStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [healthBusy, setHealthBusy] = useState(false);
  const [integrations, setIntegrations] = useState<Array<{ uniqueKey: string; provider: string }>>([]);
  const [connections, setConnections] = useState<NangoSanitizedConnection[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // OAuth Connect UI (single integration)
  const [connectIntegrationId, setConnectIntegrationId] = useState("");
  const [connectBusy, setConnectBusy] = useState(false);

  // Individual connection test / refresh
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // MCP live probe
  const [mcpTools, setMcpTools] = useState<Array<{ name: string; description: string }> | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);

  // Copy feedback
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const webhookUrl = `${origin}/api/integrations/nango/webhook`;
  const mcpUrl = `${origin}/api/integrations/nango/mcp`;

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/integrations/nango/status");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut încărca AP Nango Adapter.");
      setStatus(data as NangoStatusResponse);
    } catch (err: any) {
      setError(err?.message || "AP Nango Adapter nu a răspuns.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleHealthCheck = async () => {
    setHealthBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const resp = await fetch("/api/integrations/nango/health", { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Verificarea Nango a eșuat.");
      setIntegrations(Array.isArray(data.integrations) ? data.integrations : []);
      setConnections(Array.isArray(data.connections) ? data.connections : []);
      if (data.summary) setStatus(data.summary as NangoStatusResponse);
      setFeedback(data.detail || "Verificare finalizată.");
    } catch (err: any) {
      setError(err?.message || "Nu am putut verifica serverul Nango.");
    } finally {
      setHealthBusy(false);
    }
  };

  const handleOpenOAuthConnect = async () => {
    setConnectBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const allowedIntegrations = connectIntegrationId.trim() ? [connectIntegrationId.trim()] : undefined;
      const resp = await fetch("/api/integrations/nango/connect-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endUserId: "aura-primary-user",
          displayName: "AURA User",
          allowedIntegrations,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut crea sesiunea OAuth 2.0.");

      // Lazy-load official @nangohq/frontend SDK using ONLY the short-lived server-minted session token
      const { default: NangoFrontend } = await import("@nangohq/frontend");
      const nangoClient = new NangoFrontend({
        host: data.host,
        connectSessionToken: data.token,
      });

      nangoClient.openConnectUI({
        onEvent: (event: any) => {
          if (event?.type === "connect") {
            setFeedback("Conexiune OAuth 2.0 finalizată! Rulează „Testează Nango live” pentru verificare.");
            void handleHealthCheck();
          } else if (event?.type === "close") {
            setConnectBusy(false);
          }
        },
      });
    } catch (err: any) {
      setError(err?.message || "Fluxul OAuth Nango Connect nu a putut fi pornit.");
      setConnectBusy(false);
    }
  };

  const handleTestConnection = async (conn: NangoSanitizedConnection) => {
    const key = `test:${conn.providerConfigKey}:${conn.connectionId}`;
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const resp = await fetch("/api/integrations/nango/connections/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerConfigKey: conn.providerConfigKey,
          connectionId: conn.connectionId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Test conexiune eșuat.");
      setConnections((prev) =>
        prev.map((c) =>
          c.providerConfigKey === conn.providerConfigKey && c.connectionId === conn.connectionId
            ? { ...c, state: data.state, lastTestedAt: new Date().toISOString(), lastTestDetail: data.detail }
            : c
        )
      );
      setFeedback(data.detail);
      void loadStatus();
    } catch (err: any) {
      setError(err?.message || "Testul conexiunii a eșuat.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefreshToken = async (conn: NangoSanitizedConnection) => {
    const key = `refresh:${conn.providerConfigKey}:${conn.connectionId}`;
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const resp = await fetch("/api/integrations/nango/connections/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerConfigKey: conn.providerConfigKey,
          connectionId: conn.connectionId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Reînnoirea tokenului a eșuat.");
      setFeedback(data.detail);
      void loadStatus();
    } catch (err: any) {
      setError(err?.message || "Nu am putut reînnoi tokenul.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePermission = async (
    integrationId: string,
    field: keyof Omit<NangoIntegrationPermission, "integrationId" | "updatedAt">,
    nextVal: boolean
  ) => {
    setError(null);
    try {
      const resp = await fetch(`/api/integrations/nango/permissions/${encodeURIComponent(integrationId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: nextVal }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Actualizarea permisiunii a eșuat.");
      setConnections((prev) =>
        prev.map((c) => (c.providerConfigKey === integrationId ? { ...c, permissions: data.permission } : c))
      );
      void loadStatus();
    } catch (err: any) {
      setError(err?.message || "Nu am putut salva permisiunea.");
    }
  };

  const handleTestMcp = async () => {
    setMcpBusy(true);
    setError(null);
    try {
      const resp = await fetch("/api/integrations/nango/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      const data = await resp.json();
      const tools = data?.result?.tools;
      if (!Array.isArray(tools)) throw new Error("Răspuns MCP invalid.");
      setMcpTools(tools);
    } catch (err: any) {
      setError(err?.message || "Testul MCP a eșuat.");
    } finally {
      setMcpBusy(false);
    }
  };

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(null), 1600);
    } catch {}
  };

  const badge = STATE_BADGE[status?.state || "neconfigurat"];

  return (
    <section
      aria-label="AP Nango Adapter — Modul Independent OAuth, Sync, Webhooks și MCP"
      className="bg-[#120f24] border border-indigo-500/40 rounded-2xl p-5 flex flex-col gap-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <span>AP Nango Adapter</span>
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950 border border-indigo-700/50 text-indigo-200">
              Extractibil → AP Connector Universal
            </span>
            <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-xs text-purple-200/80 mt-1">
            Infrastructură opțională OAuth 2.0, token refresh automat, proxy API, webhook-uri HMAC, sincronizare date și
            bridge MCP prin SDK-urile oficiale <code className="text-indigo-200">@nangohq/node</code> &amp;{" "}
            <code className="text-indigo-200">@nangohq/frontend</code>. AURA rulează integral și fără Nango.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={healthBusy}
            onClick={() => void handleHealthCheck()}
            className="min-h-[38px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {healthBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            <span>Testează Nango live</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            aria-label="Reîmprospătează statusul AP Nango Adapter"
            className="min-h-[38px] px-3 rounded-xl border border-purple-800/60 text-xs text-purple-200 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Live status & host info */}
      {status && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl bg-[#16122d] border border-purple-900/50 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white flex items-center gap-1.5">
                {status.state === "conectat" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : status.state === "eroare" ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>Stare server Nango</span>
              </span>
              <span className="text-[10px] font-mono text-indigo-200 bg-indigo-950/70 px-2 py-0.5 rounded border border-indigo-800/50">
                {status.hostMode === "self-hosted-local"
                  ? "Self-Hosted Local"
                  : status.hostMode === "self-hosted-remote"
                    ? "Self-Hosted"
                    : "Nango Host"}
              </span>
            </div>
            <p className="text-[11px] text-purple-200/85">{status.statusMessage}</p>
            <div className="text-[10px] font-mono text-purple-300/75 break-all">
              Host activ: {status.host} · HMAC Webhook:{" "}
              {status.webhookSigningConfigured ? "Configurat" : "Opțional"}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#16122d] border border-emerald-500/30 text-xs space-y-1.5">
            <div className="font-bold text-emerald-200 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>AP Cost Guard &amp; Audit Licență ({status.licenseAudit.licenseSpdx})</span>
            </div>
            <p className="text-[11px] text-purple-200/85">
              Cost suplimentar AURA: <strong className="text-emerald-300">0 €</strong> · Plafon AP Cost Guard:{" "}
              <span className="font-mono text-white">
                {status.costGuard.monthlySpentEur.toFixed(2)} / {status.costGuard.monthlyCeilingEur.toFixed(2)} €
              </span>
              . Self-hosted gratuit include OAuth 2.0, token refresh, Request Proxy și Webhooks HMAC.
            </p>
            <p className="text-[10px] text-purple-300/75">{status.licenseAudit.commercialRestrictions}</p>
          </div>
        </div>
      )}

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* OAuth 2.0 Individual Connect UI + Self-Hosted Setup Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2.5">
          <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-indigo-400" />
            <span>Conectare individuală OAuth 2.0 (Nango Connect UI)</span>
          </h4>
          <p className="text-[11px] text-purple-200/75">
            Creează un token de sesiune temporar pe server și deschide fluxul OAuth doar pentru integrarea aleasă.
            Secretele nu părăsesc niciodată serverul.
          </p>
          <div className="flex gap-2">
            {integrations.length > 0 ? (
              <select
                value={connectIntegrationId}
                onChange={(e) => setConnectIntegrationId(e.target.value)}
                aria-label="Selectează integrarea Nango"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                <option value="">Toate integrările permise</option>
                {integrations.map((i) => (
                  <option key={i.uniqueKey} value={i.uniqueKey}>
                    {i.uniqueKey} ({i.provider})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={connectIntegrationId}
                onChange={(e) => setConnectIntegrationId(e.target.value)}
                placeholder="ID integrare Nango (ex: github, slack, notion)"
                aria-label="ID integrare Nango"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
            )}
            <button
              type="button"
              disabled={connectBusy || !status?.configured}
              onClick={() => void handleOpenOAuthConnect()}
              className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {connectBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
              <span>Conectează OAuth</span>
            </button>
          </div>
        </div>

        {/* MCP & Webhook Endpoints */}
        <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              <span>Bridge MCP &amp; Receptor Webhook HMAC</span>
            </h4>
            <button
              type="button"
              disabled={mcpBusy}
              onClick={() => void handleTestMcp()}
              className="px-2.5 py-1 rounded-lg border border-emerald-500/40 text-[11px] text-emerald-200 hover:bg-emerald-950/50 inline-flex items-center gap-1"
            >
              {mcpBusy && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>Testează MCP (tools/list)</span>
            </button>
          </div>

          <div className="space-y-1.5 text-[10px] font-mono">
            <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#120f24] border border-purple-900/40">
              <span className="text-purple-200 truncate">Webhook: {webhookUrl}</span>
              <button
                type="button"
                onClick={() => void copyText("webhook", webhookUrl)}
                className="text-emerald-300 hover:text-white shrink-0 inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedLabel === "webhook" ? "✓" : "Copiază"}</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#120f24] border border-purple-900/40">
              <span className="text-purple-200 truncate">MCP JSON-RPC: {mcpUrl}</span>
              <button
                type="button"
                onClick={() => void copyText("mcp", mcpUrl)}
                className="text-emerald-300 hover:text-white shrink-0 inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedLabel === "mcp" ? "✓" : "Copiază"}</span>
              </button>
            </div>
          </div>

          {mcpTools && (
            <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-[11px] text-emerald-200">
              MCP live: <strong>{mcpTools.length} tool-uri active</strong> (
              {mcpTools.map((t) => t.name).join(", ")})
            </div>
          )}
        </div>
      </div>

      {/* Live Connections & Granular Permissions */}
      {connections.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-white">
            Conexiuni active &amp; Permisiuni granulare ({connections.length})
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {connections.map((conn) => {
              const cBadge = STATE_BADGE[conn.state];
              const testing = busyKey === `test:${conn.providerConfigKey}:${conn.connectionId}`;
              const refreshing = busyKey === `refresh:${conn.providerConfigKey}:${conn.connectionId}`;
              return (
                <div
                  key={`${conn.providerConfigKey}:${conn.connectionId}`}
                  className="p-3.5 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">{conn.providerConfigKey}</div>
                      <div className="text-[10px] font-mono text-purple-300/80">ID: {conn.connectionId}</div>
                    </div>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cBadge.cls}`}>
                      {cBadge.label}
                    </span>
                  </div>
                  {conn.lastTestDetail && (
                    <p className="text-[11px] text-purple-200/80">{conn.lastTestDetail}</p>
                  )}

                  {/* Granular permissions */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["enabled", "Activ"],
                        ["allowRead", "Citire"],
                        ["allowWrite", "Scriere"],
                        ["allowSync", "Sync"],
                        ["allowWebhooks", "Webhooks"],
                        ["allowTokenRefresh", "Refresh"],
                      ] as const
                    ).map(([field, label]) => {
                      const active = conn.permissions[field];
                      return (
                        <button
                          key={field}
                          type="button"
                          onClick={() => void handleTogglePermission(conn.providerConfigKey, field, !active)}
                          className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${
                            active
                              ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-200"
                              : "bg-[#120f24] border-purple-900/50 text-purple-300/70"
                          }`}
                        >
                          {label}: {active ? "DA" : "NU"}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={testing || refreshing}
                      onClick={() => void handleTestConnection(conn)}
                      className="min-h-[34px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      {testing && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>Testează conexiunea</span>
                    </button>
                    <button
                      type="button"
                      disabled={testing || refreshing || !conn.permissions.allowTokenRefresh}
                      onClick={() => void handleRefreshToken(conn)}
                      className="min-h-[34px] px-3 rounded-lg border border-purple-700/60 text-[11px] text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      {refreshing && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>Reînnoiește token</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional Self-Hosted / Cloud Server Setup & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <details className="p-3.5 rounded-xl bg-[#16122d] border border-purple-900/40 text-xs">
          <summary className="cursor-pointer font-semibold text-purple-100 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
            <span>Configurare opțională Nango (Local Self-Hosted sau Cloud)</span>
          </summary>
          <div className="mt-2.5 space-y-2 text-[11px] text-purple-200/80">
            <p>
              Toate secretele se setează <strong>exclusiv pe server</strong> (Settings → Secrets). Nango este 100%
              opțional.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {["NANGO_SECRET_KEY", "NANGO_HOST", "NANGO_WEBHOOK_SIGNING_KEY"].map((envVar) => (
                <button
                  key={envVar}
                  type="button"
                  onClick={() => void copyText(envVar, envVar)}
                  className="px-2 py-1 rounded bg-[#120f24] border border-purple-800/50 font-mono text-[10px] text-emerald-200 inline-flex items-center gap-1"
                >
                  <span>{envVar}</span>
                  <Copy className="w-2.5 h-2.5" />
                  {copiedLabel === envVar && <span className="text-emerald-400">✓</span>}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-purple-300/75">
              Self-hosted local: pornește Nango cu Docker (<code className="text-purple-200">http://localhost:3003</code>
              ) și setează <code className="text-purple-200">NANGO_HOST</code> +{" "}
              <code className="text-purple-200">NANGO_SECRET_KEY</code>.
            </p>
          </div>
        </details>

        <details className="p-3.5 rounded-xl bg-[#16122d] border border-purple-900/40 text-xs">
          <summary className="cursor-pointer font-semibold text-purple-100 flex items-center gap-1.5">
            <ScrollText className="w-3.5 h-3.5 text-indigo-400" />
            <span>Jurnal operațiuni AP Nango Adapter ({status?.auditLog.length || 0})</span>
          </summary>
          <div className="mt-2.5 space-y-1.5 max-h-40 overflow-y-auto">
            {!status?.auditLog.length ? (
              <p className="text-[11px] text-purple-300/75">Nu există încă operațiuni înregistrate.</p>
            ) : (
              status.auditLog.map((entry) => (
                <div
                  key={entry.id}
                  className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-[10px] flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-purple-200">{entry.action}</span>
                    <span
                      className={
                        entry.status === "ok"
                          ? "text-emerald-300"
                          : entry.status === "blocked"
                            ? "text-amber-300"
                            : "text-rose-300"
                      }
                    >
                      {entry.status.toUpperCase()} · {new Date(entry.timestamp).toLocaleTimeString("ro-RO")}
                    </span>
                  </div>
                  <div className="text-purple-200/80 break-words">{entry.detail}</div>
                </div>
              ))
            )}
          </div>
        </details>
      </div>
    </section>
  );
}
