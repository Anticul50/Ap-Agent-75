/**
 * Helper pur comun (server + client + teste) pentru Etapa 3:
 * - fus orar Europe/Bucharest (DST-safe)
 * - programarea memento-urilor repetate (fără să sară peste cea de azi după pauză)
 * - decizia de rulare locală când serverul nu răspunde
 * - detecția acțiunilor care cer confirmare (fără nume fixe)
 */

export const BUCHAREST_TZ = "Europe/Bucharest";
export const REMINDER_CATCHUP_MIN = 24 * 60; // 24 ore
export const BG_FALLBACK_REMINDERS_AFTER_MS = 2 * 60_000; // 2 minute când hint="1"
export const BG_NEW_DEVICE_WAIT_MS = 10_000; // 10 secunde pe dispozitiv nou (hint lipsă)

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
  let guess = targetUtcApprox;
  for (let i = 0; i < 2; i++) {
    const bp = bucharestParts(new Date(guess));
    const bpAsUtc = Date.UTC(bp.year, bp.month - 1, bp.day, bp.hour, bp.minute);
    const offsetMs = bpAsUtc - guess;
    guess = targetUtcApprox - offsetMs;
  }
  return guess;
}

function parseWallParts(remindAt: string, fallback: Date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/.exec(String(remindAt || "").trim());
  const bp = bucharestParts(fallback);
  return {
    y: m ? Number(m[1]) : bp.year,
    mo: m ? Number(m[2]) : bp.month,
    d: m ? Number(m[3]) : bp.day,
    hh: m ? Number(m[4]) : bp.hour,
    mm: m ? Number(m[5]) : bp.minute,
  };
}

