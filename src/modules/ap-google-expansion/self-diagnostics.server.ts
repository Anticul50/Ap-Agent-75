/**
 * AP AGENT WHOLE-APP LIVE AWARENESS & SELF-DIAGNOSTICS (Read-Only, Zero Secrets)
 *
 * Gives AP Agent a unified, real-time view of the ENTIRE application across:
 * - Main written Chat (/api/chat — both Gemini direct and Hybrid Router/Groq)
 * - Gemini Live Voice (/ws/live)
 * - Unified Command Hub, Ctrl+K Global Search, and MCP
 *
 * Reports real live data:
 * - Active AI models for voice, written chat (+ fallback), and extensions
 * - Complete catalog of every integrated module and capability
 * - Live runtime counters (Knowledge Workspace docs/tasks, e-Factura count,
 *   Automation Flows, tracked tenders, storage mode, Cost Guard spend)
 *
 * STRICT SECURITY BOUNDARY:
 * - Never exposes API keys, tokens, credentials, env var values, or internal file paths.
 * - Controlled by an explicit persisted authorization flag (`ap-agent-self-auth.json`)
 *   that the user can grant or revoke anytime from the Executive Command Hub.
 */

import fs from "node:fs";
import * as Y from "yjs";
import { durableFile, durableStatus } from "../../lib/durable-data.server";
import { defaultBudgetGuard } from "../../sdk/security-cost-guard";
import { apAutomationFlowsEngine } from "../ap-automation-flows/ap-automation-engine.server";
import { apEfacturaVault } from "../ap-efactura-intelligence/efactura-vault.server";
import { pkwFile } from "../ap-knowledge-workspace/pkw-file.server";
import { tendersStatus } from "../../lib/tenders.server";
import { EXPANSION_MODELS, isGeminiConfigured } from "./gemini-clients.server";

export interface SelfAuthState {
  authorized: boolean;
  updatedAt: string;
}

export interface LiveProviderInfo {
  id: string;
  label: string;
  isLocal: boolean;
  configured: boolean;
  circuitState: string;
}

export interface SelfDiagnosticsSnapshot {
  authorized: boolean;
  checkedAt: string;
  voiceLive: { model: string; active: boolean; status: string };
  writtenChat: { primary: string; fallback: string; groqActive: boolean; geminiActive: boolean; status: string };
  /** Modelul pentru imagini și documente scanate. */
  documents: string;
  extensions: {
    youtubeModel: string;
    ttsModel: string;
    transcribeModel: string;
    active: boolean;
  };
  storage: { mode: string; label: string; fileCount: number };
  workspace: { docCount: number; taskCount: number };
  automation: { totalFlows: number; enabledFlows: number; recentRunsCount: number; flowNames: string[] };
  businessData: { efacturaCount: number; tendersFoundCount: number; tenderKeywordsCount: number; tenderKeywords: string[] };
  costGuard: { dailySpentEur: number; monthlySpentEur: number; monthlyLimitEur: number };
  appModules: string[];
}

const APP_MODULES_CATALOG: string[] = [
  "Centru Comandă Unificat (comenzi vocale/text naturale, scurtături 1-Click, rapoarte HTML/PDF)",
  "Căutare Globală Unificată (Ctrl+K în Workspace, e-Factura, Arhiva Cloud, Licitații, Fluxuri și comenzi)",
  "Backup Complet Criptat (export/verificare/restaurare non-distructivă AES-256-GCM în browser)",
  "Suita Google Expansion 2–6 (Cercetare Google + URL Context, YouTube Intelligence, Studio Multimodal Accesibil TTS/Transcriere/Alt-Text/SVG, Core Web Vitals & SEO, Arhivă Business Cloud în Firestore)",
  "Ecosistem Non-Google 6 Piloni (EUR-Lex/TED/data.gov.ro, Auditor WCAG 2.2 Live + EN 301 549, Calendar .ics/.vcf/CalDAV, LLM Independent, Plăți/CRM/DocuSeal, Smarthome & IoT)",
  "AP e-Factura & Contracte (XML RO_CIUS UBL 2.1, SPV ZIP, PDF, VIES, curs BNR)",
  "AP Automation Flows (orchestrator fluxuri automate cu rețete 1-Click și jurnal execuții)",
  "AP Personal Knowledge Workspace (note, sarcini și hartă conceptuală local-first Yjs CRDT)",
  "Connection Manager & AP Nango Adapter (OAuth, sincronizare, webhooks și MCP)",
  "API-uri Publice Instant (BNR, meteo, știri live, 0 chei)",
  "40 Tehnologii Google (local + Android), Google Workspace (Calendar/Gmail/Drive), WhatsApp Business, SEAP/SICAP & TED, Hunter (căutare firme)",
  "AI Local (WebGPU / PC Bridge) & PWA instalabilă (mod offline + Share Target cu coadă offline)",
];

