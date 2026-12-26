/**
 * Motorul de fundal (Etapa 3): „Aura lucrează și cu aplicația închisă”.
 *
 * Execută tot ce e scadent într-o singură funcție `runDueWork(now, deps?)`:
 * - rutinele programate (recuperare 3 ore; peste 3 ore → „ratat”)
 * - memento-urile scadente (recuperare 24 ore; peste 24 ore → „ratat”)
 * - briefing-ul zilnic (08:30 Europe/Bucharest; recuperare 3 ore; peste 3 ore → „ratat”)
 * - licitațiile noi (SEAP/SICAP + TED; notifică doar ce e NOU)
 * - automatizările programate (daily_0900 / weekly_monday în Europe/Bucharest)
 *
 * Starea se păstrează prin durableFile("background-state.json"), cu chei unice
 * salvate ÎNAINTE de execuție, ca două apeluri simultane să nu dubleze niciodată munca.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import type { IncomingHttpHeaders } from "node:http";
import { durableFile } from "../lib/durable-data.server";
import type { Reminder, Routine } from "../lib/agent-types";
import { accessKeyConfigured } from "../lib/access-guard.server";

export const BUCHAREST_TZ = "Europe/Bucharest";
export const ROUTINE_CATCHUP_MIN = 3 * 60; // 3 ore
export const BRIEFING_CATCHUP_MIN = 3 * 60; // 3 ore
export const REMINDER_CATCHUP_MIN = 24 * 60; // 24 ore
export const BRIEFING_TIME = "08:30";
export const MAX_RETRIES = 2; // 1 încercare inițială + cel mult 2 reîncercări
const MAX_RESULTS = 120;
const MAX_EXECUTED_KEYS = 800;
const MAX_NOTIFIED_TENDERS = 1500;
const MAX_WRONG_CRON = 10;
const CRON_PAUSE_MS = 5 * 60_000;

export interface SyncedRoutine extends Routine {
  updatedAt: number;
}

export interface SyncedReminder extends Reminder {
  updatedAt: number;
}

export interface SyncedTaskSummary {
  id: string;
  title: string;
  priority?: string;
  completed?: boolean;
  status?: string;
  dueDate?: string;
}

export type ExecutionStatus = "running" | "done" | "failed" | "missed";

export interface ExecutedKeyEntry {
  status: ExecutionStatus;
  attempts: number;
  lastError?: string;
  updatedAt: string;
}

export interface BackgroundResultItem {
  id: string;
  key: string;
  kind: "routine" | "reminder" | "briefing" | "tenders" | "flow";
  title: string;
  status: "done" | "failed" | "missed" | "pending_confirm";
  summary: string;
  error?: string;
  at: string;
  read: boolean;
  pendingConfirm?: boolean;
  pendingActionPrompt?: string;
  telegramStatus?: "sent" | "failed" | "not_configured";
  telegramError?: string;
}

export interface BackgroundState {
  schemaVersion: "AP-BG-v1";
  enabled: boolean;
  routines: Record<string, SyncedRoutine>;
  routineTombstones: Record<string, number>;
  reminders: Record<string, SyncedReminder>;
  reminderTombstones: Record<string, number>;
  tasks: SyncedTaskSummary[];
  executedKeys: Record<string, ExecutedKeyEntry>;
  notifiedTenderIds: string[];
  results: BackgroundResultItem[];
  lastTickAt?: string;
  lastSummary?: { executate: number; esuate: number; ratate: number };
  lastErrors: string[];
}

export interface BucharestParts {
  dateKey: string; // YYYY-MM-DD
  year: number;
  month: number;
  day: number;
  hour: number; // 0..23
  minute: number; // 0..59
  minutesOfDay: number;
  weekday: string; // Mon, Tue, Wed, Thu, Fri, Sat, Sun
  isWeekday: boolean;
  isWeekend: boolean;
  isMonday: boolean;
}

const bucharestFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUCHAREST_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function bucharestParts(date: Date): BucharestParts {
  const parts = bucharestFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const year = Number(map.year || 1970);
  const month = Number(map.month || 1);
  const day = Number(map.day || 1);
  const rawHour = Number(map.hour || 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute || 0);
  const weekday = String(map.weekday || "Mon");
  const isWeekend = weekday === "Sat" || weekday === "Sun";
  const isWeekday = !isWeekend;
  const isMonday = weekday === "Mon";
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    year,
    month,
    day,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    weekday,
    isWeekday,
    isWeekend,
    isMonday,
  };
}

/**
 * Convertește o oră locală din Europe/Bucharest ("YYYY-MM-DDTHH:mm") în timestamp UTC (ms),
 * ținând cont exact de ora de vară/iarnă (EET +02:00 / EEST +03:00).
 */