function formatWall(y: number, mo: number, d: number, hh: number, mm: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${y}-${pad(mo)}-${pad(d)}T${pad(hh)}:${pad(mm)}`;
}

/**
 * Calculează următoarea apariție strict > afterDate ("YYYY-MM-DDTHH:mm") în ora Europe/Bucharest.
 */
export function nextReminderOccurrenceBucharest(
  remindAt: string,
  repeat: "daily" | "weekdays",
  afterDate: Date
): string {
  const parsed = parseWallParts(remindAt, afterDate);
  let { y, mo, d } = parsed;
  const { hh, mm } = parsed;
  const afterMs = afterDate.getTime();

  for (let i = 0; i < 4000; i++) {
    const nextCal = new Date(Date.UTC(y, mo - 1, d + 1, 12, 0, 0));
    y = nextCal.getUTCFullYear();
    mo = nextCal.getUTCMonth() + 1;
    d = nextCal.getUTCDate();
    const dow = nextCal.getUTCDay(); // 0=Sun, 6=Sat
    if (repeat === "weekdays" && (dow === 0 || dow === 6)) continue;
    const cand = formatWall(y, mo, d, hh, mm);
    const candMs = bucharestWallToUtcMs(cand);
    if (candMs !== null && candMs > afterMs) return cand;
  }
  const fb = bucharestParts(afterDate);
  const nextCal = new Date(Date.UTC(fb.year, fb.month - 1, fb.day + 1, 12, 0, 0));
  return formatWall(nextCal.getUTCFullYear(), nextCal.getUTCMonth() + 1, nextCal.getUTCDate(), hh, mm);
}

export interface RepeatedReminderResolution {
  action: "wait" | "fire_and_advance" | "missed_and_advance";
  /** Apariția cea mai recentă care trebuie anunțată (doar pentru fire_and_advance). */
  fireRemindAt?: string;
  /** Următoarea dată viitoare (> now) care se salvează pe memento. */
  nextRemindAt: string;
  /** Apariții mai vechi decât cea curentă care au fost sărite (rezumate într-un singur mesaj „ratat”). */
  missedOccurrences: string[];
}

/**
 * Rezolvă un memento repetat după o pauză sau la scadență:
 * - ia cea mai recentă apariție <= now;
 * - dacă are <= 24h, o anunță și programează următoarea dată (> now);
 * - aparițiile mai vechi se întorc în `missedOccurrences` ca să fie rezumate într-un singur mesaj „ratat”.
 * Exemplu: zilnic la 10:00, ultima dată 30 dec, trezire 1 ian la 10:05 →
 * anunță 1 ian 10:00, următoarea 2 ian 10:00, missedOccurrences = ["2026-12-30T10:00", "2026-12-31T10:00"].
 */
export function resolveRepeatedReminderSchedule(
  remindAt: string,
  repeat: "daily" | "weekdays",
  now: Date
): RepeatedReminderResolution {
  const nowMs = now.getTime();
  const parsed = parseWallParts(remindAt, now);
  const initialMs = bucharestWallToUtcMs(formatWall(parsed.y, parsed.mo, parsed.d, parsed.hh, parsed.mm));
  if (initialMs === null || initialMs > nowMs) {
    return { action: "wait", nextRemindAt: remindAt, missedOccurrences: [] };
  }

  let { y, mo, d } = parsed;
  const { hh, mm } = parsed;
  const pastOccurrences: Array<{ wall: string; ms: number }> = [];
  const startDow = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0)).getUTCDay();
  if (repeat === "daily" || (startDow !== 0 && startDow !== 6)) {
    pastOccurrences.push({ wall: formatWall(y, mo, d, hh, mm), ms: initialMs });
  }

  for (let i = 0; i < 4000; i++) {
    const nextCal = new Date(Date.UTC(y, mo - 1, d + 1, 12, 0, 0));
    y = nextCal.getUTCFullYear();
    mo = nextCal.getUTCMonth() + 1;
    d = nextCal.getUTCDate();
    const dow = nextCal.getUTCDay();
    if (repeat === "weekdays" && (dow === 0 || dow === 6)) continue;
    const cand = formatWall(y, mo, d, hh, mm);
    const candMs = bucharestWallToUtcMs(cand);
    if (candMs === null || candMs > nowMs) break;
    pastOccurrences.push({ wall: cand, ms: candMs });
  }

  const latest = pastOccurrences[pastOccurrences.length - 1];
  const nextRemindAt = nextReminderOccurrenceBucharest(latest ? latest.wall : remindAt, repeat, now);
  if (!latest) {
    return { action: "wait", nextRemindAt, missedOccurrences: [] };
  }

  const lateMin = Math.floor((nowMs - latest.ms) / 60_000);
  if (lateMin <= REMINDER_CATCHUP_MIN) {
    return {
      action: "fire_and_advance",
      fireRemindAt: latest.wall,
      nextRemindAt,
      missedOccurrences: pastOccurrences.slice(0, -1).map((x) => x.wall),
    };
  }

  return {
    action: "missed_and_advance",
    nextRemindAt,
    missedOccurrences: pastOccurrences.map((x) => x.wall),
  };
}

export interface LocalScheduleDecision {
  runLocalReminders: boolean;
  runLocalRoutines: boolean;
  pausedNotice: string;
}

/**
 * Decide ce poate rula local în browser:
 * - server confirmat "off" → totul local;
 * - server confirmat "on" → nimic local (doar serverul);
 * - server "unknown":
 *   - hint "0" → totul local imediat (fără așteptare);
 *   - hint lipsă (dispozitiv nou) → așteaptă serverul cel mult 10 s; dacă nu răspunde, rulează local;
 *   - hint "1" și server inaccesibil >= 2 min → memento-urile sună local, rutinele rămân pe pauză;
 *   - hint "1" sub 2 min → așteaptă serverul.
 */
export function decideLocalScheduleMode(input: {
  hint: "1" | "0" | null;
  serverStatus: "unknown" | "on" | "off";
  unreachableMs: number;
  serverUnreachable?: boolean;
}): LocalScheduleDecision {
  if (input.serverStatus === "off") {
    return { runLocalReminders: true, runLocalRoutines: true, pausedNotice: "" };
  }
  if (input.serverStatus === "on") {
    return { runLocalReminders: false, runLocalRoutines: false, pausedNotice: "" };
  }
  if (input.hint === "0") {
    return { runLocalReminders: true, runLocalRoutines: true, pausedNotice: "" };
  }
  if (input.hint === null) {
    if (input.serverUnreachable || input.unreachableMs >= BG_NEW_DEVICE_WAIT_MS) {
      return { runLocalReminders: true, runLocalRoutines: true, pausedNotice: "" };
    }
    return {
      runLocalReminders: false,
      runLocalRoutines: false,
      pausedNotice: "Aștept confirmarea de la server (cel mult 10 secunde) înainte de a rula local.",
    };
  }
  if (input.unreachableMs >= BG_FALLBACK_REMINDERS_AFTER_MS) {
    return {
      runLocalReminders: true,
      runLocalRoutines: false,
      pausedNotice:
        "Serverul nu răspunde de peste 2 minute — memento-urile sună local, iar rutinele rămân pe pauză.",
    };
  }
  return {
    runLocalReminders: false,
    runLocalRoutines: false,
    pausedNotice: "Aștept confirmarea de la server înainte de a rula rutinele și memento-urile.",
  };
}

export interface DueAlertItem {
  id: string;
  text: string;
  actionLabel?: string;
  actionPrompt?: string;
  openRoutinesResultId?: string;
  priority?: "reminder" | "normal";
}

/**
 * Adaugă alerte în coadă fără duplicate după `id`.
 * Memento-urile (`priority === "reminder"` sau id care începe cu `"rem-"`) au prioritate
 * față de alertele normale, fără să piardă niciun element deja aflat în coadă.
 */
export function enqueueDueAlerts(
  queue: DueAlertItem[],
  incoming: DueAlertItem | DueAlertItem[]
): DueAlertItem[] {
  const items = Array.isArray(incoming) ? incoming : [incoming];
  const seen = new Set(queue.map((a) => a.id));
  const next = [...queue];
  const newReminders: DueAlertItem[] = [];
  const newNormals: DueAlertItem[] = [];

  for (const raw of items) {
    if (!raw || !raw.id || seen.has(raw.id)) continue;
    seen.add(raw.id);
    const priority = raw.priority || (raw.id.startsWith("rem-") ? "reminder" : "normal");
    const item: DueAlertItem = { ...raw, priority };
    if (priority === "reminder") newReminders.push(item);
    else newNormals.push(item);
  }

  if (newReminders.length > 0) {
    const firstNormalIdx = next.findIndex((a) => a.priority !== "reminder");
    if (firstNormalIdx === -1) next.push(...newReminders);
    else next.splice(firstNormalIdx, 0, ...newReminders);
  }
  if (newNormals.length > 0) {
    next.push(...newNormals);
  }
  return next;
}

export function popDueAlert(queue: DueAlertItem[]): DueAlertItem[] {
  return queue.length > 0 ? queue.slice(1) : [];
}

/** Delay de reîncercare pentru citirea stării de la server: 15 s, 30 s, apoi 60 s. */
export function retryDelayForBgAttempt(attemptIndex: number): number {
  if (attemptIndex <= 0) return 15_000;
  if (attemptIndex === 1) return 30_000;
  return 60_000;
}

/**
 * Verifică dacă un prompt cere acțiuni cu efect extern / confirmare umană.
 * Nu conține nume proprii fixe și nu blochează simpla citire sau redactare internă de rapoarte/rezumate.
 * O cerere compusă care începe cu o citire dar include și o trimitere/ștergere/etc. așteaptă confirmarea.
 */
export function looksLikeSideEffectPrompt(prompt: string): string | null {
  const s = String(prompt || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // Trimitere / anunțare / mesaj către o persoană sau canal extern (pronume/nume generic, fără liste de nume fixe!)
  const sendVerb = /\b(trimite(?:-[a-z]+)?|expediaza(?:-[a-z]+)?|anunta(?:-[a-z]+)?|scrie(?:-[a-z]+)?|raspunde(?:-[a-z]+)?|da(?:-[a-z]+)?\s+mesaj|send)\b/;
  const directPronounRecipient =
    /\b(trimite|expediaza|anunta|scrie|raspunde|da)-(?:i|l|o|le)\b/.test(s) &&
    !/\b(da-i|da)\s+(un\s+)?(refresh|scroll|zoom|restart|exemplu)\b/.test(s);
  const recipientOrChannel = /\b(email\w*|e-mail\w*|mail\w*|mesaj\w*|whatsapp|sms|telegram|slack|lui|ei|lor|pe\s+[a-z]{2,}|catre|client\w*|coleg\w*|echip\w*|persoana|intarzii)\b/;
  const reportWriteOnly =
    /^\s*(scrie|scrie-mi|redacteaza|fa|fa-mi|genereaza|creeaza|rezuma)\s+(un\s+|o\s+)?(raport\w*|rezumat\w*|sinteza\w*|draft\w*|ciorna\w*|plan\w*|lista\w*)\b/.test(s) &&
    !/\b(apoi|si|dupa aceea)\s+(trimite|expediaza|anunta|publica|posteaza|sterge|elimina|plateste|achita|transfera|anuleaza|modifica)\b/.test(s) &&
    !/\b(catre|lui|ei|lor|whatsapp|telegram|slack|email|mail|sms)\b/.test(s) &&
    !directPronounRecipient;

  if (sendVerb.test(s) && (directPronounRecipient || recipientOrChannel.test(s)) && !reportWriteOnly) {
    return "Trimitere mesaj/notificare/document către o persoană sau canal extern — necesită confirmarea ta în aplicație.";
  }

  // Publicare / postare
  if (/\b(publica(?:-[a-z]+)?|posteaza(?:-[a-z]+)?|publish|post)\b/.test(s)) {
    return "Publicare conținut — necesită confirmarea ta în aplicație.";
  }

  // Ștergere date / fișiere
  if (
    /\b(sterge(?:-[a-z]+)?|elimina(?:-[a-z]+)?|goleste(?:-[a-z]+)?|delete|remove)\b/.test(s) &&
    /\b(fisier\w*|document\w*|folder\w*|email\w*|mail\w*|contact\w*|eveniment\w*|intalnir\w*|sedint\w*|calendar\w*|sheet\w*|tabel\w*|baza\w*|not\w*|sarcin\w*|task\w*|rutin\w*|mement\w*|mesaj\w*|foto\w*|poz\w*)\b/.test(s)
  ) {
    return "Ștergere date — necesită confirmarea ta în aplicație.";
  }

  // Anulare / reprogramare întâlniri
  if (
    /\b(anuleaza(?:-[a-z]+)?|reprogrameaza(?:-[a-z]+)?|muta(?:-[a-z]+)?)\b/.test(s) &&
    /\b(intalnir\w*|sedint\w*|eveniment\w*|programar\w*|apel\w*|rezervar\w*|comanda\b|abonament\w*)\b/.test(s)
  ) {
    return "Anulare/modificare programare sau întâlnire — necesită confirmarea ta în aplicație.";
  }

  // Acțiuni financiare (doar forme verbale — nu blochează „despre plata TVA” sau „ce comandă am de pregătit”)
  if (
    /\b(plateste(?:-[a-z]+)?|achita(?:-[a-z]+)?|transfera(?:-[a-z]+)?|cumpara(?:-[a-z]+)?|efectueaza\s+plata|fa\s+plata|emite\s+factura|pay)\b/.test(s) ||
    /\b(plaseaza|trimite)\s+(o\s+)?comand\w*\b/.test(s)
  ) {
    return "Acțiune financiară/plată — necesită confirmarea ta în aplicație.";
  }

  // Modificare cod
  if (/\b(modifica\s+cod\w*|pull request|commit|push|deploy|jules|rescrie\s+fisier\w*|editeaza\s+cod\w*)\b/.test(s)) {
    return "Modificare cod — necesită confirmarea ta în aplicație.";
  }

  return null;
}

export const ROUTINE_FIRED_KEYS_STORAGE = "ap_routine_fired_keys";
export const MAX_ROUTINE_FIRED_KEYS = 200;

export function makeRoutineFiredKey(id: string, dateIso: string, triggerTime: string): string {
  return `${id}|${dateIso}|${triggerTime}`;
}

/** Adaugă o cheie de rutină pornită și păstrează ultimele `max` (implicit 200) chei, fără duplicate. */
export function addRoutineFiredKey(
  existing: Iterable<string>,
  key: string,
  max = MAX_ROUTINE_FIRED_KEYS
): string[] {
  const out: string[] = [];
  for (const k of existing) {
    if (k && k !== key) out.push(k);
  }
  if (key) out.push(key);
  return out.length > max ? out.slice(out.length - max) : out;
}

export interface LocalRoutineLike {
  id: string;
  active?: boolean;
  triggerTime?: string;
  days?: string;
  lastRun?: string;
}

/** Verifică dacă o rutină trebuie pornită local acum, respectând cheia persistentă `id|dată|oră`. */
export function shouldFireLocalRoutine(
  rt: LocalRoutineLike,
  now: Date,
  firedKeys: ReadonlySet<string>
): { fire: boolean; fireKey: string; runTimestamp: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const runTimestamp = `${todayIso}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  if (!rt?.id || !rt.active || !rt.triggerTime) {
    return { fire: false, fireKey: "", runTimestamp };
  }
  const fireKey = makeRoutineFiredKey(rt.id, todayIso, rt.triggerTime);
  if (firedKeys.has(fireKey)) {
    return { fire: false, fireKey, runTimestamp };
  }
  if (rt.lastRun && rt.lastRun.startsWith(todayIso)) {
    return { fire: false, fireKey, runTimestamp };
  }
  const dayOfWeek = now.getDay();
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const matchesDay =
    rt.days === "Zilnic" ||
    (rt.days === "Luni-Vineri" && isWeekday) ||
    (rt.days === "Weekend" && isWeekend);
  if (!matchesDay) {
    return { fire: false, fireKey, runTimestamp };
  }
  const [hh, mm] = rt.triggerTime.split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) {
    return { fire: false, fireKey, runTimestamp };
  }
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = hh * 60 + mm;
  const inWindow = currentMinutes >= targetMinutes && currentMinutes <= targetMinutes + 15;
  return { fire: inWindow, fireKey, runTimestamp };
}

