/**
 * AP OPEN ECOSYSTEM — Shared Contracts for all 6 Non-Google Integrations
 *
 * 1. Monitorul Oficial, EUR-Lex & TED / data.gov.ro (0-key live)
 * 2. Live WCAG 2.2 + EN 301 549 + AccessPower Standard Auditor (0-key live)
 * 3. Open Calendar & Contacts Standards (.ics RFC 5545 / .vcf vCard + CalDAV/SMTP)
 * 4. Independent & Local LLMs (Ollama / LM Studio / OpenRouter / Mistral / DeepSeek)
 * 5. Business Payments, CRM & Open-Source eSignature (Stripe / Netopia / HubSpot / Pipedrive / DocuSeal)
 * 6. Smarthome & Local IoT Automation (Home Assistant / MQTT Webhooks / Voice Scenes)
 */

export type OpenEcosystemPillarId =
  | "eu_ro_monitor"
  | "wcag_auditor"
  | "open_calendar_mail"
  | "independent_llm"
  | "business_crm_payments"
  | "smarthome_iot";

// ───────────────────── 1. EU / RO Public Monitor ─────────────────────

export interface DataGovRoDataset {
  id: string;
  title: string;
  notes: string;
  organization: string;
  updatedAt: string;
  url: string;
  resourcesCount: number;
  formats: string[];
}

export interface TedEuTender {
  publicationNumber: string;
  title: string;
  buyerName: string;
  country: string;
  publicationDate: string;
  deadlineDate: string;
  cpvCodes: string[];
  url: string;
}

export interface EurLexDirectiveItem {
  celex: string;
  title: string;
  category: "accesibilitate" | "protectia_datelor" | "inteligenta_artificiala" | "achizitii_publice";
  status: string;
  officialEurLexUrl: string;
  romaniaTranspositionUrl: string;
  summaryRo: string;
  liveVerifiedAt?: string;
  liveHttpStatus?: number | null;
}

// ───────────────────── 2. WCAG 2.2 + EN 301 549 Auditor ─────────────────────

export type WcagSeverity = "critical" | "serious" | "moderate" | "pass";

export interface WcagCheckResult {
  id: string;
  criterion: string;
  standard: "WCAG 2.2 AA" | "EN 301 549" | "AccessPower Standard";
  title: string;
  severity: WcagSeverity;
  passed: boolean;
  count: number;
  detail: string;
  recommendation: string;
  samples?: string[];
}

export interface WcagAuditReport {
  id: string;
  url: string;
  finalHost: string;
  auditedAt: string;
  httpStatus: number;
  bytesAnalyzed: number;
  pageTitle: string;
  htmlLang: string | null;
  score: number; // 0..100
  grade: "A+" | "A" | "B" | "C" | "D" | "F";
  summary: {
    passed: number;
    failed: number;
    critical: number;
    serious: number;
    moderate: number;
  };
  checks: WcagCheckResult[];
}

// ───────────────────── 3. Open Calendar & Contacts (.ics / .vcf / CalDAV) ─────────────────────

export interface OpenCalendarEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  dtStart: string;
  dtEnd: string;
  allDay?: boolean;
}

export interface OpenContactCard {
  fullName: string;
  organization: string;
  email: string;
  phone: string;
  title: string;
  note: string;
}

// ───────────────────── 4. Independent & Local LLMs ─────────────────────

export type IndependentLlmProviderId = "ollama" | "lmstudio" | "openrouter" | "mistral" | "deepseek" | "kimi";

export interface IndependentLlmProviderStatus {
  id: IndependentLlmProviderId;
  name: string;
  locality: "local_0_eur" | "eu_gdpr" | "global_api";
  configured: boolean;
  enabled: boolean;
  state: "conectat" | "neconfigurat" | "indisponibil" | "eroare";
  defaultModel: string;
  requiredEnv: string[];
  statusMessage: string;
}

export interface IndependentLlmRoutingPrefs {
  preferredProvider: IndependentLlmProviderId | "auto_local_first";
  maxTokens: number;
  temperature: number;
  enforceZeroCostLocalFirst: boolean;
  updatedAt: string;
}

// ───────────────────── 5. Business Payments, CRM & DocuSeal ─────────────────────

export type BusinessProviderId = "stripe" | "netopia" | "hubspot" | "pipedrive" | "docuseal";

export interface BusinessProviderStatus {
  id: BusinessProviderId;
  name: string;
  domain: "payments" | "crm" | "esign";
  configured: boolean;
  enabled: boolean;
  state: "conectat" | "neconfigurat" | "indisponibil" | "eroare";
  requiredEnv: string[];
  statusMessage: string;
}

// ───────────────────── 6. Smarthome & Local IoT ─────────────────────

export interface SmarthomeVoiceScene {
  id: string;
  name: string;
  voicePhrase: string;
  target: "home_assistant" | "mqtt_webhook";
  domain?: string;
  service?: string;
  entityId?: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export interface WorkspaceBridgeSavedRef {
  docId: string;
  taskId?: string;
  title: string;
  savedAt: string;
}