export function bucharestWallToUtcMs(wallDateTime: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/.exec(String(wallDateTime || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null;

  const targetUtcApprox = Date.UTC(year, month - 1, day, hour, minute);
  // Calculăm offset-ul Europe/Bucharest în jurul momentului țintă (două treceri pentru tranziția DST).
  let guess = targetUtcApprox;
  for (let i = 0; i < 2; i++) {
    const bp = bucharestParts(new Date(guess));
    const bpAsUtc = Date.UTC(bp.year, bp.month - 1, bp.day, bp.hour, bp.minute);
    const offsetMs = bpAsUtc - guess;
    guess = targetUtcApprox - offsetMs;
  }
  return guess;
}

export interface FlowScheduleSlot {
  key: string;
  due: boolean;
  missed: boolean;
  scheduledLabel: string;
}

/** Evaluează scadența unui flux programat în ora Europe/Bucharest. */
export function evaluateFlowScheduleSlot(
  flow: { id: string; enabled: boolean; trigger: { type: string; schedulePreset?: string } },
  now: Date
): FlowScheduleSlot | null {
  if (!flow.enabled || flow.trigger?.type !== "schedule") return null;
  const bp = bucharestParts(now);
  const preset = flow.trigger.schedulePreset || "daily_0900";

  if (preset === "daily_0900") {
    const targetMin = 9 * 60; // 09:00 Europe/Bucharest
    const diff = bp.minutesOfDay - targetMin;
    if (diff < 0) return null;
    return {
      key: `flow:${flow.id}:${bp.dateKey}:09:00`,
      due: diff <= ROUTINE_CATCHUP_MIN,
      missed: diff > ROUTINE_CATCHUP_MIN,
      scheduledLabel: `${bp.dateKey} 09:00 (București)`,
    };
  }

  if (preset === "weekly_monday") {
    if (!bp.isMonday) return null;
    const targetMin = 9 * 60; // Luni 09:00 Europe/Bucharest
    const diff = bp.minutesOfDay - targetMin;
    if (diff < 0) return null;
    return {
      key: `flow:${flow.id}:${bp.dateKey}:mon-09:00`,
      due: diff <= ROUTINE_CATCHUP_MIN,
      missed: diff > ROUTINE_CATCHUP_MIN,
      scheduledLabel: `Luni ${bp.dateKey} 09:00 (București)`,
    };
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  if (preset === "every_15m") {
    const slotMin = Math.floor(bp.minute / 15) * 15;
    return {
      key: `flow:${flow.id}:${bp.dateKey}:${pad(bp.hour)}:${pad(slotMin)}`,
      due: true,
      missed: false,
      scheduledLabel: `${bp.dateKey} ${pad(bp.hour)}:${pad(slotMin)} (București)`,
    };
  }

  if (preset === "hourly") {
    return {
      key: `flow:${flow.id}:${bp.dateKey}:${pad(bp.hour)}:00`,
      due: true,
      missed: false,
      scheduledLabel: `${bp.dateKey} ${pad(bp.hour)}:00 (București)`,
    };
  }

  return null;
}

/** Verifică dacă un prompt cere acțiuni cu efect extern / confirmare umană. */
export function looksLikeSideEffectPrompt(prompt: string): string | null {
  const s = String(prompt || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/\b(trimite|expediaza|send)\b.{0,35}\b(email|mail|mesaj|whatsapp|sms|telegram|slack|raport|campanie|public|oferta)\b/.test(s)) {
    return "Trimitere mesaj/raport către o persoană sau canal extern — necesită confirmarea ta în aplicație.";
  }
  if (/\b(publica|posteaza|publish|post)\b/.test(s)) {
    return "Publicare conținut — necesită confirmarea ta în aplicație.";
  }
  if (/\b(sterge|elimina|delete|remove|goleste)\b.{0,35}\b(fisier|email|mail|contact|eveniment|calendar|sheet|tabel|baza|nota|sarcina|task|rutina|memento)\b/.test(s)) {
    return "Ștergere date — necesită confirmarea ta în aplicație.";
  }
  if (/\b(plateste|plata|transfera|comanda|achita|cumpara|pay|invoice send)\b/.test(s)) {
    return "Acțiune financiară/plată — necesită confirmarea ta în aplicație.";
  }
  if (/\b(modifica cod|pull request|commit|push|deploy|jules|rescrie fisier|editeaza cod)\b/.test(s)) {
    return "Modificare cod — necesită confirmarea ta în aplicație.";
  }
  return null;
}

/** Verifică dacă un prompt cere citirea datelor Google (inaccesibile offline). */
export function mentionsGooglePrivateData(prompt: string): boolean {
  const s = String(prompt || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b(gmail|google mail|inbox|email-uri|mailuri|google calendar|calendarul google|agenda google|google drive|din drive|fisiere drive|google sheets|google docs|google contacts)\b/.test(s);
}

/** Îmbină două colecții (server + client) folosind `id`, `updatedAt` și `deletedAt` (tombstones). */
export function mergeSyncedCollection<T extends { id: string; updatedAt: number }>(
  serverItems: Record<string, T>,
  serverTombstones: Record<string, number>,
  clientItems: Array<Partial<T> & { id: string; updatedAt?: number }>,
  clientTombstones: Record<string, number>
): { items: Record<string, T>; tombstones: Record<string, number> } {
  const tombstones: Record<string, number> = { ...serverTombstones };
  for (const [id, ts] of Object.entries(clientTombstones || {})) {
    const cleanId = String(id || "").trim();
    const cleanTs = Number(ts);
    if (!cleanId || !Number.isFinite(cleanTs) || cleanTs <= 0) continue;
    tombstones[cleanId] = Math.max(tombstones[cleanId] || 0, cleanTs);
  }

  const items: Record<string, T> = {};
  const consider = (raw: T | (Partial<T> & { id: string; updatedAt?: number })) => {
    const id = String(raw?.id || "").trim();
    if (!id) return;
    const upd = Number(raw.updatedAt || 0);
    const del = tombstones[id] || 0;
    if (del > 0 && del >= upd) return; // șters: tombstone câștigă
    const existing = items[id];
    if (!existing || upd >= Number(existing.updatedAt || 0)) {
      items[id] = { ...(existing || {}), ...raw, id, updatedAt: upd } as T;
    }
  };

  for (const item of Object.values(serverItems || {})) consider(item);
  for (const item of clientItems || []) consider(item);

  // Curățăm eventualele elemente acoperite de tombstone
  for (const [id, delTs] of Object.entries(tombstones)) {
    const it = items[id];
    if (it && delTs >= Number(it.updatedAt || 0)) delete items[id];
  }

  return { items, tombstones };
}

function emptyState(): BackgroundState {
  return {
    schemaVersion: "AP-BG-v1",
    enabled: false,
    routines: {},
    routineTombstones: {},
    reminders: {},
    reminderTombstones: {},
    tasks: [],
    executedKeys: {},
    notifiedTenderIds: [],
    results: [],
    lastErrors: [],
  };
}

let state: BackgroundState = emptyState();

function mergeBackgroundJson(remote: string, local: string): string {
  try {
    const r = JSON.parse(remote) as Partial<BackgroundState>;
    const l = JSON.parse(local) as Partial<BackgroundState>;
    const mergedRoutines = mergeSyncedCollection<SyncedRoutine>(
      r.routines || {},
      r.routineTombstones || {},
      Object.values(l.routines || {}),
      l.routineTombstones || {}
    );
    const mergedReminders = mergeSyncedCollection<SyncedReminder>(
      r.reminders || {},
      r.reminderTombstones || {},
      Object.values(l.reminders || {}),
      l.reminderTombstones || {}
    );
    const executedKeys: Record<string, ExecutedKeyEntry> = { ...(r.executedKeys || {}) };
    for (const [k, v] of Object.entries(l.executedKeys || {})) {
      const prev = executedKeys[k];
      if (!prev || Date.parse(v.updatedAt) >= Date.parse(prev.updatedAt)) executedKeys[k] = v;
    }
    const notifiedTenderIds = [...new Set([...(r.notifiedTenderIds || []), ...(l.notifiedTenderIds || [])])].slice(-MAX_NOTIFIED_TENDERS);
    const resultMap = new Map<string, BackgroundResultItem>();
    for (const item of [...(r.results || []), ...(l.results || [])]) {
      const prev = resultMap.get(item.id);
      if (!prev || (item.read && !prev.read) || Date.parse(item.at) >= Date.parse(prev.at)) resultMap.set(item.id, item);
    }
    const results = [...resultMap.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_RESULTS);
    return JSON.stringify({
      schemaVersion: "AP-BG-v1",
      enabled: typeof l.enabled === "boolean" ? l.enabled : Boolean(r.enabled),
      routines: mergedRoutines.items,
      routineTombstones: mergedRoutines.tombstones,
      reminders: mergedReminders.items,
      reminderTombstones: mergedReminders.tombstones,
      tasks: Array.isArray(l.tasks) && l.tasks.length ? l.tasks : r.tasks || [],
      executedKeys,
      notifiedTenderIds,
      results,
      lastTickAt: (l.lastTickAt || "") >= (r.lastTickAt || "") ? l.lastTickAt : r.lastTickAt,
      lastSummary: l.lastSummary || r.lastSummary,
      lastErrors: l.lastErrors?.length ? l.lastErrors : r.lastErrors || [],
    } satisfies BackgroundState);
  } catch {
    return local || remote;
  }
}

const bgFile = durableFile("background-state.json", {
  reload: loadState,
  merge: mergeBackgroundJson,
});

function loadState(): void {
  try {
    const raw = fs.readFileSync(bgFile.path, "utf8");
    const parsed = JSON.parse(raw) as Partial<BackgroundState>;
    if (parsed && typeof parsed === "object") {
      state = {
        ...emptyState(),
        ...parsed,
        routines: parsed.routines || {},
        routineTombstones: parsed.routineTombstones || {},
        reminders: parsed.reminders || {},
        reminderTombstones: parsed.reminderTombstones || {},
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        executedKeys: parsed.executedKeys || {},
        notifiedTenderIds: Array.isArray(parsed.notifiedTenderIds) ? parsed.notifiedTenderIds : [],
        results: Array.isArray(parsed.results) ? parsed.results : [],
        lastErrors: Array.isArray(parsed.lastErrors) ? parsed.lastErrors : [],
      };
    }
  } catch {
    // păstrăm starea inițială
  }
}
loadState();

function trimExecutedKeys(): void {
  const entries = Object.entries(state.executedKeys);
  if (entries.length <= MAX_EXECUTED_KEYS) return;
  entries.sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt));
  state.executedKeys = Object.fromEntries(entries.slice(0, MAX_EXECUTED_KEYS));
}

function saveState(): void {
  try {
    trimExecutedKeys();
    state.results = state.results.slice(0, MAX_RESULTS);
    state.notifiedTenderIds = state.notifiedTenderIds.slice(-MAX_NOTIFIED_TENDERS);
    bgFile.write(JSON.stringify(state));
  } catch {
    // erorile de scriere sunt gestionate de durable-data
  }
}

export function getMissingConfig(): string[] {
  const missing: string[] = [];
  if (!accessKeyConfigured()) missing.push("AP_ACCESS_KEY");
  if (!(process.env.AP_CRON_SECRET || "").trim()) missing.push("AP_CRON_SECRET");
  if (!(process.env.TELEGRAM_BOT_TOKEN || "").trim() || !(process.env.TELEGRAM_CHAT_ID || "").trim()) {
    missing.push("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID");
  }
  return missing;
}

export function getBackgroundPublicState() {
  const routines = Object.values(state.routines).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const reminders = Object.values(state.reminders).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const unreadResults = state.results.filter((r) => !r.read);
  const pendingConfirm = state.results.filter((r) => r.pendingConfirm && r.status === "pending_confirm");
  return {
    enabled: state.enabled,
    routines,
    routineTombstones: state.routineTombstones,
    reminders,
    reminderTombstones: state.reminderTombstones,
    results: state.results.slice(0, 40),
    unreadCount: unreadResults.length,
    pendingConfirm,
    lastTickAt: state.lastTickAt || null,
    lastSummary: state.lastSummary || null,
    lastErrors: state.lastErrors.slice(0, 10),
    missingConfig: getMissingConfig(),
    timezone: BUCHAREST_TZ,
  };
}

export interface SyncPayload {
  enabled?: boolean;
  routines?: Array<Partial<Routine> & { id: string; updatedAt?: number }>;
  routineTombstones?: Record<string, number>;
  reminders?: Array<Partial<Reminder> & { id: string; updatedAt?: number }>;
  reminderTombstones?: Record<string, number>;
  tasks?: SyncedTaskSummary[];
}

export function syncBackgroundFromClient(payload: SyncPayload) {
  if (typeof payload.enabled === "boolean") {
    state.enabled = payload.enabled;
  }
  if (Array.isArray(payload.routines) || payload.routineTombstones) {
    const merged = mergeSyncedCollection<SyncedRoutine>(
      state.routines,
      state.routineTombstones,
      payload.routines || [],
      payload.routineTombstones || {}
    );
    state.routines = merged.items;
    state.routineTombstones = merged.tombstones;
  }
  if (Array.isArray(payload.reminders) || payload.reminderTombstones) {
    const merged = mergeSyncedCollection<SyncedReminder>(
      state.reminders,
      state.reminderTombstones,
      payload.reminders || [],
      payload.reminderTombstones || {}
    );
    state.reminders = merged.items;
    state.reminderTombstones = merged.tombstones;
  }
  if (Array.isArray(payload.tasks)) {
    state.tasks = payload.tasks.slice(0, 100).map((t) => ({
      id: String(t.id || ""),
      title: String(t.title || "").slice(0, 180),
      priority: t.priority,
      completed: Boolean(t.completed),
      status: t.status,
      dueDate: t.dueDate,
    }));
  }
  saveState();
  return getBackgroundPublicState();
}

export function ackBackgroundResults(opts: { ids?: string[]; markAllRead?: boolean; resolvePendingId?: string }) {
  if (opts.markAllRead) {
    for (const r of state.results) r.read = true;
  }
  if (Array.isArray(opts.ids) && opts.ids.length) {
    const set = new Set(opts.ids.map(String));
    for (const r of state.results) {
      if (set.has(r.id)) r.read = true;
    }
  }
  if (opts.resolvePendingId) {
    for (const r of state.results) {
      if (r.id === opts.resolvePendingId) {
        r.pendingConfirm = false;
        r.read = true;
        if (r.status === "pending_confirm") r.status = "done";
      }
    }
  }
  saveState();
  return getBackgroundPublicState();
}

// ── Securitate trezire (/api/background/tick) ──

const cronWrong = new Map<string, { keys: Set<string>; until: number }>();

export function resetCronRateLimiterForTest(): void {
  cronWrong.clear();
}

export function verifyCronSecret(
  headers: IncomingHttpHeaders,
  remoteAddress?: string,
  secretOverride?: string
): { ok: true } | { ok: false; status: 401 | 429 | 503; error: string } {
  const expected = (secretOverride !== undefined ? secretOverride : process.env.AP_CRON_SECRET || "").trim();
  if (!expected) {
    return { ok: false, status: 503, error: "AP_CRON_SECRET nu este configurat pe server." };
  }
  const ip = String(headers["x-forwarded-for"] || "").split(",").pop()?.trim() || remoteAddress || "?";
  let tries = cronWrong.get(ip);
  if (tries && tries.until < Date.now()) {
    cronWrong.delete(ip);
    tries = undefined;
  }
  if (tries && tries.keys.size >= MAX_WRONG_CRON) {
    return { ok: false, status: 429, error: "Prea multe încercări greșite. Așteaptă 5 minute." };
  }

  const rawGiven = headers["x-ap-cron"];
  const given = typeof rawGiven === "string" ? rawGiven.trim() : "";
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  if (given && crypto.timingSafeEqual(a, b)) {
    return { ok: true };
  }

  if (given) {
    if (!tries) {
      if (cronWrong.size >= 5000) cronWrong.clear();
      cronWrong.set(ip, (tries = { keys: new Set(), until: 0 }));
    }
    tries.keys.add(crypto.createHash("sha256").update(given).digest("base64"));
    tries.until = Date.now() + CRON_PAUSE_MS;
  }
  return { ok: false, status: 401, error: "Cheie x-ap-cron lipsă sau greșită." };
}

// ── Telegram notifier (fără afirmații false de livrare) ──

export interface TelegramSendResult {
  status: "sent" | "failed" | "not_configured";
  error?: string;
}

export async function sendTelegramShort(
  text: string,
  fetchFn: typeof fetch = fetch
): Promise<TelegramSendResult> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) {
    return { status: "not_configured" };
  }
  try {
    const resp = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: String(text || "").slice(0, 3800) }),
    });
    const json = await resp.json().catch(() => null);
    if (resp.ok && json?.ok !== false) {
      return { status: "sent" };
    }
    const reason = String(json?.description || `HTTP ${resp.status}`).slice(0, 180);
    return { status: "failed", error: reason };
  } catch (err: any) {
    return { status: "failed", error: String(err?.message || err).slice(0, 180) };
  }
}

