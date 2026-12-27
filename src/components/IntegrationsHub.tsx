import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Calendar as CalendarIcon,
  CheckCircle2,
  Cpu,
  Globe,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
} from "lucide-react";
import { lazyView } from "../lib/lazy-view";

const GoogleWorkspaceSuitePanel = lazyView<typeof import("./GoogleWorkspaceSuitePanel").GoogleWorkspaceSuitePanel>(
  () => import("./GoogleWorkspaceSuitePanel"),
  "GoogleWorkspaceSuitePanel"
);
const GoogleMapsPlatformPanel = lazyView<typeof import("./GoogleMapsPlatformPanel").GoogleMapsPlatformPanel>(
  () => import("./GoogleMapsPlatformPanel"),
  "GoogleMapsPlatformPanel"
);
const NativeCapabilitiesPanel = lazyView<typeof import("./NativeCapabilitiesPanel").NativeCapabilitiesPanel>(
  () => import("./NativeCapabilitiesPanel"),
  "NativeCapabilitiesPanel"
);
const ProactiveIntelligencePanel = lazyView<typeof import("./ProactiveIntelligencePanel").ProactiveIntelligencePanel>(
  () => import("./ProactiveIntelligencePanel"),
  "ProactiveIntelligencePanel"
);
const Google40TechHub = lazyView<typeof import("./Google40TechHub").Google40TechHub>(
  () => import("./Google40TechHub"),
  "Google40TechHub"
);
const ExternalEcosystemHub = lazyView<typeof import("./ExternalEcosystemHub").ExternalEcosystemHub>(
  () => import("./ExternalEcosystemHub"),
  "ExternalEcosystemHub"
);
const APConnectionManager = lazyView<typeof import("./APConnectionManager").APConnectionManager>(
  () => import("./APConnectionManager"),
  "APConnectionManager"
);
const APNangoAdapterPanel = lazyView<typeof import("../modules/ap-nango-adapter/APNangoAdapterPanel").APNangoAdapterPanel>(
  () => import("../modules/ap-nango-adapter/APNangoAdapterPanel"),
  "APNangoAdapterPanel"
);
const APKnowledgeWorkspace = lazyView<typeof import("../modules/ap-knowledge-workspace/APKnowledgeWorkspace").APKnowledgeWorkspace>(
  () => import("../modules/ap-knowledge-workspace/APKnowledgeWorkspace"),
  "APKnowledgeWorkspace"
);
const APAutomationFlowsPanel = lazyView<typeof import("../modules/ap-automation-flows/APAutomationFlowsPanel").APAutomationFlowsPanel>(
  () => import("../modules/ap-automation-flows/APAutomationFlowsPanel"),
  "APAutomationFlowsPanel"
);
const APEfacturaPanel = lazyView<typeof import("../modules/ap-efactura-intelligence/APEfacturaPanel").APEfacturaPanel>(
  () => import("../modules/ap-efactura-intelligence/APEfacturaPanel"),
  "APEfacturaPanel"
);
const APOpenEcosystemPanel = lazyView<typeof import("../modules/ap-open-ecosystem/APOpenEcosystemPanel").APOpenEcosystemPanel>(
  () => import("../modules/ap-open-ecosystem/APOpenEcosystemPanel"),
  "APOpenEcosystemPanel"
);
const APGoogleExpansionPanel = lazyView<typeof import("../modules/ap-google-expansion/APGoogleExpansionPanel").APGoogleExpansionPanel>(
  () => import("../modules/ap-google-expansion/APGoogleExpansionPanel"),
  "APGoogleExpansionPanel"
);
const APExecutiveCommandHub = lazyView<typeof import("../modules/ap-google-expansion/APExecutiveCommandHub").APExecutiveCommandHub>(
  () => import("../modules/ap-google-expansion/APExecutiveCommandHub"),
  "APExecutiveCommandHub"
);
const APEncryptedBackupPanel = lazyView<typeof import("../modules/ap-google-expansion/APEncryptedBackupPanel").APEncryptedBackupPanel>(
  () => import("../modules/ap-google-expansion/APEncryptedBackupPanel"),
  "APEncryptedBackupPanel"
);
const InstantPublicApisHub = lazyView<typeof import("./InstantPublicApisHub").InstantPublicApisHub>(
  () => import("./InstantPublicApisHub"),
  "InstantPublicApisHub"
);
const LocalAiBridgePanel = lazyView<typeof import("./LocalAiBridgePanel").LocalAiBridgePanel>(
  () => import("./LocalAiBridgePanel"),
  "LocalAiBridgePanel"
);
const PWAInstallButton = lazyView<typeof import("./PWAInstallControls").PWAInstallButton>(
  () => import("./PWAInstallControls"),
  "PWAInstallButton"
);
const WhatsappSettings = lazyView<typeof import("./WhatsappSettings").WhatsappSettings>(
  () => import("./WhatsappSettings"),
  "WhatsappSettings"
);
const ServerSettings = lazyView<typeof import("./ServerSettings").ServerSettings>(
  () => import("./ServerSettings"),
  "ServerSettings"
);
const JulesEngineeringPanel = lazyView<typeof import("./JulesEngineeringPanel").JulesEngineeringPanel>(
  () => import("./JulesEngineeringPanel"),
  "JulesEngineeringPanel"
);
const BusinessDisabilityMarketingPanel = lazyView<typeof import("./BusinessDisabilityMarketingPanel").BusinessDisabilityMarketingPanel>(
  () => import("./BusinessDisabilityMarketingPanel"),
  "BusinessDisabilityMarketingPanel"
);
const AlphaSystemsPanel = lazyView<typeof import("./AlphaSystemsPanel").AlphaSystemsPanel>(
  () => import("./AlphaSystemsPanel"),
  "AlphaSystemsPanel"
);
const GoogleLookoutVisionPanel = lazyView<typeof import("./GoogleLookoutVisionPanel").GoogleLookoutVisionPanel>(
  () => import("./GoogleLookoutVisionPanel"),
  "GoogleLookoutVisionPanel"
);
const ExecutiveBriefingPanel = lazyView<typeof import("./ExecutiveBriefingPanel").ExecutiveBriefingPanel>(
  () => import("./ExecutiveBriefingPanel"),
  "ExecutiveBriefingPanel"
);
const VoiceAssistantPanel = lazyView<typeof import("./VoiceAssistantPanel").VoiceAssistantPanel>(
  () => import("./VoiceAssistantPanel"),
  "VoiceAssistantPanel"
);
const APExecutiveReportGenerator = lazyView<typeof import("./APExecutiveReportGenerator").APExecutiveReportGenerator>(
  () => import("./APExecutiveReportGenerator"),
  "APExecutiveReportGenerator"
);
const McpClientPanel = lazyView<typeof import("./McpClientPanel").McpClientPanel>(() => import("./McpClientPanel"), "McpClientPanel");
const TelegramSettings = lazyView<typeof import("./TelegramSettings").TelegramSettings>(() => import("./TelegramSettings"), "TelegramSettings");
const APOpenSourceMCPHub = lazyView<typeof import("./APOpenSourceMCPHub").APOpenSourceMCPHub>(
  () => import("./APOpenSourceMCPHub"),
  "APOpenSourceMCPHub"
);
const GoogleAiStackLabPanel = lazyView<typeof import("./GoogleAiStackLabPanel").GoogleAiStackLabPanel>(
  () => import("./GoogleAiStackLabPanel"),
  "GoogleAiStackLabPanel"
);
const ClaudeMcpConnectorPanel = lazyView<typeof import("./ClaudeMcpConnectorPanel").ClaudeMcpConnectorPanel>(
  () => import("./ClaudeMcpConnectorPanel"),
  "ClaudeMcpConnectorPanel"
);
const GeminiDecisionsPanel = lazyView<typeof import("./GeminiDecisionsPanel").GeminiDecisionsPanel>(
  () => import("./GeminiDecisionsPanel"),
  "GeminiDecisionsPanel"
);
const GamefaceCameraSwitchPanel = lazyView<typeof import("./GamefaceCameraSwitchPanel").GamefaceCameraSwitchPanel>(
  () => import("./GamefaceCameraSwitchPanel"),
  "GamefaceCameraSwitchPanel"
);

