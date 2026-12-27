/**
 * Notițe de întâlnire pe dispozitiv: înregistrarea (merge și când schimbi secțiunea), transcrierea bucăților și rezumatul.
 * Sunetul se scrie pe telefon la fiecare 10 secunde și se șterge după ce a devenit text.
 */
import { apiFetch } from "./access-key";
import {
  MAX_IMPORT_SECONDS,
  MAX_MEETING_SECONDS,
  SEGMENT_SECONDS,
  SILENCE_PEAK,
  meetingTranscript,
  type Meeting,
  type MeetingNotes,
} from "./meeting-notes";
import { audioKey, deleteAudio, deleteMeeting, getAudio, getMeeting, listAudio, listMeetings, saveAudio, saveMeeting } from "./meeting-store";

export interface RecorderState {
  /** Întâlnirea care se înregistrează acum. */
  activeId: string | null;
  seconds: number;
  level: number;
  /** Întâlnirea la care se lucrează (transcriere, rezumat). */
  workingId: string | null;
  notice: string;
}

let state: RecorderState = { activeId: null, seconds: 0, level: 0, workingId: null, notice: "" };
const listeners = new Set<() => void>();
const set = (p: Partial<RecorderState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};
export const getRecorderState = () => state;
export const subscribeRecorder = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const MIMES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
export const canRecordMeetings = () =>
  typeof MediaRecorder !== "undefined" && typeof indexedDB !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

interface Session {
  meeting: Meeting;
  stream: MediaStream;
  ctx: AudioContext | null;
  part: { n: number; rec: MediaRecorder; startedAt: number; peak: number; done: Promise<void> } | null;
  timer: number;
  lock: any;
  stopping: boolean;
  startedAt: number;
  onVisible: () => void;
}
let session: Session | null = null;
let starting = false;

const elapsed = (s: Session) => (Date.now() - s.startedAt) / 1000;

function startPart(s: Session, n: number): void {
  const mimeType = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(s.stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let writing: Promise<void> = Promise.resolve();
  const part = { n, rec, startedAt, peak: 0, done: Promise.resolve() };
  part.done = new Promise<void>((ok) => {
    rec.onstop = () => void writing.finally(ok);
    rec.onerror = () => void writing.finally(ok);
  });
  rec.ondataavailable = (e) => {
    if (!e.data.size) return;
    chunks.push(e.data);
    const mime = (rec.mimeType || "audio/webm").split(";")[0]!;
    const audio = { key: audioKey(s.meeting.id, n), blob: new Blob(chunks, { type: mime }), mime, seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)), ...(s.ctx ? { peak: part.peak } : {}) };
    writing = writing.then(() => saveAudio(audio)).catch(() => {
      set({ notice: "Telefonul nu mai are loc pentru înregistrare. Oprește și eliberează spațiu." });
    });
  };
  rec.start(10_000);
  s.part = part;
}

/** Pornește înregistrarea. Aruncă o eroare clară când microfonul nu e disponibil. */
export async function startMeeting(title = ""): Promise<void> {
  if (session || starting) return;
  starting = true;
  try {
    if (!canRecordMeetings()) throw new Error("Browserul acesta nu poate înregistra. Deschide aplicația în Chrome.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e: any) {
      throw new Error(e?.name === "NotAllowedError" ? "Microfonul e blocat. Permite-l din setările browserului și încearcă din nou." : "Nu găsesc un microfon liber.");
    }
    const now = new Date();
    const meeting: Meeting = { id: `m${now.getTime().toString(36)}`, title: title.trim(), startedAt: now.toISOString(), seconds: 0, status: "recording", segments: [] };
    try {
      await saveMeeting(meeting);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Nu pot salva pe telefon. Verifică spațiul liber sau ieși din modul incognito.");
    }
    let ctx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    try {
      ctx = new AudioContext();
      await ctx.resume();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      if (ctx.state !== "running") throw new Error("oprit");
    } catch {
      void ctx?.close().catch(() => {});
      ctx = analyser = null; // fără măsurare: nicio bucată nu e considerată liniște
    }
    const buf = new Float32Array(1024);
    const s: Session = { meeting, stream, ctx, part: null, timer: 0, lock: null, stopping: false, startedAt: Date.now(), onVisible: () => {} };
    session = s;
    const lock = async () => {
      s.lock = await (navigator as any).wakeLock?.request("screen").catch(() => null);
      if (session !== s) void s.lock?.release?.();
    };
    s.onVisible = () => void (document.visibilityState === "visible" && lock());
    document.addEventListener("visibilitychange", s.onVisible);
    void lock();
    stream.getAudioTracks()[0]?.addEventListener("ended", () => void stopMeeting(true));
    startPart(s, 0);
    let ticks = 0;
    s.timer = window.setInterval(() => {
      if (analyser && s.part) {
        analyser.getFloatTimeDomainData(buf);
        const rms = Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length);
        s.part.peak = Math.max(s.part.peak, rms);
        state = { ...state, level: Math.min(1, rms * 6) };
      }
      if (++ticks % 4) return;
      const sec = elapsed(s);
      set({ seconds: sec });
      if (sec >= MAX_MEETING_SECONDS) return void stopMeeting();
      if (s.part && Date.now() - s.part.startedAt >= SEGMENT_SECONDS * 1000) {
        // Bucata nouă pornește înainte să se oprească cea veche: nu se pierde niciun cuvânt între ele.
        const old = s.part;
        startPart(s, old.n + 1);
        old.rec.stop();
      }
    }, 250);
    set({ activeId: meeting.id, seconds: 0, level: 0, notice: "" });
  } finally {
    starting = false;
  }
}

