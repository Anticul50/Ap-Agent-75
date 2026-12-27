/** „Spune-mi când răspunde X”: urmărește e-mailul, WhatsApp-ul și notificările telefonului până apare mesajul. */
import { gmailFrom, googleConnected } from "./google-workspace";
import { foldText, localList, newId } from "./local-list";
import { matchPeople } from "./pick-match";
import { notificationsGranted, recentPhoneNotifications } from "./phone-notifications";
import { readWaInbox } from "./whatsapp";

export type WatchSource = "email" | "whatsapp" | "telefon";
export interface Found {
  id: string;
  source: WatchSource;
  from: string;
  text: string;
  at: number;
  /** Unde se răspunde: adresa de e-mail sau numărul. */
  replyTo?: string;
  subject?: string;
  accountEmail?: string;
}
export interface Watch {
  id: string;
  who: string;
  createdAt: number;
  updatedAt: string;
  done?: boolean;
  found?: Found;
}

export const watches = localList<Watch>("ap_watches_v1", 40, (w) => typeof w?.id === "string" && typeof w.who === "string");

export function parseWatchCommand(raw: string): string | null {
  const m = /^\s*(?:te rog\s+)?(?:spune-mi|anun[țtţ][ăa]-m[ăa]|zi-mi|s[ăa]-mi spui|avertizeaz[ăa]-m[ăa])\s+(?:imediat\s+)?(?:c[âa]nd|dac[ăa])\s+(?:[îi]mi\s+)?(?:r[ăa]spunde|scrie|(?:a\s+)?r[ăa]spuns|(?:a\s+)?scris)\s+(?:(?:[șs]i\s+)?(?:domnul|doamna)\s+)?(.+?)[\s.!?]*$/i.exec(raw);
  const who = m?.[1]?.replace(/\s+(?:pe (?:mail|e-?mail|whatsapp)|la (?:mail|e-?mail|mesaj)(?:ul)?)$/i, "").trim();
  return who && who.length >= 2 && who.split(/\s+/).length <= 5 ? who : null;
}

export function addWatch(who: string): { watch: Watch; existing: boolean } {
  const list = watches.get();
  const old = list.find((w) => !w.done && foldText(w.who) === foldText(who));
  if (old) return { watch: old, existing: true };
  const w: Watch = { id: newId(), who: who.trim().slice(0, 80), createdAt: Date.now(), updatedAt: new Date().toISOString() };
  watches.set([w, ...list]);
  return { watch: w, existing: false };
}

export function endWatch(id: string, found?: Found): void {
  watches.set(watches.get().map((w) => (w.id === id ? { ...w, done: true, found: found ?? w.found, updatedAt: new Date().toISOString() } : w)));
}

/** De unde se poate afla acum un răspuns. Gol = nu avem unde ne uita, iar utilizatorul trebuie să știe. */
export function watchSources(): WatchSource[] {
  return [...(googleConnected().connected ? ["email" as const] : []), ...(readWaInbox()?.ok ? ["whatsapp" as const] : []), ...(notificationsGranted() ? ["telefon" as const] : [])];
}

const samePerson = (who: string, name: string) => matchPeople([name], who, (x) => x).length > 0;

/** Primul mesaj venit de la persoana urmărită după ce s-a pornit urmărirea. */
export function findInMessages(w: Watch, items: Found[]): Found | null {
  const digits = w.who.replace(/\D/g, "");
  const hit = items
    .filter((m) => m.at > w.createdAt && (samePerson(w.who, m.from) || (digits.length >= 9 && String(m.replyTo || "").replace(/\D/g, "").endsWith(digits.slice(-9))) || (w.who.includes("@") && foldText(m.replyTo || "") === foldText(w.who))))
    .sort((a, b) => a.at - b.at);
  return hit[0] || null;
}

function localMessages(): Found[] {
  const wa = (readWaInbox()?.messages || [])
    .filter((m) => m.dir === "in")
    .map((m): Found => ({ id: m.id, source: "whatsapp", from: m.name || m.phone, text: m.text, at: m.at, replyTo: m.phone }));
  const phone = recentPhoneNotifications().map((n: any): Found => ({ id: String(n.id || n.key || `${n.title}-${n.at}`), source: "telefon", from: String(n.title || ""), text: String(n.text || ""), at: Number(n.at || n.time || 0) }));
  return [...wa, ...phone];
}

let mailAt = 0;
let running = false;
/** Verifică toate urmăririle deschise. E-mailul se întreabă cel mult o dată la 2 minute. */
export async function checkWatches(onFound: (w: Watch, f: Found) => void, now = Date.now()): Promise<void> {
  const open = watches.get().filter((w) => !w.done);
  if (!open.length || running) return;
  running = true;
  try {
    const local = localMessages();
    const askMail = googleConnected().connected && now - mailAt >= 120_000;
    if (askMail) mailAt = now;
    for (const w of open) {
      let f = findInMessages(w, local);
      if (!f && askMail) f = findInMessages(w, await gmailFrom(w.who, w.createdAt).catch(() => []));
      const still = watches.get().find((x) => x.id === w.id);
      if (!f || !still || still.done) continue; // oprită între timp
      endWatch(w.id, f);
      onFound(w, f);
    }
  } finally {
    running = false;
  }
}
