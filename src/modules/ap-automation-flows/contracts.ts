/**
 * AP AUTOMATION FLOWS — Clean-Room Local-First DAG Workflow Contracts
 *
 * Unifies AURA modules (Instant Public APIs, AP Personal Knowledge Workspace,
 * AP Connection Manager, AP Nango Adapter, Voice Triggers) under a zero-cost,
 * MIT/clean-room workflow engine governed by AP Cost Guard and Access Power Standard.
 */

export type FlowTriggerType = "manual" | "schedule" | "voice_keyword" | "webhook_in";

export type FlowSchedulePreset = "every_15m" | "hourly" | "daily_0900" | "weekly_monday";

export interface FlowTriggerConfig {
  type: FlowTriggerType;
  schedulePreset?: FlowSchedulePreset;
  voiceKeyword?: string;
  webhookHeaderToken?: boolean;
}

export type FlowActionType =
  | "public_api_bnr_rates"
  | "public_api_weather"
  | "public_api_portal_just"
  | "public_api_vies_vat"
  | "public_api_news_ro"
  | "wcag_site_audit"
  | "web_vitals_audit"
  | "ted_eu_tenders"
  | "google_grounded_research"
  | "condition_filter"
  | "workspace_create_note"
  | "workspace_create_task"
  | "connector_notify"
  | "nango_health_check";

export interface FlowStepConfig {
  id: string;
  name: string;
  action: FlowActionType;
  params: Record<string, string>;
}

export interface AutomationFlow {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  trigger: FlowTriggerConfig;
  steps: FlowStepConfig[];
  createdAt: string;
  updatedAt: string;
  lastRunAt: string | null;
  lastRunStatus: "success" | "partial" | "skipped" | "error" | null;
  runCount: number;
}

export interface FlowStepExecutionLog {
  stepId: string;
  stepName: string;
  action: FlowActionType;
  status: "success" | "skipped" | "stopped_by_condition" | "error";
  durationMs: number;
  summary: string;
  data?: Record<string, unknown>;
}

export interface AutomationFlowRunLog {
  runId: string;
  flowId: string;
  flowName: string;
  triggerSource: FlowTriggerType;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  status: "success" | "partial" | "skipped" | "error";
  steps: FlowStepExecutionLog[];
  createdWorkspaceDocId?: string | null;
  createdWorkspaceTaskId?: string | null;
}

export interface FlowActionCatalogItem {
  action: FlowActionType;
  label: string;
  category: "Date Publice (0 chei)" | "Audit & Cercetare (0 €)" | "Logică" | "Knowledge Workspace" | "Conectori & Notificări";
  requiresExternalKey: boolean;
  description: string;
  defaultParams: Record<string, string>;
}

