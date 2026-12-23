/**
 * WhatsApp Business (API-ul oficial Meta, cu „coexistență”: numărul rămâne și în aplicația WhatsApp Business).
 *
 * Secrete (AI Studio → Settings → Secrets):
 *   WHATSAPP_TOKEN            cheia de acces (token permanent de la Meta sau de la furnizor)
 *   WHATSAPP_PHONE_NUMBER_ID  ID-ul numărului din WhatsApp Manager
 *   WHATSAPP_VERIFY_TOKEN     un cuvânt ales de tine, pus și la configurarea webhook-ului
 *   WHATSAPP_APP_SECRET       secretul aplicației Meta (verifică semnătura mesajelor primite)
 *   WHATSAPP_API_BASE         opțional; implicit https://graph.facebook.com/v21.0
 *
 * Reguli Meta: răspuns liber doar în 24 de ore de la ultimul mesaj primit de la persoana respectivă;
 * altfel e nevoie de un șablon aprobat. Mesajele trimise prin API se plătesc după tarifele Meta.
 */
import { matchPeople } from "./pick-match";
import crypto from "crypto";
import fs from "fs";
import { durableFile } from "./durable-data.server";

const file = durableFile("whatsapp.json", { reload: load });
const MAX = 300;
const WINDOW_MS = 24 * 3600_000;

export type WaMessage = { id: string; dir: "in" | "out"; phone: string; name?: string; text: string; at: number };
type Store = { messages: WaMessage[]; lastInbound: Record<string, number>; names: Record<string, string> };

let store: Store = { messages: [], lastInbound: {}, names: {} };
load();
function load() {
  try {
    const s = JSON.parse(fs.readFileSync(file.path, "utf8"));
    if (s && Array.isArray(s.messages)) store = { messages: s.messages, lastInbound: s.lastInbound || {}, names: s.names || {} };
  } catch {}
}

function save() {
  try {
    file.write(JSON.stringify(store));
  } catch (e) {
    console.warn("WhatsApp: nu am putut salva", e);
  }
}

export function waConfigured(): { ok: boolean; missing: string[]; webhook: boolean } {
  const missing = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"].filter((k) => !process.env[k]);
  const webhook = Boolean(process.env.WHATSAPP_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET);
  return { ok: missing.length === 0, missing, webhook };
}

export function waNormalize(raw: string): string | null {
  let d = String(raw || "").trim();
  const plus = d.startsWith("+");
  d = d.replace(/[^\d]/g, "");
  if (!d) return null;
  if (!plus) {
    if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0") && d.length === 10) d = `40${d.slice(1)}`;
    else if (d.length === 9 && d.startsWith("7")) d = `40${d}`;
  }
  return d.length >= 8 && d.length <= 15 ? d : null;
}

/** GET de verificare la configurarea webhook-ului în Meta. */
export function waVerify(query: any): string | null {
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!token) return null;
  if (query?.["hub.mode"] === "subscribe" && query?.["hub.verify_token"] === token) return String(query["hub.challenge"] || "");
  return null;
}

/** Verifică semnătura X-Hub-Signature-256 pe corpul brut. */
export function waSignatureOk(raw: Buffer | undefined, header: string | undefined): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !raw || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

function textOf(m: any): string {
  if (m?.type === "text") return String(m.text?.body || "");
  if (m?.type === "button") return String(m.button?.text || "");
  if (m?.type === "interactive") return String(m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "");
  if (m?.type === "location") return "[locație]";
  return `[${m?.type || "mesaj"}${m?.[m?.type]?.caption ? `: ${m[m.type].caption}` : ""}]`;
}

/** Procesează notificarea de la Meta: mesaje primite și (coexistență) mesaje trimise din aplicația de pe telefon. */
export function waIngest(body: any): number {
  let n = 0;
  for (const entry of body?.entry || []) {
    for (const ch of entry?.changes || []) {
      const v = ch?.value || {};
      for (const c of v.contacts || []) if (c?.wa_id && c?.profile?.name) store.names[c.wa_id] = String(c.profile.name).slice(0, 80);
      for (const m of v.messages || []) {
        if (!m?.id || store.messages.some((x) => x.id === m.id)) continue;
        const phone = String(m.from || "");
        const at = Number(m.timestamp) * 1000 || Date.now();
        store.messages.push({ id: m.id, dir: "in", phone, name: store.names[phone], text: textOf(m).slice(0, 2000), at });
        store.lastInbound[phone] = Math.max(store.lastInbound[phone] || 0, at);
        n++;
      }
      // Coexistență: ce scrii tu din aplicația WhatsApp Business vine ca „smb_message_echoes”.
      for (const m of v.message_echoes || []) {
        if (!m?.id || store.messages.some((x) => x.id === m.id)) continue;
        const phone = String(m.to || "");
        store.messages.push({ id: m.id, dir: "out", phone, name: store.names[phone], text: textOf(m).slice(0, 2000), at: Number(m.timestamp) * 1000 || Date.now() });
        n++;
      }
    }
  }
  if (n) {
    store.messages = store.messages.sort((a, b) => a.at - b.at).slice(-MAX);
    save();
  }
  return n;
}

export function waInbox(limit = 40) {
  const now = Date.now();
  return {
    ...waConfigured(),
    contacts: waContacts(),
    messages: store.messages.slice(-limit).map((m) => ({ ...m, name: m.name || store.names[m.phone] })),
    openWindows: Object.entries(store.lastInbound)
      .filter(([, t]) => now - t < WINDOW_MS)
      .map(([phone, t]) => ({ phone, name: store.names[phone], until: t + WINDOW_MS })),
  };
}

/** Caută numărul după nume (din cei care ți-au scris). */
export function waFindByName(name: string): { phone: string; name: string }[] {
  return matchPeople(waContacts(), name, (c) => c.name);
}

function waContacts() {
  return Object.entries(store.names).map(([phone, name]) => ({ phone, name }));
}

export async function waSend(toRaw: string, text: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const cfg = waConfigured();
  if (!cfg.ok) return { ok: false, error: `WhatsApp Business nu e legat (lipsesc: ${cfg.missing.join(", ")}).` };
  const found = waNormalize(toRaw) ? [] : waFindByName(toRaw);
  if (found.length > 1)
    return { ok: false, error: `Sunt mai mulți: ${found.map((c) => `${c.name} (+${c.phone})`).join(", ")}. Spune numele întreg sau numărul.` };
  const to = waNormalize(toRaw) || found[0]?.phone;
  if (!to) return { ok: false, error: `Nu am un număr pentru „${toRaw}”.` };
  const body = String(text || "").trim();
  if (!body) return { ok: false, error: "Mesajul e gol." };
  const last = store.lastInbound[to] || 0;
  if (Date.now() - last > WINDOW_MS)
    return {
      ok: false,
      error:
        "Regula WhatsApp: pot răspunde liber doar în 24 de ore de la ultimul mesaj primit de la persoana asta. Scrie-i din aplicația WhatsApp Business sau folosește un șablon aprobat.",
    };
  const base = process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v21.0";
  try {
    const r = await fetch(`${base}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4000), preview_url: false } }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: `WhatsApp a refuzat: ${j?.error?.message || r.status}` };
    const id = String(j?.messages?.[0]?.id || `out-${Date.now()}`);
    store.messages.push({ id, dir: "out", phone: to, name: store.names[to], text: body, at: Date.now() });
    store.messages = store.messages.slice(-MAX);
    save();
    return { ok: true, id };
  } catch (e: any) {
    return { ok: false, error: `Nu am putut contacta WhatsApp: ${e?.message || e}` };
  }
}
