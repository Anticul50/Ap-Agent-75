/** „Răspunde doar mie”: înscrierea vocii și comutatorul. Amprenta stă pe serverul aplicației; sunetul nu se păstrează. */
import type { AgentAction } from "./agent-types";
import { apiFetch } from "./access-key";
import { foldText } from "./local-list";
import { toWav } from "./meeting-recorder";

export interface OwnerStatus {
  only: boolean;
  clips: number;
  enrolled: boolean;
  need: number;
}
export const PHRASES = [
  "Agent, ce am de făcut astăzi și la ce oră e prima întâlnire?",
  "Agent, amintește-mi mâine dimineață să sun la client.",
  "Agent, citește-mi mesajele noi și spune-mi cum e vremea.",
  "Agent, pune muzică și dă volumul mai tare.",
];

async function call(path: string, method: string, body?: unknown): Promise<any> {
  const r = await apiFetch(`/api/voice/owner${path}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok || !d) throw new Error(d?.error || "Nu pot vorbi cu serverul. Verifică internetul.");
  return d;
}
export const ownerStatus = (): Promise<OwnerStatus> => call("", "GET");
export const setOwnerOnly = (only: boolean): Promise<OwnerStatus> => call("", "PUT", { only });
export const forgetOwner = (): Promise<OwnerStatus> => call("", "DELETE");
export const addClip = (audio: string, first: boolean): Promise<OwnerStatus> => call("/clip", "POST", { audio, first });
export const testClip = (audio: string): Promise<{ match: boolean }> => call("/test", "POST", { audio });

/** Înregistrează până taci (sau cel mult 8 secunde) și întoarce un WAV 16 kHz, în base64. */
export async function recordClip(onLevel?: (loud: boolean) => void): Promise<string> {
  let stream: MediaStream;
  try {
    // Ca la ascultarea în fundal: fără prelucrări care schimbă vocea.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
  } catch (e: any) {
    throw new Error(e?.name === "NotAllowedError" ? "Microfonul e blocat. Permite-l din setări și încearcă din nou." : "Nu găsesc un microfon liber.");
  }
  const ctx = new AudioContext();
  try {
    await ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const parts: Float32Array[] = [];
    await new Promise<void>((done) => {
      let spoke = 0;
      let quiet = 0;
      let total = 0;
      node.onaudioprocess = (e) => {
        const x = new Float32Array(e.inputBuffer.getChannelData(0));
        const s = x.length / ctx.sampleRate;
        parts.push(x);
        total += s;
        const loud = Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length) > 0.01;
        onLevel?.(loud);
        if (loud) spoke += s;
        quiet = loud ? 0 : quiet + s;
        if (total > 8 || (spoke > 1.5 && quiet > 1.2)) done();
      };
      src.connect(node);
      node.connect(ctx.destination); // fără destinație, Chrome nu trimite sunetul; nodul nu scoate nimic
    });
    node.disconnect();
    const n = parts.reduce((a, p) => a + p.length, 0);
    const all = new Float32Array(n);
    parts.reduce((o, p) => (all.set(p, o), o + p.length), 0);
    const { wav } = toWav([all], 0, n, ctx.sampleRate);
    let text = "";
    const bytes = new Uint8Array(wav);
    for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
    return btoa(text);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  }
}

export function parseOwnerCommand(raw: string): AgentAction | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog |aura,? |agent,? )/, "");
  if (/^(?:raspunde|asculta|sa raspunzi|sa asculti)(?:-mi)? (?:doar|numai) (?:mie|de mine|la vocea mea|vocea mea|pe mine|mie si nimanui altcuiva)$/.test(t)) return { type: "voice_owner", value: "on" };
  if (/^(?:raspunde|asculta) (?:la )?(?:oricui|orice voce|tuturor|toata lumea|pe toti)$/.test(t)) return { type: "voice_owner", value: "off" };
  return null;
}