// ── Dependințe injectabile pentru execuție și teste ──

export interface TenderSummaryItem {
  id: string;
  source: string;
  title: string;
  buyer?: string;
  url?: string;
}

export interface FlowSummary {
  id: string;
  name: string;
  enabled: boolean;
  trigger: { type: string; schedulePreset?: string };
}

export interface RunDueWorkDeps {
  askAi?: (prompt: string) => Promise<string>;
  runTenders?: () => Promise<{ items: TenderSummaryItem[]; errors: Record<string, string> }>;
  listFlows?: () => Promise<FlowSummary[]>;
  runFlow?: (flowId: string) => Promise<{ status: string; summary?: string; error?: string }>;
  getWaUnreadCount?: () => Promise<{ ok: boolean; count: number; detail?: string }>;
  getBnrRate?: () => Promise<{ rate: number; rateDate: string } | null>;
  getWeather?: () => Promise<string | null>;
  sendTelegram?: (text: string) => Promise<TelegramSendResult>;
  saveState?: () => void;
  getState?: () => BackgroundState;
  bypassEnabledCheck?: boolean;
}

export interface RunDueWorkResult {
  executate: number;
  esuate: number;
  ratate: number;
  items: BackgroundResultItem[];
  lastTickAt: string;
}

// Blocaj în memorie pe cheie: împiedică dubla execuție chiar și în aceeași milisecundă.
const activeKeys = new Set<string>();