const DEFAULT_AUTH: SelfAuthState = {
  authorized: true,
  updatedAt: new Date().toISOString(),
};

let authState: SelfAuthState = { ...DEFAULT_AUTH };
let lastKnownProviders: LiveProviderInfo[] = [];

const selfAuthFile = durableFile("ap-agent-self-auth.json", {
  reload: loadAuthState,
});

function loadAuthState(): void {
  try {
    if (!fs.existsSync(selfAuthFile.path)) {
      authState = { ...DEFAULT_AUTH };
      return;
    }
    const raw = JSON.parse(fs.readFileSync(selfAuthFile.path, "utf8"));
    authState = {
      authorized: typeof raw?.authorized === "boolean" ? raw.authorized : true,
      updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
    };
  } catch {
    authState = { ...DEFAULT_AUTH };
  }
}

loadAuthState();

function readWorkspaceCounts(): { docCount: number; taskCount: number } {
  try {
    if (!fs.existsSync(pkwFile.path)) return { docCount: 0, taskCount: 0 };
    const raw = JSON.parse(fs.readFileSync(pkwFile.path, "utf8"));
    if (typeof raw?.stateBase64 !== "string" || !raw.stateBase64) return { docCount: 0, taskCount: 0 };
    const ydoc = new Y.Doc();
    try {
      Y.applyUpdate(ydoc, new Uint8Array(Buffer.from(raw.stateBase64, "base64")));
      return {
        docCount: ydoc.getMap<string>("pkw_documents").size,
        taskCount: ydoc.getMap<string>("pkw_tasks").size,
      };
    } finally {
      ydoc.destroy();
    }
  } catch {
    return { docCount: 0, taskCount: 0 };
  }
}

export function getSelfDiagnosticsAuth(): SelfAuthState {
  return { ...authState };
}

export function setSelfDiagnosticsAuthorized(authorized: boolean): SelfAuthState {
  authState = {
    authorized: Boolean(authorized),
    updatedAt: new Date().toISOString(),
  };
  try {
    selfAuthFile.write(JSON.stringify(authState, null, 2));
  } catch {}
  return { ...authState };
}

export function cacheLiveProviders(providers: LiveProviderInfo[]): void {
  if (Array.isArray(providers) && providers.length > 0) {
    lastKnownProviders = providers.map((p) => ({ ...p }));
  }
}

export function isSelfStatusQuestion(text: string): boolean {
  const norm = String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (!norm || norm.length > 600) return false;

  const modelQ = /(ce|care|which)\s+(model|modele|motor|motoare|ai)\b/.test(norm);
  const aboutConv = /(conversat|chat|vocal|voce|live|extens|modul|folosest|functioneaz|activ|ruleaz|raspund|configurat)/.test(norm);
  const aboutStorage =
    /(unde|cum)\s+(salvez|stochez|pastrez).*(date|fisier|istoric|arhiv)/.test(norm) ||
    /(mod\s+stocare|stare\s+server|baza\s+de\s+date)/.test(norm);
  const aboutBudget = /(cat|care).*(consumat|cheltuit|buget|cost|plafon|limita)/.test(norm);
  const aboutFlows = /(ce|cate)\s+(fluxuri|automatizari)\s+(ai|sunt|active|exista)/.test(norm);
  const aboutSelf =
    /(starea\s+ta|auto-?diagnostic|autorizati.*diagnostic|cum\s+esti\s+configurat|ce\s+stii\s+sa\s+faci|ce\s+poate\s+face\s+aplicatia|toata\s+aplicatia|ce\s+module\s+(ai|avem|exista|sunt)|ce\s+integrari\s+(ai|avem|exista|sunt))/.test(
      norm
    );
  const directShort = /\b(modelul|modelele)\s+(pentru|pt)\s+(conversat|chat|voce|vocal)/.test(norm);

  return (modelQ && aboutConv) || directShort || aboutStorage || aboutBudget || aboutFlows || aboutSelf;
}