interface IntegrationsHubProps {
  /** Secțiunea cu care se deschide; gol = lista de categorii. */
  initialSection?: string;
  firebasePanel: React.ReactNode;
  googleToken: string;
  onGoogleTokenChange: (token: string) => void;
  onSyncWorkspace: (token: string) => void;
  onDisconnectManualGoogle: () => void;
  workspaceLoading: boolean;
  workspaceError: string;
  calendarEvents: any[];
  gmailMessages: any[];
  onNavigateView: (view: string) => void;
  onOpenSettingsSection: (section: string) => void;
}

/** O categorie pe rând: toate deodată însemnau 37 de ecrane de derulat pe telefon. */
const SECTIONS = [
  ["briefing", "Briefing Matinal", "Sinteza operațională zilnică, scoruri și narare audio"],
  ["voice", "Control Vocal & Asistent", "Comenzi vocale hands-free și interacțiune în limba română"],
  ["report", "Rapoarte Executive & PDF", "Generare de rapoarte automate pentru management și export"],
  ["mcp_hub", "Open-Source MCP & Multi-Agent", "Model Context Protocol, audit AST, WCAG și reconciliere"],
  ["claude_mcp", "Claude MCP (Abonament)", "Conectează Claude Desktop / claude.ai la uneltele AP Agent"],
  ["ai_lab", "Google AI Stack & Creative Lab", "ScaNN Vector Search, JAX, Keras, Magenta & Model Explorer"],
  ["command_hub", "Centru de comandă", "Comenzi, scurtături și rapoarte"],
  ["jules", "Jules Coding Agent", "Inginer software autonom: integrare GitHub & motor intern"],
  ["marketing", "Business Disability Marketing", "Promovare evenimente, campanii comerciale & PR automatizat"],
  ["alpha", "DeepMind Alpha Systems", "AlphaFold, AlphaGo, AlphaZero și AlphaCode"],
  ["decisions", "Gemini Decisions", "Evaluare calibrată Da/Nu, alegere și scor (gemini-decision-2)"],
  ["gameface", "Gameface (Control cu capul)", "Cursor din mișcarea capului și clic prin gest, 100% local"],
  ["lookout", "Google Lookout", "Descrierea mediului înconjurător, obiecte și accesibilitate vizuală"],
  ["google", "Google Workspace & Foto", "Gmail, Calendar, Drive, Google Foto și hărți"],
  ["google_expansion", "Cercetare și YouTube", "Căutare pe internet, videoclipuri, audit de site"],
  ["google40", "16 tehnologii Google", "Instrumente oficiale, pe dispozitiv și pe server"],
  ["efactura", "e-Factura și contracte", "Citește facturi XML, ZIP și PDF"],
  ["automation_flows", "Automatizări", "Fluxuri care leagă instrumentele între ele"],
  ["knowledge_workspace", "Notițe și sarcini", "Knowledge Workspace: documente, proiecte, hartă"],
  ["public_instant", "Date publice, fără cheie", "Instanțe, TVA european, vreme, rute, știri"],
  ["open_ecosystem", "Legi, licitații, calendar deschis", "EUR-Lex, TED, data.gov.ro, WCAG, plăți, casă"],
  ["external", "Firme, cloud și mesagerie", "ANAF, BNR, facturare, Slack, Telegram și altele"],
  ["connectors", "Toate conexiunile", "Ce e conectat și ce cere o cheie"],
  ["nango", "Conectări OAuth (Nango)", "Pentru servicii care cer autorizare"],
  ["ai", "AI pe dispozitiv și instalare", "Model local, legătura cu PC-ul, aplicația instalată"],
  ["backup", "Backup criptat", "Export și restaurare"],
] as const;
type FilterKey = "" | (typeof SECTIONS)[number][0];

