import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Nango } from "@nangohq/node";
import { defaultBudgetGuard } from "../../sdk/security-cost-guard";
import {
  AP_NANGO_LICENSE_AUDIT,
  type NangoAdapterHealthState,
  type NangoAuditEntry,
  type NangoCapabilityDescriptor,
  type NangoIntegrationPermission,
  type NangoMcpToolDescriptor,
  type NangoSanitizedConnection,
} from "./contracts";

interface PersistedNangoAdapterState {
  permissions: Record<string, NangoIntegrationPermission>;
  auditLog: NangoAuditEntry[];
  updatedAt: string;
}

const STATE_DIR = path.resolve(process.cwd(), ".ap-agent-data");
const STATE_FILE = path.join(STATE_DIR, "ap-nango-adapter-state.json");
const MAX_AUDIT_ENTRIES = 100;
const DEFAULT_NANGO_HOST = "https://api.nango.dev";

function createDefaultPermission(integrationId: string): NangoIntegrationPermission {
  return {
    integrationId,
    enabled: true,
    allowRead: true,
    allowWrite: false, // Principle of least privilege: writes opt-in per integration
    allowSync: true,
    allowWebhooks: true,
    allowTokenRefresh: true,
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeId(raw: unknown, maxLen = 96): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._:@/-]/g, "")
    .slice(0, maxLen);
}

function parseNangoHost(rawHost: string | undefined): {
  host: string;
  mode: "cloud" | "self-hosted-local" | "self-hosted-remote";
  valid: boolean;
  error?: string;
} {
  const value = (rawHost || "").trim() || DEFAULT_NANGO_HOST;
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase();
    const isLocal =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "nango" ||
      hostname === "nango-server" ||
      hostname.endsWith(".local");

    if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
      return {
        host: value,
        mode: "self-hosted-remote",
        valid: false,
        error: "NANGO_HOST trebuie să folosească HTTPS (HTTP este permis doar pentru instanțe self-hosted locale).",
      };
    }
    if (parsed.username || parsed.password) {
      return {
        host: value,
        mode: "self-hosted-remote",
        valid: false,
        error: "NANGO_HOST nu trebuie să conțină credențiale în URL.",
      };
    }

    const cleanOrigin = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
    const mode =
      cleanOrigin === DEFAULT_NANGO_HOST
        ? "cloud"
        : isLocal
          ? "self-hosted-local"
          : "self-hosted-remote";
    return { host: cleanOrigin, mode, valid: true };
  } catch {
    return {
      host: value,
      mode: "self-hosted-remote",
      valid: false,
      error: "NANGO_HOST are un format URL invalid.",
    };
  }
}

export class APNangoAdapter {
  private permissions: Record<string, NangoIntegrationPermission> = {};
  private auditLog: NangoAuditEntry[] = [];
  private lastHealthCheck: {
    checkedAt: string;
    state: NangoAdapterHealthState;
    detail: string;
    latencyMs: number;
    integrationsCount: number;
    connectionsCount: number;
  } | null = null;
  private connectionTestCache = new Map<
    string,
    { state: NangoAdapterHealthState; testedAt: string; detail: string }
  >();

  constructor() {
    this.loadStateSafe();
  }

