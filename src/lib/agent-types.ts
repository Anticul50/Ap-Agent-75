export interface Task {
  id: string;
  title: string;
  category: "Muncă" | "Personal" | "Sănătate" | "Sistem";
  priority: "ridicată" | "medie" | "scăzută";
  status: "Identificată" | "Planificată" | "În execuție" | "Verificată" | "Blocată";
  completed: boolean;
  dueDate?: string;
}

export type MemoryType =
  | "personala"
  | "conversationala"
  | "semantica"
  | "episodica"
  | "procedurala"
  | "relationala"
  | "temporala"
  | "strategica"
  | "operationala"
  | "decizionala"
  | "preferentiala"
  | "documentara"
  | "prospectiva"
  | "corectiva"
  | "inter_agent"
  | "senzoriala"
  | "imediata"
  | "de_lucru"
  | "contextuala"
  | "de_proiect"
  | "a_erorilor"
  | "a_competentelor"
  | "termen_lung";

export type AgentScope =
  | "AP Agent"
  | "AP Hunter"
  | "AP Agency"
  | "AP Events"
  | "AP Studio";

export interface MemoryItem {
  id: string;
  key: string;
  value: string;
  memoryType: MemoryType;
  source: string;
  confidence: number;
  priority: 1 | 2 | 3;
  createdAt: string;
  updatedAt: string;
  validFrom: string;
  validTo?: string | null;
  supersededBy?: string | null;
  sharedWith: AgentScope[];
  tags?: string[];
}

export interface MemoryEdge {
  id: string;
  fromId: string;
  relation: string;
  toLabel: string;
  toId?: string;
  createdAt: string;
  validTo?: string | null;
}

export interface Routine {
  id: string;
  title: string;
  triggerTime: string; // "HH:MM"
  days: string; // e.g. "Zilnic", "Luni-Vineri"
  prompt: string;
  active: boolean;
  lastRun?: string;
}

export interface Reminder {
  id: string;
  title: string;
  remindAt: string; // ISO datetime-local or "YYYY-MM-DDTHH:mm"
  repeat: "once" | "daily" | "weekdays";
  active: boolean;
  fired: boolean;
}

export interface CalendarEvent {
  id: string;
  title: string;
  startIso: string;
  endIso?: string;
  location?: string;
  description?: string;
  googleEventId?: string;
  allDay?: boolean;
}

export interface JournalEntry {
  id: string;
  actionType: string;
  time: string;
  outcome: string;
}

export interface AgentAction {
  type:
    | "add_task"
    | "complete_task"
    | "add_reminder"
    | "edit_reminder"
    | "read_reminders"
    | "create_calendar_event"
    | "edit_calendar_event"
    | "read_calendar_events"
    | "delete_calendar_event"
    | "add_routine"
    | "save_memory"
    | "delete_memory"
    | "open_hunter"
    | "hunter_save_company"
    | "hunter_update_prospect"
    | "module_note"
    | "module_add_step"
    | "module_complete_step"
    | "open_module"
    | "start_work"
    | "clear_chat"
    | "restore_chat"
    | "calendar_add"
    | "gmail_draft"
    | "whatsapp_message"
    | "whatsapp_send"
    | "gmail_send"
    | "drive_find"
    | "grant_permission"
    | "finance_add"
    | "finance_paid"
    | "run_team_agent"
    | "start_strategy"
    | "revoke_permission"
    | "request_device_access"
    | "contact_find"
    | "gtask_list"
    | "maps_weather"
    | "maps_route"
    | "maps_place"
    | "options_compare"
    | "plan_improve"
    | "chart_show"
    | "meet_create"
    | "gtask_add"
    | "contact_add"
    | "sheet_add_row"
    | "doc_create"
    | "photo_describe"
    | "document_scan"
    | "photo_pick"
    | "decision_check"
    | "protein_find"
    | "briefing_read"
    | "report_make"
    | "campaign_draft"
    | "efactura_list"
    | "jules_preview"
    | "report_send"
    | "campaign_publish"
    | "flow_run"
    | "scene_run"
    | "jules_apply"
    | "jules_rollback"
    | "timer_start"
    | "timer_stop"
    | "timer_read"
    | "watch_add"
    | "watch_stop"
    | "reply_drafts"
    | "undo_last"
    | "team_agent_create"
    | "team_agent_delete"
    | "mcp_call"
    | "site_offer"
    | "tender_dossier"
    | "receipt_scan"
    | "phone_open_app"
    | "phone_torch"
    | "phone_volume"
    | "phone_media"
    | "ui_set"
    | "teach_start"
    | "teach_stop"
    | "teach_run"
    | "discussion"
    | "video_play"
    | "video_control"
    | "history_search"
    | "skill_learn"
    | "phone_reply"
    | "phone_status"
    | "phone_use"
    | "photo_find"
    | "device_send"
    | "autonomy_set"
    | "self_heal_analyze"
    | "self_heal_apply"
    | "self_heal_rollback"
    | "thing_add"
    | "thing_edit"
    | "thing_delete"
    | "thing_query"
    | "screen_make";
  title?: string;
  category?: "Muncă" | "Personal" | "Sănătate" | "Sistem";
  priority?: "ridicată" | "medie" | "scăzută";
  dueDate?: string;
  remindAt?: string;
  repeat?: "once" | "daily" | "weekdays";
  triggerTime?: string;
  days?: string;
  prompt?: string;
  key?: string;
  value?: string;
  memoryType?: MemoryType;
  sharedWith?: AgentScope[];
  relation?: string;
  company?: any;
  resource?: "contacts" | "location" | "clipboard" | "files";
  /** Hunter: CUI-ul firmei, etapa, pasul următor (text + dată YYYY-MM-DD) și o notă. */
  cui?: string;
  stage?: string;
  nextStep?: string;
  nextDate?: string;
  note?: string;
  /** gmail_draft: adresa destinatarului; whatsapp_message: numărul de telefon. */
  to?: string;
  /** Calendar & reminder query parameters */
  startIso?: string;
  endIso?: string;
  location?: string;
  description?: string;
  newTitle?: string;
  eventId?: string;
  reminderId?: string;
  repairId?: string;
  thingName?: string;
  thingId?: string;
  screenSpec?: any;
  query?: string;
  date?: string;
  /** Google Maps / Contacts / Sheets / Alpha / Charts */
  origin?: string;
  destination?: string;
  travelMode?: "DRIVING" | "WALKING" | "TRANSIT";
  email?: string;
  phone?: string;
  spreadsheetId?: string;
  range?: string;
  values?: string[];
  options?: Array<{
    label: string;
    winProbability?: number;
    winPayoff?: number;
    lossPayoff?: number;
  }>;
  iterations?: number;
  chartType?: "BarChart" | "ColumnChart" | "LineChart" | "PieChart";
  columns?: string[];
  rows?: Array<Array<string | number>>;
  /** Etapa 2: foto/document, decizii, AlphaFold, rapoarte, campanii, fluxuri, scene, Jules */
  imageBase64?: string;
  mimeType?: string;
  input?: string;
  questions?: Record<string, any>;
  uniprotId?: string;
  reportType?: "operational" | "financial" | "engineering" | "marketing";
  reportId?: string;
  channel?: "telegram" | "slack" | "webhook";
  recipient?: string;
  campaignId?: string;
  keyMessage?: string;
  targetAudience?: string;
  platform?: string;
  flowId?: string;
  sceneId?: string;
  sceneDevices?: string;
  flowSummary?: string;
  filePath?: string;
  previewId?: string;
  repo?: string;
  subdir?: string;
}