export function IntegrationsHub({
  firebasePanel,
  googleToken,
  onGoogleTokenChange,
  onSyncWorkspace,
  onDisconnectManualGoogle,
  workspaceLoading,
  workspaceError,
  calendarEvents,
  gmailMessages,
  onNavigateView,
  onOpenSettingsSection,
  initialSection = "",
}: IntegrationsHubProps) {
  const [filter, setFilter] = useState<FilterKey>(initialSection as FilterKey);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  // După schimbarea secțiunii, pagina și cititorul de ecran pornesc de la titlul ei.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [filter]);
  const current = SECTIONS.find(([id]) => id === filter);

  const showBriefing = filter === "briefing";
  const showVoice = filter === "voice";
  const showReport = filter === "report";
  const showMcp = filter === "mcp_hub";
  const showClaudeMcp = filter === "claude_mcp";
  const showAiLab = filter === "ai_lab";
  const showCommandHub = filter === "command_hub";
  const showBackup = filter === "backup";
  const showGoogleExpansion = filter === "google_expansion";
  const showOpenEcosystem = filter === "open_ecosystem";
  const showEfactura = filter === "efactura";
  const showAutomationFlows = filter === "automation_flows";
  const showKnowledgeWorkspace = filter === "knowledge_workspace";
  const showConnectors = filter === "connectors";
  const showNango = filter === "nango";
  const showPublicInstant = filter === "public_instant";
  const showGoogle = filter === "google";
  const showGoogle40 = filter === "google40";
  const showExternal = filter === "external";
  const showAi = filter === "ai";
  const showJules = filter === "jules";
  const showMarketing = filter === "marketing";
  const showAlpha = filter === "alpha";
  const showDecisions = filter === "decisions";
  const showGameface = filter === "gameface";
  const showLookout = filter === "lookout";

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4">
      <div className="flex items-start justify-between gap-4 border-b border-purple-900/30 pb-3">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-white focus:outline-none">
            {current ? current[1] : "Integrări"}
          </h2>
          <p className="text-xs text-purple-300/85">{current ? current[2] : "Alege o categorie"}</p>
        </div>
        <button
          type="button"
          onClick={() => (current ? setFilter("") : onNavigateView("home"))}
          className="min-h-[44px] px-3 text-sm text-purple-300 hover:text-white shrink-0"
        >
          {current ? "Toate categoriile" : "Înapoi"}
        </button>
      </div>

      {!current && (
        <ul className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5">
          {SECTIONS.map(([id, label, about]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => setFilter(id)}
                className="w-full h-full min-h-[58px] p-2.5 sm:px-4 sm:py-3 rounded-2xl text-left border border-purple-900/50 bg-[#120f24] hover:bg-purple-950/40 flex flex-col justify-between"
              >
                <span className="block text-xs sm:text-sm font-semibold text-white leading-tight">{label}</span>
                <span className="block text-xs text-purple-200/85 mt-1 line-clamp-2">{about}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Briefing Matinal & Audio Narration */}
      {showBriefing && <ExecutiveBriefingPanel onSelectSection={(sec) => setFilter(sec as FilterKey)} />}

      {/* Control Vocal & Hands-Free Assistant */}
      {showVoice && <VoiceAssistantPanel />}

      {/* Rapoarte Executive & PDF */}
      {showReport && <APExecutiveReportGenerator />}

      {/* Open-Source MCP & Multi-Agent Hub */}
      {showMcp && <McpClientPanel />}
      {showMcp && <APOpenSourceMCPHub />}

      {/* Server MCP unificat pentru Claude Desktop / claude.ai */}
      {showClaudeMcp && <ClaudeMcpConnectorPanel />}

      {/* Google AI Stack & Creative Lab */}
      {showAiLab && <GoogleAiStackLabPanel />}

      {/* Centru de Comandă Unificat — Comenzi Vocale/Text, Scurtături 1-Click, Rapoarte Accesibile & Arhivă Cloud */}
      {showCommandHub && <APExecutiveCommandHub onSelectSection={(sec) => setFilter(sec)} />}

      {/* Google Jules & Autonomous Engineering Engine (Integrare GitHub & Motor Reconstituit) */}
      {showJules && <JulesEngineeringPanel />}

      {/* Business Disability Magazine & Marketing Automation Panel */}
      {showMarketing && <BusinessDisabilityMarketingPanel />}

      {/* DeepMind Alpha Systems Panel */}
      {showAlpha && <AlphaSystemsPanel />}

      {/* Gemini Decisions Panel */}
      {showDecisions && <GeminiDecisionsPanel />}

      {/* Gameface Camera Switch Panel */}
      {showGameface && <GamefaceCameraSwitchPanel />}

      {/* Google Lookout Vision Panel */}
      {showLookout && <GoogleLookoutVisionPanel />}

      {/* Backup Complet Criptat (AES-256-GCM + verificare integritate) */}
      {showBackup && <APEncryptedBackupPanel />}

      {/* AP Google Expansion — Integrările Google #2–#6 (0 EUR Free-Tier: Cercetare, YouTube, Studio Accesibil, Core Web Vitals, Arhivă Cloud) */}
      {showGoogleExpansion && <APGoogleExpansionPanel />}

      {/* AP Open Ecosystem — 6 Integrări Non-Google (EUR-Lex/TED/data.gov.ro, WCAG 2.2, .ics/CalDAV, LLM Independent, Plăți/CRM/DocuSeal, Smarthome) */}
      {showOpenEcosystem && <APOpenEcosystemPanel />}

      {/* AP e-Factura & Document Intelligence — XML RO_CIUS UBL 2.1, SPV ZIP, PDF/Contracte RO, VIES & BNR */}
      {showEfactura && <APEfacturaPanel />}

      {/* AP Automation Flows — Orchestrator DAG local-first care unește toate modulele AURA */}
      {showAutomationFlows && <APAutomationFlowsPanel />}

      {/* AP Personal Knowledge Workspace — Local-First Yjs CRDT, Hartă Conceptuală, Căutare Semantică & Voce */}
      {showKnowledgeWorkspace && <APKnowledgeWorkspace />}

      {/* AP Connector Universal — Connection Manager (100% opțional, configurare progresivă) */}
      {showConnectors && <APConnectionManager />}

      {/* AP Nango Adapter — Modul extractibil OAuth 2.0, Sync, Webhooks HMAC & MCP */}
      {showNango && <APNangoAdapterPanel />}

      {/* API-uri Publice Instant (0 chei, funcționează live imediat) */}
      {showPublicInstant && <InstantPublicApisHub />}

      {/* Cele 16 tehnologii Google integrate real (browser + server) */}
      {showGoogle40 && <Google40TechHub onNavigateView={onNavigateView} />}

      {/* Ecosistem Google Workspace unificat */}
      {showGoogle && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-semibold text-purple-300/90">
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Google Workspace — Suită Completă</span>
          </div>

          <GoogleWorkspaceSuitePanel />

          {/* Google Maps Platform — hartă interactivă, Places (New), Routes, Weather, Air Quality, Pollen */}
          <GoogleMapsPlatformPanel />

          {/* Capabilități Native & Browser (0 API Keys, 0 Costuri) */}
          <NativeCapabilitiesPanel />

          {/* Inteligență Proactivă & Rutine */}
          <ProactiveIntelligencePanel />

          {/* Conectare manuală cu token (opțională, pentru compatibilitate) */}
          <details className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5">
            <summary className="cursor-pointer min-h-[44px] flex items-center justify-between text-sm font-semibold text-white">
              <span className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-purple-400" aria-hidden="true" />
                Sincronizare manuală avansată (Calendar &amp; Gmail)
              </span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full border ${
                  googleToken
                    ? "bg-emerald-950/60 text-emerald-400 border-emerald-500/30"
                    : "bg-purple-950/60 text-purple-300 border-purple-800/30"
                }`}
              >
                {googleToken ? "Conectat" : "Opțional"}
              </span>
            </summary>

            <div className="flex flex-col gap-4 mt-4">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-purple-200">
                  Access Token manual (opțional)
                </label>
                <input
                  type="password"
                  value={googleToken}
                  onChange={(e) => onGoogleTokenChange(e.target.value)}
                  placeholder="Introduceți tokenul..."
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSyncWorkspace(googleToken)}
                  disabled={workspaceLoading}
                  className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold rounded-xl text-sm shadow-lg flex items-center gap-2 disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${workspaceLoading ? "animate-spin" : ""}`} />
                  <span>Sincronizează Workspace</span>
                </button>
                {googleToken && (
                  <button
                    type="button"
                    onClick={onDisconnectManualGoogle}
                    className="min-h-[44px] px-3 text-xs text-rose-400 hover:underline"
                  >
                    Deconectare
                  </button>
                )}
              </div>

              {workspaceError && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{workspaceError}</span>
                </div>
              )}

              {calendarEvents.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h4 className="font-bold text-white text-xs flex items-center gap-2">
                    <CalendarIcon className="w-3.5 h-3.5 text-purple-400" />
                    <span>Google Calendar — Evenimente ({calendarEvents.length})</span>
                  </h4>
                  {calendarEvents.slice(0, 5).map((ev: any, idx: number) => (
                    <div
                      key={ev.id || idx}
                      className="p-3 bg-[#16122d] border border-purple-900/40 rounded-xl flex items-center justify-between"
                    >
                      <div>
                        <p className="font-semibold text-white text-xs">{ev.title || ev.summary || "Fără titlu"}</p>
                        <p className="text-xs text-purple-300/70">
                          {ev.startIso || ev.start?.dateTime
                            ? new Date(ev.startIso || ev.start.dateTime).toLocaleString()
                            : "Toată ziua"}
                        </p>
                      </div>
                      <span className="text-xs bg-purple-950 text-purple-300 border border-purple-800/40 px-2 py-0.5 rounded-md">
                        Calendar
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {gmailMessages.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h4 className="font-bold text-white text-xs flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-purple-400" />
                    <span>Gmail — Mesaje recente ({gmailMessages.length})</span>
                  </h4>
                  {gmailMessages.slice(0, 5).map((msg: any, idx: number) => (
                    <div
                      key={msg.id || idx}
                      className="p-3 bg-[#16122d] border border-purple-900/40 rounded-xl flex items-center justify-between"
                    >
                      <div>
                        <p className="font-semibold text-white text-xs">ID Mesaj: {msg.id}</p>
                        <p className="text-xs text-purple-300/70">Thread: {msg.threadId}</p>
                      </div>
                      <span className="text-xs bg-blue-950 text-blue-300 border border-blue-800/40 px-2 py-0.5 rounded-md">
                        Gmail
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>
        </div>
      )}

      {/* Business RO, Cloud Sync, Mesagerie & Ecosistem Extern */}
      {showExternal && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-semibold text-purple-300/90">
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Business România, Ecosistem Extern &amp; Cloud</span>
          </div>

          <ExternalEcosystemHub />

          {firebasePanel}

          <WhatsappSettings />
          <TelegramSettings />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Briefcase className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">SEAP / SICAP &amp; TED</h3>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
                  Integrat
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Monitorizare și filtrare licitații publice după cuvinte cheie.
              </p>
              <button
                type="button"
                onClick={() => onNavigateView("tenders")}
                className="min-h-[44px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                Deschide Licitații
              </button>
            </div>

            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Search className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">Hunter (Căutare firme)</h3>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
                  Integrat
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Căutare companii, CUI și generare dosare din surse publice.
              </p>
              <button
                type="button"
                onClick={() => onNavigateView("hunter")}
                className="min-h-[44px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                Deschide Hunter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Motoare AI, Local Bridge & PWA */}
      {showAi && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-semibold text-purple-300/90">
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            <span>AI Local (WebGPU / PC Bridge), PWA &amp; Dispozitiv</span>
          </div>

          <LocalAiBridgePanel />

          <section
            aria-label="Instalare aplicație PWA"
            className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex items-center justify-between gap-4 flex-wrap"
          >
            <div>
              <h3 className="text-sm font-bold text-white">Aplicație instalabilă (PWA + Offline + Share Target)</h3>
              <p className="text-xs text-purple-200/75 mt-0.5">
                Instalează AURA pe telefon sau desktop ca aplicație independentă, cu indicator offline și primire directă
                de linkuri/text prin Share Target.
              </p>
            </div>
            <PWAInstallButton />
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">Gemini Live &amp; Gemini API</h3>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  P0 Activ
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Rulat exclusiv pe server (cheie securizată în variabilele de mediu, buget implicit 0 € prin AP Cost Guard).
              </p>
            </div>

            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Cpu className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">Groq Whisper &amp; Fallback</h3>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-indigo-950/60 text-indigo-300 border-indigo-500/30">
                  Server opțional
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Activ automat dacă variabila server-side <code className="text-purple-200">GROQ_API_KEY</code> este configurată.
              </p>
            </div>

            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">Cheie de acces &amp; Permisiuni</h3>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
                  Securizat
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Gestionează cheia de acces a serverului și permisiunile acordate dispozitivului.
              </p>
              <button
                type="button"
                onClick={() => onOpenSettingsSection("privacy")}
                className="min-h-[44px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                Deschide Confidențialitate
              </button>
            </div>
          </div>

          <ServerSettings />
        </div>
      )}
    </div>
  );
}