export type MergeItemSource = "server" | "local" | "merged_server" | "merged_local";

export interface MergeClientItemsInput<T extends { id: string }> {
  localItems: T[];
  localUpdatedAt: Record<string, number>;
  localTombstones?: Record<string, number>;
  /** Snapshot-ul JSON dinaintea cererii — detectează modificări/ștergeri locale făcute cât cererea era pe drum. */
  prevLocalSnapshots?: Map<string, string>;
  serverItems: Array<Partial<T> & { id: string; updatedAt?: number; scheduleSetAt?: number }>;
  serverTombstones?: Record<string, number>;
  kind: "routine" | "reminder";
  nowTs?: number;
}

export interface MergeClientItemsResult<T extends { id: string }> {
  items: T[];
  updatedAt: Record<string, number>;
  sources: Record<string, MergeItemSource>;
  deletedIds: string[];
  changed: boolean;
}

function pickNewerLastRun(a?: unknown, b?: unknown): string | undefined {
  const sa = typeof a === "string" && a.trim() ? a.trim() : undefined;
  const sb = typeof b === "string" && b.trim() ? b.trim() : undefined;
  if (sa && sb) return sa >= sb ? sa : sb;
  return sa || sb;
}

/**
 * Îmbină element cu element lista de pe server cu lista locală curentă:
 * - câștigă versiunea cu `updatedAt` mai mare;
 * - o modificare/ștergere locală făcută cât cererea era pe drum (detectată via `prevLocalSnapshots`) nu se pierde;
 * - `lastRun` rămâne mereu cel mai nou între local și server;
 * - pentru același `remindAt`, `fired: true` nu revine niciodată la `false`;
 * - elementele doar locale rămân dacă nu au fost șterse pe server;
 * - ștergerile (tombstones) de pe server se aplică în continuare.
 */
