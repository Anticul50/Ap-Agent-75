/**
 * „Ascultă discuția”: Aura aude ce se vorbește în cameră și răspunde doar când o chemi pe nume.
 * Sunetul se taie la pauze, devine text și se aruncă. Textul stă doar în memorie, până oprești.
 */
import { useSyncExternalStore } from "react";
import { apiFetch } from "./access-key";
import { foldText } from "./local-list";
import type { Meeting } from "./meeting-notes";
import { canRecordMeetings, processMeeting } from "./meeting-recorder";
import { saveMeeting } from "./meeting-store";

export interface Heard {
  at: number;
  text: string;
}
interface DiscussionState {
  on: boolean;
  startedAt: number;
  /** Transcrie acum ce s-a spus. */
  working: boolean;
  heard: Heard[];
  notice: string;
}
const OFF: DiscussionState = { on: false, startedAt: 0, working: false, heard: [], notice: "" };
let state = OFF;
const listeners = new Set<() => void>();
const set = (p: Partial<DiscussionState>) => {
  state = { ...state, ...p };
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const getDiscussion = () => state;
export const useDiscussion = () => useSyncExternalStore(subscribe, getDiscussion);

/** Dacă Aura e chemată în fraza asta, întoarce întrebarea (poate fi goală: „Aura?”). Altfel null. */
export function calledWith(text: string): string | null {
  const clean = text.replace(/\s+/g, " ").trim();
  // Lucrăm pe textul fără diacritice, dar tăiem din cel original: lungimea rămâne aceeași după NFC.
  const src = clean.normalize("NFC");
  const flat = [...src].map((c) => c.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") || " ").join("");
  const start = /(?:^|[.!?;:,–-]\s*|\b(?:hei|hey|alo|auzi|buna|salut|ia zi|deci)[ ,]+)(?:aura|agentule|ap agent)\b[\s,.!?:–-]*/g;
  let at: RegExpExecArray | null = null;
  for (let m = start.exec(flat); m; m = start.exec(flat)) {
    at = m;
    if (flat.slice(m.index + m[0].length).trim()) break;
  }
  const rest = at ? src.slice(at.index + at[0].length).trim() : "";
  if (rest) return rest;
  // „Ce zici, Aura?”: întrebarea e înaintea numelui.
  const end = /([^.!?]*?)[\s,]+(?:aura|agentule|ap agent)\s*[?!.]*$/.exec(flat);
  if (end) {
    const q = src.slice(end.index, end.index + end[1]!.length).trim();
    if (q.length > 2 && /[?!]\s*$/.test(src)) return `${q}?`;
  }
  return at ? "" : null;
}

/** Ultimele replici, cât încap, pentru ca Aura să știe despre ce e vorba. */
export function discussionContext(heard: Heard[], max = 6000): string {
  let out = "";
  for (const h of [...heard].reverse()) {
    if (out.length + h.text.length > max) break;
    out = `${h.text}\n${out}`;
  }
  return out.trim();
}

const PAUSE = 1000; // ms de liniște = s-a terminat fraza
const LONGEST = 25_000;
const IDLE = 12_000;
const LOUD = 0.012; // sub pragul ăsta e zgomot de cameră
const MAX_HOURS = 3;

let stop: (() => void) | null = null;
let muted = false;
/** Cât vorbește Aura nu ne ascultăm pe noi înșine. */
export const muteDiscussion = (on: boolean) => void (muted = on);

export async function startDiscussion(onCall: (question: string, context: string) => void, sanitize: (t: string) => string): Promise<void> {
  if (state.on) return;
  if (!canRecordMeetings()) throw new Error("Browserul acesta nu poate asculta. Deschide aplicația în Chrome.");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (e: any) {
    throw new Error(e?.name === "NotAllowedError" ? "Microfonul e blocat. Permite-l din setări și încearcă din nou." : "Nu găsesc un microfon liber.");
  }
  const ctx = new AudioContext();
  await ctx.resume().catch(() => {});
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(meter);
  const buf = new Float32Array(1024);
  const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
  let live = true;
  let waitingUntil = 0; // „Aura?” și întrebarea vine în fraza următoare
  let queue: Promise<void> = Promise.resolve();
  let fails = 0;
  set({ ...OFF, on: true, startedAt: Date.now() });

  const heard = async (blob: Blob, seconds: number) => {
    if (!live) return;
    set({ working: true });
    try {
      const r = await apiFetch(`/api/meetings/transcribe?id=discutie&seconds=${seconds}`, { method: "POST", headers: { "Content-Type": blob.type.split(";")[0] || "audio/webm" }, body: blob });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) throw Object.assign(new Error(d?.error || "Nu am putut transcrie."), { limit: Boolean(d?.limit) });
      fails = 0;
      const text = sanitize(String(d.text || "").trim());
      if (!text || !live) return;
      const before = state.heard;
      set({ heard: [...before, { at: Date.now(), text }].slice(-400), notice: "" });
      const q = calledWith(text);
      if (q) onCall(q, discussionContext(state.heard));
      else if (q === "") {
        waitingUntil = Date.now() + 12_000;
        set({ notice: "Da? Te ascult." });
      } else if (Date.now() < waitingUntil) onCall(text, discussionContext(before));
      if (q !== "") waitingUntil = 0;
    } catch (e: any) {
      if (e?.limit || ++fails >= 3) {
        const why = e?.limit ? e.message : "Nu mai pot transcrie (fără internet sau serverul nu răspunde).";
        stopDiscussion();
        set({ notice: `Am oprit ascultarea. ${why}` });
      } else set({ notice: "O frază nu s-a putut transcrie." });
    } finally {
      set({ working: false });
    }
  };

  let rec: MediaRecorder;
  let since = 0;
  let voice = 0;
  let lastLoud = 0;
  const begin = () => {
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 });
    const started = Date.now();
    r.ondataavailable = (e) => void (e.data.size && chunks.push(e.data));
    r.onstop = () => {
      if (!(r as any).keep || !chunks.length) return;
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
      queue = queue.then(() => heard(blob, seconds));
    };
    r.start();
    rec = r;
    since = started;
    voice = 0;
    lastLoud = 0;
  };
  const cut = (keep: boolean) => {
    (rec as any).keep = keep;
    if (rec.state !== "inactive") rec.stop();
    if (live) begin();
  };
  begin();
  const timer = window.setInterval(() => {
    meter.getFloatTimeDomainData(buf);
    const now = Date.now();
    if (now - state.startedAt > MAX_HOURS * 3600_000) {
      stopDiscussion();
      return set({ notice: `Am oprit ascultarea după ${MAX_HOURS} ore.` });
    }
    if (muted) {
      if (now - since > 400) cut(false);
      return;
    }
    if (Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length) > LOUD) {
      voice += 100;
      lastLoud = now;
    }
    const spoke = voice >= 300;
    if ((spoke && now - lastLoud > PAUSE) || (spoke && now - since > LONGEST)) cut(true);
    else if (!spoke && now - since > IDLE) cut(false);
  }, 100);
  stream.getAudioTracks()[0]?.addEventListener("ended", () => {
    stopDiscussion();
    set({ notice: "Telefonul a oprit microfonul." });
  });
  const lock = await (navigator as any).wakeLock?.request("screen").catch(() => null);
  const end = () => {
    live = false;
    window.clearInterval(timer);
    if (rec.state !== "inactive") rec.stop();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
    void lock?.release?.();
  };
  if (!state.on) end(); // oprită cât așteptam
  else stop = end;
}

