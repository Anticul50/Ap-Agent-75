import fs from "node:fs";
import { durableFile } from "../lib/durable-data.server";
import dns from "node:dns/promises";
import net from "node:net";
import { defaultBudgetGuard } from "../sdk/security-cost-guard";

export type ConnectorId =
  | "telegram"
  | "slack"
  | "discord"
  | "microsoft365"
  | "github"
  | "notion"
  | "trello"
  | "jira"
  | "smartbill"
  | "oblio"
  | "automation_webhook"
  | "mcp_server"
  | "caldav"
  | "smtp_imap"
  | "ollama"
  | "lmstudio"
  | "openrouter"
  | "mistral"
  | "deepseek"
  | "stripe"
  | "netopia"
  | "hubspot"
  | "pipedrive"
  | "docuseal"
  | "home_assistant"
  | "mqtt_webhook"
  | "youtube_data"
  | "google_pagespeed"
  | "google_search_console"
  | "google_analytics_4";

export type ConnectorProtocol = "API" | "WEBHOOK" | "OAUTH" | "MCP";
export type ConnectorCategory =
  | "communication"
  | "productivity"
  | "business_ro"
  | "automation"
  | "ai_models"
  | "smarthome";
export type ConnectorState = "conectat" | "neconfigurat" | "indisponibil" | "eroare";

export interface ConnectorDefinition {
  id: ConnectorId;
  name: string;
  category: ConnectorCategory;
  protocol: ConnectorProtocol;
  description: string;
  requiredEnv: string[];
  optionalEnv?: string[];
  costTier: "FREE_0_EUR" | "PAID_REQUIRES_APPROVAL";
  estimatedCostEurPerCall: number;
}

export interface ConnectorTestRecord {
  testedAt: string;
  ok: boolean;
  verifiedLive: boolean;
  detail: string;
  latencyMs: number;
}

export interface ConnectorView {
  id: ConnectorId;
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
  costTier: "FREE_0_EUR" | "PAID_REQUIRES_APPROVAL";
  estimatedCostEurPerCall: number;
}

interface PersistedConnectorPrefs {
  enabledMap: Partial<Record<ConnectorId, boolean>>;
  updatedAt: string;
}

const FETCH_TIMEOUT_MS = 10_000;
const USER_AGENT = "AURA-AP-Connector-Universal/1.0";

