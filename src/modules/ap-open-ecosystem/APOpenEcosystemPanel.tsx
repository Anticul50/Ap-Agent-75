import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Building2,
  Calendar,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FileDown,
  Home,
  Loader2,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  BusinessProviderStatus,
  DataGovRoDataset,
  EurLexDirectiveItem,
  IndependentLlmProviderId,
  IndependentLlmProviderStatus,
  IndependentLlmRoutingPrefs,
  OpenCalendarEvent,
  OpenContactCard,
  OpenEcosystemPillarId,
  SmarthomeVoiceScene,
  TedEuTender,
  WcagAuditReport,
} from "./contracts";
import {
  downloadAccessibleReportHtml,
  printAccessibleReportPdf,
} from "../ap-google-expansion/accessible-report-export";

const PILLAR_TABS: Array<{ id: OpenEcosystemPillarId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "eu_ro_monitor", label: "1. EUR-Lex, TED & data.gov.ro", icon: Scale },
  { id: "wcag_auditor", label: "2. Audit WCAG 2.2 Live", icon: ShieldCheck },
  { id: "open_calendar_mail", label: "3. Calendar .ics / CalDAV", icon: Calendar },
  { id: "independent_llm", label: "4. LLM Independent", icon: Cpu },
  { id: "business_crm_payments", label: "5. Plăți, CRM & DocuSeal", icon: Building2 },
  { id: "smarthome_iot", label: "6. Smarthome & IoT", icon: Home },
];

function stateLabel(state: string): string {
  if (state === "conectat") return "Conectat live";
  if (state === "eroare") return "Eroare";
  if (state === "indisponibil") return "Neverificat / Oprit";
  return "Neconfigurat (opțional)";
}

