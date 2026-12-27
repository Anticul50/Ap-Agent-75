/**
 * Telegram în ambele sensuri: îi scrii botului (sau îi trimiți un vocal) și îți răspunde Aura.
 * - Vorbește numai cu tine: orice alt chat decât TELEGRAM_CHAT_ID este ignorat.
 * - Mesajul vine prin webhook, verificat cu un secret făcut din codul botului; nu mai pui altă parolă.
 * - Acțiunile (sarcini, mementouri, trimiteri) se fac în aplicație, cu regulile ei; aici doar se pun la rând.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import type { Request, Response } from "express";
import { durableFile } from "../lib/durable-data.server";
import type { AgentAction } from "../lib/agent-types";
import { assertSafePublicHttpsUrl } from "./ap-connector-universal";

export interface TgEntry {
  id: string;
  at: number;
  text: string;
  reply: string;
  voice?: boolean;
  /** A ajuns în aplicație. */
  taken?: boolean;
  actions: AgentAction[];
}
export interface TgDeps {
  runTurn: (message: string, history: Array<{ role: string; text: string }>) => Promise<{ reply: string; actions: AgentAction[] }>;
  transcribe: (audio: Buffer, mime: string, seconds: number) => Promise<string>;
  fetch: typeof fetch;
}

const token = () => (process.env.TELEGRAM_BOT_TOKEN || "").trim();
const chatId = () => (process.env.TELEGRAM_CHAT_ID || "").trim();
export const webhookSecret = (t = token()) => crypto.createHmac("sha256", t).update("ap-telegram-webhook").digest("hex");

const file = durableFile("telegram-chat.json", { reload: () => load() });
let state: { seen: number[]; entries: TgEntry[]; url?: string } = { seen: [], entries: [] };
function load(): void {
  try {
    const v = JSON.parse(fs.readFileSync(file.path, "utf8"));
    state = { seen: Array.isArray(v?.seen) ? v.seen : [], entries: Array.isArray(v?.entries) ? v.entries : [], url: v?.url };
  } catch {
    /* prima pornire */
  }
}
load();
const save = () => file.write(JSON.stringify(state));

