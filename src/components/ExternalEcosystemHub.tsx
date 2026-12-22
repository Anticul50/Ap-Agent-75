import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Code2,
  ExternalLink,
  Landmark,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Webhook,
  X,
} from "lucide-react";

interface ConnectorStatus {
  configured: boolean;
  publicApi?: boolean;
  publicReadAvailable?: boolean;
  requiredEnv?: string[];
}

interface IntegrationsStatusPayload {
  romaniaBusiness: {
    bnr: ConnectorStatus;
    anaf: ConnectorStatus;
    smartbill: ConnectorStatus;
    oblio: ConnectorStatus;
  };
  communication: {
    telegram: ConnectorStatus;
    slack: ConnectorStatus;
    discord: ConnectorStatus;
    microsoft365: ConnectorStatus;
  };
  productivity: {
    github: ConnectorStatus;
    notion: ConnectorStatus;
    trello: ConnectorStatus;
    jira: ConnectorStatus;
  };
  automation: {
    webhookDefaultConfigured: boolean;
    customPublicHttpsSupported: boolean;
    requiredEnv?: string[];
  };
}

interface BnrRateItem {
  currency: string;
  multiplier: number;
  value: number;
  perUnitRon: number;
}

interface BnrResponse {
  date: string;
  fetchedAt: string;
  sourceUrl: string;
  rates: BnrRateItem[];
}

interface PendingConfirm {
  title: string;
  description: string;
  onConfirm: () => Promise<void>;
}

type EcosystemTab = "business_ro" | "communication" | "productivity" | "automation";

const KEY_CURRENCIES = ["EUR", "USD", "GBP", "CHF", "MDL", "PLN", "HUF"];

function StatusBadge({ configured, publicApi }: { configured?: boolean; publicApi?: boolean }) {
  if (publicApi) {
    return (
      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30 shrink-0">
        API Public Live
      </span>
    );
  }
  if (configured) {
    return (
      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30 shrink-0">
        Configurat (Server)
      </span>
    );
  }
  return (
    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-purple-950/60 text-purple-300/80 border-purple-800/40 shrink-0">
      Necesită Secrets
    </span>
  );
}