export function mergeClientItemsWithServer<T extends { id: string }>(
  input: MergeClientItemsInput<T>
): MergeClientItemsResult<T> {
  const nowTs = typeof input.nowTs === "number" ? input.nowTs : Date.now();
  const localById = new Map<string, T>();
  for (const item of input.localItems) {
    if (item?.id) localById.set(item.id, item);
  }

  const serverById = new Map<string, { clean: T; updatedAt: number }>();
  const orderedIds: string[] = [];
  const seenIds = new Set<string>();

  for (const raw of input.serverItems || []) {
    if (!raw?.id) continue;
    const { updatedAt: rawUpd, scheduleSetAt: _s, ...rest } = raw as Record<string, unknown>;
    const srvUpd = typeof rawUpd === "number" && Number.isFinite(rawUpd) ? rawUpd : 0;
    serverById.set(raw.id, { clean: rest as T, updatedAt: srvUpd });
    if (!seenIds.has(raw.id)) {
      seenIds.add(raw.id);
      orderedIds.push(raw.id);
    }
  }
  for (const local of input.localItems) {
    if (!local?.id || seenIds.has(local.id)) continue;
    seenIds.add(local.id);
    orderedIds.push(local.id);
  }

  const items: T[] = [];
  const updatedAt: Record<string, number> = {};
  const sources: Record<string, MergeItemSource> = {};
  const deletedIds: string[] = [];

  for (const id of orderedIds) {
    const local = localById.get(id);
    const serverEntry = serverById.get(id);
    const prevSnap = input.prevLocalSnapshots?.get(id);
    const baseLocalUpd = Number(input.localUpdatedAt?.[id] || 0);
    const localUncommittedEdit = Boolean(local && prevSnap !== undefined && prevSnap !== JSON.stringify(local));
    const localDeletedDuringFlight = Boolean(!local && prevSnap !== undefined);

    const localUpd = localUncommittedEdit ? Math.max(baseLocalUpd, nowTs) : baseLocalUpd;
    const srvDelTs = Number(input.serverTombstones?.[id] || 0);
    const locDelTs = Math.max(
      Number(input.localTombstones?.[id] || 0),
      localDeletedDuringFlight ? nowTs : 0
    );
    const delTs = Math.max(srvDelTs, locDelTs);

    if (local && !serverEntry) {
      if (delTs > 0 && delTs >= localUpd) {
        deletedIds.push(id);
        continue;
      }
      items.push(local);
      updatedAt[id] = localUpd;
      sources[id] = "local";
      continue;
    }

    if (!local && serverEntry) {
      if (delTs > 0 && delTs >= serverEntry.updatedAt) {
        deletedIds.push(id);
        continue;
      }
      items.push(serverEntry.clean);
      updatedAt[id] = serverEntry.updatedAt;
      sources[id] = "server";
      continue;
    }

    if (local && serverEntry) {
      const maxItemUpd = Math.max(localUpd, serverEntry.updatedAt);
      if (delTs > 0 && delTs >= maxItemUpd) {
        deletedIds.push(id);
        continue;
      }

      const localWins = localUpd > serverEntry.updatedAt;
      const mergedObj: Record<string, unknown> = localWins
        ? { ...(local as Record<string, unknown>) }
        : { ...(serverEntry.clean as Record<string, unknown>) };
      let tookMonotonicFromOther = false;

      if (input.kind === "routine") {
        const localLastRun = (local as Record<string, unknown>).lastRun;
        const srvLastRun = (serverEntry.clean as Record<string, unknown>).lastRun;
        const bestLastRun = pickNewerLastRun(localLastRun, srvLastRun);
        if (bestLastRun && mergedObj.lastRun !== bestLastRun) {
          mergedObj.lastRun = bestLastRun;
          tookMonotonicFromOther = true;
        }
      } else if (input.kind === "reminder") {
        const localRemindAt = String((local as Record<string, unknown>).remindAt || "").trim();
        const srvRemindAt = String((serverEntry.clean as Record<string, unknown>).remindAt || "").trim();
        if (localRemindAt && localRemindAt === srvRemindAt) {
          const anyFired =
            (local as Record<string, unknown>).fired === true ||
            (serverEntry.clean as Record<string, unknown>).fired === true;
          if (anyFired && mergedObj.fired !== true) {
            mergedObj.fired = true;
            tookMonotonicFromOther = true;
          }
        }
      }

      items.push(mergedObj as T);
      updatedAt[id] = maxItemUpd;
      if (localWins) {
        sources[id] = tookMonotonicFromOther ? "merged_local" : "local";
      } else {
        sources[id] = tookMonotonicFromOther ? "merged_server" : "server";
      }
    }
  }

  let changed = items.length !== input.localItems.length;
  if (!changed) {
    for (let i = 0; i < items.length; i++) {
      if (
        items[i].id !== input.localItems[i].id ||
        JSON.stringify(items[i]) !== JSON.stringify(input.localItems[i])
      ) {
        changed = true;
        break;
      }
    }
  }

  return {
    items: changed ? items : input.localItems,
    updatedAt,
    sources,
    deletedIds,
    changed,
  };
}