async function api(method: string, body: object, f: typeof fetch): Promise<any> {
  const res = await f(`https://api.telegram.org/bot${token()}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  const j: any = await res.json().catch(() => null);
  if (!j?.ok) throw new Error(`Telegram: ${j?.description || `eroare ${res.status}`}`);
  return j.result;
}
const say = async (to: number | string, text: string, f: typeof fetch) => {
  for (let i = 0; i < text.length && i < 12_000; i += 4000) await api("sendMessage", { chat_id: to, text: text.slice(i, i + 4000) }, f);
};

/** Leagă botul de adresa aplicației publicate. */
export async function connectTelegram(origin: string, f: typeof fetch = fetch, check = assertSafePublicHttpsUrl): Promise<{ username: string }> {
  if (!token()) throw new Error("Pune TELEGRAM_BOT_TOKEN în AI Studio, la Secrets.");
  const url = `${(await check(origin)).origin}/api/telegram/webhook`;
  const me = await api("getMe", {}, f);
  await api("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message"], max_connections: 5 }, f);
  state.url = url;
  save();
  return { username: me?.username || "" };
}

export async function telegramStatus(f: typeof fetch = fetch): Promise<object> {
  if (!token()) return { configured: false, missing: ["TELEGRAM_BOT_TOKEN"] };
  const missing = chatId() ? [] : ["TELEGRAM_CHAT_ID"];
  try {
    const info = await api("getWebhookInfo", {}, f);
    return { configured: !missing.length, missing, connected: Boolean(info?.url?.endsWith("/api/telegram/webhook")), lastError: info?.last_error_message };
  } catch (e: any) {
    return { configured: false, missing, error: e?.message };
  }
}

const NOTE =
  "[Mesaj primit prin Telegram. Răspunde scurt, în text simplu. Acțiunile pe care le propui NU se fac acum, ci când utilizatorul deschide aplicația: spune „o fac când deschizi aplicația”, niciodată „am făcut”.]";

async function voiceText(v: any, deps: TgDeps): Promise<string> {
  if (Number(v.file_size || 0) > 15 * 1024 * 1024 || Number(v.duration || 0) > 600) throw new Error("Mesajul vocal e prea lung. Trimite unul de cel mult 10 minute.");
  const info = await api("getFile", { file_id: v.file_id }, deps.fetch);
  const res = await deps.fetch(`https://api.telegram.org/file/bot${token()}/${info.file_path}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error("Nu am putut lua mesajul vocal de la Telegram.");
  return (await deps.transcribe(Buffer.from(await res.arrayBuffer()), String(v.mime_type || "audio/ogg"), Number(v.duration || 30))).trim();
}

const busy = new Set<number>();
export async function telegramWebhook(req: Request, res: Response, deps: TgDeps): Promise<void> {
  const got = Buffer.from(String(req.get("x-telegram-bot-api-secret-token") || ""));
  const want = Buffer.from(token() ? webhookSecret() : "");
  if (!want.length || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return void res.sendStatus(403);
  const id = Number(req.body?.update_id);
  const m = req.body?.message;
  const from = m?.chat?.id;
  if (!Number.isFinite(id) || from === undefined || state.seen.includes(id) || busy.has(id)) return void res.sendStatus(200); // Telegram repetă mesajul dacă răspundem greu
  if (m.chat.type !== "private" || (chatId() && String(from) !== chatId())) return void res.sendStatus(200);
  busy.add(id);
  try {
    if (!chatId()) return void (await say(from, `Numărul tău de Telegram este ${from}. Pune-l în AI Studio, la Secrets, cu numele TELEGRAM_CHAT_ID, apoi publică din nou aplicația.`, deps.fetch));
    const media = m.voice || m.audio;
    let text = String(m.text || m.caption || "").trim();
    if (media) {
      const heard = await voiceText(media, deps);
      if (!heard) return void (await say(from, "Nu s-a auzit nimic în mesajul vocal.", deps.fetch));
      text = heard;
    }
    if (!text) return void (await say(from, "Deocamdată înțeleg doar text și mesaje vocale.", deps.fetch));
    if (text === "/start") return void (await say(from, "Sunt aici. Scrie-mi sau trimite-mi un mesaj vocal.", deps.fetch));
    void api("sendChatAction", { chat_id: from, action: "typing" }, deps.fetch).catch(() => {});
    const history = state.entries.slice(-6).flatMap((e) => [{ role: "user", text: e.text }, { role: "model", text: e.reply }]);
    const out = await deps.runTurn(`${NOTE}\n${text}`, history);
    const reply = out.reply.replace(/\*\*(.+?)\*\*/g, "$1").trim() || "Nu am un răspuns acum.";
    state.entries = [...state.entries, { id: `tg-${id}`, at: Date.now(), text, reply, voice: Boolean(media) || undefined, actions: out.actions.slice(0, 10) }].slice(-60);
    await say(from, media ? `Am auzit: „${text}”\n\n${reply}` : reply, deps.fetch);
  } catch (e: any) {
    await say(from, `Nu am reușit: ${e?.message || "eroare necunoscută"}`, deps.fetch).catch(() => {});
  } finally {
    busy.delete(id);
    state.seen = [...state.seen, id].slice(-200);
    save();
    if (!res.headersSent) res.sendStatus(200);
  }
}

/** Ce s-a vorbit pe Telegram și nu a ajuns încă în aplicație. */
export const telegramInbox = () => state.entries.filter((e) => !e.taken);
/** Întoarce doar ce a fost luat acum, ca aceeași acțiune să nu ajungă pe două dispozitive. */
export function telegramAck(ids: string[]): string[] {
  const now = state.entries.filter((e) => !e.taken && ids.includes(e.id)).map((e) => e.id);
  // Discuția rămâne câteva mesaje, ca Aura să știe despre ce era vorba; acțiunile se iau o singură dată.
  state.entries = state.entries.map((e) => (now.includes(e.id) ? { ...e, actions: [], taken: true } : e)).filter((e, i, all) => !e.taken || i >= all.length - 20);
  save();
  return now;
}