function isBudgetError(err: any): boolean {
  return Boolean(err?.budgetBlocked) || err?.name === "BudgetExceededError" || /limita de cost|AP Cost Guard/i.test(String(err?.message || ""));
}

async function runWithRetry<T>(
  fn: () => Promise<T>,
  onAttempt?: (attempt: number) => void
): Promise<{ ok: true; value: T; attempts: number } | { ok: false; error: string; attempts: number; budgetBlocked: boolean }> {
  let lastError = "Eroare necunoscută";
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    onAttempt?.(attempt);
    try {
      const value = await fn();
      return { ok: true, value, attempts: attempt };
    } catch (err: any) {
      lastError = String(err?.message || err).slice(0, 220);
      if (isBudgetError(err)) {
        return { ok: false, error: lastError, attempts: attempt, budgetBlocked: true };
      }
      if (attempt <= MAX_RETRIES) {
        // mică pauză scurtă înainte de reîncercare
        await new Promise((r) => setTimeout(r, 15));
      }
    }
  }
  return { ok: false, error: lastError, attempts: MAX_RETRIES + 1, budgetBlocked: false };
}

async function defaultAskAi(prompt: string): Promise<string> {
  const { askAi } = await import("../lib/ai.server");
  const out = await askAi({
    taskId: "background-runner",
    systemInstruction:
      "Ești Aura, asistent executiv în limba română. Răspunde scurt, clar și util. Nu inventa date din Gmail, Google Calendar sau Google Drive.",
    messages: [{ role: "user", content: prompt }],
    maxTokens: 500,
    temperature: 0.2,
  });
  return String(out.text || "").trim();
}