export const FLOW_ACTION_CATALOG: readonly FlowActionCatalogItem[] = [
  {
    action: "public_api_bnr_rates",
    label: "Curs valutar oficial BNR",
    category: "Date Publice (0 chei)",
    requiresExternalKey: false,
    description: "Preia cursul live oficial de pe curs.bnr.ro (EUR, USD, GBP, CHF).",
    defaultParams: { currencies: "EUR,USD,GBP" },
  },
  {
    action: "public_api_weather",
    label: "Vreme live Open-Meteo",
    category: "Date Publice (0 chei)",
    requiresExternalKey: false,
    description: "Obține temperatura, vântul și condițiile curente pentru un oraș din România.",
    defaultParams: { city: "București", lat: "44.4268", lon: "26.1025" },
  },
  {
    action: "public_api_portal_just",
    label: "Verificare dosare portal.just.ro",
    category: "Date Publice (0 chei)",
    requiresExternalKey: false,
    description: "Interoghează Portalul Instanțelor din România după nume parte/companie.",
    defaultParams: { partyName: "" },
  },
  {
    action: "public_api_vies_vat",
    label: "Validare TVA UE / RO (VIES)",
    category: "Date Publice (0 chei)",
    requiresExternalKey: false,
    description: "Verifică validitatea unui cod TVA prin serviciul oficial VIES al Comisiei Europene.",
    defaultParams: { countryCode: "RO", vatNumber: "" },
  },
  {
    action: "public_api_news_ro",
    label: "Știri economice & tech (RSS)",
    category: "Date Publice (0 chei)",
    requiresExternalKey: false,
    description: "Preia cele mai recente 5 titluri de pe Profit.ro sau Hacker News.",
    defaultParams: { source: "profit_ro", limit: "5" },
  },
  {
    action: "ted_eu_tenders",
    label: "Licitații Europene TED (EU / RO)",
    category: "Audit & Cercetare (0 €)",
    requiresExternalKey: false,
    description: "Caută licitații oficiale TED Europa după cuvânt-cheie și cod de țară (0 chei).",
    defaultParams: { keyword: "accessibility", countryCode: "ROU", limit: "5" },
  },
  {
    action: "wcag_site_audit",
    label: "Audit Accesibilitate WCAG 2.2 AA",
    category: "Audit & Cercetare (0 €)",
    requiresExternalKey: false,
    description: "Rulează un audit live AccessPower WCAG 2.2 AA & EN 301 549 pe un URL public HTTPS.",
    defaultParams: { url: "https://example.com" },
  },
  {
    action: "web_vitals_audit",
    label: "Audit Core Web Vitals & SEO",
    category: "Audit & Cercetare (0 €)",
    requiresExternalKey: false,
    description: "Măsoară live performanța, accesibilitatea și SEO printr-un audit PageSpeed / telemetrie live.",
    defaultParams: { url: "https://example.com", strategy: "mobile" },
  },
  {
    action: "google_grounded_research",
    label: "Cercetare Google cu Surse (0 €)",
    category: "Audit & Cercetare (0 €)",
    requiresExternalKey: false,
    description: "Generează un rezumat concis ancorat în surse publice verificate prin Gemini free-tier.",
    defaultParams: { query: "Noutăți accesibilitate digitală România și UE" },
  },
  {
    action: "condition_filter",
    label: "Condiție sigură (Filtru)",
    category: "Logică",
    requiresExternalKey: false,
    description: "Continuă fluxul doar dacă o valoare respectă operatorul (contains, equals, greater_than).",
    defaultParams: { field: "{{trigger.text}}", operator: "contains", expected: "urgent" },
  },
  {
    action: "workspace_create_note",
    label: "Creează document în Knowledge Workspace",
    category: "Knowledge Workspace",
    requiresExternalKey: false,
    description: "Salvează rezultatele fluxului ca document nou în Yjs CRDT (AP Personal Knowledge Workspace).",
    defaultParams: {
      title: "Raport Automat {{now.date}}",
      space: "profesional",
      content: "{{last.summary}}",
    },
  },
  {
    action: "workspace_create_task",
    label: "Creează sarcină în Knowledge Workspace",
    category: "Knowledge Workspace",
    requiresExternalKey: false,
    description: "Adaugă o sarcină nouă cu prioritate și termen în AP Personal Knowledge Workspace.",
    defaultParams: {
      title: "Urmărire: {{last.summary}}",
      space: "profesional",
      priority: "ridicată",
    },
  },
  {
    action: "connector_notify",
    label: "Notificare prin AP Connection Manager",
    category: "Conectori & Notificări",
    requiresExternalKey: true,
    description: "Trimite mesaj real pe Telegram, Slack, Discord sau Webhook dacă acel conector este configurat și activ.",
    defaultParams: {
      connectorId: "telegram",
      message: "AURA Automation ({{flow.name}}): {{last.summary}}",
    },
  },
  {
    action: "nango_health_check",
    label: "Verificare stare AP Nango Adapter",
    category: "Conectori & Notificări",
    requiresExternalKey: false,
    description: "Verifică starea reală a modulului AP Nango Adapter fără a simula conexiuni.",
    defaultParams: {},
  },
] as const;

export const AP_AUTOMATION_LICENSE_AUDIT = {
  engineName: "AP Automation Flows",
  architecture: "Clean-Room TypeScript DAG + Local Scheduler (Zero n8n/proprietary lock-in)",
  license: "MIT / Clean-Room AURA",
  externalCommercialDependencies: false,
  zeroKeyLiveCapable: true,
} as const;