/** Oprește înregistrarea și pornește transcrierea. */
export async function stopMeeting(interrupted = false): Promise<string | null> {
  const s = session;
  if (!s || s.stopping) return null;
  s.stopping = true;
  window.clearInterval(s.timer);
  document.removeEventListener("visibilitychange", s.onVisible);
  const seconds = elapsed(s);
  if (s.part) {
    if (s.part.rec.state !== "inactive") s.part.rec.stop();
    await Promise.race([s.part.done, new Promise((r) => setTimeout(r, 4000))]);
  }
  s.stream.getTracks().forEach((t) => t.stop());
  void s.lock?.release?.();
  void s.ctx?.close().catch(() => {});
  session = null;
  const m = await closeRecording(s.meeting, interrupted, seconds);
  set({ activeId: null, seconds: 0, level: 0, notice: interrupted ? "Telefonul a oprit microfonul. Am păstrat ce s-a înregistrat." : "" });
  void processMeeting(m.id);
  return m.id;
}

async function closeRecording(m: Meeting, interrupted: boolean, seconds?: number): Promise<Meeting> {
  const audio = await listAudio(m.id);
  const segments = audio.map((a) => ({ n: Number(a.key.split(":")[1]), seconds: a.seconds, state: "pending" as const }));
  const next: Meeting = { ...m, status: "pending", interrupted: interrupted || undefined, segments, seconds: seconds ?? segments.reduce((t, x) => t + x.seconds, 0) };
  await saveMeeting(next);
  return next;
}

/** La deschidere: o întâlnire rămasă „în înregistrare” înseamnă că aplicația s-a închis. O recuperăm. */
export async function recoverMeetings(): Promise<void> {
  for (const m of await listMeetings()) if (m.status === "recording" && m.id !== session?.meeting.id) await closeRecording(m, true);
}

async function call(url: string, init: RequestInit): Promise<any> {
  const res = await apiFetch(url, init).catch(() => {
    throw Object.assign(new Error("Nu am legătură cu serverul. Înregistrarea e pe telefon; termini notițele când revine internetul."), { offline: true });
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error || `Serverul a răspuns cu eroare (${res.status}).`), { limit: Boolean(data?.limit) });
  return data;
}

/** Filtrul de confidențialitate al aplicației, aplicat textului înainte de rezumat. */
let sanitize: (t: string) => string = (t) => t;
export const setMeetingSanitizer = (fn: (t: string) => string): void => void (sanitize = fn);

let queue: string[] = [];

/**
 * Transcrie ce a rămas și face rezumatul. Ce nu reușește rămâne pe telefon și se poate relua.
 * `withGaps`: face rezumatul și fără bucățile care nu au putut fi transcrise.
 */