async function defaultRunTenders(): Promise<{ items: TenderSummaryItem[]; errors: Record<string, string> }> {
  const t = await import("../lib/tenders.server");
  await t.runTenders(3);
  const st = t.tendersStatus();
  return { items: st.items || [], errors: st.errors || {} };
}

async function defaultListFlows(): Promise<FlowSummary[]> {
  const m = await import("../modules/ap-automation-flows/ap-automation-engine.server");
  return m.apAutomationFlowsEngine.listFlows();
}

async function defaultRunFlow(flowId: string): Promise<{ status: string; summary?: string; error?: string }> {
  const m = await import("../modules/ap-automation-flows/ap-automation-engine.server");
  const run = await m.apAutomationFlowsEngine.runFlow(flowId, {
    triggerSource: "schedule",
    triggerText: "Execuție programată în fundal (Europe/Bucharest)",
  });
  if (!run) {
    return { status: "error", error: `Fluxul ${flowId} nu a fost găsit.` };
  }
  const stepSummaries = (run.steps || [])
    .map((s) => `${s.action}: ${s.summary || s.status}`)
    .filter(Boolean)
    .join(" | ");
  const failedSteps = (run.steps || [])
    .filter((s) => s.status === "error")
    .map((s) => s.summary || s.action)
    .join("; ");
  return {
    status: run.status,
    summary: stepSummaries || undefined,
    error: failedSteps || (run.status === "error" ? "Fluxul a eșuat." : undefined),
  };
}

