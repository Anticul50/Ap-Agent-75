/**
 * Comenzi rapide FĂRĂ model (nivelul 1: determinist, instant, cost zero).
 *
 * Recunoaște fraze clare și le rezolvă direct în AP Agent:
 *   ceasul și data, „ce am azi”, „ce memento-uri am”, „notează …”, „amintește-mi … la HH:MM …”,
 *   „bifează …” / „am terminat …”.
 * Ce nu e sigur (lipsă oră, formulare ambiguă) NU e ghicit: merge la model, ca înainte.
 * Acțiunile trec prin aceeași poartă (action-policy) ca acțiunile propuse de model.
 */
import type { AgentAction, Reminder, Routine, Task } from "../lib/agent-types";
import type { CustomVoiceCommand } from "../lib/custom-voice-commands";
import { findMatchingCustomVoiceCommand } from "./custom-voice-matcher";
import { tryCalc, tryDate } from "./reflex-math";
import { parseHistoryCommand } from "../lib/chat-history";
import { parseReplyCommand } from "../lib/lock-replies";
import { parseSkillCommand } from "../lib/own-skills";
import { playGame } from "../lib/games";
import { parseSportCommand } from "../lib/sports";
import { parseOwnerCommand } from "../lib/voice-owner";
import { parseDiscussionCommand } from "../lib/discussion";
import { parseTeachCommand } from "../lib/taught-tasks";
import { parseUiCommand } from "../lib/ui-prefs";
import { parseVideoCommand } from "../lib/video";
import { parseAutonomyCommand } from "../lib/autonomy";
import { parseDeviceCommand } from "../lib/devices";
import { parseScreenCommand } from "../lib/dynamic-screen";
import { parseHandsCommand } from "../lib/hands";
import { parseHealCommand } from "../lib/self-heal";
import { parseThingCommand } from "../lib/things";
import { parsePhotoCommand } from "../lib/photos";
import { parsePhoneCommand } from "../lib/phone-controls";
import { parseTimerCommand } from "../lib/timers";
import { isUndoCommand } from "../lib/undo";
import { parseWatchCommand } from "../lib/watches";
import { parseThingVoiceCommand } from "../lib/things";
import { parseScreenVoiceCommand } from "../lib/dynamic-screen";