function StateIndicator({ state }: { state: string }) {
  if (state === "conectat") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{stateLabel(state)}</span>
      </span>
    );
  }
  if (state === "eroare") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-300">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{stateLabel(state)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-200/80">
      <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
      <span>{stateLabel(state)}</span>
    </span>
  );
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function APOpenEcosystemPanel() {
  const [activeTab, setActiveTab] = useState<OpenEcosystemPillarId>("eu_ro_monitor");
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Pillar 1: EUR-Lex / TED / data.gov.ro
  const [directives, setDirectives] = useState<EurLexDirectiveItem[]>([]);
  const [dataGovQuery, setDataGovQuery] = useState("unitati protejate");
  const [dataGovResults, setDataGovResults] = useState<DataGovRoDataset[]>([]);
  const [dataGovTotal, setDataGovTotal] = useState(0);
  const [tedQuery, setTedQuery] = useState("accessibility");
  const [tedCountry, setTedCountry] = useState("ROU");
  const [tedResults, setTedResults] = useState<TedEuTender[]>([]);
  const [tedTotal, setTedTotal] = useState(0);
  const [p1Busy, setP1Busy] = useState<string | null>(null);

  // Pillar 2: Live WCAG 2.2 Auditor
  const [auditUrl, setAuditUrl] = useState("https://example.com");
  const [auditReport, setAuditReport] = useState<WcagAuditReport | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);

  // Pillar 3: Open Calendar (.ics) & Contacts (.vcf) + CalDAV/SMTP
  const [calStatus, setCalStatus] = useState<any>(null);
  const [evSummary, setEvSummary] = useState("Audit accesibilitate AccessPower");
  const [evStart, setEvStart] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [evEnd, setEvEnd] = useState(() => new Date(Date.now() + 90000000).toISOString().slice(0, 16));
  const [evLocation, setEvLocation] = useState("Online / Birou");
  const [generatedIcs, setGeneratedIcs] = useState("");
  const [rawIcsInput, setRawIcsInput] = useState("");
  const [parsedEvents, setParsedEvents] = useState<OpenCalendarEvent[]>([]);
  const [vcfName, setVcfName] = useState("Echipa AccessPower");
  const [vcfOrg, setVcfOrg] = useState("Access Power");
  const [vcfEmail, setVcfEmail] = useState("contact@exemplu.ro");
  const [vcfPhone, setVcfPhone] = useState("+40 700 000 000");
  const [generatedVcf, setGeneratedVcf] = useState("");
  const [parsedContacts, setParsedContacts] = useState<OpenContactCard[]>([]);
  const [caldavInfo, setCaldavInfo] = useState<any>(null);

  // Pillar 4: Independent LLMs
  const [llmProviders, setLlmProviders] = useState<IndependentLlmProviderStatus[]>([]);
  const [llmPrefs, setLlmPrefs] = useState<IndependentLlmRoutingPrefs | null>(null);
  const [llmChatProvider, setLlmChatProvider] = useState<IndependentLlmProviderId | "auto_local_first">("auto_local_first");
  const [llmPrompt, setLlmPrompt] = useState("Rezumă în 3 puncte avantajele standardelor deschise pentru confidențialitate.");
  const [llmReply, setLlmReply] = useState<{ provider: string; model: string; reply: string; latencyMs: number } | null>(null);
  const [llmBusy, setLlmBusy] = useState(false);

  // Pillar 5: Business Payments, CRM & DocuSeal
  const [bizProviders, setBizProviders] = useState<BusinessProviderStatus[]>([]);
  const [bizOutput, setBizOutput] = useState<Record<string, any> | null>(null);
  const [bizBusy, setBizBusy] = useState<string | null>(null);

  // Pillar 6: Smarthome & IoT
  const [shStatus, setShStatus] = useState<any>(null);
  const [scenes, setScenes] = useState<SmarthomeVoiceScene[]>([]);
  const [haEntities, setHaEntities] = useState<any[]>([]);
  const [newSceneName, setNewSceneName] = useState("");
  const [newScenePhrase, setNewScenePhrase] = useState("");
  const [newSceneTarget, setNewSceneTarget] = useState<"home_assistant" | "mqtt_webhook">("home_assistant");
  const [newSceneEntity, setNewSceneEntity] = useState("light.birou");
  const [shBusy, setShBusy] = useState<string | null>(null);

  const loadUnifiedStatus = async () => {
    setLoadingStatus(true);
    setGlobalError(null);
    try {
      const [statusResp, dirResp] = await Promise.all([
        fetch("/api/integrations/open-ecosystem/status"),
        fetch("/api/integrations/open-ecosystem/eu-ro/directives"),
      ]);
      const statusData = await statusResp.json();
      const dirData = await dirResp.json();
      if (!statusResp.ok) throw new Error(statusData?.error || "Nu am putut încărca starea ecosistemului deschis.");

      setCalStatus(statusData.pillars?.openCalendarMail || null);
      setLlmProviders(statusData.pillars?.independentLlm?.providers || []);
      setLlmPrefs(statusData.pillars?.independentLlm?.prefs || null);
      setBizProviders(statusData.pillars?.businessSuite?.providers || []);
      setShStatus(statusData.pillars?.smarthomeIot || null);
      setScenes(statusData.pillars?.smarthomeIot?.scenes || []);
      if (Array.isArray(dirData?.directives)) {
        setDirectives(dirData.directives);
      }
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare la încărcarea modulului AP Open Ecosystem.");
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadUnifiedStatus();
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 4500);
  };

  // ── Pillar 1 Actions ──
  const runDataGovSearch = async () => {
    setP1Busy("datagov");
    setGlobalError(null);
    try {
      const resp = await fetch(`/api/integrations/open-ecosystem/eu-ro/datagov?q=${encodeURIComponent(dataGovQuery)}&rows=6`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Căutarea pe data.gov.ro a eșuat.");
      setDataGovResults(data.datasets || []);
      setDataGovTotal(Number(data.totalCount || 0));
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare data.gov.ro.");
    } finally {
      setP1Busy(null);
    }
  };

  const runTedSearch = async () => {
    setP1Busy("ted");
    setGlobalError(null);
    try {
      const resp = await fetch(
        `/api/integrations/open-ecosystem/eu-ro/ted?q=${encodeURIComponent(tedQuery)}&country=${encodeURIComponent(tedCountry)}&limit=6`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Căutarea pe TED Europa a eșuat.");
      setTedResults(data.tenders || []);
      setTedTotal(Number(data.totalCount || 0));
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare TED Europa.");
    } finally {
      setP1Busy(null);
    }
  };

  const saveEuRoToWorkspace = async (payload: { title: string; summary: string; details: string; url: string }) => {
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/eu-ro/save-workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Salvarea în Knowledge Workspace a eșuat.");
      flashNotice(`Salvat în Knowledge Workspace: „${data.saved?.title || payload.title}”.`);
    } catch (err: any) {
      setGlobalError(err?.message || "Nu am putut salva în Knowledge Workspace.");
    }
  };

  // ── Pillar 2 Actions ──
  const runWcagAudit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAuditBusy(true);
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/wcag/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: auditUrl }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Auditul WCAG 2.2 a eșuat.");
      setAuditReport(data.report);
    } catch (err: any) {
      setGlobalError(err?.message || "Auditul accesibilității a eșuat.");
    } finally {
      setAuditBusy(false);
    }
  };

  const saveWcagToWorkspace = async () => {
    if (!auditReport) return;
    setGlobalError(null);
    try {
      const resp = await fetch(`/api/integrations/open-ecosystem/wcag/reports/${encodeURIComponent(auditReport.id)}/save-workspace`, {
        method: "POST",
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut salva raportul WCAG.");
      flashNotice(`Raport WCAG salvat în Knowledge Workspace (${data.saved?.title}).`);
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare la salvarea raportului.");
    }
  };

  // ── Pillar 3 Actions ──
  const handleGenerateIcs = async () => {
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/calendar/ics/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary: evSummary, dtStart: evStart, dtEnd: evEnd, location: evLocation }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Generarea .ics a eșuat.");
      setGeneratedIcs(data.ics);
      setRawIcsInput(data.ics);
      flashNotice("Fișier standard iCalendar (.ics) generat — compatibil Apple, Thunderbird, Nextcloud, Outlook.");
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare generare .ics.");
    }
  };

  const handleParseIcs = async () => {
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/calendar/ics/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ics: rawIcsInput }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Parsarea .ics a eșuat.");
      setParsedEvents(data.events || []);
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare parsare .ics.");
    }
  };

  const handleGenerateVcf = async () => {
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/calendar/vcf/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: vcfName, organization: vcfOrg, email: vcfEmail, phone: vcfPhone }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Generarea vCard a eșuat.");
      setGeneratedVcf(data.vcf);
      const parseResp = await fetch("/api/integrations/open-ecosystem/calendar/vcf/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vcf: data.vcf }),
      });
      const parsed = await parseResp.json();
      if (parseResp.ok) setParsedContacts(parsed.contacts || []);
      flashNotice("Card de contact vCard (.vcf) generat conform standardului deschis RFC 6350.");
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare generare vCard.");
    }
  };

  const handleProbeCalDav = async () => {
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/calendar/caldav/info");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "CalDAV neconfigurat.");
      setCaldavInfo(data);
    } catch (err: any) {
      setGlobalError(err?.message || "CalDAV indisponibil.");
    }
  };

  // ── Pillar 4 Actions ──
  const handleSaveLlmPrefs = async (patch: Partial<IndependentLlmRoutingPrefs>) => {
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/llm/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut salva preferințele LLM.");
      setLlmPrefs(data.prefs);
      flashNotice("Politica de rutare LLM independent a fost salvată.");
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare salvare preferințe LLM.");
    }
  };

  const handleTestConnector = async (connectorId: string) => {
    setGlobalError(null);
    try {
      const resp = await fetch(`/api/integrations/connectors/${encodeURIComponent(connectorId)}/test`, {
        method: "POST",
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Testul live a eșuat.");
      await loadUnifiedStatus();
      flashNotice(data.connector?.statusMessage || "Test live finalizat.");
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare la testul live.");
    }
  };

  const handleRunLlmChat = async () => {
    setLlmBusy(true);
    setGlobalError(null);
    setLlmReply(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/llm/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: llmChatProvider, prompt: llmPrompt }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Apelul LLM independent a eșuat.");
      setLlmReply(data);
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare LLM independent.");
    } finally {
      setLlmBusy(false);
    }
  };

  // ── Pillar 5 Actions ──
  const handleQueryBusiness = async (providerId: string) => {
    setBizBusy(providerId);
    setGlobalError(null);
    try {
      const resp = await fetch(`/api/integrations/open-ecosystem/business/${encodeURIComponent(providerId)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || `Interogarea ${providerId} a eșuat.`);
      setBizOutput(data);
    } catch (err: any) {
      setGlobalError(err?.message || "Serviciul business nu este configurat.");
    } finally {
      setBizBusy(null);
    }
  };

  // ── Pillar 6 Actions ──
  const handleLoadHaEntities = async () => {
    setShBusy("entities");
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/smarthome/entities");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Home Assistant nu este configurat.");
      setHaEntities(data.entities || []);
    } catch (err: any) {
      setGlobalError(err?.message || "Nu am putut citi entitățile Home Assistant.");
    } finally {
      setShBusy(null);
    }
  };

  const handleCreateScene = async (e: React.FormEvent) => {
    e.preventDefault();
    setShBusy("create");
    setGlobalError(null);
    try {
      const resp = await fetch("/api/integrations/open-ecosystem/smarthome/scenes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSceneName,
          voicePhrase: newScenePhrase,
          target: newSceneTarget,
          domain: newSceneEntity.split(".")[0] || "scene",
          service: "turn_on",
          entityId: newSceneEntity,
          payload: newSceneTarget === "mqtt_webhook" ? { topic: "aura/voice/scene", message: newSceneName } : undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut adăuga scena.");
      setScenes(data.scenes || []);
      setNewSceneName("");
      setNewScenePhrase("");
      flashNotice(`Scenă vocală adăugată: „${data.scene?.name}”.`);
    } catch (err: any) {
      setGlobalError(err?.message || "Eroare creare scenă.");
    } finally {
      setShBusy(null);
    }
  };

  const handleRunScene = async (sceneId: string) => {
    setShBusy(`run:${sceneId}`);
    setGlobalError(null);
    try {
      const resp = await fetch(`/api/integrations/open-ecosystem/smarthome/scenes/${encodeURIComponent(sceneId)}/run`, {
        method: "POST",
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Execuția scenei a eșuat.");
      flashNotice(`Scena „${data.scene}” a fost executată live.`);
    } catch (err: any) {
      setGlobalError(err?.message || "Execuția scenei necesită configurarea Home Assistant sau MQTT pe server.");
    } finally {
      setShBusy(null);
    }
  };

  const handleDeleteScene = async (sceneId: string) => {
    setShBusy(`del:${sceneId}`);
    try {
      const resp = await fetch(`/api/integrations/open-ecosystem/smarthome/scenes/${encodeURIComponent(sceneId)}`, {
        method: "DELETE",
      });
      const data = await resp.json();
      if (resp.ok && Array.isArray(data.scenes)) setScenes(data.scenes);
    } finally {
      setShBusy(null);
    }
  };

  return (
    <section
      aria-label="AP Open Ecosystem — 6 Integrări Non-Google"
      className="bg-[#120f24] border border-purple-700/50 rounded-2xl p-5 flex flex-col gap-5"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap border-b border-purple-900/40 pb-4">
        <div>
          <h3 className="text-base font-bold text-white">
            AP Open Ecosystem — 6 Integrări Independente (Non-Google)
          </h3>
          <p className="text-xs text-purple-200/80 mt-1 max-w-2xl">
            Monitorizare EUR-Lex/TED/data.gov.ro și Audit WCAG 2.2 funcționează live cu 0 chei. Standardele deschise
            .ics/.vcf, modelele LLM independente, suitele de plăți/CRM/semnătură și Smarthome sunt izolate pe server și
            protejate prin AP Cost Guard.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUnifiedStatus()}
          disabled={loadingStatus}
          className="min-h-[44px] px-4 rounded-xl bg-[#16122d] border border-purple-800/60 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 inline-flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Actualizează starea</span>
        </button>
      </div>

      {/* 6-Pillar Sub-Navigation */}
      <div role="tablist" aria-label="Cele 6 integrări non-Google" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {PILLAR_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setGlobalError(null);
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border text-left inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
                active
                  ? "bg-purple-600 border-purple-400 text-white"
                  : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Feedback Regions */}
      {notice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {globalError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2"
        >
          <XCircle className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{globalError}</span>
        </div>
      )}

      {/* ═══════════════ PILLAR 1: EUR-Lex, TED & data.gov.ro ═══════════════ */}
      {activeTab === "eu_ro_monitor" && (
        <div className="flex flex-col gap-5">
          {/* Live Searches Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* data.gov.ro */}
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
              <div>
                <h4 className="text-sm font-bold text-white">data.gov.ro — Date Publice România (Live, 0 chei)</h4>
                <p className="text-xs text-purple-200/75 mt-0.5">
                  Căutare directă în API-ul oficial CKAN (unități protejate, achiziții, firme, bugete).
                </p>
              </div>
              <div className="flex gap-2">
                <label htmlFor="datagov-query" className="sr-only">
                  Cuvânt cheie data.gov.ro
                </label>
                <input
                  id="datagov-query"
                  type="text"
                  value={dataGovQuery}
                  onChange={(e) => setDataGovQuery(e.target.value)}
                  placeholder="ex: unitati protejate, achizitii..."
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                />
                <button
                  type="button"
                  disabled={p1Busy === "datagov"}
                  onClick={() => void runDataGovSearch()}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {p1Busy === "datagov" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Caută</span>
                </button>
              </div>
              {dataGovResults.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="text-xs text-purple-300/80 tabular-nums">
                    Total seturi găsite: <strong className="text-white">{dataGovTotal}</strong> (afișate{" "}
                    {dataGovResults.length})
                  </div>
                  {dataGovResults.map((ds) => (
                    <div key={ds.id} className="p-3 rounded-lg bg-[#120f24] border border-purple-900/50 flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={ds.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-semibold text-purple-100 hover:text-white underline inline-flex items-center gap-1"
                        >
                          <span>{ds.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            void saveEuRoToWorkspace({
                              title: `data.gov.ro — ${ds.title}`,
                              summary: `${ds.organization} (${ds.resourcesCount} resurse: ${ds.formats.join(", ") || "N/A"})`,
                              details: ds.notes || ds.url,
                              url: ds.url,
                            })
                          }
                          className="min-h-[36px] px-2.5 rounded-lg border border-purple-800/60 text-[11px] text-purple-200 hover:bg-purple-950/60 inline-flex items-center gap-1 shrink-0"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Salvează</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-purple-300/80">
                        {ds.organization} · {ds.resourcesCount} resurse {ds.formats.length > 0 ? `(${ds.formats.join(", ")})` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* TED EU Tenders */}
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
              <div>
                <h4 className="text-sm font-bold text-white">TED Europa v3 — Licitații Publice UE (Live, 0 chei)</h4>
                <p className="text-xs text-purple-200/75 mt-0.5">
                  Interogare live în API-ul oficial european Tenders Electronic Daily.
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <label htmlFor="ted-query" className="sr-only">
                  Cuvânt cheie TED Europa
                </label>
                <input
                  id="ted-query"
                  type="text"
                  value={tedQuery}
                  onChange={(e) => setTedQuery(e.target.value)}
                  placeholder="ex: accessibility, software, audit..."
                  className="flex-1 min-w-[140px] min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                />
                <label htmlFor="ted-country" className="sr-only">
                  Țară TED
                </label>
                <select
                  id="ted-country"
                  value={tedCountry}
                  onChange={(e) => setTedCountry(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                >
                  <option value="ROU">România (ROU)</option>
                  <option value="ALL">Toată UE</option>
                  <option value="DEU">Germania (DEU)</option>
                  <option value="FRA">Franța (FRA)</option>
                  <option value="ITA">Italia (ITA)</option>
                </select>
                <button
                  type="button"
                  disabled={p1Busy === "ted"}
                  onClick={() => void runTedSearch()}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {p1Busy === "ted" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Caută TED</span>
                </button>
              </div>
              {tedResults.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="text-xs text-purple-300/80 tabular-nums">
                    Anunțuri oficiale găsite: <strong className="text-white">{tedTotal}</strong>
                  </div>
                  {tedResults.map((t) => (
                    <div
                      key={t.publicationNumber}
                      className="p-3 rounded-lg bg-[#120f24] border border-purple-900/50 flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={t.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-semibold text-purple-100 hover:text-white underline inline-flex items-center gap-1"
                        >
                          <span>{t.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            void saveEuRoToWorkspace({
                              title: `Licitație TED ${t.publicationNumber} — ${t.buyerName}`,
                              summary: `${t.title} (Țară: ${t.country}, Termen: ${t.deadlineDate || "n/a"})`,
                              details: `CPV: ${t.cpvCodes.join(", ") || "n/a"}\nURL oficial: ${t.url}`,
                              url: t.url,
                            })
                          }
                          className="min-h-[36px] px-2.5 rounded-lg border border-purple-800/60 text-[11px] text-purple-200 hover:bg-purple-950/60 inline-flex items-center gap-1 shrink-0"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Salvează</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-purple-300/80 tabular-nums">
                        {t.buyerName} · Publicat: {t.publicationDate || "n/a"} · Termen: {t.deadlineDate || "n/a"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Core EUR-Lex & Monitorul Oficial Directives */}
          <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white">
              Monitor Legislativ Esențial — EUR-Lex &amp; Portal Legislativ România
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {directives.map((d) => (
                <article key={d.celex} className="p-3.5 rounded-xl bg-[#120f24] border border-purple-900/50 flex flex-col gap-2">
                  <div className="text-xs font-bold text-white">{d.title}</div>
                  <div className="text-[11px] text-emerald-300 font-medium">{d.status}</div>
                  <p className="text-xs text-purple-200/80">{d.summaryRo}</p>
                  <div className="flex items-center gap-3 flex-wrap pt-1 text-xs">
                    <a
                      href={d.officialEurLexUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-purple-300 hover:text-white underline inline-flex items-center gap-1"
                    >
                      <span>EUR-Lex ({d.celex})</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                    <a
                      href={d.romaniaTranspositionUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-purple-300 hover:text-white underline inline-flex items-center gap-1"
                    >
                      <span>Legislație RO</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        void saveEuRoToWorkspace({
                          title: d.title,
                          summary: d.status,
                          details: `${d.summaryRo}\nEUR-Lex: ${d.officialEurLexUrl}\nRO: ${d.romaniaTranspositionUrl}`,
                          url: d.officialEurLexUrl,
                        })
                      }
                      className="ml-auto text-purple-200 hover:text-white inline-flex items-center gap-1"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Workspace</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════ PILLAR 2: Live WCAG 2.2 + EN 301 549 Auditor ═══════════════ */}
      {activeTab === "wcag_auditor" && (
        <div className="flex flex-col gap-4">
          <form onSubmit={(e) => void runWcagAudit(e)} className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
            <div>
              <h4 className="text-sm font-bold text-white">
                Audit Accesibilitate Web Live — WCAG 2.2 AA, EN 301 549 &amp; AccessPower Standard
              </h4>
              <p className="text-xs text-purple-200/80 mt-0.5">
                Verifică live orice pagină publică HTTPS: limba HTML, ierarhia titlurilor, texte alternative, etichete de
                formular, repere ARIA, ordine Tab, permisiune zoom și contrast inline (≥ 4.5:1).
              </p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <label htmlFor="wcag-url-input" className="sr-only">
                Adresă HTTPS de auditat
              </label>
              <input
                id="wcag-url-input"
                type="url"
                required
                value={auditUrl}
                onChange={(e) => setAuditUrl(e.target.value)}
                placeholder="https://exemplu.ro"
                className="flex-1 min-w-[220px] min-h-[44px] px-3.5 rounded-xl bg-[#120f24] border border-purple-800/60 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
              />
              <button
                type="submit"
                disabled={auditBusy}
                className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {auditBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Rulează Audit WCAG Live</span>
              </button>
            </div>
          </form>

          {auditReport && (
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-4">
              {/* Score Header */}
              <div className="flex items-center justify-between gap-4 flex-wrap border-b border-purple-900/40 pb-3">
                <div>
                  <h5 className="text-sm font-bold text-white">{auditReport.pageTitle}</h5>
                  <p className="text-xs text-purple-300/80 tabular-nums">
                    {auditReport.url} · HTTP {auditReport.httpStatus} · lang=&quot;{auditReport.htmlLang || "lipsă"}&quot;
                  </p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="text-right tabular-nums">
                    <div className="text-2xl font-bold text-white">
                      {auditReport.score}/100 <span className="text-purple-300">({auditReport.grade})</span>
                    </div>
                    <div className="text-[11px] text-purple-200/80">
                      {auditReport.summary.passed} conforme · {auditReport.summary.failed} neconforme
                    </div>
                  </div>
                  <a
                    href={`/api/integrations/open-ecosystem/wcag/reports/${encodeURIComponent(auditReport.id)}/markdown`}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Export Markdown</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      downloadAccessibleReportHtml(`audit-wcag-${auditReport.id}`, {
                        reportType: "Audit Accesibilitate WCAG 2.2 AA & EN 301 549",
                        title: `Audit WCAG 2.2: ${auditReport.pageTitle || auditReport.url}`,
                        subtitle: `Scor ${auditReport.score}/100 (Calificativ ${auditReport.grade}) · HTTP ${auditReport.httpStatus}`,
                        sourceUrl: auditReport.url,
                        metrics: [
                          { label: "Scor WCAG", value: `${auditReport.score}/100`, status: auditReport.grade },
                          { label: "Criterii conforme", value: String(auditReport.summary.passed) },
                          { label: "Neconformități", value: String(auditReport.summary.failed) },
                        ],
                        sections: [
                          {
                            heading: "Verificări efectuate",
                            bullets: auditReport.checks.map(
                              (c) =>
                                `[${c.passed ? "CONFORM" : c.severity.toUpperCase()}] ${c.title} (${c.criterion}): ${c.detail}${!c.passed && c.recommendation ? ` — Recomandare: ${c.recommendation}` : ""}`
                            ),
                          },
                        ],
                        links: [{ title: auditReport.url, url: auditReport.url }],
                      });
                      flashNotice("Raportul accesibil HTML WCAG 2.2 a fost descărcat.");
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#120f24] border border-amber-500/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 inline-flex items-center gap-1.5"
                  >
                    <FileDown className="w-4 h-4" aria-hidden="true" />
                    <span>Raport HTML</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      printAccessibleReportPdf({
                        reportType: "Audit Accesibilitate WCAG 2.2 AA & EN 301 549",
                        title: `Audit WCAG 2.2: ${auditReport.pageTitle || auditReport.url}`,
                        subtitle: `Scor ${auditReport.score}/100 (Calificativ ${auditReport.grade}) · HTTP ${auditReport.httpStatus}`,
                        sourceUrl: auditReport.url,
                        metrics: [
                          { label: "Scor WCAG", value: `${auditReport.score}/100`, status: auditReport.grade },
                          { label: "Criterii conforme", value: String(auditReport.summary.passed) },
                          { label: "Neconformități", value: String(auditReport.summary.failed) },
                        ],
                        sections: [
                          {
                            heading: "Verificări efectuate",
                            bullets: auditReport.checks.map(
                              (c) =>
                                `[${c.passed ? "CONFORM" : c.severity.toUpperCase()}] ${c.title} (${c.criterion}): ${c.detail}${!c.passed && c.recommendation ? ` — Recomandare: ${c.recommendation}` : ""}`
                            ),
                          },
                        ],
                        links: [{ title: auditReport.url, url: auditReport.url }],
                      })
                    }
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-4 h-4" aria-hidden="true" />
                    <span>Tipărește / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveWcagToWorkspace()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                    <span>Salvează în Workspace</span>
                  </button>
                </div>
              </div>

              {/* Criteria List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {auditReport.checks.map((chk) => (
                  <div key={chk.id} className="p-3.5 rounded-xl bg-[#120f24] border border-purple-900/50 flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-white">{chk.title}</div>
                      {chk.passed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Conform
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-300 shrink-0">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          {chk.severity === "critical" ? "Critic" : chk.severity === "serious" ? "Serios" : "Moderat"}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-purple-300/80">
                      {chk.criterion} · {chk.standard}
                    </div>
                    <p className="text-xs text-purple-100/90">{chk.detail}</p>
                    {!chk.passed && <p className="text-[11px] text-amber-200/90">Recomandare: {chk.recommendation}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════ PILLAR 3: Open Calendar (.ics) & Contacts (.vcf) + CalDAV ═══════════════ */}
      {activeTab === "open_calendar_mail" && (
        <div className="flex flex-col gap-4">
          {/* Server Optional Status Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[calStatus?.caldav, calStatus?.smtpImap].filter(Boolean).map((c: any) => (
              <div key={c.id} className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-white">{c.name}</h4>
                  <StateIndicator state={c.state} />
                </div>
                <p className="text-xs text-purple-200/80">{c.statusMessage}</p>
                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    disabled={!c.configured}
                    onClick={() => void handleTestConnector(c.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Testează live
                  </button>
                  {c.id === "caldav" && (
                    <button
                      type="button"
                      disabled={!c.configured}
                      onClick={() => void handleProbeCalDav()}
                      className="min-h-[40px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-purple-100 disabled:opacity-40"
                    >
                      Citește calendare CalDAV
                    </button>
                  )}
                </div>
                <p className="text-[11px] font-mono text-purple-300/75">
                  Env server opțional: {(c.requiredEnv || []).join(", ")}
                </p>
              </div>
            ))}
          </div>

          {caldavInfo && (
            <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-100">
              CalDAV ({caldavInfo.host}): {caldavInfo.itemsDetected} colecții detectate —{" "}
              {(caldavInfo.previewTitles || []).join(", ") || "fără titluri"}.
            </div>
          )}

          {/* Offline 0-Key .ics & .vcf Generators */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* iCalendar .ics */}
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white">Generator &amp; Parser iCalendar (.ics RFC 5545 — 0 chei)</h4>
              <div className="grid grid-cols-1 gap-2">
                <label className="text-xs text-purple-200 flex flex-col gap-1">
                  <span>Titlu eveniment</span>
                  <input
                    type="text"
                    value={evSummary}
                    onChange={(e) => setEvSummary(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="text-xs text-purple-200 flex flex-col gap-1">
                    <span>Început</span>
                    <input
                      type="datetime-local"
                      value={evStart}
                      onChange={(e) => setEvStart(e.target.value)}
                      className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                    />
                  </label>
                  <label className="text-xs text-purple-200 flex flex-col gap-1">
                    <span>Sfârșit</span>
                    <input
                      type="datetime-local"
                      value={evEnd}
                      onChange={(e) => setEvEnd(e.target.value)}
                      className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                    />
                  </label>
                </div>
                <label className="text-xs text-purple-200 flex flex-col gap-1">
                  <span>Locație</span>
                  <input
                    type="text"
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                  />
                </label>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => void handleGenerateIcs()}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                >
                  Generează .ics
                </button>
                {generatedIcs && (
                  <button
                    type="button"
                    onClick={() => downloadTextFile("eveniment-aura.ics", generatedIcs, "text/calendar;charset=utf-8")}
                    className="min-h-[44px] px-4 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs font-semibold text-purple-100 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Descarcă .ics</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!rawIcsInput.trim()}
                  onClick={() => void handleParseIcs()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-purple-200 disabled:opacity-40"
                >
                  Verifică / Parsează .ics
                </button>
              </div>
              <label className="text-xs text-purple-200 flex flex-col gap-1">
                <span>Conținut .ics (pentru verificare sau import)</span>
                <textarea
                  rows={4}
                  value={rawIcsInput}
                  onChange={(e) => setRawIcsInput(e.target.value)}
                  placeholder="Lipește aici un fișier BEGIN:VCALENDAR..."
                  className="p-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-[11px] font-mono text-purple-100"
                />
              </label>
              {parsedEvents.length > 0 && (
                <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/50 text-xs text-purple-100 space-y-1">
                  <div className="font-semibold text-emerald-300">Evenimente extrase ({parsedEvents.length}):</div>
                  {parsedEvents.map((ev) => (
                    <div key={ev.uid}>
                      {ev.summary} · {ev.dtStart} {ev.location ? `(${ev.location})` : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* vCard .vcf */}
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
              <h4 className="text-sm font-bold text-white">Generator &amp; Export Contacte vCard (.vcf — 0 chei)</h4>
              <div className="grid grid-cols-1 gap-2">
                <label className="text-xs text-purple-200 flex flex-col gap-1">
                  <span>Nume complet</span>
                  <input
                    type="text"
                    value={vcfName}
                    onChange={(e) => setVcfName(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                  />
                </label>
                <label className="text-xs text-purple-200 flex flex-col gap-1">
                  <span>Organizație</span>
                  <input
                    type="text"
                    value={vcfOrg}
                    onChange={(e) => setVcfOrg(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="text-xs text-purple-200 flex flex-col gap-1">
                    <span>E-mail</span>
                    <input
                      type="email"
                      value={vcfEmail}
                      onChange={(e) => setVcfEmail(e.target.value)}
                      className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                    />
                  </label>
                  <label className="text-xs text-purple-200 flex flex-col gap-1">
                    <span>Telefon</span>
                    <input
                      type="tel"
                      value={vcfPhone}
                      onChange={(e) => setVcfPhone(e.target.value)}
                      className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                    />
                  </label>
                </div>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => void handleGenerateVcf()}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                >
                  Generează vCard (.vcf)
                </button>
                {generatedVcf && (
                  <button
                    type="button"
                    onClick={() => downloadTextFile("contact-aura.vcf", generatedVcf, "text/vcard;charset=utf-8")}
                    className="min-h-[44px] px-4 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs font-semibold text-purple-100 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Descarcă .vcf</span>
                  </button>
                )}
              </div>
              {parsedContacts.length > 0 && (
                <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/50 text-xs text-purple-100 space-y-1">
                  <div className="font-semibold text-emerald-300">vCard validat:</div>
                  {parsedContacts.map((c, idx) => (
                    <div key={idx}>
                      {c.fullName} · {c.organization} · {c.email} · {c.phone}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════ PILLAR 4: Independent & Local LLMs ═══════════════ */}
      {activeTab === "independent_llm" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {llmProviders.map((p) => (
              <article key={p.id} className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-sm font-bold text-white">{p.name}</h4>
                </div>
                <StateIndicator state={p.state} />
                <div className="text-[11px] text-purple-300/80">
                  Model implicit: <span className="font-mono text-purple-100">{p.defaultModel}</span>
                </div>
                <p className="text-[11px] text-purple-200/75">{p.statusMessage}</p>
                <div className="text-[10px] font-mono text-purple-300/70">Env: {p.requiredEnv.join(", ")}</div>
                <button
                  type="button"
                  disabled={!p.configured}
                  onClick={() => void handleTestConnector(p.id)}
                  className="mt-auto min-h-[40px] px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
                >
                  Testează conexiunea live
                </button>
              </article>
            ))}
          </div>

          {/* Routing Policy + Live Prompt Tester */}
          <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h4 className="text-sm font-bold text-white">Rutare &amp; Test Live LLM Independent (AP Cost Guard)</h4>
              {llmPrefs && (
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <label htmlFor="llm-pref-select" className="text-purple-200">
                    Politică implicită:
                  </label>
                  <select
                    id="llm-pref-select"
                    value={llmPrefs.preferredProvider}
                    onChange={(e) => void handleSaveLlmPrefs({ preferredProvider: e.target.value as any })}
                    className="min-h-[40px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
                  >
                    <option value="auto_local_first">Auto (Local 0 € prioritar)</option>
                    <option value="ollama">Ollama (Local)</option>
                    <option value="lmstudio">LM Studio (Local)</option>
                    <option value="mistral">Mistral AI (UE)</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="deepseek">DeepSeek</option>
                    <option value="kimi">Kimi</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex gap-2 flex-wrap">
              <label htmlFor="llm-run-provider" className="sr-only">
                Furnizor LLM pentru test
              </label>
              <select
                id="llm-run-provider"
                value={llmChatProvider}
                onChange={(e) => setLlmChatProvider(e.target.value as any)}
                className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
              >
                <option value="auto_local_first">Auto (primul configurat)</option>
                <option value="ollama">Ollama</option>
                <option value="lmstudio">LM Studio</option>
                <option value="mistral">Mistral AI</option>
                <option value="openrouter">OpenRouter</option>
                <option value="deepseek">DeepSeek</option>
                <option value="kimi">Kimi (mai scump)</option>
              </select>
              <label htmlFor="llm-prompt-input" className="sr-only">
                Prompt de test LLM independent
              </label>
              <input
                id="llm-prompt-input"
                type="text"
                value={llmPrompt}
                onChange={(e) => setLlmPrompt(e.target.value)}
                className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
              />
              <button
                type="button"
                disabled={llmBusy}
                onClick={() => void handleRunLlmChat()}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {llmBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Trimite test</span>
              </button>
            </div>

            {llmReply && (
              <div className="p-3.5 rounded-xl bg-[#120f24] border border-emerald-500/30 text-xs text-purple-100 space-y-1.5">
                <div className="text-emerald-300 font-semibold tabular-nums">
                  {llmReply.provider} · {llmReply.model} ({llmReply.latencyMs} ms)
                </div>
                <p className="whitespace-pre-wrap">{llmReply.reply}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════ PILLAR 5: Payments, CRM & DocuSeal ═══════════════ */}
      {activeTab === "business_crm_payments" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {bizProviders.map((p) => (
              <article key={p.id} className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2">
                <h4 className="text-sm font-bold text-white">{p.name}</h4>
                <StateIndicator state={p.state} />
                <p className="text-[11px] text-purple-200/80">{p.statusMessage}</p>
                <div className="text-[10px] font-mono text-purple-300/75">Env: {p.requiredEnv.join(", ")}</div>
                <div className="flex gap-2 mt-auto pt-1 flex-wrap">
                  <button
                    type="button"
                    disabled={!p.configured}
                    onClick={() => void handleTestConnector(p.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-purple-100 disabled:opacity-40"
                  >
                    Testează live
                  </button>
                  <button
                    type="button"
                    disabled={!p.configured || bizBusy === p.id}
                    onClick={() => void handleQueryBusiness(p.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    {bizBusy === p.id ? "Se încarcă..." : "Încarcă date live"}
                  </button>
                </div>
              </article>
            ))}
          </div>

          {bizOutput && (
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50">
              <h5 className="text-xs font-bold text-white mb-2">Răspuns live ({bizOutput.provider})</h5>
              <pre className="text-[11px] font-mono text-purple-100 overflow-x-auto bg-[#120f24] p-3 rounded-lg">
                {JSON.stringify(bizOutput, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════ PILLAR 6: Smarthome & Local IoT ═══════════════ */}
      {activeTab === "smarthome_iot" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[shStatus?.homeAssistant, shStatus?.mqttWebhook].filter(Boolean).map((c: any) => (
              <div key={c.id} className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-white">{c.name}</h4>
                  <StateIndicator state={c.state} />
                </div>
                <p className="text-xs text-purple-200/80">{c.statusMessage}</p>
                <div className="text-[10px] font-mono text-purple-300/75">Env: {(c.requiredEnv || []).join(", ")}</div>
                <div className="flex gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    disabled={!c.configured}
                    onClick={() => void handleTestConnector(c.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Testează live
                  </button>
                  {c.id === "home_assistant" && (
                    <button
                      type="button"
                      disabled={!c.configured || shBusy === "entities"}
                      onClick={() => void handleLoadHaEntities()}
                      className="min-h-[40px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-purple-100 disabled:opacity-40"
                    >
                      Citește entități
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {haEntities.length > 0 && (
            <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-2">
              <h5 className="text-xs font-bold text-white">Entități Home Assistant ({haEntities.length})</h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {haEntities.slice(0, 12).map((e) => (
                  <div key={e.entityId} className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/50 text-xs flex justify-between gap-2">
                    <span className="text-purple-100 truncate">{e.name}</span>
                    <span className="font-mono text-emerald-300 shrink-0">
                      {e.state} {e.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Voice Scenes Manager */}
          <div className="p-4 rounded-xl bg-[#16122d] border border-purple-900/50 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white">Scene Vocale &amp; Automatizări IoT Locale</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {scenes.map((sc) => (
                <div key={sc.id} className="p-3.5 rounded-xl bg-[#120f24] border border-purple-900/50 flex flex-col gap-2">
                  <div className="text-xs font-bold text-white">{sc.name}</div>
                  <div className="text-[11px] text-purple-300/90">„{sc.voicePhrase}”</div>
                  <div className="text-[10px] font-mono text-purple-300/70">
                    {sc.target === "home_assistant" ? `HA: ${sc.entityId || `${sc.domain}.${sc.service}`}` : "MQTT Webhook"}
                  </div>
                  <div className="flex items-center gap-2 mt-auto pt-1">
                    <button
                      type="button"
                      disabled={shBusy === `run:${sc.id}`}
                      onClick={() => void handleRunScene(sc.id)}
                      className="min-h-[38px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Rulează</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Șterge scena ${sc.name}`}
                      onClick={() => void handleDeleteScene(sc.id)}
                      className="min-h-[38px] px-2.5 rounded-lg border border-purple-800/60 text-purple-300 hover:text-rose-300 ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={(e) => void handleCreateScene(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-purple-900/40">
              <input
                type="text"
                required
                value={newSceneName}
                onChange={(e) => setNewSceneName(e.target.value)}
                placeholder="Nume scenă (ex: Mod Seară)"
                aria-label="Nume scenă smarthome"
                className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
              />
              <input
                type="text"
                required
                value={newScenePhrase}
                onChange={(e) => setNewScenePhrase(e.target.value)}
                placeholder="Comandă vocală (ex: Aura, mod seară)"
                aria-label="Comandă vocală scenă"
                className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
              />
              <select
                value={newSceneTarget}
                onChange={(e) => setNewSceneTarget(e.target.value as any)}
                aria-label="Țintă scenă"
                className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
              >
                <option value="home_assistant">Home Assistant</option>
                <option value="mqtt_webhook">MQTT Webhook</option>
              </select>
              <input
                type="text"
                value={newSceneEntity}
                onChange={(e) => setNewSceneEntity(e.target.value)}
                placeholder="entity_id (ex: light.birou)"
                aria-label="Entity ID Home Assistant"
                className="min-h-[44px] px-3 rounded-xl bg-[#120f24] border border-purple-800/60 text-xs text-white"
              />
              <button
                type="submit"
                disabled={shBusy === "create"}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Adaugă scenă</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
