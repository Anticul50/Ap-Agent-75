/**
 * Comenzi rapide FĂRĂ model (nivelul 1: determinist, instant, cost zero).
 *
 * Recunoaște fraze clare și le rezolvă direct în AP Agent:
 *   ceasul și data, „ce am azi”, „ce memento-uri am”, „notează …”, „amintește-mi … la HH:MM …”,
 *   „bifează …” / „am terminat …”.
 * Ce nu e sigur (lipsă oră, formulare ambiguă) NU e ghicit: merge la model, ca înainte.
 * Acțiunile trec prin aceeași poartă (action-policy) ca acțiunile propuse de model.
 */
import type { AgentAction, Reminder, Task } from "../lib/agent-types";

export interface QuickResult {
  reply: string;
  actions: AgentAction[];
  /** Pentru transparență: ce comandă a recunoscut. */
  command: string;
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

/** „mâine la 9”, „azi la 14:30”, „la 7 seara”, „poimâine la 10” -> Date (ora locală) sau null. */
export function parseWhen(text: string, now: Date): Date | null {
  const t = fold(text);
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

export function tryQuickCommand(
  input: string,
  ctx: { tasks: Task[]; reminders: Reminder[]; now?: Date; hasAttachments?: boolean }
): QuickResult | null {
  if (ctx.hasAttachments) return null;
  const raw = String(input || "").trim();
  if (!raw || raw.length > 220) return null;
  const now = ctx.now ?? new Date();
  const t = fold(raw);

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

  // Ce am azi / sarcini deschise
  if (/^(?:ce am (?:de facut )?(?:azi|astazi)|ce am pe azi|ce sarcini am|ce am de facut|ce am pe lista)\b/.test(t)) {
    const open = ctx.tasks.filter((x) => !x.completed);
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const rem = ctx.reminders
      .filter((r) => r.active && !r.fired && (r.repeat !== "once" || String(r.remindAt).startsWith(today)))
      .sort((a, b) => String(a.remindAt).localeCompare(String(b.remindAt)));
    const parts: string[] = [];
    parts.push(open.length ? `Ai ${open.length} ${open.length === 1 ? "sarcină deschisă" : "sarcini deschise"}: ${listTitles(open.map((x) => x.title))}.` : "Nu ai sarcini deschise.");
    if (rem.length) parts.push(`Memento-uri azi: ${listTitles(rem.map((r) => `${String(r.remindAt).slice(11, 16) || "zilnic"} ${r.title}`))}.`);
    return { reply: parts.join(" "), actions: [], command: "ce am azi" };
  }

  if (/^(?:ce memento-?uri am|ce reminder-?e am|ce amintiri am programate)\b/.test(t)) {
    const rem = ctx.reminders.filter((r) => r.active && !r.fired);
    return {
      reply: rem.length ? `Ai ${rem.length} memento-uri: ${listTitles(rem.map((r) => `${r.title} (${String(r.remindAt).replace("T", " ")})`))}.` : "Nu ai memento-uri active.",
      actions: [],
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
    const matches = ctx.tasks.filter((x) => !x.completed && fold(x.title).includes(q));
    if (matches.length !== 1) return null; // 0 sau mai multe: decide modelul / poarta de confirmare
    return {
      reply: `Bifez: „${matches[0]!.title}”.`,
      actions: [{ type: "complete_task", title: matches[0]!.title } as AgentAction],
      command: "bifează",
    };
  }

  return null;
}