export interface QuickResult {
  reply: string;
  actions: AgentAction[];
  /** Pentru transparență: ce comandă a recunoscut. */
  command: string;
  /** Opțional: prompt delegat către model */
  dispatchedPrompt?: string;
  /** Opțional: navigare ecran */
  targetView?: string;
  /** Comanda personalizată identificată */
  customCommand?: CustomVoiceCommand;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .trim();

/** Partea din textul original care începe la aceeași poziție ca în varianta fără diacritice. */
function fromRaw(raw: string, foldedStart: number): string {
  const nfc = raw.normalize("NFC");
  return nfc.slice(Math.max(0, foldedStart));
}

const pad = (n: number) => String(n).padStart(2, "0");
const ZILE = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

function cleanTitle(s: string): string {
  const t = s.trim().replace(/^(?:că|ca|să|sa|:|-)\s+/i, "").replace(/[.!?]+$/, "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

function listTitles(items: string[], max = 5): string {
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  return shown.join("; ") + (more > 0 ? `; și încă ${more}` : "");
}

/** „mâine la 9”, „azi la 14:30”, „peste 30 de minute”, „peste 2 ore” -> Date (ora locală) sau null. */
export function parseWhen(text: string, now: Date): Date | null {
  const t = fold(text);

  // Relative minutes: "peste 15 minute", "in 30 de minute", "cu 20 de minute"
  const relMin = /\b(?:peste|in|cu)\s+(\d{1,3})\s*(?:de\s*)?min(?:ute)?\b/.exec(t);
  if (relMin) {
    const mins = Number(relMin[1]);
    if (mins > 0 && mins <= 1440) {
      return new Date(now.getTime() + mins * 60_000);
    }
  }

  // Relative hours: "peste o ora", "peste 2 ore", "in 3 ore"
  const relHr = /\b(?:peste|in)\s+(\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/.exec(t);
  if (relHr) {
    const val = relHr[1];
    const hrs = val === "o" ? 1 : val === "doua" ? 2 : val === "trei" ? 3 : Number(val);
    if (hrs > 0 && hrs <= 48) {
      return new Date(now.getTime() + hrs * 3600_000);
    }
  }

  const m = /\bla\s+(?:ora\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(dimineata|seara|dupa[-\s]?amiaza|noaptea)?/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  const part = m[3] || "";
  if ((part.startsWith("seara") || part.startsWith("dupa")) && h < 12) h += 12;
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(h, min);
  if (/\bpoimaine\b/.test(t)) d.setDate(d.getDate() + 2);
  else if (/\bmaine\b/.test(t)) d.setDate(d.getDate() + 1);
  else if (!/\b(?:azi|astazi|diseara)\b/.test(t) && d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

const localIso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

function describeWhen(d: Date, now: Date): string {
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((dayD - day0) / 86_400_000);
  const zi = diff === 0 ? "azi" : diff === 1 ? "mâine" : diff === 2 ? "poimâine" : `${ZILE[d.getDay()]}, ${d.getDate()} ${LUNI[d.getMonth()]}`;
  return `${zi} la ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function generateOperationalBriefing(ctx: {
  tasks: Task[];
  reminders: Reminder[];
  routines?: Routine[];
  now?: Date;
}): string {
  const now = ctx.now ?? new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const h = now.getHours();

  const greeting = h < 12 ? "Bună dimineața" : h < 18 ? "Bună ziua" : "Bună seara";
  const dateInfo = `Azi e ${ZILE[now.getDay()]}, ${now.getDate()} ${LUNI[now.getMonth()]}, ora ${pad(h)}:${pad(now.getMinutes())}.`;

  const openTasks = ctx.tasks.filter((x) => !x.completed);
  const blockedTasks = openTasks.filter((x) => x.status === "Blocată");
  const highTasks = openTasks.filter((x) => x.priority === "ridicată" && x.status !== "Blocată");

  const todayReminders = ctx.reminders
    .filter((r) => r.active && !r.fired && (r.repeat !== "once" || String(r.remindAt).startsWith(today)))
    .sort((a, b) => String(a.remindAt).localeCompare(String(b.remindAt)));

  const activeRoutines = (ctx.routines || []).filter((r) => r.active);

  const sentences: string[] = [`${greeting}! ${dateInfo}`];

  if (blockedTasks.length > 0) {
    sentences.push(
      `Atenție: ai ${blockedTasks.length} ${blockedTasks.length === 1 ? "sarcină blocată" : "sarcini blocate"}: ${listTitles(blockedTasks.map((t) => t.title), 3)}.`
    );
  }

  if (highTasks.length > 0) {
    sentences.push(
      `Priorități pe azi: ${listTitles(highTasks.map((t) => t.title), 4)}.`
    );
  } else if (openTasks.length > 0) {
    sentences.push(
      `Ai ${openTasks.length} ${openTasks.length === 1 ? "sarcină deschisă" : "sarcini deschise"}: ${listTitles(openTasks.map((t) => t.title), 3)}.`
    );
  } else {
    sentences.push("Toate sarcinile din lista ta sunt finalizate.");
  }

  if (todayReminders.length > 0) {
    sentences.push(
      `Memento-uri azi: ${listTitles(todayReminders.map((r) => `${String(r.remindAt).slice(11, 16) || "activ"} ${r.title}`), 3)}.`
    );
  }

  if (activeRoutines.length > 0) {
    sentences.push(
      `Rutine active: ${listTitles(activeRoutines.map((r) => `${r.triggerTime} ${r.title}`), 3)}.`
    );
  }

  sentences.push("Sunt pregătit pentru noile tale instrucțiuni.");
  return sentences.join(" ");
}

export function tryQuickCommand(
  input: string,
  ctx: {
    tasks?: Task[];
    reminders?: Reminder[];
    calendarEvents?: any[];
    routines?: Routine[];
    customCommands?: CustomVoiceCommand[];
    now?: Date;
    hasAttachments?: boolean;
  }
): QuickResult | null {
  if (ctx.hasAttachments) return null;
  const raw = String(input || "").trim();
  if (!raw || raw.length > 240) return null;
  const now = ctx.now ?? new Date();
  const t = fold(raw);
  const tasks = ctx.tasks || [];
  const reminders = ctx.reminders || [];

  // Treburile învățate: începutul și sfârșitul lecției, apoi numele treburii
  const teach = parseTeachCommand(raw);
  if (teach) return { reply: "", actions: [teach], command: "treabă învățată" };

  // 0. Verificare comenzi vocale personalizate configurate de utilizator
  if (ctx.customCommands && ctx.customCommands.length > 0) {
    const customMatch = findMatchingCustomVoiceCommand(raw, ctx.customCommands);
    if (customMatch) {
      const actions: AgentAction[] = [];
      const payload = customMatch.resolvedAction.payload;

      if (payload.taskTitle) {
        actions.push({
          type: "add_task",
          title: payload.taskTitle,
          category: payload.taskCategory || "Personal",
          priority: payload.taskPriority || "medie",
        });
      }

      if (payload.reminderMinutes && payload.reminderMinutes > 0) {
        const remDate = new Date(now.getTime() + payload.reminderMinutes * 60_000);
        actions.push({
          type: "add_reminder",
          title: payload.reminderTitle || `Memento: ${customMatch.command.title}`,
          remindAt: localIso(remDate),
          repeat: "once",
        });
      }

      const reply =
        payload.speakText ||
        (payload.prompt
          ? `Execut comanda personalizată „${customMatch.command.title}”...`
          : `Am executat comanda „${customMatch.command.title}”.`);

      return {
        reply,
        actions,
        command: `personalizată: ${customMatch.command.title}`,
        dispatchedPrompt: payload.prompt,
        targetView: payload.targetView,
        customCommand: customMatch.command,
      };
    }
  }

  // Ceasul și data
  if (/^(?:cat e ceasul|ce ora e|ce ora este|cat este ceasul|spune-mi ora)\b/.test(t)) {
    return { reply: `Este ${pad(now.getHours())}:${pad(now.getMinutes())}.`, actions: [], command: "ora" };
  }
  if (/^(?:ce (?:data|zi) e(?:ste)? (?:azi|astazi)|in ce data suntem|ce data avem)\b/.test(t)) {
    return {
      reply: `Azi e ${ZILE[now.getDay()]}, ${now.getDate()} ${LUNI[now.getMonth()]} ${now.getFullYear()}.`,
      actions: [],
      command: "data",
    };
  }

  // Anulare, cronometre și „Spune-mi când răspunde X”: răspunsul vine din rezultatul acțiunii
  if (isUndoCommand(t)) return { reply: "", actions: [{ type: "undo_last" }], command: "anulare" };
  const direct = parseAutonomyCommand(raw) || parseDeviceCommand(raw) || parsePhotoCommand(raw) || parseHandsCommand(raw);
  if (direct) return { reply: "", actions: [direct], command: direct.type.replace("_", " ") };
  const old = parseHistoryCommand(raw) || parseSkillCommand(raw);
  if (old) return { reply: "", actions: [old], command: old.type === "skill_learn" ? "ce am învățat" : "discuții vechi" };
  const own = parseThingCommand(raw) || parseScreenCommand(raw) || parseHealCommand(raw);
  if (own) return { reply: "", actions: [own], command: own.type === "screen_make" ? "ecran" : own.type === "self_heal_analyze" ? "ce am greșit" : "lucrurile mele" };
  const answer = parseReplyCommand(raw);
  if (answer) return { ...answer, command: "mesajele de pe telefon" };
  const game = playGame(raw);
  if (game) return { reply: game, actions: [], command: "joc sau glumă" };
  const owner = parseOwnerCommand(raw);
  if (owner) return { reply: "", actions: [owner], command: "vocea ta" };
  const sport = parseSportCommand(raw);
  if (sport) return { reply: "", actions: [sport], command: "sport" };
  const timer = parseTimerCommand(raw);
  if (timer) return { reply: "", actions: [timer.op === "start" ? { type: "timer_start", value: timer.seconds ? String(timer.seconds) : "", title: timer.label } : { type: timer.op === "stop" ? "timer_stop" : "timer_read" }], command: "cronometru" };
  const talk = parseDiscussionCommand(raw);
  if (talk) return { reply: "", actions: [{ type: "discussion", value: talk }], command: "ascultă discuția" };
  const ui = parseUiCommand(raw);
  if (ui) return { reply: "", actions: [ui], command: "aspect" };
  const video = parseVideoCommand(raw);
  if (video) return { reply: "", actions: [video], command: "video" };
  const phone = parsePhoneCommand(raw);
  if (phone) return { reply: "", actions: [phone], command: "telefon" };
  const site = /^(?:te rog )?(?:verifica|auditeaza|fa (?:o )?(?:oferta|audit(?:ul)?) (?:pentru|la|de accesibilitate (?:pentru|la)))\s+(?:site(?:-?ul)?\s+)?((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?)(?: (?:si|și) fa(?:-mi)? oferta)?$/.exec(raw.trim().toLowerCase().replace(/[.!?]+$/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  if (site) return { reply: "", actions: [{ type: "site_offer", value: site[1] }], command: "audit și ofertă" };
  if (/^(?:te rog )?(?:trece|pune|adauga|baga) bonul (?:la|in) (?:cheltuieli|evidenta)$/.test(t)) return { reply: "", actions: [{ type: "receipt_scan" }], command: "bon" };
  const who = parseWatchCommand(raw);
  if (who) return { reply: "", actions: [{ type: "watch_add", title: who }], command: "urmărire" };
  if (/^(?:pregateste|scrie|fa)(?:-mi)? (?:raspunsuri|ciorne)(?:le)?(?: la (?:mesaje|mailuri|emailuri))?$/.test(t)) return { reply: "", actions: [{ type: "reply_drafts" }], command: "ciorne" };

  const screenCmd = parseScreenVoiceCommand(raw);
  if (screenCmd) return { reply: screenCmd.reply, actions: [screenCmd.action], command: "ecran făcut pe loc" };

  const thingCmd = parseThingVoiceCommand(raw);
  if (thingCmd) return { reply: thingCmd.reply, actions: thingCmd.action ? [thingCmd.action] : [], command: "lucrurile mele" };

  // Calcule și date, exacte, fără model
  const dateReply = tryDate(t, now);
  if (dateReply) return { reply: dateReply, actions: [], command: "dată" };
  const calc = tryCalc(t);
  if (calc) return { reply: calc.reply, actions: [], command: "calcul" };

  // 1. Citește calendarul / Evenimente viitoare
  if (
    /^(?:ce am in calendar|ce evenimente am in calendar|ce evenimente am azi|ce evenimente am maine|ce intalniri am|ce sedinte am|citeste calendarul|citeste-mi calendarul|arata-mi calendarul|spune-mi calendarul|orarul meu)\b/.test(
      t
    )
  ) {
    const events = Array.isArray(ctx.calendarEvents) ? ctx.calendarEvents : [];
    const isToday = /\b(?:azi|astazi)\b/.test(t);
    const isTomorrow = /\b(?:maine|mâine)\b/.test(t);
    const targetDay = new Date(now);
    if (isTomorrow) targetDay.setDate(targetDay.getDate() + 1);
    const dayPrefix = `${targetDay.getFullYear()}-${pad(targetDay.getMonth() + 1)}-${pad(targetDay.getDate())}`;

    const filtered = events.filter((ev: any) => {
      const dStr = String(ev.startIso || ev.start?.dateTime || ev.start?.date || "");
      if (isToday || isTomorrow) return dStr.startsWith(dayPrefix);
      return true;
    });

    if (filtered.length === 0) {
      const dayLabel = isToday ? "pentru azi" : isTomorrow ? "pentru mâine" : "programate";
      return {
        reply: `Nu ai niciun eveniment în calendar ${dayLabel}.`,
        actions: [{ type: "read_calendar_events" as const }],
        command: "calendar_read",
      };
    }

    const eventList = filtered
      .slice(0, 5)
      .map((ev: any) => {
        const dStr = String(ev.startIso || ev.start?.dateTime || "");
        const timePart = dStr.includes("T") ? dStr.split("T")[1]?.slice(0, 5) : "";
        const loc = ev.location ? ` la ${ev.location}` : "";
        return `${timePart ? `la ${timePart} ` : ""}„${ev.title || ev.summary || "Eveniment"}”${loc}`;
      })
      .join("; ");

    return {
      reply: `Ai ${filtered.length} ${filtered.length === 1 ? "eveniment" : "evenimente"} în calendar: ${eventList}.`,
      actions: [{ type: "read_calendar_events" as const }],
      command: "calendar_read",
    };
  }

  // 2. Creează / Adaugă eveniment în calendar: „adaugă în calendar Ședință Proiect mâine la 10:00”, „pune o întâlnire în calendar cu Ion vineri la 14:00”
  const calCreateM =
    /^(?:adauga|pune|creeaza|programeaza|noteaza)\s+(?:o\s+intalnire|o\s+sedinta|un\s+eveniment)?\s*in calendar\s+(.+)$/.exec(t) ||
    /^(?:programeaza|adauga)\s+in calendar\s+(.+)$/.exec(t) ||
    /^(?:creeaza|adauga|pune)\s+(?:un\s+)?eveniment\s+in calendar\s+(.+)$/.exec(t);
  if (calCreateM) {
    const restRaw = fromRaw(raw, t.length - calCreateM[1]!.length);
    const when = parseWhen(restRaw, now);
    if (when) {
      const title = cleanTitle(
        restRaw
          .replace(/\b(?:azi|astăzi|astazi|mâine|maine|poimâine|poimaine|diseară|diseara)\b/gi, " ")
          .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:dimineața|dimineata|seara|după[-\s]?amiaza|dupa[-\s]?amiaza|noaptea)?/gi, " ")
          .replace(/\b(?:peste|in)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
          .replace(/\b(?:peste|in)\s+(?:\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/gi, " ")
          .replace(/\s+/g, " ")
          .trim()
          .replace(/^(?:să|sa|că|ca)\s+/i, "")
      );
      if (title && title.length >= 2) {
        const startIso = localIso(when);
        const endWhen = new Date(when.getTime() + 60 * 60_000);
        const endIso = localIso(endWhen);
        return {
          reply: `Am programat în calendar: „${title}”, ${describeWhen(when, now)}.`,
          actions: [
            {
              type: "create_calendar_event",
              title,
              startIso,
              endIso,
            } as AgentAction,
          ],
          command: "calendar_create",
        };
      }
    }
  }

  // 3. Editează / Modifică / Reprogramează eveniment în calendar: „modifică evenimentul Ședință Proiect la ora 16:00”
  const calEditM = /^(?:modifica|reprogrameaza|muta|schimba)\s+(?:evenimentul|intalnirea|sedinta)(?:\s+din calendar)?\s+(.+)$/.exec(t);
  if (calEditM) {
    const restRaw = fromRaw(raw, t.length - calEditM[1]!.length);
    const when = parseWhen(restRaw, now);
    const query = cleanTitle(
      restRaw
        .replace(/\b(?:azi|astăzi|astazi|mâine|maine|poimâine|poimaine|diseară|diseara)\b/gi, " ")
        .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:dimineața|dimineata|seara|după[-\s]?amiaza|dupa[-\s]?amiaza|noaptea)?/gi, " ")
        .replace(/\b(?:peste|in)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
        .replace(/\b(?:peste|in)\s+(?:\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
    );
    if (query && when) {
      const startIso = localIso(when);
      const endIso = localIso(new Date(when.getTime() + 60 * 60_000));
      return {
        reply: `Am reprogramat evenimentul „${query}” pentru ${describeWhen(when, now)}.`,
        actions: [
          {
            type: "edit_calendar_event",
            title: query,
            query,
            startIso,
            endIso,
          } as AgentAction,
        ],
        command: "calendar_edit",
      };
    }
  }

  // 4. Editează / Modifică / Amână memento: „modifică mementoul raport la ora 18:00”, „amână mementoul raport cu 15 minute”
  const remEditM = /^(?:modifica|reprogrameaza|muta|schimba|amana)\s+(?:mementoul|alarma)\s+(.+)$/.exec(t);
  if (remEditM) {
    const restRaw = fromRaw(raw, t.length - remEditM[1]!.length);
    let when = parseWhen(restRaw, now);
    const delayM = /\b(?:cu|peste)\s+(\d{1,3})\s*(?:de\s*)?min(?:ute)?\b/.exec(fold(restRaw));
    if (delayM && !when) {
      when = new Date(now.getTime() + Number(delayM[1]) * 60_000);
    }
    const query = cleanTitle(
      restRaw
        .replace(/\b(?:cu|peste)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
        .replace(/\b(?:azi|astăzi|astazi|mâine|maine|poimâine|poimaine|diseară|diseara)\b/gi, " ")
        .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:dimineața|dimineata|seara|după[-\s]?amiaza|dupa[-\s]?amiaza|noaptea)?/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
    );
    if (query && when) {
      return {
        reply: `Am reprogramat mementoul „${query}” pentru ${describeWhen(when, now)}.`,
        actions: [
          {
            type: "edit_reminder",
            title: query,
            query,
            remindAt: localIso(when),
          } as AgentAction,
        ],
        command: "memento_edit",
      };
    }
  }

  // Briefing operațional și sinteza zilei
  if (
    /^(?:briefing(?:ul)?|fa-mi briefingul|fa un briefing|fă-mi briefingul|briefing de dimineata|briefing de dimineață|sinteza zilei|sinteza de azi|rezumat operational|rezumat operațional|status operational|status operațional|raport rapid|ce avem azi de facut)\b/.test(
      t
    )
  ) {
    const reply = generateOperationalBriefing({
      tasks,
      reminders,
      routines: ctx.routines,
      now,
    });
    return { reply, actions: [], command: "briefing" };
  }

  // Adaugă / programează rutină determinist: „adaugă rutină Sinteză seară la 19:30”
  const routM = /^(?:adauga|creeaza|seteaza|programeaza) (?:o )?rutina\s+(.+?)\s+la\s+(\d{1,2})[:.](\d{2})$/.exec(t);
  if (routM) {
    const h = Number(routM[2]);
    const m = Number(routM[3]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      const titleStart = t.indexOf(routM[1]!);
      const rawTitle = titleStart >= 0 ? raw.slice(titleStart, titleStart + routM[1]!.length) : routM[1]!;
      const title = cleanTitle(rawTitle);
      if (title.length >= 2) {
        const triggerTime = `${pad(h)}:${pad(m)}`;
        return {
          reply: `Am setat rutina „${title}”, zilnic la ora ${triggerTime}.`,
          actions: [
            {
              type: "add_routine",
              title,
              triggerTime,
              days: "Zilnic",
              prompt: `Execută rutina: ${title}`,
            } as AgentAction,
          ],
          command: "rutină",
        };
      }
    }
  }

  // Ce am azi / sarcini deschise
  if (/^(?:ce am (?:de facut )?(?:azi|astazi)|ce am pe azi|ce sarcini am|ce am de facut|ce am pe lista)\b/.test(t)) {
    const open = tasks.filter((x) => !x.completed);
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const rem = reminders
      .filter((r) => r.active && !r.fired && (r.repeat !== "once" || String(r.remindAt).startsWith(today)))
      .sort((a, b) => String(a.remindAt).localeCompare(String(b.remindAt)));
    const parts: string[] = [];
    parts.push(open.length ? `Ai ${open.length} ${open.length === 1 ? "sarcină deschisă" : "sarcini deschise"}: ${listTitles(open.map((x) => x.title))}.` : "Nu ai sarcini deschise.");
    if (rem.length) parts.push(`Memento-uri azi: ${listTitles(rem.map((r) => `${String(r.remindAt).slice(11, 16) || "zilnic"} ${r.title}`))}.`);
    return { reply: parts.join(" "), actions: [], command: "ce am azi" };
  }

  // 5. Citește mementouri active
  if (/^(?:ce memento-?uri am|ce reminder-?e am|ce alarme am|citeste-mi mementourile|citeste mementourile|spune-mi mementourile|ce amintiri am programate)\b/.test(t)) {
    const rem = reminders.filter((r) => r.active && !r.fired);
    return {
      reply: rem.length
        ? `Ai ${rem.length} ${rem.length === 1 ? "memento activ" : "memento-uri active"}: ${listTitles(rem.map((r) => `„${r.title}” (${String(r.remindAt).replace("T", " ")})`))}.`
        : "Nu ai niciun memento activ programat în acest moment.",
      actions: [{ type: "read_reminders" as const }],
      command: "memento-uri",
    };
  }

  // Amintește-mi … la HH(:MM) … (fără oră -> la model, nu ghicim)
  const remM = /^(?:aminteste-mi|adu-mi aminte|pune(?:-mi)? (?:un )?memento)\s+(.+)$/.exec(t);
  if (remM) {
    const restRaw = fromRaw(raw, t.length - remM[1]!.length);
    const when = parseWhen(restRaw, now);
    if (!when) return null;
    const title = cleanTitle(
      restRaw
        .replace(/\b(?:azi|astăzi|astazi|mâine|maine|poimâine|poimaine|diseară|diseara)\b/gi, " ")
        .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:dimineața|dimineata|seara|după[-\s]?amiaza|dupa[-\s]?amiaza|noaptea)?/gi, " ")
        .replace(/\b(?:peste|in)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
        .replace(/\b(?:peste|in)\s+(?:\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^(?:să|sa|că|ca)\s+/i, "")
    );
    if (!title || title.length < 2) return null;
    return {
      reply: `Notez memento: „${title}”, ${describeWhen(when, now)}.`,
      actions: [{ type: "add_reminder", title, remindAt: localIso(when), repeat: "once" } as AgentAction],
      command: "memento",
    };
  }

  // Notează / adaugă sarcina
  const noteM = /^(?:noteaza|noteaza-ti|adauga (?:sarcina|pe lista|la lista|task-ul|taskul)|pune pe lista|trece pe lista)\s*(?:ca|sa|:)?\s+(.+)$/.exec(t);
  if (noteM) {
    // Titlul din textul original (cu diacritice): partea de după verb.
    const title = cleanTitle(fromRaw(raw, t.length - noteM[1]!.length));
    if (!title || title.length < 2) return null;
    return {
      reply: `Notat: „${title}”.`,
      actions: [{ type: "add_task", title, category: "Personal", priority: "medie" } as AgentAction],
      command: "notează",
    };
  }

  // Bifează / am terminat
  const doneM = /^(?:bifeaza|marcheaza ca (?:facut|terminat)|am terminat(?: cu)?|gata cu|am facut)\s+(.+)$/.exec(t);
  if (doneM) {
    const q = doneM[1]!.replace(/^(?:sarcina|task-ul|taskul)\s+/, "");
    const matches = tasks.filter((x) => !x.completed && fold(x.title).includes(q));
    if (matches.length !== 1) return null; // 0 sau mai multe: decide modelul / poarta de confirmare
    return {
      reply: `Bifez: „${matches[0]!.title}”.`,
      actions: [{ type: "complete_task", title: matches[0]!.title } as AgentAction],
      command: "bifează",
    };
  }

  return null;
}