async function defaultGetWaUnreadCount(): Promise<{ ok: boolean; count: number; detail?: string }> {
  const { waInbox } = await import("../lib/whatsapp-cloud.server");
  const inbox = waInbox(50);
  if (!inbox.ok) return { ok: false, count: 0, detail: "WhatsApp nu este configurat" };
  const since = Date.now() - 24 * 3600_000;
  const inbound = (inbox.messages || []).filter((m) => m.dir === "in" && m.at >= since);
  return { ok: true, count: inbound.length };
}

async function defaultGetBnrRate(): Promise<{ rate: number; rateDate: string } | null> {
  const { fetchBnrRateForCurrency } = await import("../modules/ap-efactura-intelligence/efactura-vault.server");
  return fetchBnrRateForCurrency("EUR");
}

async function defaultGetWeather(): Promise<string | null> {
  try {
    const resp = await fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=44.4268&longitude=26.1025&current=temperature_2m,precipitation&timezone=Europe%2FBucharest"
    );
    if (!resp.ok) return null;
    const j = (await resp.json()) as any;
    const temp = j?.current?.temperature_2m;
    const prec = j?.current?.precipitation;
    if (typeof temp !== "number") return null;
    return `București: ${Math.round(temp)}°C${typeof prec === "number" && prec > 0 ? `, precipitații ${prec} mm` : ""}`;
  } catch {
    return null;
  }
}

export function resetBackgroundStateForTest(next?: Partial<BackgroundState>): void {
  state = { ...emptyState(), ...(next || {}) };
  activeKeys.clear();
}

/**
 * Rulează o singură dată tot ce este scadent la momentul `now` (ora Europe/Bucharest).
 */
