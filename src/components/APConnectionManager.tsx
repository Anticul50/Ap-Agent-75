import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  PlugZap,
  Power,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

type ConnectorState = "conectat" | "neconfigurat" | "indisponibil" | "eroare";
type ConnectorCategory =
  | "communication"
  | "productivity"
  | "business_ro"
  | "automation"
  | "ai_models"
  | "smarthome";
type ConnectorProtocol = "API" | "WEBHOOK" | "OAUTH" | "MCP";

interface ConnectorTestRecord {
  testedAt: string;
  ok: boolean;
  verifiedLive: boolean;
  detail: string;
  latencyMs: number;
}

interface ConnectorView {
  id: string;
  name: string;
  category: ConnectorCategory;
  protocol: ConnectorProtocol;
  description: string;
  optional: true;
  requiredEnv: string[];
  optionalEnv: string[];
  configured: boolean;
  enabled: boolean;
  state: ConnectorState;
  statusMessage: string;
  verifiedLive: boolean;
  lastTest: ConnectorTestRecord | null;
  costTier: string;
  estimatedCostEurPerCall: number;
}

interface CostGuardSummary {
  active: boolean;
  policy: string;
  dailySpentEur: number;
  dailyCeilingEur: number;
  monthlySpentEur: number;
  monthlyCeilingEur: number;
  remainingDailyEur: number;
  remainingMonthlyEur: number;
  blockedCalls: number;
}

const STATE_STYLES: Record<ConnectorState, { label: string; className: string }> = {
  conectat: {
    label: "Conectat",
    className: "bg-emerald-950/70 text-emerald-300 border-emerald-500/40",
  },
  neconfigurat: {
    label: "Neconfigurat",
    className: "bg-purple-950/70 text-purple-300/85 border-purple-800/50",
  },
  indisponibil: {
    label: "Indisponibil",
    className: "bg-amber-950/60 text-amber-300 border-amber-500/40",
  },
  eroare: {
    label: "Eroare",
    className: "bg-rose-950/70 text-rose-300 border-rose-500/40",
  },
};

const PROTOCOL_LABELS: Record<ConnectorProtocol, string> = {
  API: "REST API",
  WEBHOOK: "Webhook autorizat",
  OAUTH: "OAuth 2.0",
  MCP: "MCP",
};