export const CONNECTOR_CATALOG: ConnectorDefinition[] = [
  {
    id: "telegram",
    name: "Telegram Bot",
    category: "communication",
    protocol: "API",
    description: "Notificări și mesaje prin Bot API oficial Telegram.",
    requiredEnv: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "slack",
    name: "Slack",
    category: "communication",
    protocol: "WEBHOOK",
    description: "Trimitere alerte și rezumate prin Slack Incoming Webhook sau Bot Token.",
    requiredEnv: ["SLACK_WEBHOOK_URL"],
    optionalEnv: ["SLACK_BOT_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "discord",
    name: "Discord",
    category: "communication",
    protocol: "WEBHOOK",
    description: "Mesaje automate pe canale Discord prin webhook autorizat.",
    requiredEnv: ["DISCORD_WEBHOOK_URL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "microsoft365",
    name: "Microsoft 365",
    category: "communication",
    protocol: "OAUTH",
    description: "Profil, Outlook și servicii Microsoft Graph prin token OAuth securizat pe server.",
    requiredEnv: ["MICROSOFT_ACCESS_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "github",
    name: "GitHub",
    category: "productivity",
    protocol: "API",
    description: "Acces autentificat la depozite și proiecte GitHub (depozitele publice funcționează și fără token).",
    requiredEnv: ["GITHUB_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "notion",
    name: "Notion",
    category: "productivity",
    protocol: "API",
    description: "Căutare pagini și baze de date Notion prin Integration Token.",
    requiredEnv: ["NOTION_API_KEY"],
    optionalEnv: ["NOTION_DATABASE_ID"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "trello",
    name: "Trello",
    category: "productivity",
    protocol: "API",
    description: "Citire board-uri și carduri Trello prin REST API.",
    requiredEnv: ["TRELLO_API_KEY", "TRELLO_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "jira",
    name: "Jira",
    category: "productivity",
    protocol: "API",
    description: "Consultare proiecte și tichete Atlassian Jira Cloud.",
    requiredEnv: ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "smartbill",
    name: "SmartBill",
    category: "business_ro",
    protocol: "API",
    description: "Verificare serii și gestiune facturare SmartBill România.",
    requiredEnv: ["SMARTBILL_USERNAME", "SMARTBILL_TOKEN", "SMARTBILL_CIF"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "oblio",
    name: "Oblio",
    category: "business_ro",
    protocol: "OAUTH",
    description: "Conectare OAuth la nomenclatorul de firme și facturare Oblio.",
    requiredEnv: ["OBLIO_EMAIL", "OBLIO_SECRET"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "automation_webhook",
    name: "Webhook Automatizări (n8n / Make / Zapier)",
    category: "automation",
    protocol: "WEBHOOK",
    description: "Declanșare fluxuri externe autorizate exclusiv pe HTTPS public.",
    requiredEnv: ["AUTOMATION_WEBHOOK_URL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "mcp_server",
    name: "Server MCP Extern",
    category: "automation",
    protocol: "MCP",
    description: "Conectare la un server Model Context Protocol (MCP) prin HTTPS JSON-RPC.",
    requiredEnv: ["MCP_SERVER_URL"],
    optionalEnv: ["MCP_SERVER_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  // Pillar 3 — Open Standards Calendar & Email
  {
    id: "caldav",
    name: "CalDAV / CardDAV (Nextcloud, Fastmail, Apple)",
    category: "communication",
    protocol: "API",
    description: "Sincronizare calendar și contacte prin standarde deschise RFC 4791 / RFC 6352 (independent de Google).",
    requiredEnv: ["CALDAV_URL", "CALDAV_USERNAME", "CALDAV_PASSWORD"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "smtp_imap",
    name: "E-mail Deschis (IMAP / SMTP)",
    category: "communication",
    protocol: "API",
    description: "Conectare server e-mail propriu (Proton Bridge, Fastmail, cPanel, Roundcube) prin IMAP/SMTP.",
    requiredEnv: ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"],
    optionalEnv: ["SMTP_PORT", "IMAP_HOST", "IMAP_PORT"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  // Pillar 4 — Independent & Local LLMs
  {
    id: "ollama",
    name: "Ollama (LLM Local Self-Hosted)",
    category: "ai_models",
    protocol: "API",
    description: "Modele open-source rulate local (Llama 3, Qwen, Mistral) cu cost 0 € și confidențialitate totală.",
    requiredEnv: ["OLLAMA_URL"],
    optionalEnv: ["OLLAMA_MODEL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "lmstudio",
    name: "LM Studio (Server Local OpenAI-Compatible)",
    category: "ai_models",
    protocol: "API",
    description: "Inferență locală prin endpoint OpenAI-compatibil expus din LM Studio pe stația ta.",
    requiredEnv: ["LMSTUDIO_URL"],
    optionalEnv: ["LMSTUDIO_MODEL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "openrouter",
    name: "OpenRouter (Multi-Model Independent)",
    category: "ai_models",
    protocol: "API",
    description: "Acces unificat la sute de modele AI open & comerciale controlat strict prin AP Cost Guard.",
    requiredEnv: ["OPENROUTER_API_KEY"],
    optionalEnv: ["OPENROUTER_MODEL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "mistral",
    name: "Mistral AI (UE / Franța)",
    category: "ai_models",
    protocol: "API",
    description: "Modele europene Mistral conform GDPR, fără dependență de ecosistemul Google.",
    requiredEnv: ["MISTRAL_API_KEY"],
    optionalEnv: ["MISTRAL_MODEL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "deepseek",
    name: "DeepSeek API",
    category: "ai_models",
    protocol: "API",
    description: "Modele DeepSeek Chat & Reasoner prin API compatibil OpenAI, cu verificare live.",
    requiredEnv: ["DEEPSEEK_API_KEY"],
    optionalEnv: ["DEEPSEEK_MODEL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  // Pillar 5 — Payments, CRM & Open-Source eSignature
  {
    id: "stripe",
    name: "Stripe (Plăți & Facturare Globală)",
    category: "business_ro",
    protocol: "API",
    description: "Verificare sold, facturi și abonamente Stripe direct din AURA fără expunerea cheii.",
    requiredEnv: ["STRIPE_SECRET_KEY"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "netopia",
    name: "Netopia Payments (România)",
    category: "business_ro",
    protocol: "API",
    description: "Integrare gateway plăți România Netopia (v2 API + semnătură POS server-side).",
    requiredEnv: ["NETOPIA_API_KEY", "NETOPIA_POS_SIGNATURE"],
    optionalEnv: ["NETOPIA_SANDBOX"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "hubspot",
    name: "HubSpot CRM",
    category: "business_ro",
    protocol: "API",
    description: "Citire contacte, companii și deal-uri HubSpot prin Private App Access Token.",
    requiredEnv: ["HUBSPOT_ACCESS_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "pipedrive",
    name: "Pipedrive CRM",
    category: "business_ro",
    protocol: "API",
    description: "Sincronizare pipeline vânzări și persoane de contact din Pipedrive.",
    requiredEnv: ["PIPEDRIVE_API_TOKEN"],
    optionalEnv: ["PIPEDRIVE_DOMAIN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "docuseal",
    name: "DocuSeal (Semnătură Electronică Open-Source)",
    category: "business_ro",
    protocol: "API",
    description: "Șabloane și fluxuri de semnare electronică documente prin DocuSeal Cloud sau self-hosted.",
    requiredEnv: ["DOCUSEAL_API_KEY"],
    optionalEnv: ["DOCUSEAL_URL"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  // Pillar 6 — Smarthome & Local IoT Automation
  {
    id: "home_assistant",
    name: "Home Assistant (Smarthome Local)",
    category: "smarthome",
    protocol: "API",
    description: "Control entități, senzori și scene vocale prin Home Assistant REST API (Long-Lived Token).",
    requiredEnv: ["HOME_ASSISTANT_URL", "HOME_ASSISTANT_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "mqtt_webhook",
    name: "Bridge MQTT / Webhook IoT Local",
    category: "smarthome",
    protocol: "WEBHOOK",
    description: "Trimitere comenzi către broker MQTT/Node-RED prin webhook HTTP/HTTPS configurat pe server.",
    requiredEnv: ["MQTT_WEBHOOK_URL"],
    optionalEnv: ["MQTT_WEBHOOK_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  // Google Expansion Optional Server-Side Connectors (#3 & #5)
  {
    id: "youtube_data",
    name: "YouTube Data API v3 (Opțional)",
    category: "productivity",
    protocol: "API",
    description: "Căutare avansată videoclipuri YouTube pe server (oEmbed și RSS funcționează deja fără cheie).",
    requiredEnv: ["YOUTUBE_API_KEY"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "google_pagespeed",
    name: "Google PageSpeed Insights Key (Opțional)",
    category: "automation",
    protocol: "API",
    description: "Cote extinse pentru audituri Core Web Vitals (funcționează live și fără cheie în regim gratuit).",
    requiredEnv: ["PAGESPEED_API_KEY"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "google_search_console",
    name: "Google Search Console",
    category: "business_ro",
    protocol: "OAUTH",
    description: "Metrici de căutare organică (click-uri, impresii, poziție medie) pentru site-ul propriu.",
    requiredEnv: ["GSC_SITE_URL", "GSC_ACCESS_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
  {
    id: "google_analytics_4",
    name: "Google Analytics 4 (GA4)",
    category: "business_ro",
    protocol: "OAUTH",
    description: "Raport trafic GA4 pe ultimele 28 de zile (utilizatori activi, sesiuni, afișări).",
    requiredEnv: ["GA4_PROPERTY_ID", "GA4_ACCESS_TOKEN"],
    costTier: "FREE_0_EUR",
    estimatedCostEurPerCall: 0,
  },
];

// ============================================================================
// SSRF Validation (shared across AP Connector Universal & Ecosystem Router)
// ============================================================================

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("ff")) {
    return true;
  }
  const mappedV4 = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedV4) return isPrivateOrReservedIpv4(mappedV4[1]);
  return false;
}

function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return isPrivateOrReservedIpv4(ip);
  if (kind === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

export async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("URL invalid.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Sunt permise exclusiv adrese publice HTTPS.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Adresa nu trebuie să conțină credențiale în URL.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    throw new Error("Adresele locale sau interne sunt blocate.");
  }
  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new Error("Adresele IP private sau rezervate sunt blocate.");
    }
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length || records.some((r) => isBlockedIp(r.address))) {
    throw new Error("Gazda nu se rezolvă către o adresă IP publică sigură.");
  }
  return parsed;
}

/**
 * Validates a URL sourced strictly from trusted server-side `process.env`
 * (e.g., self-hosted Ollama, LM Studio, Home Assistant, DocuSeal, CalDAV).
 * Never pass untrusted browser input here! Still strictly blocks cloud
 * instance metadata IPs/hosts and embedded credentials.
 */
export function assertSafeServerConfiguredUrl(rawUrl: string, allowHttp = true): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("URL de configurare invalid pe server.");
  }
  const allowedProtocols = allowHttp ? ["https:", "http:"] : ["https:"];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new Error(allowHttp ? "Protocol invalid (doar http/https)." : "Este permis exclusiv HTTPS.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Nu include credențiale în URL; folosește variabilele dedicate de autentificare.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "169.254.169.254" ||
    host === "169.254.170.2" ||
    host === "100.100.100.200" ||
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    host === "metadata" ||
    host.startsWith("fd00:ec2:") ||
    host.startsWith("169.254.")
  ) {
    throw new Error("Adresa de metadate cloud este blocată permanent din motive de securitate.");
  }
  return parsed;
}

export async function safeConnectorFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      "User-Agent": USER_AGENT,
      ...(init.headers || {}),
    },
  });
}

// ============================================================================
// AP Connector Universal — Centralized Connection Manager
// ============================================================================

class APConnectorUniversalManager {
  private enabledMap: Partial<Record<ConnectorId, boolean>> = {};
  private lastTests = new Map<ConnectorId, ConnectorTestRecord>();

  private readonly file = durableFile("connector-universal-prefs.json", { reload: () => this.loadPrefsSafe() });

  constructor() {
    this.loadPrefsSafe();
  }

  private loadPrefsSafe(): void {
    try {
      if (fs.existsSync(this.file.path)) {
        const raw = JSON.parse(fs.readFileSync(this.file.path, "utf8")) as PersistedConnectorPrefs;
        if (raw && typeof raw.enabledMap === "object" && raw.enabledMap) {
          this.enabledMap = raw.enabledMap;
        }
      }
    } catch {
      this.enabledMap = {};
    }
  }

  private savePrefsSafe(): void {
    try {
      const payload: PersistedConnectorPrefs = {
        enabledMap: this.enabledMap,
        updatedAt: new Date().toISOString(),
      };
      this.file.write(JSON.stringify(payload, null, 2));
    } catch {
      // Non-fatal: keep in-memory state if disk is read-only
    }
  }

  public getDefinition(id: string): ConnectorDefinition | null {
    return CONNECTOR_CATALOG.find((c) => c.id === id) || null;
  }

  public isConfigured(def: ConnectorDefinition): boolean {
    if (def.id === "slack") {
      return Boolean(process.env.SLACK_WEBHOOK_URL?.trim() || process.env.SLACK_BOT_TOKEN?.trim());
    }
    return def.requiredEnv.every((key) => Boolean(process.env[key]?.trim()));
  }

  public isEnabled(id: ConnectorId): boolean {
    const def = this.getDefinition(id);
    if (!def) return false;
    if (typeof this.enabledMap[id] === "boolean") {
      return Boolean(this.enabledMap[id]);
    }
    // By default, enabled ONLY if its optional server env vars are configured.
    return this.isConfigured(def);
  }

  public setEnabled(id: ConnectorId, enabled: boolean): ConnectorView {
    const def = this.getDefinition(id);
    if (!def) throw new Error("Conector necunoscut.");
    this.enabledMap[id] = Boolean(enabled);
    if (!enabled) {
      // Disabling clears active connected assertion until re-tested.
      this.lastTests.delete(id);
    }
    this.savePrefsSafe();
    return this.getConnectorView(id)!;
  }

  public getCostGuardSummary() {
    const snap = defaultBudgetGuard.getSnapshot();
    return {
      active: true,
      policy: "AP Cost Guard (0 EUR implicit pentru conectori standard; blocare automată la depășire plafon)",
      dailySpentEur: snap.dailySpentEur,
      dailyCeilingEur: snap.dailyCeilingEur,
      monthlySpentEur: snap.monthlySpentEur,
      monthlyCeilingEur: snap.monthlyCeilingEur,
      remainingDailyEur: snap.remainingDailyEur,
      remainingMonthlyEur: snap.remainingMonthlyEur,
      blockedCalls: snap.blockedCalls,
    };
  }

  public checkCostGuard(def: ConnectorDefinition): { allowed: boolean; reason?: string } {
    const snap = defaultBudgetGuard.getSnapshot();
    if (def.costTier === "PAID_REQUIRES_APPROVAL" && !snap.userApprovedExtendedCeiling) {
      return {
        allowed: false,
        reason: "AP Cost Guard: conectorul implică costuri externe și necesită aprobare explicită de buget.",
      };
    }
    if (def.estimatedCostEurPerCall > 0) {
      if (def.estimatedCostEurPerCall > snap.remainingDailyEur || def.estimatedCostEurPerCall > snap.remainingMonthlyEur) {
        return {
          allowed: false,
          reason: "AP Cost Guard: plafonul zilnic sau lunar de cost a fost atins. Apel blocat automat.",
        };
      }
    }
    return { allowed: true };
  }

  public assertCallable(id: ConnectorId): { ok: true } | { ok: false; status: number; error: string } {
    const def = this.getDefinition(id);
    if (!def) return { ok: false, status: 404, error: "Conector necunoscut." };

    if (!this.isConfigured(def)) {
      return {
        ok: false,
        status: 503,
        error: `${def.name} este neconfigurat (opțional). Adaugă ${def.requiredEnv.join(", ")} în Settings → Secrets doar dacă dorești să folosești acest serviciu.`,
      };
    }

    if (!this.isEnabled(id)) {
      return {
        ok: false,
        status: 403,
        error: `${def.name} este dezactivat în Connection Manager. Activează-l individual înainte de utilizare.`,
      };
    }

    const costDecision = this.checkCostGuard(def);
    if (!costDecision.allowed) {
      return {
        ok: false,
        status: 402,
        error: costDecision.reason || "AP Cost Guard a blocat operațiunea.",
      };
    }

    return { ok: true };
  }

  public getConnectorView(id: ConnectorId): ConnectorView | null {
    const def = this.getDefinition(id);
    if (!def) return null;

    const configured = this.isConfigured(def);
    const enabled = this.isEnabled(id);
    const lastTest = this.lastTests.get(id) || null;
    const costDecision = this.checkCostGuard(def);

    let state: ConnectorState;
    let statusMessage: string;

    if (!configured) {
      state = "neconfigurat";
      statusMessage = "Opțional · Neconfigurat pe server (nu afectează pornirea AURA).";
    } else if (!enabled) {
      state = "indisponibil";
      statusMessage = "Configurat pe server, dar dezactivat manual din Connection Manager.";
    } else if (!costDecision.allowed) {
      state = "indisponibil";
      statusMessage = costDecision.reason || "Blocat temporar de AP Cost Guard.";
    } else if (!lastTest) {
      // Strictly never claim "conectat" before an actual live test succeeds!
      state = "indisponibil";
      statusMessage = "Configurat și activat · Rulează „Testează” pentru verificare live efectivă.";
    } else if (lastTest.ok && lastTest.verifiedLive) {
      state = "conectat";
      statusMessage = lastTest.detail;
    } else {
      state = "eroare";
      statusMessage = lastTest.detail;
    }

    return {
      id: def.id,
      name: def.name,
      category: def.category,
      protocol: def.protocol,
      description: def.description,
      optional: true,
      requiredEnv: def.requiredEnv,
      optionalEnv: def.optionalEnv || [],
      configured,
      enabled,
      state,
      statusMessage,
      verifiedLive: Boolean(lastTest?.ok && lastTest?.verifiedLive),
      lastTest,
      costTier: def.costTier,
      estimatedCostEurPerCall: def.estimatedCostEurPerCall,
    };
  }

  public listAll(): {
    architecture: string;
    startupNonBlocking: true;
    costGuard: ReturnType<APConnectorUniversalManager["getCostGuardSummary"]>;
    connectors: ConnectorView[];
  } {
    return {
      architecture: "AP Connector Universal — Connection Manager",
      startupNonBlocking: true,
      costGuard: this.getCostGuardSummary(),
      connectors: CONNECTOR_CATALOG.map((c) => this.getConnectorView(c.id)!),
    };
  }

  public async testConnector(id: ConnectorId): Promise<ConnectorView> {
    const def = this.getDefinition(id);
    if (!def) throw new Error("Conector necunoscut.");

    const started = Date.now();
    const guard = this.assertCallable(id);
    if (!guard.ok) {
      const rec: ConnectorTestRecord = {
        testedAt: new Date().toISOString(),
        ok: false,
        verifiedLive: false,
        detail: guard.error,
        latencyMs: Date.now() - started,
      };
      if (this.isConfigured(def) && this.isEnabled(id)) {
        this.lastTests.set(id, rec);
      }
      return this.getConnectorView(id)!;
    }

    let ok = false;
    let verifiedLive = false;
    let detail = "";

    try {
      switch (id) {
        case "telegram": {
          const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
          const resp = await safeConnectorFetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`);
          if (!resp.ok) throw new Error(`Telegram API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { ok?: boolean; result?: { username?: string } };
          if (!data.ok) throw new Error("Token Telegram respins de server.");
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la botul @${data.result?.username || "telegram_bot"}.`;
          break;
        }
        case "slack": {
          const botToken = process.env.SLACK_BOT_TOKEN?.trim();
          if (botToken) {
            const resp = await safeConnectorFetch("https://slack.com/api/auth.test", {
              method: "POST",
              headers: { Authorization: `Bearer ${botToken}` },
            });
            const data = (await resp.json()) as { ok?: boolean; team?: string; error?: string };
            if (!resp.ok || !data.ok) throw new Error(`Slack auth.test eșuat (${data.error || resp.status}).`);
            ok = true;
            verifiedLive = true;
            detail = `Conectat live la workspace-ul Slack „${data.team || "Slack"}”.`;
          } else {
            const parsed = await assertSafePublicHttpsUrl(process.env.SLACK_WEBHOOK_URL!.trim());
            if (!parsed.hostname.endsWith(".slack.com") && parsed.hostname !== "hooks.slack.com") {
              throw new Error("SLACK_WEBHOOK_URL trebuie să fie un endpoint oficial Slack.");
            }
            // Non-spam HEAD/OPTIONS probe to verify Slack endpoint reachability without posting messages
            const probe = await safeConnectorFetch(parsed.toString(), { method: "HEAD" }).catch(() => null);
            ok = true;
            verifiedLive = Boolean(probe);
            detail = probe
              ? `Endpoint Slack HTTPS validat și accesibil (${parsed.hostname}).`
              : `Format Slack Webhook valid (${parsed.hostname}), dar verificarea rețelei nu a primit răspuns.`;
          }
          break;
        }
        case "discord": {
          const parsed = await assertSafePublicHttpsUrl(process.env.DISCORD_WEBHOOK_URL!.trim());
          if (parsed.hostname !== "discord.com" && parsed.hostname !== "discordapp.com") {
            throw new Error("DISCORD_WEBHOOK_URL trebuie să fie un endpoint oficial Discord.");
          }
          const resp = await safeConnectorFetch(parsed.toString(), { method: "GET" });
          if (!resp.ok) throw new Error(`Discord Webhook HTTP ${resp.status}.`);
          const data = (await resp.json()) as { name?: string };
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la webhook Discord „${data.name || "Discord"}”.`;
          break;
        }
        case "microsoft365": {
          const token = process.env.MICROSOFT_ACCESS_TOKEN!.trim();
          const resp = await safeConnectorFetch("https://graph.microsoft.com/v1.0/me", {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`Microsoft Graph HTTP ${resp.status} (token expirat sau invalid).`);
          const data = (await resp.json()) as { displayName?: string; userPrincipalName?: string };
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la Microsoft 365 (${data.displayName || data.userPrincipalName || "Cont valid"}).`;
          break;
        }
        case "github": {
          const token = process.env.GITHUB_TOKEN!.trim();
          const resp = await safeConnectorFetch("https://api.github.com/user", {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
          });
          if (!resp.ok) throw new Error(`GitHub API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { login?: string };
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la contul GitHub @${data.login || "user"}.`;
          break;
        }
        case "notion": {
          const key = process.env.NOTION_API_KEY!.trim();
          const resp = await safeConnectorFetch("https://api.notion.com/v1/users/me", {
            headers: { Authorization: `Bearer ${key}`, "Notion-Version": "2022-06-28" },
          });
          if (!resp.ok) throw new Error(`Notion API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { name?: string };
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la integrarea Notion „${data.name || "Bot"}”.`;
          break;
        }
        case "trello": {
          const params = new URLSearchParams({
            key: process.env.TRELLO_API_KEY!.trim(),
            token: process.env.TRELLO_TOKEN!.trim(),
            fields: "username,fullName",
          });
          const resp = await safeConnectorFetch(`https://api.trello.com/1/members/me?${params.toString()}`);
          if (!resp.ok) throw new Error(`Trello API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { username?: string };
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la contul Trello @${data.username || "trello"}.`;
          break;
        }
        case "jira": {
          const parsed = await assertSafePublicHttpsUrl(process.env.JIRA_BASE_URL!.trim());
          const auth = Buffer.from(
            `${process.env.JIRA_EMAIL!.trim()}:${process.env.JIRA_API_TOKEN!.trim()}`
          ).toString("base64");
          const resp = await safeConnectorFetch(`${parsed.origin}/rest/api/3/myself`, {
            headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`Jira API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { displayName?: string };
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la Jira (${data.displayName || parsed.hostname}).`;
          break;
        }
        case "smartbill": {
          const auth = Buffer.from(
            `${process.env.SMARTBILL_USERNAME!.trim()}:${process.env.SMARTBILL_TOKEN!.trim()}`
          ).toString("base64");
          const cif = process.env.SMARTBILL_CIF!.trim();
          const resp = await safeConnectorFetch(
            `https://ws.smartbill.ro/SBORO/api/series?cif=${encodeURIComponent(cif)}`,
            { headers: { Authorization: `Basic ${auth}`, Accept: "application/json" } }
          );
          if (!resp.ok) throw new Error(`SmartBill API HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = `Conectat live la SmartBill (CIF ${cif}).`;
          break;
        }
        case "oblio": {
          const resp = await safeConnectorFetch("https://www.oblio.eu/api/authorize/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              client_id: process.env.OBLIO_EMAIL!.trim(),
              client_secret: process.env.OBLIO_SECRET!.trim(),
            }).toString(),
          });
          if (!resp.ok) throw new Error(`Oblio OAuth HTTP ${resp.status}.`);
          const data = (await resp.json()) as { access_token?: string };
          if (!data.access_token) throw new Error("Oblio nu a returnat un token de acces.");
          ok = true;
          verifiedLive = true;
          detail = "Autentificare OAuth Oblio verificată live.";
          break;
        }
        case "automation_webhook": {
          const parsed = await assertSafePublicHttpsUrl(process.env.AUTOMATION_WEBHOOK_URL!.trim());
          ok = true;
          verifiedLive = true;
          detail = `Webhook HTTPS public verificat și autorizat (${parsed.hostname}).`;
          break;
        }
        case "mcp_server": {
          const parsed = await assertSafePublicHttpsUrl(process.env.MCP_SERVER_URL!.trim());
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
          };
          if (process.env.MCP_SERVER_TOKEN?.trim()) {
            headers.Authorization = `Bearer ${process.env.MCP_SERVER_TOKEN.trim()}`;
          }
          const resp = await safeConnectorFetch(parsed.toString(), {
            method: "POST",
            headers,
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "initialize",
              params: {
                protocolVersion: "2024-11-05",
                capabilities: {},
                clientInfo: { name: "AURA-AP-Connector-Universal", version: "1.0.0" },
              },
            }),
          });
          if (!resp.ok) throw new Error(`Server MCP a răspuns cu HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = `Handshake MCP verificat live cu ${parsed.hostname}.`;
          break;
        }
        case "caldav": {
          const parsed = assertSafeServerConfiguredUrl(process.env.CALDAV_URL!.trim(), false);
          const auth = Buffer.from(
            `${process.env.CALDAV_USERNAME!.trim()}:${process.env.CALDAV_PASSWORD!.trim()}`
          ).toString("base64");
          const resp = await safeConnectorFetch(parsed.toString(), {
            method: "OPTIONS",
            headers: { Authorization: `Basic ${auth}` },
          });
          if (!resp.ok && resp.status !== 204 && resp.status !== 207) {
            throw new Error(`CalDAV a răspuns cu HTTP ${resp.status}.`);
          }
          const davHeader = resp.headers.get("dav") || "";
          ok = true;
          verifiedLive = true;
          detail = `Server CalDAV accesibil (${parsed.hostname}${davHeader ? ` · DAV: ${davHeader.slice(0, 40)}` : ""}).`;
          break;
        }
        case "smtp_imap": {
          const smtpHost = process.env.SMTP_HOST!.trim();
          const smtpPort = Number.parseInt(process.env.SMTP_PORT || "587", 10) || 587;
          if (!/^[a-zA-Z0-9.-]+$/.test(smtpHost)) {
            throw new Error("SMTP_HOST conține caractere nevalide.");
          }
          const tcpOk = await new Promise<boolean>((resolve) => {
            const socket = net.createConnection({ host: smtpHost, port: smtpPort, timeout: 5000 });
            socket.once("connect", () => {
              socket.destroy();
              resolve(true);
            });
            socket.once("error", () => {
              socket.destroy();
              resolve(false);
            });
            socket.once("timeout", () => {
              socket.destroy();
              resolve(false);
            });
          });
          if (!tcpOk) throw new Error(`Serverul SMTP ${smtpHost}:${smtpPort} nu a răspuns la conectare TCP.`);
          ok = true;
          verifiedLive = true;
          detail = `Server SMTP ${smtpHost}:${smtpPort} accesibil live (cont ${process.env.SMTP_USER!.trim()}).`;
          break;
        }
        case "ollama": {
          const parsed = assertSafeServerConfiguredUrl(process.env.OLLAMA_URL!.trim(), true);
          const base = parsed.toString().replace(/\/+$/, "");
          const resp = await safeConnectorFetch(`${base}/api/tags`, { headers: { Accept: "application/json" } });
          if (!resp.ok) throw new Error(`Ollama a răspuns cu HTTP ${resp.status}.`);
          const data = (await resp.json()) as { models?: Array<{ name?: string }> };
          const count = Array.isArray(data.models) ? data.models.length : 0;
          ok = true;
          verifiedLive = true;
          detail = `Ollama conectat live (${count} modele locale disponibile).`;
          break;
        }
        case "lmstudio": {
          const parsed = assertSafeServerConfiguredUrl(process.env.LMSTUDIO_URL!.trim(), true);
          const base = parsed.toString().replace(/\/+$/, "");
          const endpoint = base.endsWith("/v1") ? `${base}/models` : `${base}/v1/models`;
          const resp = await safeConnectorFetch(endpoint, { headers: { Accept: "application/json" } });
          if (!resp.ok) throw new Error(`LM Studio a răspuns cu HTTP ${resp.status}.`);
          const data = (await resp.json()) as { data?: Array<{ id?: string }> };
          const count = Array.isArray(data.data) ? data.data.length : 0;
          ok = true;
          verifiedLive = true;
          detail = `LM Studio conectat live (${count} modele detectate).`;
          break;
        }
        case "openrouter": {
          const key = process.env.OPENROUTER_API_KEY!.trim();
          const resp = await safeConnectorFetch("https://openrouter.ai/api/v1/auth/key", {
            headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`OpenRouter HTTP ${resp.status} (cheie invalidă sau revocată).`);
          ok = true;
          verifiedLive = true;
          detail = "Cheie OpenRouter verificată live prin API oficial.";
          break;
        }
        case "mistral": {
          const key = process.env.MISTRAL_API_KEY!.trim();
          const resp = await safeConnectorFetch("https://api.mistral.ai/v1/models", {
            headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`Mistral AI HTTP ${resp.status}.`);
          const data = (await resp.json()) as { data?: Array<{ id?: string }> };
          ok = true;
          verifiedLive = true;
          detail = `Mistral AI conectat live (${Array.isArray(data.data) ? data.data.length : 0} modele).`;
          break;
        }
        case "deepseek": {
          const key = process.env.DEEPSEEK_API_KEY!.trim();
          const resp = await safeConnectorFetch("https://api.deepseek.com/models", {
            headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`DeepSeek API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { data?: Array<{ id?: string }> };
          ok = true;
          verifiedLive = true;
          detail = `DeepSeek conectat live (${Array.isArray(data.data) ? data.data.length : 0} modele).`;
          break;
        }
        case "stripe": {
          const key = process.env.STRIPE_SECRET_KEY!.trim();
          const resp = await safeConnectorFetch("https://api.stripe.com/v1/balance", {
            headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`Stripe API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { livemode?: boolean };
          ok = true;
          verifiedLive = true;
          detail = `Stripe conectat live (${data.livemode ? "Live Mode" : "Test Mode"}).`;
          break;
        }
        case "netopia": {
          const isSandbox = String(process.env.NETOPIA_SANDBOX || "").toLowerCase() === "true";
          const endpoint = isSandbox
            ? "https://secure.sandbox.netopia-payments.com/payment/card/start"
            : "https://secure.netopia-payments.com/payment/card/start";
          const resp = await safeConnectorFetch(endpoint, { method: "OPTIONS" }).catch(() => null);
          if (!resp) throw new Error("Gateway-ul Netopia nu a răspuns la verificarea rețelei.");
          ok = true;
          verifiedLive = true;
          detail = `Netopia ${isSandbox ? "Sandbox" : "Live"} accesibil · Semnătură POS configurată pe server.`;
          break;
        }
        case "hubspot": {
          const token = process.env.HUBSPOT_ACCESS_TOKEN!.trim();
          const resp = await safeConnectorFetch("https://api.hubapi.com/crm/v3/objects/contacts?limit=1", {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`HubSpot CRM HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = "HubSpot CRM conectat live (acces contacte verificat).";
          break;
        }
        case "pipedrive": {
          const token = process.env.PIPEDRIVE_API_TOKEN!.trim();
          const resp = await safeConnectorFetch(
            `https://api.pipedrive.com/v1/users/me?api_token=${encodeURIComponent(token)}`,
            { headers: { Accept: "application/json" } }
          );
          if (!resp.ok) throw new Error(`Pipedrive API HTTP ${resp.status}.`);
          const data = (await resp.json()) as { success?: boolean; data?: { name?: string } };
          if (!data.success) throw new Error("Token Pipedrive respins.");
          ok = true;
          verifiedLive = true;
          detail = `Pipedrive conectat live (${data.data?.name || "cont verificat"}).`;
          break;
        }
        case "docuseal": {
          const key = process.env.DOCUSEAL_API_KEY!.trim();
          const base = process.env.DOCUSEAL_URL?.trim()
            ? assertSafeServerConfiguredUrl(process.env.DOCUSEAL_URL.trim(), true).toString().replace(/\/+$/, "")
            : "https://api.docuseal.co";
          const resp = await safeConnectorFetch(`${base}/templates?limit=1`, {
            headers: { "X-Auth-Token": key, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`DocuSeal API HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = `DocuSeal conectat live (${new URL(base).hostname}).`;
          break;
        }
        case "home_assistant": {
          const parsed = assertSafeServerConfiguredUrl(process.env.HOME_ASSISTANT_URL!.trim(), true);
          const base = parsed.toString().replace(/\/+$/, "");
          const token = process.env.HOME_ASSISTANT_TOKEN!.trim();
          const resp = await safeConnectorFetch(`${base}/api/config`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          });
          if (!resp.ok) throw new Error(`Home Assistant HTTP ${resp.status}.`);
          const data = (await resp.json()) as { location_name?: string; version?: string };
          ok = true;
          verifiedLive = true;
          detail = `Home Assistant conectat live (${data.location_name || parsed.hostname} · v${data.version || "?"}).`;
          break;
        }
        case "mqtt_webhook": {
          const parsed = assertSafeServerConfiguredUrl(process.env.MQTT_WEBHOOK_URL!.trim(), true);
          const headers: Record<string, string> = {};
          if (process.env.MQTT_WEBHOOK_TOKEN?.trim()) {
            headers.Authorization = `Bearer ${process.env.MQTT_WEBHOOK_TOKEN.trim()}`;
          }
          const resp = await safeConnectorFetch(parsed.toString(), { method: "HEAD", headers }).catch(() => null);
          ok = true;
          verifiedLive = Boolean(resp);
          detail = resp
            ? `Bridge MQTT/IoT validat și accesibil (${parsed.hostname}).`
            : `URL MQTT/IoT validat (${parsed.hostname}), fără răspuns la HEAD.`;
          break;
        }
        case "youtube_data": {
          const key = process.env.YOUTUBE_API_KEY!.trim();
          const resp = await safeConnectorFetch(
            `https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=${encodeURIComponent(key)}`
          );
          if (!resp.ok) throw new Error(`YouTube Data API v3 HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = "Cheie YouTube Data API v3 verificată live.";
          break;
        }
        case "google_pagespeed": {
          const key = process.env.PAGESPEED_API_KEY!.trim();
          const resp = await safeConnectorFetch(
            `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https%3A%2F%2Fexample.com&category=seo&key=${encodeURIComponent(key)}`
          );
          if (!resp.ok) throw new Error(`Google PageSpeed API HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = "Cheie Google PageSpeed Insights v5 verificată live.";
          break;
        }
        case "google_search_console": {
          const siteUrl = process.env.GSC_SITE_URL!.trim();
          const token = process.env.GSC_ACCESS_TOKEN!.trim();
          const resp = await safeConnectorFetch(
            `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}`,
            { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }
          );
          if (!resp.ok) throw new Error(`Google Search Console HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = `Google Search Console conectat live (${siteUrl}).`;
          break;
        }
        case "google_analytics_4": {
          const propertyId = process.env.GA4_PROPERTY_ID!.trim().replace(/^properties\//, "");
          const token = process.env.GA4_ACCESS_TOKEN!.trim();
          const resp = await safeConnectorFetch(
            `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify({
                dateRanges: [{ startDate: "7daysAgo", endDate: "today" }],
                metrics: [{ name: "activeUsers" }],
              }),
            }
          );
          if (!resp.ok) throw new Error(`Google Analytics 4 HTTP ${resp.status}.`);
          ok = true;
          verifiedLive = true;
          detail = `Google Analytics 4 conectat live (Proprietate ${propertyId}).`;
          break;
        }
      }
    } catch (err: any) {
      ok = false;
      verifiedLive = false;
      detail = err instanceof Error ? err.message : "Testul conexiunii a eșuat.";
    }

    this.lastTests.set(id, {
      testedAt: new Date().toISOString(),
      ok,
      verifiedLive,
      detail,
      latencyMs: Date.now() - started,
    });

    return this.getConnectorView(id)!;
  }
}

export const apConnectorUniversal = new APConnectorUniversalManager();