export async function processMeeting(id: string, withGaps = false): Promise<void> {
  if (state.workingId) {
    if (state.workingId !== id && !queue.includes(id)) queue.push(id);
    return;
  }
  let m = await getMeeting(id);
  if (!m || m.status === "recording") return;
  set({ workingId: id, notice: "" });
  const update = async (p: Partial<Meeting>) => {
    const fresh = await getMeeting(id); // ștearsă între timp: nu o readucem
    if (!fresh) throw Object.assign(new Error("Întâlnirea a fost ștearsă."), { gone: true });
    m = { ...fresh, ...p };
    await saveMeeting(m);
    set({});
  };
  try {
    await update({ status: "pending", error: undefined });
    let firstError = "";
    for (const seg of withGaps ? [] : m.segments) {
      if (seg.state === "done" || seg.state === "silent") continue;
      const mark = (p: Partial<typeof seg>) => update({ segments: m!.segments.map((x) => (x.n === seg.n ? { ...x, ...p } : x)) });
      const audio = await getAudio(id, seg.n);
      if (!audio) {
        await mark({ state: "failed" });
        firstError ||= "O parte din înregistrare nu mai e pe telefon.";
        continue;
      }
      if (audio.peak !== undefined && audio.peak < SILENCE_PEAK) {
        await mark({ state: "silent" });
      } else {
        try {
          const { text } = await call(`/api/meetings/transcribe?id=${id}&seconds=${audio.seconds}`, { method: "POST", headers: { "Content-Type": audio.mime }, body: audio.blob });
          await mark(text ? { state: "done", text } : { state: "silent" });
        } catch (e: any) {
          if (e?.gone) throw e;
          await mark({ state: "failed" });
          firstError ||= e?.message || "Nu am putut transcrie o parte.";
          if (e?.limit || e?.offline) break;
          continue;
        }
      }
      await deleteAudio(id, seg.n);
    }
    if (firstError) return await update({ error: firstError });
    const transcript = meetingTranscript(m);
    if (transcript.length < 20) return await update({ status: "ready", error: "Nu s-a auzit vorbire în înregistrare." });
    const { notes } = (await call("/api/meetings/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, transcript: sanitize(transcript), date: new Date(m.startedAt).toLocaleString("ro-RO", { dateStyle: "full", timeStyle: "short" }) }),
    })) as { notes: MeetingNotes };
    await update({ status: "ready", notes, title: m.title || notes.title });
  } catch (e: any) {
    if (!e?.gone) await update({ error: e?.message || "Nu am putut termina notițele." }).catch(() => {});
  } finally {
    set({ workingId: null });
    const next = queue.shift();
    if (next) void processMeeting(next);
  }
}

export async function removeMeeting(id: string): Promise<void> {
  await deleteMeeting(id);
  set({});
}

/** O înregistrare făcută cu altă aplicație: o aducem la 16 kHz, un canal, și o tăiem în bucăți. */
export async function importRecording(file: File): Promise<string> {
  if (file.size > 100 * 1024 * 1024) throw new Error("Fișierul are peste 100 MB.");
  let audio: AudioBuffer;
  const ctx = new OfflineAudioContext(1, 1, 16_000);
  try {
    audio = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("Nu pot citi fișierul. Încearcă MP3, M4A, WAV, OGG sau WebM.");
  }
  if (audio.duration > MAX_IMPORT_SECONDS) throw new Error(`Înregistrarea are ${Math.round(audio.duration / 60)} de minute. Pot citi cel mult ${MAX_IMPORT_SECONDS / 60} de minute dintr-un fișier.`);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const id = `m${Date.now().toString(36)}`;
  const size = SEGMENT_SECONDS * audio.sampleRate;
  const segments: Meeting["segments"] = [];
  for (let n = 0; n * size < audio.length; n++) {
    const len = Math.min(size, audio.length - n * size);
    const { wav, peak } = toWav(channels, n * size, len, audio.sampleRate);
    const seconds = Math.max(1, Math.round(len / audio.sampleRate));
    await saveAudio({ key: audioKey(id, n), blob: new Blob([wav], { type: "audio/wav" }), mime: "audio/wav", seconds, peak });
    segments.push({ n, seconds, state: "pending" });
  }
  await saveMeeting({ id, title: file.name.replace(/\.[^.]+$/, "").slice(0, 90), startedAt: new Date(file.lastModified || Date.now()).toISOString(), seconds: audio.duration, status: "pending", segments });
  set({});
  return id;
}

/** WAV mono pe 16 biți + cel mai tare moment (RMS pe ferestre de o zecime de secundă). */
export function toWav(channels: Float32Array[], from: number, len: number, rate: number): { wav: ArrayBuffer; peak: number } {
  const wav = new ArrayBuffer(44 + len * 2);
  const v = new DataView(wav);
  const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + len * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, len * 2, true);
  const win = Math.max(1, Math.floor(rate / 10));
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    let x = 0;
    for (const c of channels) x += c[from + i] || 0;
    x = Math.max(-1, Math.min(1, x / channels.length));
    v.setInt16(44 + i * 2, x * 32767, true);
    sum += x * x;
    if ((i + 1) % win === 0 || i === len - 1) {
      peak = Math.max(peak, Math.sqrt(sum / win));
      sum = 0;
    }
  }
  return { wav, peak };
}