export async function runDueWork(now: Date = new Date(), deps: RunDueWorkDeps = {}): Promise<RunDueWorkResult> {
  const st = deps.getState ? deps.getState() : state;
  const persist = deps.saveState ? deps.saveState : saveState;
  const ask = deps.askAi || defaultAskAi;
  const sendTg = deps.sendTelegram || ((t: string) => sendTelegramShort(t));
  const nowIso = now.toISOString();
  const bp = bucharestParts(now);

  let executate = 0;
  let esuate = 0;
  let ratate = 0;
  const newItems: BackgroundResultItem[] = [];
  const errors: string[] = [];

  const recordResult = async (
    item: Omit<BackgroundResultItem, "id" | "at" | "read">,
    notifyTelegram: boolean
  ) => {
    let tg: TelegramSendResult | undefined;
    if (notifyTelegram) {
      const prefix =
        item.status === "missed"
          ? "Ratat"
          : item.status === "failed"
          ? "Eșuat"
          : item.status === "pending_confirm"
          ? "Necesită confirmare"
          : "Aura";
      tg = await sendTg(`${prefix}: ${item.title}\n${item.summary}`);
    }
    const full: BackgroundResultItem = {
      ...item,
      id: `bg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      at: nowIso,
      read: false,
      telegramStatus: tg?.status,
      telegramError: tg?.error,
    };
    st.results.unshift(full);
    newItems.push(full);
    persist();
  };

  /** Încearcă să revendice o cheie unică; salvează ÎNAINTE de execuție. */
  const claimKey = (key: string): boolean => {
    if (activeKeys.has(key)) return false;
    const prev = st.executedKeys[key];
    if (prev && (prev.status === "running" || prev.status === "done" || prev.status === "missed" || prev.status === "failed")) {
      return false;
    }
    activeKeys.add(key);
    st.executedKeys[key] = { status: "running", attempts: 1, updatedAt: nowIso };
    persist();
    return true;
  };

  const finishKey = (key: string, status: ExecutionStatus, attempts: number, lastError?: string) => {
    st.executedKeys[key] = { status, attempts, lastError, updatedAt: new Date().toISOString() };
    activeKeys.delete(key);
    persist();
  };

  const backgroundOn = deps.bypassEnabledCheck ? true : st.enabled;

  // ── 1. Rutine programate (doar când modul de fundal e pornit) ──
  if (backgroundOn) {
    for (const rt of Object.values(st.routines)) {
      if (!rt.active || !rt.triggerTime) continue;
      const matchesDay =
        rt.days === "Zilnic" ||
        (rt.days === "Luni-Vineri" && bp.isWeekday) ||
        (rt.days === "Weekend" && bp.isWeekend);
      if (!matchesDay) continue;

      const [hh, mm] = String(rt.triggerTime).split(":").map(Number);
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
      const targetMin = hh * 60 + mm;
      const lateMin = bp.minutesOfDay - targetMin;
      if (lateMin < 0) continue; // încă nu e ora

      const key = `routine:${rt.id}:${bp.dateKey}:${rt.triggerTime}`;
      if (!claimKey(key)) continue;

      if (lateMin > ROUTINE_CATCHUP_MIN) {
        finishKey(key, "missed", 0, `Întârziere de ${lateMin} minute (peste limita de 3 ore).`);
        ratate++;
        await recordResult(
          {
            key,
            kind: "routine",
            title: rt.title,
            status: "missed",
            summary: `Rutina programată la ${rt.triggerTime} a fost ratată (întârziere peste 3 ore).`,
          },
          true
        );
        continue;
      }

      const sideEffectReason = looksLikeSideEffectPrompt(rt.prompt);
      if (sideEffectReason) {
        finishKey(key, "done", 0);
        executate++;
        await recordResult(
          {
            key,
            kind: "routine",
            title: rt.title,
            status: "pending_confirm",
            summary: `În așteptare: ${sideEffectReason}`,
            pendingConfirm: true,
            pendingActionPrompt: rt.prompt,
          },
          true
        );
        continue;
      }

      if (mentionsGooglePrivateData(rt.prompt)) {
        finishKey(key, "done", 0);
        executate++;
        await recordResult(
          {
            key,
            kind: "routine",
            title: rt.title,
            status: "done",
            summary: "Nu pot citi datele Google cu aplicația închisă.",
          },
          true
        );
        continue;
      }

      const res = await runWithRetry(
        () => ask(rt.prompt),
        (attempt) => {
          st.executedKeys[key] = { status: "running", attempts: attempt, updatedAt: new Date().toISOString() };
          persist();
        }
      );

      if (res.ok) {
        finishKey(key, "done", res.attempts);
        rt.lastRun = `${bp.dateKey}T${String(bp.hour).padStart(2, "0")}:${String(bp.minute).padStart(2, "0")}`;
        rt.updatedAt = Math.max(rt.updatedAt || 0, now.getTime());
        executate++;
        await recordResult(
          { key, kind: "routine", title: rt.title, status: "done", summary: res.value || "Executat." },
          true
        );
      } else {
        finishKey(key, "failed", res.attempts, res.error);
        esuate++;
        errors.push(`${rt.title}: ${res.error}`);
        await recordResult(
          {
            key,
            kind: "routine",
            title: rt.title,
            status: "failed",
            summary: res.budgetBlocked
              ? `Oprit de limita de cost (AP Cost Guard): ${res.error}`
              : `Nu a reușit după ${res.attempts} încercări: ${res.error}`,
            error: res.error,
          },
          true
        );
      }
    }
  }

  // ── 2. Memento-uri scadente (recuperare 24h) ──
  if (backgroundOn) {
    for (const rem of Object.values(st.reminders)) {
      if (!rem.active || rem.fired || !rem.remindAt) continue;
      const dueMs = bucharestWallToUtcMs(rem.remindAt);
      if (dueMs === null) continue;
      const lateMin = Math.floor((now.getTime() - dueMs) / 60_000);
      if (lateMin < 0) continue;

      const key = `reminder:${rem.id}:${rem.remindAt}`;
      if (!claimKey(key)) continue;

      if (lateMin > REMINDER_CATCHUP_MIN) {
        finishKey(key, "missed", 0, `Întârziere de ${Math.round(lateMin / 60)} ore (peste limita de 24 ore).`);
        rem.fired = true;
        rem.updatedAt = Math.max(rem.updatedAt || 0, now.getTime());
        ratate++;
        await recordResult(
          {
            key,
            kind: "reminder",
            title: rem.title,
            status: "missed",
            summary: `Memento ratat (era programat la ${rem.remindAt}, peste 24 de ore întârziere).`,
          },
          true
        );
        continue;
      }

      finishKey(key, "done", 1);
      rem.fired = true;
      rem.updatedAt = Math.max(rem.updatedAt || 0, now.getTime());
      executate++;
      await recordResult(
        {
          key,
          kind: "reminder",
          title: rem.title,
          status: "done",
          summary: `Memento: ${rem.title} (programat ${rem.remindAt}, ora București).`,
        },
        true
      );
    }
  }

  // ── 3. Briefing zilnic (08:30 Europe/Bucharest, recuperare 3h) ──
  if (backgroundOn) {
    const [bH, bM] = BRIEFING_TIME.split(":").map(Number);
    const bLateMin = bp.minutesOfDay - (bH * 60 + bM);
    if (bLateMin >= 0) {
      const bKey = `briefing:${bp.dateKey}:${BRIEFING_TIME}`;
      if (claimKey(bKey)) {
        if (bLateMin > BRIEFING_CATCHUP_MIN) {
          finishKey(bKey, "missed", 0, `Întârziere de ${bLateMin} minute (peste limita de 3 ore).`);
          ratate++;
          await recordResult(
            {
              key: bKey,
              kind: "briefing",
              title: `Briefing zilnic (${bp.dateKey})`,
              status: "missed",
              summary: "Briefing-ul de la 08:30 a fost ratat (întârziere peste 3 ore).",
            },
            true
          );
        } else {
          const res = await runWithRetry(async () => {
            const lines: string[] = [];
            const openTasks = st.tasks.filter((t) => !t.completed);
            lines.push(`Sarcini deschise: ${openTasks.length}`);
            const activeReminders = Object.values(st.reminders).filter((r) => r.active && !r.fired);
            lines.push(`Memento-uri active: ${activeReminders.length}`);

            const weather = await (deps.getWeather ? deps.getWeather() : defaultGetWeather()).catch(() => null);
            lines.push(weather ? `Vreme: ${weather}` : "Vreme: indisponibilă momentan.");

            const bnr = await (deps.getBnrRate ? deps.getBnrRate() : defaultGetBnrRate()).catch(() => null);
            lines.push(bnr ? `Curs BNR EUR: ${bnr.rate} RON (${bnr.rateDate})` : "Curs BNR: indisponibil momentan.");

            const wa = await (deps.getWaUnreadCount ? deps.getWaUnreadCount() : defaultGetWaUnreadCount()).catch(() => ({
              ok: false,
              count: 0,
              detail: "Nu s-a putut citi WhatsApp.",
            }));
            lines.push(wa.ok ? `WhatsApp (ultimele 24h primite): ${wa.count}` : `WhatsApp: ${wa.detail || "indisponibil"}`);

            lines.push("Google (Gmail, Calendar, Drive): Nu pot citi datele Google cu aplicația închisă.");
            return lines.join("\n");
          });

          if (res.ok) {
            finishKey(bKey, "done", res.attempts);
            executate++;
            await recordResult(
              {
                key: bKey,
                kind: "briefing",
                title: `Briefing zilnic (${bp.dateKey})`,
                status: "done",
                summary: res.value,
              },
              true
            );
          } else {
            finishKey(bKey, "failed", res.attempts, res.error);
            esuate++;
            errors.push(`Briefing: ${res.error}`);
            await recordResult(
              {
                key: bKey,
                kind: "briefing",
                title: `Briefing zilnic (${bp.dateKey})`,
                status: "failed",
                summary: `Briefing-ul a eșuat: ${res.error}`,
                error: res.error,
              },
              true
            );
          }
        }
      }
    }
  }

  // ── 4. Licitații noi (SEAP/SICAP + TED) — doar cele NOI ──
  if (backgroundOn) {
    const tSlotHour = Math.floor(bp.hour / 6) * 6;
    const tKey = `tenders:${bp.dateKey}:${String(tSlotHour).padStart(2, "0")}`;
    if (claimKey(tKey)) {
      const res = await runWithRetry(() => (deps.runTenders ? deps.runTenders() : defaultRunTenders()));
      if (res.ok) {
        const known = new Set(st.notifiedTenderIds);
        const fresh = (res.value.items || []).filter((it) => it.id && !known.has(it.id));
        for (const it of fresh) st.notifiedTenderIds.push(it.id);
        finishKey(tKey, "done", res.attempts);
        executate++;
        if (fresh.length > 0) {
          const preview = fresh
            .slice(0, 5)
            .map((it) => `• [${it.source}] ${it.title.slice(0, 90)}`)
            .join("\n");
          await recordResult(
            {
              key: tKey,
              kind: "tenders",
              title: `${fresh.length} licitații noi`,
              status: "done",
              summary: preview,
            },
            true
          );
        }
      } else {
        finishKey(tKey, "failed", res.attempts, res.error);
        esuate++;
        errors.push(`Licitații: ${res.error}`);
        await recordResult(
          {
            key: tKey,
            kind: "tenders",
            title: "Verificare licitații",
            status: "failed",
            summary: `Nu am putut verifica licitațiile: ${res.error}`,
            error: res.error,
          },
          false
        );
      }
    }
  }

  // ── 5. Automatizări programate (rulează și după ora Europe/Bucharest) ──
  const listFlowsFn = deps.listFlows || defaultListFlows;
  const runFlowFn = deps.runFlow || defaultRunFlow;
  const flows = await listFlowsFn().catch(() => []);
  for (const flow of flows) {
    const slot = evaluateFlowScheduleSlot(flow, now);
    if (!slot) continue;
    if (!claimKey(slot.key)) continue;

    if (slot.missed) {
      finishKey(slot.key, "missed", 0, `Întârziere peste 3 ore (${slot.scheduledLabel}).`);
      ratate++;
      await recordResult(
        {
          key: slot.key,
          kind: "flow",
          title: flow.name,
          status: "missed",
          summary: `Automatizarea programată (${slot.scheduledLabel}) a fost ratată.`,
        },
        backgroundOn
      );
      continue;
    }

    const res = await runWithRetry(() => runFlowFn(flow.id));
    if (res.ok && res.value.status !== "error") {
      finishKey(slot.key, "done", res.attempts);
      executate++;
      await recordResult(
        {
          key: slot.key,
          kind: "flow",
          title: flow.name,
          status: "done",
          summary: res.value.summary || `Status: ${res.value.status}`,
        },
        backgroundOn
      );
    } else {
      const reason = res.ok ? res.value.error || res.value.status : res.error;
      finishKey(slot.key, "failed", res.attempts, reason);
      esuate++;
      errors.push(`${flow.name}: ${reason}`);
      await recordResult(
        {
          key: slot.key,
          kind: "flow",
          title: flow.name,
          status: "failed",
          summary: `Automatizarea a eșuat: ${reason}`,
          error: reason,
        },
        backgroundOn
      );
    }
  }

  st.lastTickAt = nowIso;
  st.lastSummary = { executate, esuate, ratate };
  st.lastErrors = errors.slice(0, 10);
  persist();

  return { executate, esuate, ratate, items: newItems, lastTickAt: nowIso };
}
