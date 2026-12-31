/**
 * Ascultare pentru fraza de trezire în browser și pe desktop (Electron).
 *
 * Varianta hibridă:
 * 1. Local: detectează când vorbește cineva (energie peste zgomotul de fond).
 * 2. Doar frazele scurte (0,4–4,5 s) pleacă la /api/voice/wake (Groq Whisper).
 *    Frazele lungi și liniștea nu pleacă nicăieri.
 * 3. Serverul întoarce dacă a fost „Agent…” și ce ai spus după.
 *
 * Pe Android, același lucru îl face serviciul nativ (apps/android), care merge și cu ecranul stins.
 */

export interface WebWakeOptions {
  onWake: (rest: string) => void;
  onState?: (state: "listening" | "paused" | "quiet" | "error" | "off", detail?: string) => void;
  /** Intervalul de liniște („23:00”–„07:00”). */
  isQuiet?: () => boolean;
  endpoint?: string;
}

const TARGET_RATE = 16000;
const MIN_SEGMENT_S = 0.4;
const MAX_SEGMENT_S = 4.5;
const END_SILENCE_S = 0.6;
const PREROLL_S = 0.3;
const MAX_REQUESTS_PER_MIN = 20;

export class WebWakeListener {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private paused = false;
  private running = false;
  private noiseFloor = 0.005;
  private inSpeech = false;
  private tooLong = false;
  private silenceS = 0;
  private segment: Float32Array[] = [];
  private segmentS = 0;
  private preroll: Float32Array[] = [];
  private prerollS = 0;
  private inflight = false;
  private sentTimes: number[] = [];

  constructor(private opts: WebWakeOptions) {}

  get active() {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (err: any) {
      this.opts.onState?.("error", "Nu am acces la microfon.");
      throw err;
    }
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    this.ctx = new Ctx();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    src.connect(this.node);
    // Nodul trebuie conectat ca să ruleze; ieșirea e tăcută (nu scriem nimic în buffer).
    this.node.connect(this.ctx.destination);
    this.node.onaudioprocess = (e) => this.onAudio(e.inputBuffer.getChannelData(0));
    this.running = true;
    this.opts.onState?.("listening");
  }

  stop(): void {
    this.running = false;
    try {
      this.node?.disconnect();
    } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.node = null;
    this.stream = null;
    this.ctx = null;
    this.resetSegment();
    this.opts.onState?.("off");
  }

  /** Cât timp agentul vorbește sau ascultă o comandă, nu căutăm fraza de trezire. */
  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    this.resetSegment();
    if (this.running) this.opts.onState?.(p ? "paused" : "listening");
  }

  private resetSegment() {
    this.inSpeech = false;
    this.tooLong = false;
    this.silenceS = 0;
    this.segment = [];
    this.segmentS = 0;
  }

  private onAudio(input: Float32Array) {
    if (!this.running || this.paused || !this.ctx) return;
    const chunk = new Float32Array(input); // copie: bufferul e refolosit
    const dur = chunk.length / this.ctx.sampleRate;
    let sum = 0;
    for (let i = 0; i < chunk.length; i++) sum += chunk[i]! * chunk[i]!;
    const rms = Math.sqrt(sum / chunk.length);
    const threshold = Math.max(0.012, this.noiseFloor * 3);
    const loud = rms > threshold;

    if (!this.inSpeech) {
      // Zgomotul de fond se adaptează doar în liniște.
      this.noiseFloor = this.noiseFloor * 0.95 + rms * 0.05;
      this.preroll.push(chunk);
      this.prerollS += dur;
      while (this.prerollS > PREROLL_S && this.preroll.length > 1) {
        this.prerollS -= this.preroll.shift()!.length / this.ctx.sampleRate;
      }
      if (loud) {
        this.inSpeech = true;
        this.segment = [...this.preroll];
        this.segmentS = this.prerollS;
        this.silenceS = 0;
      }
      return;
    }

    this.segment.push(chunk);
    this.segmentS += dur;
    this.silenceS = loud ? 0 : this.silenceS + dur;
    if (this.segmentS > MAX_SEGMENT_S) {
      // Frază lungă: nu e o trezire. Nu trimitem nimic și așteptăm liniștea.
      this.tooLong = true;
      this.segment = [];
    }
    if (this.silenceS >= END_SILENCE_S) {
      const ok = !this.tooLong && this.segmentS - this.silenceS >= MIN_SEGMENT_S;
      const samples = ok ? concat(this.segment) : null;
      const rate = this.ctx.sampleRate;
      this.resetSegment();
      if (samples) void this.check(samples, rate);
    }
  }

  private async check(samples: Float32Array, rate: number) {
    if (this.inflight) return;
    if (this.opts.isQuiet?.()) {
      this.opts.onState?.("quiet");
      return;
    }
    const now = Date.now();
    this.sentTimes = this.sentTimes.filter((t) => now - t < 60_000);
    if (this.sentTimes.length >= MAX_REQUESTS_PER_MIN) return;
    this.sentTimes.push(now);
    this.inflight = true;
    try {
      const wav = encodeWav16k(resample(samples, rate, TARGET_RATE));
      const res = await fetch(this.opts.endpoint || "/api/voice/wake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: bytesToBase64(wav), mimeType: "audio/wav" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 503) {
        this.opts.onState?.("error", data?.error || "Lipsește cheia Groq.");
        return;
      }
      if (data?.owner === "indisponibil") {
        this.opts.onState?.("error", "Nu pot verifica acum dacă e vocea ta. Încearcă peste câteva minute sau scoate „Răspunde doar mie” din Setări → Voce.");
        return;
      }
      if (data?.wake && this.running && !this.paused) this.opts.onWake(String(data.rest || ""));
    } catch {
      // Rețea căzută: încercăm la următoarea frază.
    } finally {
      this.inflight = false;
    }
  }
}

function concat(parts: Float32Array[]): Float32Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const n = Math.floor((x.length * to) / from);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i * from) / to;
    const j = Math.floor(t);
    const f = t - j;
    y[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? 0) * f;
  }
  return y;
}

function encodeWav16k(samples: Float32Array): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, TARGET_RATE, true);
  v.setUint32(28, TARGET_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