/** Oprește ascultarea. Cu `notes`, textul devine o întâlnire cu rezumat; altfel se șterge. */
export async function endDiscussion(notes: boolean): Promise<string | null> {
  const { heard, startedAt } = state;
  stopDiscussion();
  set({ heard: [], notice: "" });
  const text = heard.map((h) => h.text).join("\n");
  if (!notes || text.length < 20) return null;
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  const m: Meeting = { id: `m${Date.now().toString(36)}`, title: "", startedAt: new Date(startedAt).toISOString(), seconds, status: "pending", segments: [{ n: 0, seconds, state: "done", text }] };
  await saveMeeting(m);
  void processMeeting(m.id);
  return m.id;
}
function stopDiscussion(): void {
  stop?.();
  stop = null;
  set({ on: false, working: false });
}

export function parseDiscussionCommand(raw: string): "start" | "stop" | "notes" | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog )/, "");
  if (/^(?:asculta (?:discutia|conversatia|ce vorbim|ce discutam)|stai (?:cu noi|si asculta)|participa la discutie)$/.test(t)) return "start";
  if (/^(?:opreste ascultarea|nu mai asculta|inchide ascultarea)$/.test(t)) return "stop";
  if (/^(?:opreste ascultarea si )?fa(?:-mi)? (?:notite|rezumatul discutiei|un rezumat al discutiei)$/.test(t) && state.on) return "notes";
  return null;
}