export function ExternalEcosystemHub() {
  const [tab, setTab] = useState<EcosystemTab>("business_ro");
  const [status, setStatus] = useState<IntegrationsStatusPayload | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Confirm modal for outbound sends / webhooks
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // === Business RO: BNR ===
  const [bnr, setBnr] = useState<BnrResponse | null>(null);
  const [bnrLoading, setBnrLoading] = useState(false);
  const [bnrError, setBnrError] = useState<string | null>(null);
  const [convAmount, setConvAmount] = useState("100");
  const [convCurrency, setConvCurrency] = useState("EUR");

  // === Business RO: ANAF CUI ===
  const [cuiInput, setCuiInput] = useState("14399840");
  const [anafLoading, setAnafLoading] = useState(false);
  const [anafResult, setAnafResult] = useState<any | null>(null);
  const [anafError, setAnafError] = useState<string | null>(null);

  // === Business RO: SmartBill / Oblio ===
  const [billingOutput, setBillingOutput] = useState<string | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState<string | null>(null);

  // === Communication: Telegram / Slack / Discord / Microsoft 365 ===
  const [commText, setCommText] = useState("Test notificare din AURA — AP Agent.");
  const [commBusy, setCommBusy] = useState<string | null>(null);
  const [commFeedback, setCommFeedback] = useState<string | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [msProfile, setMsProfile] = useState<{ displayName: string; email: string; jobTitle: string } | null>(null);

  // === Productivity: GitHub / Notion / Trello / Jira ===
  const [ghUser, setGhUser] = useState("google");
  const [ghRepos, setGhRepos] = useState<any[]>([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);

  const [notionQuery, setNotionQuery] = useState("");
  const [prodBusy, setProdBusy] = useState<string | null>(null);
  const [prodOutput, setProdOutput] = useState<string | null>(null);
  const [prodError, setProdError] = useState<string | null>(null);

  // === Automation Webhooks (n8n / Make / Zapier) ===
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookEvent, setWebhookEvent] = useState("aura.notification");
  const [webhookMsg, setWebhookMsg] = useState("Eveniment declanșat din panoul Integrări AURA.");
  const [webhookResult, setWebhookResult] = useState<string | null>(null);
  const [webhookError, setWebhookError] = useState<string | null>(null);

  const loadStatus = async () => {
    setStatusLoading(true);
    try {
      const resp = await fetch("/api/integrations/status");
      if (resp.ok) {
        const data = (await resp.json()) as IntegrationsStatusPayload;
        setStatus(data);
      }
    } catch {
      // keep silent; individual actions show explicit messages
    } finally {
      setStatusLoading(false);
    }
  };

  const loadBnr = async () => {
    setBnrLoading(true);
    setBnrError(null);
    try {
      const resp = await fetch("/api/integrations/bnr");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare BNR.");
      setBnr(data as BnrResponse);
    } catch (err: any) {
      setBnrError(err?.message || "Nu am putut prelua cursul BNR.");
    } finally {
      setBnrLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
    void loadBnr();
  }, []);

  const handleAnafLookup = async () => {
    const clean = cuiInput.trim().replace(/^RO/i, "").replace(/\s+/g, "");
    if (!clean) return;
    setAnafLoading(true);
    setAnafError(null);
    setAnafResult(null);
    try {
      const resp = await fetch(`/api/integrations/anaf/${encodeURIComponent(clean)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare interogare ANAF.");
      const firm = data?.results?.[0] || null;
      if (!firm) {
        setAnafError(`Nu a fost găsită nicio firmă activă în registrul ANAF pentru CUI ${clean}.`);
      } else {
        setAnafResult(firm);
      }
    } catch (err: any) {
      setAnafError(err?.message || "Nu am putut interoga ANAF.");
    } finally {
      setAnafLoading(false);
    }
  };

  const handleTestBilling = async (provider: "smartbill" | "oblio") => {
    setBillingBusy(provider);
    setBillingError(null);
    setBillingOutput(null);
    try {
      const endpoint =
        provider === "smartbill" ? "/api/integrations/smartbill/series" : "/api/integrations/oblio/companies";
      const resp = await fetch(endpoint);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Serviciu indisponibil.");
      setBillingOutput(JSON.stringify(data, null, 2).slice(0, 700));
    } catch (err: any) {
      setBillingError(err?.message || "Eroare la conectarea cu serviciul de facturare.");
    } finally {
      setBillingBusy(null);
    }
  };

  const requestOutboundMessage = (channel: "telegram" | "slack" | "discord", label: string) => {
    const clean = commText.trim();
    if (!clean) {
      setCommError("Introdu un mesaj înainte de trimitere.");
      return;
    }
    setPendingConfirm({
      title: `Confirmă trimiterea către ${label}`,
      description: `Vei trimite următorul mesaj prin ${label}: „${clean.slice(0, 180)}”`,
      onConfirm: async () => {
        setCommBusy(channel);
        setCommError(null);
        setCommFeedback(null);
        try {
          const resp = await fetch(`/api/integrations/${channel}/send`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: clean }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data?.error || `Trimiterea către ${label} a eșuat.`);
          setCommFeedback(`Mesaj trimis cu succes către ${label}.`);
        } catch (err: any) {
          setCommError(err?.message || `Eroare la trimiterea către ${label}.`);
        } finally {
          setCommBusy(null);
        }
      },
    });
  };

  const handleMicrosoftProfile = async () => {
    setCommBusy("microsoft");
    setCommError(null);
    setMsProfile(null);
    try {
      const resp = await fetch("/api/integrations/microsoft/profile");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Microsoft 365 indisponibil.");
      setMsProfile(data);
    } catch (err: any) {
      setCommError(err?.message || "Eroare Microsoft Graph.");
    } finally {
      setCommBusy(null);
    }
  };

  const handleFetchGithub = async () => {
    setGhLoading(true);
    setGhError(null);
    try {
      const qs = ghUser.trim() ? `?username=${encodeURIComponent(ghUser.trim())}` : "";
      const resp = await fetch(`/api/integrations/github/repos${qs}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare GitHub.");
      setGhRepos(data.repos || []);
    } catch (err: any) {
      setGhError(err?.message || "Nu am putut interoga GitHub.");
      setGhRepos([]);
    } finally {
      setGhLoading(false);
    }
  };

  const handleProductivityQuery = async (provider: "notion" | "trello" | "jira") => {
    setProdBusy(provider);
    setProdError(null);
    setProdOutput(null);
    try {
      const url =
        provider === "notion"
          ? `/api/integrations/notion/search?q=${encodeURIComponent(notionQuery.trim())}`
          : provider === "trello"
            ? "/api/integrations/trello/boards"
            : "/api/integrations/jira/projects";
      const resp = await fetch(url);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || `Eroare ${provider}.`);
      setProdOutput(JSON.stringify(data, null, 2).slice(0, 900));
    } catch (err: any) {
      setProdError(err?.message || `Nu am putut interoga ${provider}.`);
    } finally {
      setProdBusy(null);
    }
  };

  const requestWebhookFire = () => {
    const targetDesc = webhookUrl.trim() || "AUTOMATION_WEBHOOK_URL (configurat pe server)";
    setPendingConfirm({
      title: "Confirmă declanșarea webhook-ului",
      description: `Se va trimite un payload JSON (eveniment: ${webhookEvent.trim() || "aura.manual_trigger"}) către ${targetDesc}.`,
      onConfirm: async () => {
        setWebhookError(null);
        setWebhookResult(null);
        try {
          const resp = await fetch("/api/integrations/webhook", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: webhookUrl.trim(),
              event: webhookEvent.trim(),
              message: webhookMsg.trim(),
            }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data?.error || "Apelul webhook a eșuat.");
          setWebhookResult(`Webhook apelat către ${data.host} (HTTP ${data.status}).`);
        } catch (err: any) {
          setWebhookError(err?.message || "Nu am putut trimite webhook-ul.");
        }
      },
    });
  };

  const selectedRate = bnr?.rates.find((r) => r.currency === convCurrency);
  const parsedAmount = Number.parseFloat(convAmount.replace(",", "."));
  const convertedRon =
    selectedRate && Number.isFinite(parsedAmount) ? (parsedAmount * selectedRate.perUnitRon).toFixed(2) : null;
  const convertedForeign =
    selectedRate && Number.isFinite(parsedAmount) && selectedRate.perUnitRon > 0
      ? (parsedAmount / selectedRate.perUnitRon).toFixed(2)
      : null;

  return (
    <section
      aria-label="Ecosistem Extern și Business România"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Business România, Comunicare, Productivitate &amp; Automatizări</span>
          </h3>
          <p className="text-xs text-purple-200/75 mt-0.5">
            API-uri publice live (BNR, ANAF, GitHub) + conectori securizați pe server prin variabile de mediu (Secrets).
          </p>
        </div>
        <button
          type="button"
          disabled={statusLoading}
          onClick={() => void loadStatus()}
          className="min-h-[36px] px-3 rounded-xl border border-purple-800/60 text-xs text-purple-200 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? "animate-spin" : ""}`} />
          <span>Actualizează status</span>
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div role="tablist" aria-label="Categorii ecosistem extern" className="flex gap-2 flex-wrap">
        {(
          [
            ["business_ro", "Business România", Landmark],
            ["communication", "Comunicare & Echipe", MessageSquare],
            ["productivity", "Productivitate & Dev", Code2],
            ["automation", "Webhooks (n8n / Make / Zapier)", Webhook],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
              tab === id
                ? "bg-purple-600 border-purple-400 text-white"
                : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: BUSINESS ROMÂNIA */}
      {tab === "business_ro" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* BNR Official Rates */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Curs Oficial BNR (live)</span>
              </h4>
              <StatusBadge publicApi />
            </div>

            {bnrLoading && !bnr ? (
              <p className="text-xs text-purple-300 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Se încarcă XML-ul oficial BNR…
              </p>
            ) : bnr ? (
              <>
                <div className="flex items-center justify-between text-[11px] text-purple-300/80">
                  <span>Data publicării BNR: <strong className="text-white">{bnr.date}</strong></span>
                  <button
                    type="button"
                    onClick={() => void loadBnr()}
                    className="text-purple-300 hover:text-white underline"
                  >
                    Reîmprospătează
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {KEY_CURRENCIES.map((code) => {
                    const item = bnr.rates.find((r) => r.currency === code);
                    if (!item) return null;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setConvCurrency(code)}
                        className={`p-2 rounded-lg border text-left transition-colors ${
                          convCurrency === code
                            ? "bg-purple-950/80 border-purple-500/60"
                            : "bg-[#120f24] border-purple-900/40 hover:border-purple-700/60"
                        }`}
                      >
                        <div className="text-[10px] font-bold text-purple-300">
                          {item.multiplier > 1 ? `${item.multiplier} ${item.currency}` : `1 ${item.currency}`}
                        </div>
                        <div className="text-xs font-mono font-bold text-emerald-300">{item.value.toFixed(4)} RON</div>
                      </button>
                    );
                  })}
                </div>
                <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 flex flex-col gap-2">
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={convAmount}
                      onChange={(e) => setConvAmount(e.target.value)}
                      aria-label="Sumă de convertit"
                      className="w-28 bg-[#16122d] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                    <select
                      value={convCurrency}
                      onChange={(e) => setConvCurrency(e.target.value)}
                      aria-label="Valută BNR"
                      className="bg-[#16122d] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      {bnr.rates.map((r) => (
                        <option key={r.currency} value={r.currency}>
                          {r.currency}
                        </option>
                      ))}
                    </select>
                  </div>
                  {convertedRon && convertedForeign && (
                    <div className="text-xs text-purple-100 space-y-0.5">
                      <div>
                        {parsedAmount} {convCurrency} = <strong className="text-emerald-300">{convertedRon} RON</strong>
                      </div>
                      <div className="text-[11px] text-purple-300/80">
                        {parsedAmount} RON = {convertedForeign} {convCurrency}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : null}
            {bnrError && <p className="text-xs text-rose-300">{bnrError}</p>}
          </div>

          {/* ANAF CUI Verification */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Verificare Firmă ANAF (CUI live)</span>
              </h4>
              <StatusBadge publicApi />
            </div>
            <p className="text-[11px] text-purple-200/75">
              Interoghează direct Registrul contribuabililor ANAF v9 (stare fiscală, TVA, adresă, CAEN, bilanț anual).
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={cuiInput}
                onChange={(e) => setCuiInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAnafLookup();
                }}
                placeholder="Ex: 14399840 sau RO14399840"
                aria-label="Cod CUI firmă"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white font-mono"
              />
              <button
                type="button"
                disabled={anafLoading}
                onClick={() => void handleAnafLookup()}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {anafLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Verifică</span>
              </button>
            </div>
            {anafResult && (
              <div className="p-3 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs space-y-1">
                <div className="font-bold text-white">{anafResult.name}</div>
                <div className="text-emerald-300">
                  CUI {anafResult.cui} · {anafResult.vat} · {anafResult.status}
                </div>
                {anafResult.regCom && <div className="text-purple-200/80">Reg. Com.: {anafResult.regCom}</div>}
                {anafResult.address && <div className="text-purple-200/80">{anafResult.address}</div>}
                {anafResult.caen && (
                  <div className="text-purple-300/80">
                    CAEN: {anafResult.caen} {anafResult.caenLabel ? `— ${anafResult.caenLabel}` : ""}
                  </div>
                )}
                {Array.isArray(anafResult.financials) && anafResult.financials.length > 0 && (
                  <div className="pt-1 border-t border-purple-900/40 text-[11px] text-purple-200">
                    Bilanț {anafResult.financials[0].year}: CA{" "}
                    {typeof anafResult.financials[0].turnover === "number"
                      ? `${anafResult.financials[0].turnover.toLocaleString("ro-RO")} RON`
                      : "N/A"}
                    {typeof anafResult.financials[0].employees === "number"
                      ? ` · ${anafResult.financials[0].employees} angajați`
                      : ""}
                  </div>
                )}
              </div>
            )}
            {anafError && <p className="text-xs text-amber-300">{anafError}</p>}
          </div>

          {/* SmartBill & Oblio */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white">Facturare România: SmartBill &amp; Oblio</h4>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-purple-300">SmartBill:</span>
                <StatusBadge configured={status?.romaniaBusiness.smartbill.configured} />
                <span className="text-[11px] text-purple-300 ml-2">Oblio:</span>
                <StatusBadge configured={status?.romaniaBusiness.oblio.configured} />
              </div>
            </div>
            <p className="text-[11px] text-purple-200/75">
              Credențialele de facturare rămân exclusiv pe server în <strong>Settings → Secrets</strong> (
              <code className="text-purple-200">SMARTBILL_USERNAME</code>,{" "}
              <code className="text-purple-200">SMARTBILL_TOKEN</code>,{" "}
              <code className="text-purple-200">SMARTBILL_CIF</code> sau{" "}
              <code className="text-purple-200">OBLIO_EMAIL</code>,{" "}
              <code className="text-purple-200">OBLIO_SECRET</code>).
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={billingBusy !== null}
                onClick={() => void handleTestBilling("smartbill")}
                className="min-h-[38px] px-3.5 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {billingBusy === "smartbill" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Verifică serii SmartBill</span>
              </button>
              <button
                type="button"
                disabled={billingBusy !== null}
                onClick={() => void handleTestBilling("oblio")}
                className="min-h-[38px] px-3.5 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {billingBusy === "oblio" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Verifică firme Oblio</span>
              </button>
            </div>
            {billingOutput && (
              <pre className="p-2.5 rounded-lg bg-[#0b0914] border border-emerald-500/30 text-[11px] text-emerald-200 overflow-x-auto">
                {billingOutput}
              </pre>
            )}
            {billingError && <p className="text-xs text-amber-300">{billingError}</p>}
          </div>
        </div>
      )}

      {/* TAB 2: COMMUNICATION & TEAMS */}
      {tab === "communication" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            {(
              [
                ["Telegram Bot", status?.communication.telegram.configured, "TELEGRAM_BOT_TOKEN + CHAT_ID"],
                ["Slack", status?.communication.slack.configured, "SLACK_WEBHOOK_URL"],
                ["Discord", status?.communication.discord.configured, "DISCORD_WEBHOOK_URL"],
                ["Microsoft 365", status?.communication.microsoft365.configured, "MICROSOFT_ACCESS_TOKEN"],
              ] as const
            ).map(([name, configured, envHint]) => (
              <div
                key={name}
                className="p-3 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-white">{name}</span>
                  <StatusBadge configured={configured} />
                </div>
                <span className="text-[10px] font-mono text-purple-300/75 truncate">{envHint}</span>
              </div>
            ))}
          </div>

          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <label className="text-xs font-semibold text-purple-200">
              Mesaj de trimis către canalele configurate (cu confirmare explicită):
            </label>
            <textarea
              rows={2}
              value={commText}
              onChange={(e) => setCommText(e.target.value)}
              className="bg-[#120f24] border border-purple-900/60 rounded-xl p-2.5 text-xs text-white resize-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={commBusy !== null}
                onClick={() => requestOutboundMessage("telegram", "Telegram")}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Trimite pe Telegram</span>
              </button>
              <button
                type="button"
                disabled={commBusy !== null}
                onClick={() => requestOutboundMessage("slack", "Slack")}
                className="min-h-[38px] px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Trimite în Slack</span>
              </button>
              <button
                type="button"
                disabled={commBusy !== null}
                onClick={() => requestOutboundMessage("discord", "Discord")}
                className="min-h-[38px] px-3.5 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Trimite în Discord</span>
              </button>
              <button
                type="button"
                disabled={commBusy !== null}
                onClick={() => void handleMicrosoftProfile()}
                className="min-h-[38px] px-3.5 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {commBusy === "microsoft" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Verifică profil Microsoft 365</span>
              </button>
            </div>
            {msProfile && (
              <div className="p-2.5 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs text-emerald-200">
                Microsoft 365 conectat: <strong>{msProfile.displayName}</strong> ({msProfile.email})
                {msProfile.jobTitle ? ` · ${msProfile.jobTitle}` : ""}
              </div>
            )}
            {commFeedback && (
              <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {commFeedback}
              </p>
            )}
            {commError && (
              <p className="text-xs text-amber-300 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {commError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCTIVITY & DEV */}
      {tab === "productivity" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* GitHub Live Explorer */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white">GitHub Repositories (live)</h4>
              <StatusBadge
                configured={status?.productivity.github.configured}
                publicApi={!status?.productivity.github.configured}
              />
            </div>
            <p className="text-[11px] text-purple-200/75">
              Citește live depozite publice după username (sau propriile repo-uri private dacă setezi{" "}
              <code className="text-purple-200">GITHUB_TOKEN</code> în Secrets).
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={ghUser}
                onChange={(e) => setGhUser(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleFetchGithub();
                }}
                placeholder="Username GitHub (ex: google)"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={ghLoading}
                onClick={() => void handleFetchGithub()}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {ghLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Încarcă</span>
              </button>
            </div>
            {ghRepos.length > 0 && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {ghRepos.map((repo) => (
                  <a
                    key={repo.id}
                    href={repo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 hover:border-purple-600/60 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{repo.fullName}</span>
                      <ExternalLink className="w-3 h-3 text-purple-300 shrink-0" />
                    </div>
                    {repo.description && (
                      <p className="text-[11px] text-purple-200/70 line-clamp-1 mt-0.5">{repo.description}</p>
                    )}
                    <div className="text-[10px] text-purple-300/80 mt-1">
                      {repo.language} · ★ {repo.stars}
                    </div>
                  </a>
                ))}
              </div>
            )}
            {ghError && <p className="text-xs text-amber-300">{ghError}</p>}
          </div>

          {/* Notion, Trello, Jira */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white">Notion · Trello · Jira</h4>
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-xs font-semibold text-white">Notion</span>
                <StatusBadge configured={status?.productivity.notion.configured} />
              </div>
              <div className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-xs font-semibold text-white">Trello</span>
                <StatusBadge configured={status?.productivity.trello.configured} />
              </div>
              <div className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-xs font-semibold text-white">Jira</span>
                <StatusBadge configured={status?.productivity.jira.configured} />
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={notionQuery}
                onChange={(e) => setNotionQuery(e.target.value)}
                placeholder="Cuvânt cheie Notion (opțional)..."
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={prodBusy !== null}
                onClick={() => void handleProductivityQuery("notion")}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                {prodBusy === "notion" ? "…" : "Caută Notion"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={prodBusy !== null}
                onClick={() => void handleProductivityQuery("trello")}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                {prodBusy === "trello" ? "Se încarcă…" : "Listează board-uri Trello"}
              </button>
              <button
                type="button"
                disabled={prodBusy !== null}
                onClick={() => void handleProductivityQuery("jira")}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                {prodBusy === "jira" ? "Se încarcă…" : "Listează proiecte Jira"}
              </button>
            </div>
            {prodOutput && (
              <pre className="p-2.5 rounded-lg bg-[#0b0914] border border-emerald-500/30 text-[11px] text-emerald-200 max-h-40 overflow-auto">
                {prodOutput}
              </pre>
            )}
            {prodError && <p className="text-xs text-amber-300">{prodError}</p>}
          </div>
        </div>
      )}

      {/* TAB 4: UNIVERSAL AUTOMATION WEBHOOKS */}
      {tab === "automation" && (
        <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Webhook className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Automatizări universale (n8n · Make · Zapier)</span>
            </h4>
            <StatusBadge
              configured={status?.automation.webhookDefaultConfigured}
              publicApi={!status?.automation.webhookDefaultConfigured}
            />
          </div>
          <p className="text-[11px] text-purple-200/75">
            Declanșează fluxuri automate către orice adresă HTTPS publică (sau folosește implicit{" "}
            <code className="text-purple-200">AUTOMATION_WEBHOOK_URL</code> din Secrets). Adresele locale sau private
            sunt blocate automat pe server.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hook.eu2.make.com/... (opțional dacă e setat în Secrets)"
              aria-label="URL Webhook HTTPS"
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white font-mono"
            />
            <input
              type="text"
              value={webhookEvent}
              onChange={(e) => setWebhookEvent(e.target.value)}
              placeholder="Nume eveniment (ex: aura.invoice_ready)"
              aria-label="Nume eveniment webhook"
              className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
            />
          </div>
          <textarea
            rows={2}
            value={webhookMsg}
            onChange={(e) => setWebhookMsg(e.target.value)}
            placeholder="Mesaj / date trimise către automatizare..."
            className="bg-[#120f24] border border-purple-900/60 rounded-lg p-2.5 text-xs text-white resize-none"
          />
          <div>
            <button
              type="button"
              onClick={requestWebhookFire}
              className="min-h-[40px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Webhook className="w-3.5 h-3.5" />
              <span>Declanșează Webhook</span>
            </button>
          </div>
          {webhookResult && (
            <p className="text-xs text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> {webhookResult}
            </p>
          )}
          {webhookError && (
            <p className="text-xs text-rose-300 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {webhookError}
            </p>
          )}
        </div>
      )}

      {/* Explicit confirmation dialog for outbound actions */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pendingConfirm.title}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#120f24] border border-purple-700/60 rounded-2xl p-5 flex flex-col gap-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white">{pendingConfirm.title}</h4>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                aria-label="Anulează"
                className="p-1 rounded-lg text-purple-300 hover:bg-purple-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-purple-200/85 break-words">{pendingConfirm.description}</p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="min-h-[38px] px-3.5 rounded-xl border border-purple-800/60 text-xs text-purple-200 hover:bg-purple-950/60"
              >
                Anulează
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await pendingConfirm.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setPendingConfirm(null);
                  }
                }}
                className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirmă și trimite</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