export function buildSelfDiagnosticsSnapshot(liveProviders?: LiveProviderInfo[]): SelfDiagnosticsSnapshot {
  const providers = liveProviders && liveProviders.length > 0 ? liveProviders : lastKnownProviders;
  if (liveProviders && liveProviders.length > 0) cacheLiveProviders(liveProviders);

  const geminiEnvActive = isGeminiConfigured();
  const groqProvider = providers.find((p) => p.id === "groq");
  const geminiProvider = providers.find((p) => p.id === "gemini");
  const has = (id: string) => Boolean(providers.find((p) => p.id === id)?.configured);
  const lunaActive = has("openai");
  const qwenActive = has("qwen");

  const groqActive = Boolean(groqProvider?.configured);
  const geminiActive = Boolean(geminiProvider?.configured ?? geminiEnvActive);

  // Ordinea reală din router: Groq, GPT-6 Luna, Qwen, DeepSeek, Gemini Flash-Lite, apoi modul fără AI.
  const FLASH = "Gemini Flash-Lite (gemini-3.5-flash-lite)";
  const chain = [
    groqActive && (groqProvider?.label || "Groq"),
    lunaActive && "GPT-6 Luna (OpenAI)",
    qwenActive && "Qwen 3.8 (prin Groq)",
    has("deepseek") && "DeepSeek V4.1 Flash (gazdă din SUA)",
    geminiActive && FLASH,
    "Mod local degradat (fără model AI)",
  ].filter((x): x is string => Boolean(x));

  const dStatus = durableStatus();
  const storageLabel =
    dStatus.mode === "firebase"
      ? "Firebase Firestore (sincronizat în cloud)"
      : dStatus.mode === "error"
        ? "Discul local al serverului (sincronizarea cloud reîncearcă)"
        : "Discul local al serverului (pentru persistență cloud folosește Arhiva Cloud și Backup Complet Criptat)";

  const workspace = readWorkspaceCounts();
  const flows = apAutomationFlowsEngine.listFlows();
  const enabledFlows = flows.filter((f) => f.enabled);
  const runs = apAutomationFlowsEngine.listRuns(10);

  const efacturaCount = apEfacturaVault.listRecords().length;
  const tenderState = tendersStatus() as any;
  const tenderItems = Array.isArray(tenderState?.items) ? tenderState.items : [];
  const tenderKeywords: string[] = Array.isArray(tenderState?.keywords)
    ? tenderState.keywords.filter((k: any) => typeof k === "string").slice(0, 20)
    : [];

  const budgetSnap = defaultBudgetGuard.getSnapshot();

  return {
    authorized: authState.authorized,
    checkedAt: new Date().toISOString(),
    voiceLive: {
      model: "Gemini Live (gemini-4-live)",
      active: geminiEnvActive,
      status: geminiEnvActive ? "Activ pe server" : "Inactiv (lipsește cheia serverului)",
    },
    writtenChat: {
      primary: chain[0]!,
      fallback: chain.slice(1).join(", apoi ") || "niciuna",
      groqActive,
      geminiActive,
      status: chain.length > 1 ? `Activ pe ${chain[0]}` : "Niciun model online activ",
    },
    documents: lunaActive ? "GPT-6 Luna" : qwenActive ? "Qwen 3.8 (prin Groq)" : geminiActive ? FLASH : "indisponibil (nicio cheie pe server)",
    extensions: {
      youtubeModel: EXPANSION_MODELS.YOUTUBE,
      ttsModel: EXPANSION_MODELS.AUDIO_TTS,
      transcribeModel: EXPANSION_MODELS.AUDIO_TRANSCRIBE,
      active: geminiEnvActive,
    },
    storage: {
      mode: dStatus.mode,
      label: storageLabel,
      fileCount: dStatus.files.length,
    },
    workspace,
    automation: {
      totalFlows: flows.length,
      enabledFlows: enabledFlows.length,
      recentRunsCount: runs.length,
      flowNames: enabledFlows.slice(0, 10).map((f) => f.name),
    },
    businessData: {
      efacturaCount,
      tendersFoundCount: tenderItems.length,
      tenderKeywordsCount: tenderKeywords.length,
      tenderKeywords,
    },
    costGuard: {
      dailySpentEur: Number(budgetSnap.dailySpentEur || 0),
      monthlySpentEur: Number(budgetSnap.monthlySpentEur || 0),
      monthlyLimitEur: Number(budgetSnap.monthlyCeilingEur || 0),
    },
    appModules: APP_MODULES_CATALOG,
  };
}

