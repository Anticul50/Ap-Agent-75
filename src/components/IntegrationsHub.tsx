import React, { useState } from "react";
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
  Smartphone,
  Sparkles,
} from "lucide-react";
import { GoogleWorkspaceSuitePanel } from "./GoogleWorkspaceSuitePanel";
import { Google40TechHub } from "./Google40TechHub";
import { ExternalEcosystemHub } from "./ExternalEcosystemHub";
import { APConnectionManager } from "./APConnectionManager";
import { APNangoAdapterPanel } from "../modules/ap-nango-adapter/APNangoAdapterPanel";
import { APKnowledgeWorkspace } from "../modules/ap-knowledge-workspace/APKnowledgeWorkspace";
import { APAutomationFlowsPanel } from "../modules/ap-automation-flows/APAutomationFlowsPanel";
import { APEfacturaPanel } from "../modules/ap-efactura-intelligence/APEfacturaPanel";
import { APOpenEcosystemPanel } from "../modules/ap-open-ecosystem/APOpenEcosystemPanel";
import { APGoogleExpansionPanel } from "../modules/ap-google-expansion/APGoogleExpansionPanel";
import { APExecutiveCommandHub } from "../modules/ap-google-expansion/APExecutiveCommandHub";
import { APEncryptedBackupPanel } from "../modules/ap-google-expansion/APEncryptedBackupPanel";
import { InstantPublicApisHub } from "./InstantPublicApisHub";
import { LocalAiBridgePanel } from "./LocalAiBridgePanel";
import { PWAInstallButton } from "./PWAInstallControls";
import { WhatsappSettings } from "./WhatsappSettings";
import { ServerSettings } from "./ServerSettings";

