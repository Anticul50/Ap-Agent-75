/** Răspunsuri pregătite din timp: pentru mesajele la care nu ai răspuns, Aura scrie ciorna; trimiți tu. */
import { apiFetch } from "./access-key";
import { googleConnected, readGoogleCache, readMail, sendMail, type MailItem } from "./google-workspace";
import { localList, newId } from "./local-list";
import { readWaInbox, sendWhatsappBusiness, type WaInbox } from "./whatsapp";

export interface ReplyDraft {
  id: string;
  /** Mesajul la care răspunde (nu facem două ciorne la același mesaj). */
  messageId: string;
  channel: "email" | "whatsapp";
  name: string;
  to: string;
  subject?: string;
  incoming: string;
  text: string;
  at: number;
  state: "ready" | "sent" | "dismissed";
  threadId?: string;
  inReplyTo?: string;
  accountEmail?: string;
}
type Waiting = Omit<ReplyDraft, "id" | "text" | "at" | "state">;

export const replyDrafts = localList<ReplyDraft>("ap_reply_drafts_v1", 60, (d) => typeof d?.id === "string" && typeof d.text === "string");

const AUTOMATIC = /no-?reply|do-?not-?reply|newsletter|notific|mailer|bounce|marketing|promo|noutati|alert|automat|support@|billing|calendar-notification/i;

/** Oamenii care așteaptă un răspuns de la tine: ultimul mesaj e al lor, de cel mult 3 zile. */
export function waitingForMe(wa: WaInbox | null, mail: MailItem[], known: ReplyDraft[], now = Date.now()): Waiting[] {
  const seen = new Set(known.map((d) => d.messageId));
  const last = new Map<string, WaInbox["messages"][number]>();
  for (const m of [...(wa?.messages || [])].sort((a, b) => a.at - b.at)) last.set(m.phone, m);
  const recent = (at: number) => now - at < 3 * 86400_000;
  const chats = [...last.values()]
    .filter((m) => m.dir === "in" && now - m.at > 10 * 60_000 && recent(m.at) && m.text.trim().length > 3)
    .map((m): Waiting => ({ messageId: m.id, channel: "whatsapp", name: m.name || m.phone, to: m.phone, incoming: m.text }));
  const mails = mail
    .filter((m) => !AUTOMATIC.test(`${m.from} ${m.subject}`) && recent(Date.parse(m.date) || 0))
    .map((m): Waiting => ({ messageId: m.id, channel: "email", name: m.from.replace(/<.*>/, "").trim() || m.from, to: /<([^>]+)>/.exec(m.from)?.[1] || m.from, subject: m.subject, incoming: m.snippet, accountEmail: m.accountEmail }));
  return [...chats, ...mails].filter((x) => !seen.has(x.messageId));
}

/** Scrie ciorna pentru un mesaj. Aruncă o eroare clară când AI-ul sau plafonul nu permite. */
export async function writeDraft(w: Waiting): Promise<ReplyDraft> {
  let full: Waiting = w;
  if (w.channel === "email" && w.messageId) {
    const m = await readMail(w.messageId, w.accountEmail).catch(() => null);
    if (m) full = { ...w, incoming: m.text || w.incoming, threadId: m.threadId || undefined, inReplyTo: m.messageId || undefined, to: m.replyTo || w.to };
  }
  const res = await apiFetch("/api/reply-draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel: full.channel, name: full.name, subject: full.subject, incoming: full.incoming }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.text) throw new Error(data?.error || "Nu am putut scrie răspunsul.");
  const d: ReplyDraft = { ...full, incoming: full.incoming.slice(0, 600), id: newId(), text: data.text, at: Date.now(), state: "ready" };
  replyDrafts.set([d, ...replyDrafts.get().filter((x) => x.messageId !== d.messageId)]);
  return d;
}

let running: Promise<ReplyDraft[]> | null = null;
/** Pregătește cel mult `max` ciorne noi. */
export function prepareDrafts(max = 3): Promise<ReplyDraft[]> {
  return (running ??= (async () => {
    const out: ReplyDraft[] = [];
    const mail = googleConnected().connected ? readGoogleCache()?.mail || [] : [];
    for (const w of waitingForMe(readWaInbox(), mail, replyDrafts.get()).slice(0, max)) out.push(await writeDraft(w));
    return out;
  })().finally(() => (running = null)));
}

export const updateDraft = (id: string, p: Partial<ReplyDraft>) => replyDrafts.set(replyDrafts.get().map((d) => (d.id === id ? { ...d, ...p } : d)));

/** Trimite exact textul văzut de utilizator, după ce apasă „Trimite”. */
export async function sendDraft(d: ReplyDraft): Promise<void> {
  if (!d.text.trim()) throw new Error("Răspunsul e gol.");
  if (d.channel === "whatsapp") {
    const r = await sendWhatsappBusiness(d.to, d.text);
    if (!r.ok) throw new Error(r.error || "Mesajul nu a plecat.");
  } else {
    await sendMail({ to: d.to, subject: /^re:/i.test(d.subject || "") ? d.subject! : `Re: ${d.subject || ""}`.trim(), body: d.text, accountEmail: d.accountEmail, threadId: d.threadId, inReplyTo: d.inReplyTo });
  }
  updateDraft(d.id, { state: "sent" });
}