export function APConnectionManager() {
  const [connectors, setConnectors] = useState<ConnectorView[]>([]);
  const [costGuard, setCostGuard] = useState<CostGuardSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<"all" | ConnectorCategory>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedVar, setCopiedVar] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/integrations/connectors");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut încărca AP Connector Universal.");
      setConnectors(Array.isArray(data.connectors) ? data.connectors : []);
      setCostGuard(data.costGuard || null);
    } catch (err: any) {
      setError(err?.message || "Connection Manager nu a răspuns.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleToggle = async (c: ConnectorView) => {
    setBusyId(`toggle:${c.id}`);
    setError(null);
    try {
      const resp = await fetch(`/api/integrations/connectors/${encodeURIComponent(c.id)}/toggle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !c.enabled }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut schimba starea conectorului.");
      if (data.connector) {
        setConnectors((prev) => prev.map((item) => (item.id === c.id ? data.connector : item)));
      }
      if (data.costGuard) setCostGuard(data.costGuard);
    } catch (err: any) {
      setError(err?.message || "Eroare la actualizarea conectorului.");
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (c: ConnectorView) => {
    setBusyId(`test:${c.id}`);
    setError(null);
    try {
      const resp = await fetch(`/api/integrations/connectors/${encodeURIComponent(c.id)}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Testul conexiunii a eșuat.");
      if (data.connector) {
        setConnectors((prev) => prev.map((item) => (item.id === c.id ? data.connector : item)));
      }
      if (data.costGuard) setCostGuard(data.costGuard);
    } catch (err: any) {
      setError(err?.message || "Eroare la testarea conexiunii.");
    } finally {
      setBusyId(null);
    }
  };

  const copyEnvName = async (envName: string) => {
    try {
      await navigator.clipboard.writeText(envName);
      setCopiedVar(envName);
      window.setTimeout(() => setCopiedVar(null), 1600);
    } catch {}
  };

  const visible = category === "all" ? connectors : connectors.filter((c) => c.category === category);
  const connectedCount = connectors.filter((c) => c.state === "conectat").length;
  const configuredCount = connectors.filter((c) => c.configured).length;

  return (
    <section
      aria-label="AP Connector Universal — Connection Manager"
      className="bg-[#120f24] border border-purple-700/50 rounded-2xl p-5 flex flex-col gap-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <PlugZap className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <span>Connection Manager — AP Connector Universal</span>
          </h3>
          <p className="text-xs text-purple-200/80 mt-0.5">
            Toți conectorii externi sunt <strong>100% opționali</strong> și izolați pe server. Lipsa cheilor nu
            blochează niciodată pornirea AURA; activezi și testezi individual doar serviciile de care ai nevoie.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#16122d] border border-purple-900/50 text-purple-200">
            Verificate live: <strong className="text-emerald-300">{connectedCount}</strong> / {connectors.length}
            {configuredCount > 0 ? ` (${configuredCount} configurate)` : ""}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="min-h-[36px] px-3 rounded-xl border border-purple-800/60 text-xs text-purple-200 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Reîmprospătează</span>
          </button>
        </div>
      </div>

      {/* AP Cost Guard Live Banner */}
      {costGuard && (
        <div className="p-3 rounded-xl bg-[#16122d] border border-emerald-500/30 flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-2 text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>
              <strong>AP Cost Guard Activ:</strong> 0 € cost suplimentar pentru conectorii standard · Cheltuit azi{" "}
              <span className="font-mono text-white">
                {costGuard.dailySpentEur.toFixed(2)} / {costGuard.dailyCeilingEur.toFixed(2)} €
              </span>{" "}
              · Lunar{" "}
              <span className="font-mono text-white">
                {costGuard.monthlySpentEur.toFixed(2)} / {costGuard.monthlyCeilingEur.toFixed(2)} €
              </span>
            </span>
          </div>
          <span className="text-[11px] text-purple-300/85">
            Credențiale stocate exclusiv pe server (zero expunere în browser)
          </span>
        </div>
      )}

      {/* Category Filters */}
      <div role="tablist" aria-label="Categorii conectori" className="flex gap-2 flex-wrap">
        {(
          [
            ["all", "Toți conectorii"],
            ["communication", "Comunicare & CalDAV"],
            ["productivity", "Productivitate"],
            ["business_ro", "Business, Plăți & CRM"],
            ["ai_models", "LLM Independent"],
            ["smarthome", "Smarthome & IoT"],
            ["automation", "Webhook & MCP"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={category === id}
            onClick={() => setCategory(id)}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
              category === id
                ? "bg-purple-600 border-purple-400 text-white"
                : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Connectors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visible.map((c) => {
          const badge = STATE_STYLES[c.state];
          const isToggling = busyId === `toggle:${c.id}`;
          const isTesting = busyId === `test:${c.id}`;

          return (
            <article
              key={c.id}
              className="p-4 bg-[#16122d] border border-purple-900/50 rounded-xl flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-white">{c.name}</h4>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-950 border border-purple-800/50 text-purple-200">
                      {PROTOCOL_LABELS[c.protocol]}
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-200/75 mt-1">{c.description}</p>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>

              {/* Status line */}
              <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-[11px] flex items-start gap-2">
                {c.state === "conectat" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : c.state === "eroare" ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300/85 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="text-purple-100 break-words">{c.statusMessage}</div>
                  {c.lastTest && (
                    <div className="text-[10px] text-purple-300/70 mt-0.5">
                      Ultimul test: {new Date(c.lastTest.testedAt).toLocaleTimeString("ro-RO")} ({c.lastTest.latencyMs}{" "}
                      ms)
                    </div>
                  )}
                </div>
              </div>

              {/* Individual controls */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isToggling || isTesting}
                    onClick={() => void handleToggle(c)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                      c.enabled
                        ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-200 hover:bg-emerald-950/80"
                        : "bg-[#120f24] border-purple-800/60 text-purple-200 hover:bg-purple-950/60"
                    }`}
                  >
                    {isToggling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                    <span>{c.enabled ? "Activat" : "Dezactivat"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isTesting || isToggling || !c.configured || !c.enabled}
                    onClick={() => void handleTest(c)}
                    className="min-h-[36px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
                    <span>Testează live</span>
                  </button>
                </div>

                <span className="text-[10px] text-purple-300/75 font-mono">0 € / apel</span>
              </div>

              {/* Progressive optional server configuration guide (no frontend secret input!) */}
              <details className="text-[11px] text-purple-300/85">
                <summary className="cursor-pointer hover:text-white inline-flex items-center gap-1.5 select-none">
                  <KeyRound className="w-3 h-3" aria-hidden="true" />
                  <span>Configurare opțională pe server (Secrets)</span>
                </summary>
                <div className="mt-2 p-2.5 rounded-lg bg-[#0b0914] border border-purple-900/50 space-y-1.5">
                  <p className="text-[10px] text-purple-200/75">
                    Adaugă aceste variabile <strong>doar</strong> în <strong>Settings → Secrets</strong> (server), apoi
                    apasă <strong>Testează live</strong>:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {c.requiredEnv.map((envName) => (
                      <button
                        key={envName}
                        type="button"
                        onClick={() => void copyEnvName(envName)}
                        className="px-2 py-1 rounded bg-[#16122d] border border-purple-800/50 text-[10px] font-mono text-emerald-200 hover:border-emerald-400/60 inline-flex items-center gap-1"
                        title="Copiază numele variabilei"
                      >
                        <span>{envName}</span>
                        <Copy className="w-2.5 h-2.5 opacity-75" />
                        {copiedVar === envName && <span className="text-emerald-400">✓</span>}
                      </button>
                    ))}
                    {c.optionalEnv.map((envName) => (
                      <button
                        key={envName}
                        type="button"
                        onClick={() => void copyEnvName(envName)}
                        className="px-2 py-1 rounded bg-[#16122d] border border-purple-900/50 text-[10px] font-mono text-purple-300 hover:border-purple-500/60 inline-flex items-center gap-1"
                        title="Variabilă opțională — click pentru copiere"
                      >
                        <span>{envName} (opțional)</span>
                        <Copy className="w-2.5 h-2.5 opacity-75" />
                      </button>
                    ))}
                  </div>
                </div>
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