interface IntegrationsHubProps {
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

type FilterKey = "all" | "command_hub" | "backup" | "google_expansion" | "open_ecosystem" | "efactura" | "automation_flows" | "knowledge_workspace" | "connectors" | "nango" | "public_instant" | "google" | "google40" | "external" | "ai";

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
}: IntegrationsHubProps) {
  const [filter, setFilter] = useState<FilterKey>("all");

  const showCommandHub = filter === "all" || filter === "command_hub";
  const showBackup = filter === "all" || filter === "command_hub" || filter === "backup";
  const showGoogleExpansion = filter === "all" || filter === "google_expansion" || filter === "google";
  const showOpenEcosystem = filter === "all" || filter === "open_ecosystem" || filter === "external";
  const showEfactura = filter === "all" || filter === "efactura";
  const showAutomationFlows = filter === "all" || filter === "automation_flows";
  const showKnowledgeWorkspace = filter === "all" || filter === "knowledge_workspace";
  const showConnectors = filter === "all" || filter === "connectors" || filter === "external";
  const showNango = filter === "all" || filter === "connectors" || filter === "nango";
  const showPublicInstant = filter === "all" || filter === "public_instant" || filter === "external";
  const showGoogle = filter === "all" || filter === "google";
  const showGoogle40 = filter === "all" || filter === "google" || filter === "google40";
  const showExternal = filter === "all" || filter === "external";
  const showAi = filter === "all" || filter === "ai";

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4 max-w-4xl mx-auto">
      <div className="flex items-start justify-between gap-4 border-b border-purple-900/30 pb-3">
        <div>
          <h2 className="text-xl font-bold text-white">Integrări</h2>
          <p className="text-xs text-purple-300/70">
            Google Workspace, primele 40 de tehnologii Google locale/Android, cloud sync, mesagerie, date publice și motoare AI.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateView("home")}
          className="min-h-[44px] px-3 text-xs text-purple-400 hover:text-white shrink-0"
        >
          Înapoi
        </button>
      </div>

      {/* Filtre rapide */}
      <div role="tablist" aria-label="Categorii integrări" className="flex gap-2 flex-wrap">
        {(
          [
            ["all", "Toate"],
            ["command_hub", "Centru Comandă"],
            ["backup", "Backup Criptat"],
            ["google_expansion", "Google Expansion (2–6)"],
            ["open_ecosystem", "Ecosistem Non-Google (6)"],
            ["efactura", "AP e-Factura & Contracte"],
            ["automation_flows", "AP Automation Flows"],
            ["knowledge_workspace", "Knowledge Workspace"],
            ["connectors", "Connection Manager"],
            ["nango", "AP Nango Adapter"],
            ["public_instant", "API-uri Publice Instant"],
            ["google40", "40 Tehnologii Google"],
            ["google", "Google Workspace"],
            ["external", "Business RO, Cloud & Extern"],
            ["ai", "AI Local, Bridge PC & PWA"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border transition-colors ${
              filter === id
                ? "bg-purple-600 border-purple-400 text-white"
                : "bg-[#120f24] border-purple-900/50 text-purple-200 hover:bg-purple-950/40"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Centru de Comandă Unificat — Comenzi Vocale/Text, Scurtături 1-Click, Rapoarte Accesibile & Arhivă Cloud */}
      {showCommandHub && <APExecutiveCommandHub onSelectSection={(sec) => setFilter(sec)} />}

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

      {/* Primele 40 de tehnologii Google (local + Android) */}
      {showGoogle40 && <Google40TechHub onNavigateView={onNavigateView} />}

      {/* Ecosistem Google Workspace unificat */}
      {showGoogle && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-semibold text-purple-300/90">
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Google Workspace — Suită Completă</span>
          </div>

          <GoogleWorkspaceSuitePanel />

          {/* Google Maps Platform status card (upgraded once Maps Platform is enabled) */}
          <section
            aria-label="Google Maps Platform"
            className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-purple-950/80 border border-purple-800/40 flex items-center justify-center text-purple-300 shrink-0">
                <MapPin className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Google Maps Platform</h3>
                <p className="text-xs text-purple-200/75 mt-1">
                  Google Maps nu a fost activat. Îl poți activa oricând ulterior dacă dorești hărți interactive,
                  căutare locații și rute.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border bg-purple-950/60 text-purple-300/80 border-purple-800/40 shrink-0">
              Neactivat
            </span>
          </section>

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
                        <p className="text-[11px] text-purple-300/70">
                          {ev.startIso || ev.start?.dateTime
                            ? new Date(ev.startIso || ev.start.dateTime).toLocaleString()
                            : "Toată ziua"}
                        </p>
                      </div>
                      <span className="text-[10px] bg-purple-950 text-purple-300 border border-purple-800/40 px-2 py-0.5 rounded-md">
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
                        <p className="text-[11px] text-purple-300/70">Thread: {msg.threadId}</p>
                      </div>
                      <span className="text-[10px] bg-blue-950 text-blue-300 border border-blue-800/40 px-2 py-0.5 rounded-md">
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Briefcase className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">SEAP / SICAP &amp; TED</h3>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
                  Integrat
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Monitorizare și filtrare licitații publice după cuvinte cheie.
              </p>
              <button
                type="button"
                onClick={() => onNavigateView("tenders")}
                className="min-h-[40px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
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
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
                  Integrat
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Căutare companii, CUI și generare dosare din surse publice.
              </p>
              <button
                type="button"
                onClick={() => onNavigateView("hunter")}
                className="min-h-[40px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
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
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30 flex items-center gap-1">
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
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-indigo-950/60 text-indigo-300 border-indigo-500/30">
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
                  <Smartphone className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">Google ADK (Android)</h3>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-purple-950/60 text-purple-300 border-purple-800/40">
                  Deferred
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Arhitectură Android ADK disponibilă în modul dedicat.
              </p>
              <button
                type="button"
                onClick={() => onNavigateView("adk")}
                className="min-h-[40px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
              >
                Deschide Google ADK
              </button>
            </div>

            <div className="p-5 bg-[#120f24] border border-purple-900/40 rounded-2xl flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-5 h-5 text-purple-400" aria-hidden="true" />
                  <h3 className="font-bold text-white text-sm">Cheie de acces &amp; Permisiuni</h3>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30">
                  Securizat
                </span>
              </div>
              <p className="text-xs text-purple-200/75">
                Gestionează cheia de acces a serverului și permisiunile acordate dispozitivului.
              </p>
              <button
                type="button"
                onClick={() => onOpenSettingsSection("privacy")}
                className="min-h-[40px] self-start px-3.5 rounded-xl border border-purple-700/60 text-xs text-purple-100 hover:bg-purple-950/60"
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