export function formatSelfDiagnosticsText(snap: SelfDiagnosticsSnapshot): {
  title: string;
  summary: string;
  details: string;
  spokenReply: string;
} {
  if (!snap.authorized) {
    const msg = "Autorizația de auto-diagnostic este momentan dezactivată. O poți reactiva oricând din Centrul de Comandă.";
    return { title: "Auto-diagnostic dezactivat", summary: msg, details: msg, spokenReply: msg };
  }

  const title = "Stare Live Aplicație — AP Agent";
  const summary = `Conversație scrisă: ${snap.writtenChat.primary}. Conversație vocală: ${snap.voiceLive.model} (${snap.voiceLive.active ? "activ" : "inactiv"}). ${snap.appModules.length} grupuri de module active, ${snap.automation.enabledFlows} fluxuri automate.`;

  const lines = [
    `• Conversația scrisă (chat și sarcini lungi): ${snap.writtenChat.primary}`,
    `  Status: ${snap.writtenChat.status}`,
    `  Rezervă automată: ${snap.writtenChat.fallback}`,
    `• Imagini și documente scanate: ${snap.documents}`,
    `• Conversația vocală live: ${snap.voiceLive.model} — ${snap.voiceLive.status}`,
    `• Extensii: cercetarea și comenzile merg pe același model ca scrisul; YouTube ${snap.extensions.youtubeModel}, citire audio ${snap.extensions.ttsModel}, transcriere ${snap.extensions.transcribeModel}`,
    `• Stocarea datelor serverului: ${snap.storage.label}`,
    `• Knowledge Workspace: ${snap.workspace.docCount} documente, ${snap.workspace.taskCount} sarcini`,
    `• Fluxuri automate: ${snap.automation.enabledFlows} active din ${snap.automation.totalFlows} (${snap.automation.flowNames.join(", ") || "niciunul"})`,
    `• Date business: ${snap.businessData.efacturaCount} facturi e-Factura, ${snap.businessData.tendersFoundCount} licitații urmărite (${snap.businessData.tenderKeywordsCount} cuvinte cheie)`,
    `• Buget consumat (Cost Guard): ${snap.costGuard.dailySpentEur.toFixed(4)} EUR azi · ${snap.costGuard.monthlySpentEur.toFixed(4)} / ${snap.costGuard.monthlyLimitEur.toFixed(2)} EUR lunar`,
    "",
    "Module active în aplicație:",
    ...snap.appModules.map((m) => `- ${m}`),
  ];

  const spokenReply = `Văd întreaga aplicație: pentru conversația scrisă folosesc ${snap.writtenChat.primary}, iar pentru conversația vocală live folosesc ${snap.voiceLive.model}. Ai ${snap.appModules.length} grupuri de module și ${snap.automation.enabledFlows} fluxuri automate active.`;

  return {
    title,
    summary,
    details: lines.join("\n"),
    spokenReply,
  };
}

/**
 * Full unified whole-app context injected into:
 * - Main Chat (/api/chat dynamicInstruction — BOTH Gemini direct and Hybrid Router!)
 * - Gemini Live Voice (/ws/live baseSystemInstruction!)
 *
 * Ensures AP Agent sees the ENTIRE app as a coherent whole and answers ANY question
 * about its modules, active models, storage, flows, backups, search, and budget accurately.
 */
export function buildWholeAppAwarenessBlock(liveProviders?: LiveProviderInfo[]): string {
  if (liveProviders && liveProviders.length > 0) cacheLiveProviders(liveProviders);

  if (!authState.authorized) {
    return "\n\n[AUTORIZAȚIE AUTO-DIAGNOSTIC]: Utilizatorul a dezactivat temporar citirea stării live a aplicației. Dacă întreabă de starea live a modelelor sau serverului, anunță-l că poate reactiva autorizația din Centrul de Comandă.";
  }

  const snap = buildSelfDiagnosticsSnapshot(liveProviders);
  const formatted = formatSelfDiagnosticsText(snap);

  return (
    "\n\n=== PRIVIRE DE ANSAMBLU LIVE ASUPRA ÎNTREGII APLICAȚII (AUTORIZATĂ DE UTILIZATOR) ===\n" +
    formatted.details +
    "\n\nINSTRUCȚIUNE OBLIGATORIE:\n" +
    "Vezi aplicația ca un întreg unitar și ești autorizat explicit să răspunzi direct, exact și în detaliu în română la orice întrebare despre aplicație, modulele ei, modelele AI active (pentru chat, voce live, cercetare și audio), integrări, fluxuri automate, backup criptat, căutare globală, mod de stocare sau buget. " +
    "NU spune niciodată că din cauza arhitecturii, infrastructurii sau a unor limitări tehnice nu poți răspunde la întrebări despre aplicație — folosește datele live de mai sus! " +
    "Regulă de confidențialitate: nu inventa și nu afișa niciodată chei API, parole, tokenuri sau căi interne de fișiere.\n" +
    "=== SFÂRȘIT PRIVIRE DE ANSAMBLU ===\n"
  );
}

/**
 * Context provider hook for HybridModelRouter (returns full whole-app block on relevant questions).
 */
export function buildSelfContextForChat(
  question: string,
  liveProviders: LiveProviderInfo[]
): string | null {
  cacheLiveProviders(liveProviders);
  if (!isSelfStatusQuestion(question)) return null;
  return buildWholeAppAwarenessBlock(liveProviders);
}