  private loadStateSafe(): void {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as PersistedNangoAdapterState;
        if (parsed?.permissions && typeof parsed.permissions === "object") {
          this.permissions = parsed.permissions;
        }
        if (Array.isArray(parsed?.auditLog)) {
          this.auditLog = parsed.auditLog.slice(0, MAX_AUDIT_ENTRIES);
        }
      }
    } catch {
      this.permissions = {};
      this.auditLog = [];
    }
  }

  private saveStateSafe(): void {
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      const payload: PersistedNangoAdapterState = {
        permissions: this.permissions,
        auditLog: this.auditLog.slice(0, MAX_AUDIT_ENTRIES),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(STATE_FILE, JSON.stringify(payload, null, 2), "utf8");
    } catch {
      // Non-fatal on read-only environments
    }
  }

  private recordAudit(entry: Omit<NangoAuditEntry, "id" | "timestamp">): NangoAuditEntry {
    const full: NangoAuditEntry = {
      id: `ng_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.auditLog.unshift(full);
    if (this.auditLog.length > MAX_AUDIT_ENTRIES) {
      this.auditLog.length = MAX_AUDIT_ENTRIES;
    }
    this.saveStateSafe();
    return full;
  }

  private getServerCredentials(): {
    apiKey: string;
    webhookSigningKey: string;
    hostInfo: ReturnType<typeof parseNangoHost>;
  } {
    // Support both NANGO_API_KEY (current) and NANGO_SECRET_KEY (widely used in self-hosted setups)
    const apiKey = (process.env.NANGO_API_KEY || process.env.NANGO_SECRET_KEY || "").trim();
    const webhookSigningKey = (process.env.NANGO_WEBHOOK_SIGNING_KEY || "").trim();
    const hostInfo = parseNangoHost(process.env.NANGO_HOST);
    return { apiKey, webhookSigningKey, hostInfo };
  }

  private createClient(): { client: Nango | null; error?: string; state: NangoAdapterHealthState } {
    const { apiKey, webhookSigningKey, hostInfo } = this.getServerCredentials();
    if (!apiKey) {
      return {
        client: null,
        state: "neconfigurat",
        error:
          "AP Nango Adapter este neconfigurat (opțional). Setează NANGO_SECRET_KEY (sau NANGO_API_KEY) și opțional NANGO_HOST în Settings → Secrets.",
      };
    }
    if (!hostInfo.valid) {
      return {
        client: null,
        state: "eroare",
        error: hostInfo.error || "NANGO_HOST invalid.",
      };
    }
    const client = new Nango({
      apiKey,
      host: hostInfo.host,
      ...(webhookSigningKey ? { webhookSigningKey } : {}),
    });
    return { client, state: "indisponibil" };
  }

  private checkCostGuard(actionLabel: string): { allowed: boolean; reason?: string } {
    const snap = defaultBudgetGuard.getSnapshot();
    if (snap.remainingDailyEur < 0 || snap.remainingMonthlyEur < 0) {
      return {
        allowed: false,
        reason: `AP Cost Guard a blocat operațiunea „${actionLabel}” deoarece bugetul autorizat este epuizat.`,
      };
    }
    return { allowed: true };
  }

  public getPermission(integrationId: string): NangoIntegrationPermission {
    const clean = sanitizeId(integrationId);
    if (!clean) return createDefaultPermission("default");
    return this.permissions[clean] || createDefaultPermission(clean);
  }

  public updatePermission(
    integrationId: string,
    patch: Partial<Omit<NangoIntegrationPermission, "integrationId" | "updatedAt">>
  ): NangoIntegrationPermission {
    const clean = sanitizeId(integrationId);
    if (!clean) throw new Error("ID integrare invalid.");
    const current = this.getPermission(clean);
    const next: NangoIntegrationPermission = {
      integrationId: clean,
      enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
      allowRead: typeof patch.allowRead === "boolean" ? patch.allowRead : current.allowRead,
      allowWrite: typeof patch.allowWrite === "boolean" ? patch.allowWrite : current.allowWrite,
      allowSync: typeof patch.allowSync === "boolean" ? patch.allowSync : current.allowSync,
      allowWebhooks: typeof patch.allowWebhooks === "boolean" ? patch.allowWebhooks : current.allowWebhooks,
      allowTokenRefresh:
        typeof patch.allowTokenRefresh === "boolean" ? patch.allowTokenRefresh : current.allowTokenRefresh,
      updatedAt: new Date().toISOString(),
    };
    this.permissions[clean] = next;
    this.recordAudit({
      action: "permission_update",
      integrationId: clean,
      status: "ok",
      detail: `Permisiuni actualizate (enabled=${next.enabled}, read=${next.allowRead}, write=${next.allowWrite}, sync=${next.allowSync}).`,
    });
    return next;
  }

  public getCapabilityDescriptors(): NangoCapabilityDescriptor[] {
    return [
      {
        id: "ap.nango.oauth2_connect",
        module: "ap-nango-adapter",
        title: "Nango OAuth 2.0 & Connect Session (Server-Minted)",
        protocol: "OAUTH2",
        requiresNangoServer: true,
        costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT",
      },
      {
        id: "ap.nango.token_refresh",
        module: "ap-nango-adapter",
        title: "Reînnoire automată și gestionare securizată tokenuri",
        protocol: "OAUTH2",
        requiresNangoServer: true,
        costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT",
      },
      {
        id: "ap.nango.api_proxy",
        module: "ap-nango-adapter",
        title: "Proxy API autorizat cu permisiuni granulare Read/Write",
        protocol: "API_PROXY",
        requiresNangoServer: true,
        costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT",
      },
      {
        id: "ap.nango.data_sync",
        module: "ap-nango-adapter",
        title: "Sincronizare și citire date externe (Syncs & Records)",
        protocol: "DATA_SYNC",
        requiresNangoServer: true,
        costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT",
      },
      {
        id: "ap.nango.webhooks_hmac",
        module: "ap-nango-adapter",
        title: "Receptor Webhook-uri Nango cu semnătură HMAC-SHA256",
        protocol: "WEBHOOK_HMAC",
        requiresNangoServer: true,
        costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT",
      },
      {
        id: "ap.nango.mcp_bridge",
        module: "ap-nango-adapter",
        title: "Bridge MCP JSON-RPC 2.0 compatibil cu AURA & AP Connector Universal",
        protocol: "MCP_JSONRPC",
        requiresNangoServer: false,
        costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT",
      },
    ];
  }

  public getStatusSummary() {
    const { apiKey, webhookSigningKey, hostInfo } = this.getServerCredentials();
    const configured = Boolean(apiKey && hostInfo.valid);
    const snap = defaultBudgetGuard.getSnapshot();

    let state: NangoAdapterHealthState;
    let statusMessage: string;

    if (!apiKey) {
      state = "neconfigurat";
      statusMessage =
        "Opțional · Nango nu este configurat pe server. AURA funcționează integral fără el; poți conecta o instanță locală self-hosted sau cloud oricând.";
    } else if (!hostInfo.valid) {
      state = "eroare";
      statusMessage = hostInfo.error || "Adresa NANGO_HOST este invalidă.";
    } else if (!this.lastHealthCheck) {
      // Never declare functional before actual live testing
      state = "indisponibil";
      statusMessage = "Cheia Nango este prezentă pe server · Rulează „Testează Nango live” pentru verificare efectivă.";
    } else {
      state = this.lastHealthCheck.state;
      statusMessage = this.lastHealthCheck.detail;
    }

    return {
      moduleName: "AP Nango Adapter",
      extractableTarget: "AP Connector Universal",
      optional: true,
      auraNonBlocking: true,
      configured,
      host: hostInfo.host,
      hostMode: hostInfo.mode,
      webhookSigningConfigured: Boolean(webhookSigningKey),
      requiredEnv: ["NANGO_SECRET_KEY (sau NANGO_API_KEY)"],
      optionalEnv: ["NANGO_HOST (implicit https://api.nango.dev sau http://localhost:3003 self-hosted)", "NANGO_WEBHOOK_SIGNING_KEY"],
      state,
      statusMessage,
      lastHealthCheck: this.lastHealthCheck,
      licenseAudit: AP_NANGO_LICENSE_AUDIT,
      capabilities: this.getCapabilityDescriptors(),
      permissions: Object.values(this.permissions),
      costGuard: {
        active: true,
        dailySpentEur: snap.dailySpentEur,
        dailyCeilingEur: snap.dailyCeilingEur,
        monthlySpentEur: snap.monthlySpentEur,
        monthlyCeilingEur: snap.monthlyCeilingEur,
        blockedCalls: snap.blockedCalls,
      },
      auditLog: this.auditLog.slice(0, 25),
    };
  }

  public async checkHealth(): Promise<{
    state: NangoAdapterHealthState;
    detail: string;
    latencyMs: number;
    integrations: Array<{ uniqueKey: string; provider: string }>;
    connections: NangoSanitizedConnection[];
  }> {
    const started = Date.now();
    const { client, error, state: initState } = this.createClient();
    if (!client) {
      const detail = error || "AP Nango Adapter neconfigurat.";
      this.recordAudit({
        action: "health_check",
        status: "blocked",
        detail,
        latencyMs: Date.now() - started,
      });
      return { state: initState, detail, latencyMs: Date.now() - started, integrations: [], connections: [] };
    }

    const cost = this.checkCostGuard("health_check");
    if (!cost.allowed) {
      this.recordAudit({
        action: "health_check",
        status: "blocked",
        detail: cost.reason || "Blocat de AP Cost Guard.",
        latencyMs: Date.now() - started,
      });
      return {
        state: "indisponibil",
        detail: cost.reason || "Blocat de AP Cost Guard.",
        latencyMs: Date.now() - started,
        integrations: [],
        connections: [],
      };
    }

    try {
      const [intRes, connRes] = await Promise.all([
        client.listIntegrations(),
        client.listConnections(),
      ]);

      const integrations = (intRes?.configs || []).map((cfg: any) => ({
        uniqueKey: String(cfg.unique_key || cfg.provider_config_key || ""),
        provider: String(cfg.provider || ""),
      }));

      const connections: NangoSanitizedConnection[] = (connRes?.connections || []).map((c: any) => {
        const providerConfigKey = String(c.provider_config_key || "");
        const connectionId = String(c.connection_id || "");
        const cacheKey = `${providerConfigKey}:${connectionId}`;
        const tested = this.connectionTestCache.get(cacheKey);
        return {
          connectionId,
          providerConfigKey,
          provider: String(c.provider || providerConfigKey),
          createdAt: String(c.created_at || ""),
          endUserId: c.end_user?.id ? String(c.end_user.id) : undefined,
          state: tested ? tested.state : "indisponibil",
          lastTestedAt: tested?.testedAt,
          lastTestDetail:
            tested?.detail || "Conexiune listată de Nango · Testează individual înainte de utilizare.",
          permissions: this.getPermission(providerConfigKey),
        };
      });

      const latencyMs = Date.now() - started;
      const detail = `Conectat live la Nango (${integrations.length} integrări configurate, ${connections.length} conexiuni).`;
      this.lastHealthCheck = {
        checkedAt: new Date().toISOString(),
        state: "conectat",
        detail,
        latencyMs,
        integrationsCount: integrations.length,
        connectionsCount: connections.length,
      };
      this.recordAudit({ action: "health_check", status: "ok", detail, latencyMs });
      return { state: "conectat", detail, latencyMs, integrations, connections };
    } catch (err: any) {
      const latencyMs = Date.now() - started;
      const statusCode = err?.response?.status;
      const isNetworkDown =
        err?.code === "ECONNREFUSED" || err?.code === "ENOTFOUND" || err?.code === "ETIMEDOUT";
      const nextState: NangoAdapterHealthState = isNetworkDown ? "indisponibil" : "eroare";
      const detail = isNetworkDown
        ? "Serverul Nango nu răspunde (instanță self-hosted oprită sau indisponibilă). AURA continuă normal fără Nango."
        : statusCode === 401 || statusCode === 403
          ? `Cheie Nango respinsă de server (HTTP ${statusCode}). Verifică NANGO_SECRET_KEY / NANGO_API_KEY.`
          : `Eroare la conectarea cu Nango${statusCode ? ` (HTTP ${statusCode})` : ""}: ${String(err?.message || "necunoscută").slice(0, 140)}`;

      this.lastHealthCheck = {
        checkedAt: new Date().toISOString(),
        state: nextState,
        detail,
        latencyMs,
        integrationsCount: 0,
        connectionsCount: 0,
      };
      this.recordAudit({ action: "health_check", status: "error", detail, latencyMs });
      return { state: nextState, detail, latencyMs, integrations: [], connections: [] };
    }
  }

  public async createConnectSession(params: {
    endUserId: string;
    endUserEmail?: string;
    displayName?: string;
    allowedIntegrations?: string[];
  }): Promise<{ token: string; expiresAt: string; connectLink?: string; host: string }> {
    const started = Date.now();
    const { client, error } = this.createClient();
    if (!client) throw new Error(error || "Nango neconfigurat.");

    const cost = this.checkCostGuard("connect_session");
    if (!cost.allowed) throw new Error(cost.reason || "Blocat de AP Cost Guard.");

    const endUserId = sanitizeId(params.endUserId || "aura-primary-user", 64);
    const allowedIntegrations = Array.isArray(params.allowedIntegrations)
      ? params.allowedIntegrations.map((i) => sanitizeId(i, 64)).filter(Boolean)
      : undefined;

    if (allowedIntegrations?.length) {
      for (const id of allowedIntegrations) {
        const perm = this.getPermission(id);
        if (!perm.enabled) {
          throw new Error(`Integrarea „${id}” este dezactivată în permisiunile granulare AP Nango Adapter.`);
        }
      }
    }

    try {
      const resp = await client.createConnectSession({
        end_user: {
          id: endUserId,
          ...(params.endUserEmail ? { email: String(params.endUserEmail).trim().slice(0, 120) } : {}),
          ...(params.displayName ? { display_name: String(params.displayName).trim().slice(0, 80) } : {}),
        },
        ...(allowedIntegrations?.length ? { allowed_integrations: allowedIntegrations } : {}),
      });
      const data = resp.data;
      const { hostInfo } = this.getServerCredentials();
      this.recordAudit({
        action: "connect_session",
        integrationId: allowedIntegrations?.join(",") || "all",
        status: "ok",
        detail: `Sesiune OAuth Connect creată securizat pentru utilizatorul ${endUserId} (expiră: ${data.expires_at}).`,
        latencyMs: Date.now() - started,
      });
      return {
        token: data.token,
        expiresAt: data.expires_at,
        connectLink: data.connect_link,
        host: hostInfo.host,
      };
    } catch (err: any) {
      const detail = `Nu am putut crea sesiunea Nango Connect: ${String(err?.response?.data?.error?.message || err?.message || "eroare necunoscută").slice(0, 160)}`;
      this.recordAudit({
        action: "connect_session",
        integrationId: allowedIntegrations?.join(",") || "all",
        status: "error",
        detail,
        latencyMs: Date.now() - started,
      });
      throw new Error(detail);
    }
  }

  public async testIndividualConnection(
    providerConfigKey: string,
    connectionId: string
  ): Promise<{
    state: NangoAdapterHealthState;
    providerConfigKey: string;
    connectionId: string;
    authMode: string;
    hasCredentials: boolean;
    expiresAt: string | null;
    detail: string;
    latencyMs: number;
  }> {
    const started = Date.now();
    const cleanKey = sanitizeId(providerConfigKey, 80);
    const cleanConn = sanitizeId(connectionId, 80);
    if (!cleanKey || !cleanConn) throw new Error("Specifică integrationId și connectionId.");

    const perm = this.getPermission(cleanKey);
    if (!perm.enabled) {
      throw new Error(`Integrarea „${cleanKey}” este dezactivată din permisiunile granulare.`);
    }

    const { client, error } = this.createClient();
    if (!client) throw new Error(error || "Nango neconfigurat.");

    const cost = this.checkCostGuard(`connection_test:${cleanKey}`);
    if (!cost.allowed) throw new Error(cost.reason || "Blocat de AP Cost Guard.");

    try {
      // Non-destructive verification; NEVER return raw access/refresh token to frontend!
      const conn = await client.getConnection(cleanKey, cleanConn, false, false);
      const creds: any = conn.credentials || {};
      const authMode = String(creds.type || "UNKNOWN");
      const hasCredentials = Boolean(creds.access_token || creds.apiKey || creds.oauth_token || creds.password);
      const expiresAt = creds.expires_at ? String(creds.expires_at) : null;
      const state: NangoAdapterHealthState = hasCredentials ? "conectat" : "eroare";
      const detail = hasCredentials
        ? `Conexiune verificată live (${authMode}${expiresAt ? `, expiră ${expiresAt.slice(0, 19)}` : ""}). Token protejat exclusiv pe server.`
        : "Conexiunea există în Nango, dar nu are credențiale active.";

      const latencyMs = Date.now() - started;
      this.connectionTestCache.set(`${cleanKey}:${cleanConn}`, {
        state,
        testedAt: new Date().toISOString(),
        detail,
      });
      this.recordAudit({
        action: "connection_test",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: hasCredentials ? "ok" : "error",
        detail,
        latencyMs,
      });
      return {
        state,
        providerConfigKey: cleanKey,
        connectionId: cleanConn,
        authMode,
        hasCredentials,
        expiresAt,
        detail,
        latencyMs,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - started;
      const detail = `Testul conexiunii ${cleanKey}/${cleanConn} a eșuat: ${String(err?.response?.data?.error?.message || err?.message || "eroare").slice(0, 150)}`;
      this.connectionTestCache.set(`${cleanKey}:${cleanConn}`, {
        state: "eroare",
        testedAt: new Date().toISOString(),
        detail,
      });
      this.recordAudit({
        action: "connection_test",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "error",
        detail,
        latencyMs,
      });
      return {
        state: "eroare",
        providerConfigKey: cleanKey,
        connectionId: cleanConn,
        authMode: "UNKNOWN",
        hasCredentials: false,
        expiresAt: null,
        detail,
        latencyMs,
      };
    }
  }

  public async refreshConnectionToken(
    providerConfigKey: string,
    connectionId: string
  ): Promise<{ ok: boolean; authMode: string; expiresAt: string | null; detail: string }> {
    const started = Date.now();
    const cleanKey = sanitizeId(providerConfigKey, 80);
    const cleanConn = sanitizeId(connectionId, 80);
    if (!cleanKey || !cleanConn) throw new Error("Specifică integrationId și connectionId.");

    const perm = this.getPermission(cleanKey);
    if (!perm.enabled || !perm.allowTokenRefresh) {
      throw new Error(`Reînnoirea tokenului este dezactivată pentru „${cleanKey}”.`);
    }

    const { client, error } = this.createClient();
    if (!client) throw new Error(error || "Nango neconfigurat.");

    try {
      // forceRefresh = true, refreshToken = true (server-side only; raw token NEVER leaves server!)
      const conn = await client.getConnection(cleanKey, cleanConn, true, true);
      const creds: any = conn.credentials || {};
      const expiresAt = creds.expires_at ? String(creds.expires_at) : null;
      const authMode = String(creds.type || "OAUTH2");
      const detail = `Token reînnoit securizat pe server pentru ${cleanKey}/${cleanConn}${expiresAt ? ` (nouă expirare: ${expiresAt.slice(0, 19)})` : ""}.`;
      this.recordAudit({
        action: "token_refresh",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "ok",
        detail,
        latencyMs: Date.now() - started,
      });
      return { ok: true, authMode, expiresAt, detail };
    } catch (err: any) {
      const detail = `Reînnoirea tokenului a eșuat: ${String(err?.response?.data?.error?.message || err?.message || "furnizorul nu suportă refresh").slice(0, 150)}`;
      this.recordAudit({
        action: "token_refresh",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "error",
        detail,
        latencyMs: Date.now() - started,
      });
      throw new Error(detail);
    }
  }

  public async executeProxyRequest(params: {
    providerConfigKey: string;
    connectionId: string;
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    endpoint: string;
    queryParams?: Record<string, string>;
    body?: unknown;
  }): Promise<{ status: number; data: unknown }> {
    const started = Date.now();
    const cleanKey = sanitizeId(params.providerConfigKey, 80);
    const cleanConn = sanitizeId(params.connectionId, 80);
    const method = params.method || "GET";
    const endpoint = String(params.endpoint || "").trim();

    if (!cleanKey || !cleanConn || !endpoint.startsWith("/")) {
      throw new Error("Parametri proxy invalizi (endpoint-ul trebuie să înceapă cu '/').");
    }

    const perm = this.getPermission(cleanKey);
    const isWrite = method !== "GET";
    if (!perm.enabled || (isWrite ? !perm.allowWrite : !perm.allowRead)) {
      const msg = isWrite
        ? `Scrierea (${method}) este blocată de permisiunile granulare pentru „${cleanKey}”.`
        : `Citirea este dezactivată pentru „${cleanKey}”.`;
      this.recordAudit({
        action: "proxy_call",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "blocked",
        detail: msg,
      });
      throw new Error(msg);
    }

    const cost = this.checkCostGuard(`proxy:${cleanKey}:${method}`);
    if (!cost.allowed) throw new Error(cost.reason || "Blocat de AP Cost Guard.");

    const { client, error } = this.createClient();
    if (!client) throw new Error(error || "Nango neconfigurat.");

    try {
      const resp = await client.proxy({
        providerConfigKey: cleanKey,
        connectionId: cleanConn,
        method,
        endpoint,
        ...(params.queryParams ? { params: params.queryParams } : {}),
        ...(isWrite && params.body !== undefined ? { data: params.body } : {}),
      });
      this.recordAudit({
        action: "proxy_call",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "ok",
        detail: `${method} ${endpoint} → HTTP ${resp.status}`,
        latencyMs: Date.now() - started,
      });
      return { status: resp.status, data: resp.data };
    } catch (err: any) {
      const detail = `Proxy ${method} ${endpoint} eșuat: ${String(err?.response?.status || err?.message || "eroare").slice(0, 140)}`;
      this.recordAudit({
        action: "proxy_call",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "error",
        detail,
        latencyMs: Date.now() - started,
      });
      throw new Error(detail);
    }
  }

  public async triggerSync(providerConfigKey: string, syncName: string, connectionId?: string): Promise<void> {
    const started = Date.now();
    const cleanKey = sanitizeId(providerConfigKey, 80);
    const cleanSync = sanitizeId(syncName, 80);
    const cleanConn = connectionId ? sanitizeId(connectionId, 80) : undefined;
    if (!cleanKey || !cleanSync) throw new Error("Specifică integrationId și numele sincronizării.");

    const perm = this.getPermission(cleanKey);
    if (!perm.enabled || !perm.allowSync) {
      throw new Error(`Sincronizarea datelor este dezactivată pentru „${cleanKey}”.`);
    }
    const cost = this.checkCostGuard(`sync:${cleanKey}:${cleanSync}`);
    if (!cost.allowed) throw new Error(cost.reason || "Blocat de AP Cost Guard.");

    const { client, error } = this.createClient();
    if (!client) throw new Error(error || "Nango neconfigurat.");

    try {
      await client.triggerSync(cleanKey, [cleanSync], cleanConn);
      this.recordAudit({
        action: "sync_trigger",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "ok",
        detail: `Sincronizare „${cleanSync}” declanșată cu succes.`,
        latencyMs: Date.now() - started,
      });
    } catch (err: any) {
      const detail = `Declanșarea sincronizării „${cleanSync}” a eșuat: ${String(err?.message || "eroare").slice(0, 140)}`;
      this.recordAudit({
        action: "sync_trigger",
        integrationId: cleanKey,
        connectionId: cleanConn,
        status: "error",
        detail,
        latencyMs: Date.now() - started,
      });
      throw new Error(detail);
    }
  }

  public async listSyncedRecords(params: {
    providerConfigKey: string;
    connectionId: string;
    model: string;
    limit?: number;
  }): Promise<{ records: unknown[]; nextCursor?: string | null }> {
    const started = Date.now();
    const cleanKey = sanitizeId(params.providerConfigKey, 80);
    const cleanConn = sanitizeId(params.connectionId, 80);
    const cleanModel = sanitizeId(params.model, 80);
    if (!cleanKey || !cleanConn || !cleanModel) throw new Error("Specifică integrationId, connectionId și model.");

    const perm = this.getPermission(cleanKey);
    if (!perm.enabled || !perm.allowRead || !perm.allowSync) {
      throw new Error(`Citirea datelor sincronizate este dezactivată pentru „${cleanKey}”.`);
    }

    const { client, error } = this.createClient();
    if (!client) throw new Error(error || "Nango neconfigurat.");

    const result = await client.listRecords({
      providerConfigKey: cleanKey,
      connectionId: cleanConn,
      model: cleanModel,
      limit: Math.min(50, Math.max(1, Number(params.limit || 20))),
    });
    this.recordAudit({
      action: "records_read",
      integrationId: cleanKey,
      connectionId: cleanConn,
      status: "ok",
      detail: `Citite ${(result.records || []).length} înregistrări sincronizate (model: ${cleanModel}).`,
      latencyMs: Date.now() - started,
    });
    return { records: result.records || [], nextCursor: result.next_cursor ?? null };
  }

  public verifyAndHandleWebhook(
    signatureHeader: string | undefined,
    payload: Record<string, any>
  ): { accepted: boolean; status: number; detail: string } {
    const { client } = this.createClient();
    if (!client) {
      return { accepted: false, status: 503, detail: "AP Nango Adapter nu este configurat." };
    }
    const sig = String(signatureHeader || "").trim();
    if (!sig) {
      this.recordAudit({
        action: "webhook_received",
        status: "blocked",
        detail: "Webhook respins: lipsește semnătura X-Nango-Hmac-Sha256.",
      });
      return { accepted: false, status: 401, detail: "Semnătură HMAC lipsă." };
    }

    const valid = client.verifyWebhookSignature(sig, payload);
    if (!valid) {
      this.recordAudit({
        action: "webhook_received",
        status: "blocked",
        detail: "Webhook respins: semnătură HMAC-SHA256 invalidă.",
      });
      return { accepted: false, status: 401, detail: "Semnătură HMAC-SHA256 invalidă." };
    }

    const integrationId = sanitizeId(payload?.providerConfigKey || "unknown", 80);
    const connectionId = sanitizeId(payload?.connectionId || "", 80);
    const perm = this.getPermission(integrationId);
    if (!perm.enabled || !perm.allowWebhooks) {
      this.recordAudit({
        action: "webhook_received",
        integrationId,
        connectionId,
        status: "blocked",
        detail: `Webhook valid blocat de permisiunile granulare pentru „${integrationId}”.`,
      });
      return { accepted: false, status: 403, detail: "Webhook-urile sunt dezactivate pentru această integrare." };
    }

    const eventType = sanitizeId(payload?.type || payload?.operation || "event", 64);
    this.recordAudit({
      action: "webhook_received",
      integrationId,
      connectionId,
      status: "ok",
      detail: `Webhook verificat HMAC-SHA256 (${eventType}) procesat cu succes.`,
    });
    return { accepted: true, status: 200, detail: `Eveniment ${eventType} procesat.` };
  }

  // ============================================================================
  // MCP JSON-RPC 2.0 Compatibility Bridge
  // ============================================================================

  public getMcpToolManifest(): NangoMcpToolDescriptor[] {
    return [
      {
        name: "ap_nango_status",
        description: "Returnează starea reală a AP Nango Adapter, politica AP Cost Guard și integrările disponibile.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "ap_nango_test_connection",
        description: "Verifică live o conexiune Nango individuală (fără expunerea tokenurilor).",
        inputSchema: {
          type: "object",
          properties: {
            providerConfigKey: { type: "string" },
            connectionId: { type: "string" },
          },
          required: ["providerConfigKey", "connectionId"],
        },
      },
      {
        name: "ap_nango_proxy_get",
        description: "Execută un apel GET securizat prin Nango Request Proxy (controlat prin permisiuni și AP Cost Guard).",
        inputSchema: {
          type: "object",
          properties: {
            providerConfigKey: { type: "string" },
            connectionId: { type: "string" },
            endpoint: { type: "string" },
          },
          required: ["providerConfigKey", "connectionId", "endpoint"],
        },
      },
      {
        name: "ap_nango_list_records",
        description: "Citește înregistrările sincronizate pentru un model și o conexiune Nango.",
        inputSchema: {
          type: "object",
          properties: {
            providerConfigKey: { type: "string" },
            connectionId: { type: "string" },
            model: { type: "string" },
            limit: { type: "number" },
          },
          required: ["providerConfigKey", "connectionId", "model"],
        },
      },
    ];
  }

  public async handleMcpJsonRpc(body: any): Promise<Record<string, unknown>> {
    const id = body?.id ?? null;
    const method = String(body?.method || "");

    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          serverInfo: {
            name: "AP-Nango-Adapter-MCP",
            version: "1.0.0",
          },
          capabilities: { tools: {} },
        },
      };
    }

    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: this.getMcpToolManifest() },
      };
    }

    if (method === "tools/call") {
      const toolName = String(body?.params?.name || "");
      const args = (body?.params?.arguments || {}) as Record<string, any>;
      try {
        let payload: unknown;
        if (toolName === "ap_nango_status") {
          payload = this.getStatusSummary();
        } else if (toolName === "ap_nango_test_connection") {
          payload = await this.testIndividualConnection(args.providerConfigKey, args.connectionId);
        } else if (toolName === "ap_nango_proxy_get") {
          payload = await this.executeProxyRequest({
            providerConfigKey: args.providerConfigKey,
            connectionId: args.connectionId,
            method: "GET",
            endpoint: args.endpoint,
          });
        } else if (toolName === "ap_nango_list_records") {
          payload = await this.listSyncedRecords({
            providerConfigKey: args.providerConfigKey,
            connectionId: args.connectionId,
            model: args.model,
            limit: args.limit,
          });
        } else {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Tool MCP necunoscut: ${toolName}` },
          };
        }

        this.recordAudit({
          action: "mcp_call",
          integrationId: sanitizeId(args.providerConfigKey || "mcp", 64),
          status: "ok",
          detail: `MCP tools/call → ${toolName}`,
        });
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(payload) }],
          },
        };
      } catch (err: any) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32000, message: err instanceof Error ? err.message : "Eroare execuție MCP." },
        };
      }
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Metodă MCP nesuportată: ${method}` },
    };
  }
}

export const apNangoAdapter = new APNangoAdapter();
