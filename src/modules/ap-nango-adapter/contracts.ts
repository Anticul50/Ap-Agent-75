/**
 * AP Nango Adapter — Standalone, Vendor-Neutral Contracts
 * Designed for direct extraction into the independent product "AP Connector Universal".
 */

export type NangoAdapterHealthState = "conectat" | "neconfigurat" | "indisponibil" | "eroare";

export interface NangoLicenseComplianceInfo {
  repository: string;
  licenseSpdx: "Elastic-2.0";
  nodeSdkVersion: string;
  frontendSdkVersion: string;
  freeSelfHostedCapabilities: string[];
  commercialRestrictions: string;
  independenceGuarantee: string;
}

export const AP_NANGO_LICENSE_AUDIT: NangoLicenseComplianceInfo = {
  repository: "https://github.com/NangoHQ/nango",
  licenseSpdx: "Elastic-2.0",
  nodeSdkVersion: "@nangohq/node",
  frontendSdkVersion: "@nangohq/frontend",
  freeSelfHostedCapabilities: [
    "Autentificare OAuth 1.0a / 2.0 și API Keys (cu propriile aplicații OAuth)",
    "Reînnoire automată a tokenurilor (token refresh)",
    "Request Proxy securizat către API-uri externe",
    "Webhook-uri cu verificare HMAC-SHA256",
    "Instalare locală și self-hosted (Docker / server propriu, 0 EUR)",
  ],
  commercialRestrictions:
    "Elastic License 2.0 permite utilizarea internă, modificarea și self-hosting-ul gratuit în AURA, dar interzice revânzarea Nango ca serviciu integrat concurent (managed iPaaS). Izolarea în AP Nango Adapter garantează independența tehnologică pentru viitorul produs AP Connector Universal.",
  independenceGuarantee:
    "AURA funcționează complet normal fără Nango; modulul poate fi înlocuit sau extras direct în AP Connector Universal.",
};

export interface NangoIntegrationPermission {
  integrationId: string;
  enabled: boolean;
  allowRead: boolean;
  allowWrite: boolean;
  allowSync: boolean;
  allowWebhooks: boolean;
  allowTokenRefresh: boolean;
  updatedAt: string;
}

export interface NangoAuditEntry {
  id: string;
  timestamp: string;
  action:
    | "health_check"
    | "connect_session"
    | "connection_test"
    | "token_refresh"
    | "proxy_call"
    | "sync_trigger"
    | "records_read"
    | "webhook_received"
    | "permission_update"
    | "mcp_call";
  integrationId?: string;
  connectionId?: string;
  status: "ok" | "blocked" | "error";
  detail: string;
  latencyMs?: number;
}

export interface NangoSanitizedConnection {
  connectionId: string;
  providerConfigKey: string;
  provider: string;
  createdAt: string;
  endUserId?: string;
  state: NangoAdapterHealthState;
  lastTestedAt?: string;
  lastTestDetail?: string;
  permissions: NangoIntegrationPermission;
}

export interface NangoCapabilityDescriptor {
  id: string;
  module: "ap-nango-adapter";
  title: string;
  protocol: "OAUTH2" | "API_PROXY" | "WEBHOOK_HMAC" | "DATA_SYNC" | "MCP_JSONRPC";
  requiresNangoServer: boolean;
  costPolicy: "AP_COST_GUARD_0_EUR_DEFAULT";
}

export interface NangoMcpToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}
