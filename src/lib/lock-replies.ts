/** Notificările Aurei la care răspunzi și cu ecranul blocat, plus răspunsul la mesajele altora direct din notificarea lor. */
import type { PhoneNotification } from "../platform/native-bridge";
import type { AgentAction } from "./agent-types";
import { vibrateHaptic } from "./haptics";
import { foldText } from "./local-list";
import { recentPhoneNotifications } from "./phone-notifications";
import { matchPeople } from "./pick-match";

export interface LockReply {
  op: "yes" | "no" | "say" | "done";
  id: string;
  text: string;
  at: number;
}
/** Arată notificarea doar când aplicația nu e pe ecran. Vibrația o însoțește, nu o înlocuiește. */
export function notifyIfAway(kind: "confirm" | "answer", id: string, title: string, text: string): void {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    window.APNative?.lockNotify?.(kind, id, title.slice(0, 80), text.replace(/\*\*/g, "").slice(0, 1200));
    vibrateHaptic(kind === "confirm" ? "confirm" : "done", { dedupeKey: `${kind}:${id}` });
  }
}
export function takeLockReplies(now = Date.now()): LockReply[] {
  try {
    const v = JSON.parse(window.APNative?.takeLockReplies?.() || "[]");
    // Un „da” mai vechi de o oră nu mai pornește nimic.
    return (Array.isArray(v) ? v : []).filter((r) => typeof r?.op === "string" && (r.op !== "yes" || now - r.at < 3600_000));
  } catch {
    return [];
  }
}

/** Mesajele de la oameni, cel mai nou din fiecare conversație. */
export function peopleMessages(items = recentPhoneNotifications(48 * 3600_000)): PhoneNotification[] {
  const last = new Map<string, PhoneNotification>();
  for (const n of items) if ((n.reply || n.category === "msg") && n.title && n.text) last.set(`${n.pkg}|${foldText(n.title)}`, n);
  return [...last.values()].sort((a, b) => b.at - a.at);
}
const nameOf = (n: PhoneNotification) => n.title.replace(/\s*[(:].*$/, "");
export function findConversation(person: string, app = "", items = peopleMessages()): PhoneNotification[] {
  const can = items.filter((n) => n.reply && (!app || foldText(n.app).includes(foldText(app))));
  return matchPeople(can, person, nameOf);
}
/** Trimite răspunsul. Întoarce rezultatul cu ✓ sau ✗. */
export function replyToPerson(act: AgentAction): string {
  const text = String(act.value || "").trim();
  const found = findConversation(String(act.title || ""), String(act.to || ""));
  if (!text) return "✗ Spune-mi ce să răspund";
  if (!found.length) return `✗ Nu am un mesaj recent de la ${act.title} la care să pot răspunde din notificare`;
  if (found.length > 1) return `✗ Am mesaje de la mai mulți: ${found.slice(0, 4).map((n) => `${nameOf(n)} (${n.app})`).join(", ")}. Spune-mi care`;
  const why = window.APNative?.replyToNotification?.(found[0]!.key, text);
  if (why === undefined) return "✗ Pentru asta trebuie aplicația nouă de Android";
  return why ? `✗ ${why}` : `✓ Am răspuns lui ${nameOf(found[0]!)} pe ${found[0]!.app}`;
}

export function parseReplyCommand(raw: string): { reply: string; actions: AgentAction[] } | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog |aura,? )/, "");
  if (/^(?:citeste(?:-mi)?|ce|arata(?:-mi)?|am) mesaje(?:le)?(?: (?:noi|am|am primit|necitite|de pe telefon|noi am))*$/.test(t)) {
    const list = peopleMessages().slice(0, 6);
    return list.length ? { reply: list.map((n) => `${nameOf(n)}, pe ${n.app}: ${n.text}`).join("\n"), actions: [] } : null; // fără notificări, răspunde modelul
  }
  const m = /^\s*(?:te rog\s+|aura,?\s+)?r[aă]spunde(?:-i)?\s+(?:lui|la)?\s*(.{2,40}?)(?:\s+pe\s+(whatsapp|telegram|messenger|signal|sms|mesaje|instagram))?\s*(?::|,?\s+c[aă]\s|,\s)\s*(\S[\s\S]*)$/i.exec(raw);
  if (!m || !findConversation(m[1]!, m[2] || "").length) return null;
  const text = m[3]!.trim();
  return { reply: "", actions: [{ type: "phone_reply", title: m[1]!.trim(), to: m[2] || "", value: text.charAt(0).toUpperCase() + text.slice(1) }] };
}
