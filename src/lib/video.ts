/** Videouri în aplicație: cauți sau dai un link, iar playerul rămâne deasupra oricărei secțiuni. */
import { useSyncExternalStore } from "react";
import { apiFetch } from "./access-key";
import type { AgentAction } from "./agent-types";
import { foldText } from "./local-list";

export interface VideoHit {
  id: string;
  title: string;
  channel: string;
}
interface VideoState {
  open: boolean;
  query: string;
  busy: boolean;
  error: string;
  hits: VideoHit[];
  now: VideoHit | null;
}
const CLOSED: VideoState = { open: false, query: "", busy: false, error: "", hits: [], now: null };
let state = CLOSED;
const listeners = new Set<() => void>();
const set = (p: Partial<VideoState>) => {
  state = { ...state, ...p };
  listeners.forEach((f) => f());
};
export const useVideo = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => state);

export const videoIdOf = (text: string): string | null => /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})(?![\w-])/.exec(text)?.[1] ?? null;

export async function openVideo(query: string): Promise<VideoState> {
  set({ ...CLOSED, open: true, query, busy: true });
  try {
    const r = await apiFetch(`/api/video/search?q=${encodeURIComponent(query)}`);
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw new Error(d?.error || "Serverul nu a răspuns. Încearcă din nou.");
    if (state.query !== query || !state.open) return state;
    set({ busy: false, hits: d.items, now: d.items[0] || null, error: d.items.length ? "" : "Nu am găsit niciun video. Încearcă alte cuvinte sau dă-mi linkul." });
  } catch (e: any) {
    if (state.query === query) set({ busy: false, error: e?.message === "Failed to fetch" ? "Nu am internet sau serverul nu răspunde." : e?.message || "Nu am putut căuta." });
  }
  return state;
}
export const pickVideo = (now: VideoHit) => set({ now });
export const closeVideo = () => set(CLOSED);

/** Playerul YouTube ascultă comenzi trimise ferestrei lui. */
export function videoCommand(op: string): string {
  if (!state.now) return "✗ Nu e niciun video deschis";
  if (op === "close") {
    closeVideo();
    return "✓ Am închis videoul";
  }
  if (op === "next") {
    const n = state.hits[state.hits.findIndex((h) => h.id === state.now!.id) + 1];
    if (!n) return "✗ Ăsta e ultimul din listă";
    pickVideo(n);
    return `✓ Urmează: ${n.title}`;
  }
  const func = { pause: "pauseVideo", play: "playVideo", restart: "seekTo" }[op];
  const frame = document.getElementById("ap-video") as HTMLIFrameElement | null;
  if (!func || !frame?.contentWindow) return "✗ Nu am putut comanda videoul";
  frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args: op === "restart" ? [0, true] : [] }), "https://www.youtube-nocookie.com");
  return `✓ ${{ pause: "Video pe pauză", play: "Videoul merge", restart: "Videoul pornește de la început" }[op]}`;
}

export function parseVideoCommand(raw: string): AgentAction | null {
  if (videoIdOf(raw) && /^(?:\S+$|.{0,40}\b(?:pune|porne[sș]te|red[aă]|deschide|arat[aă]))/i.test(raw.trim())) return { type: "video_play", query: `https://youtu.be/${videoIdOf(raw)}` };
  const t = foldText(raw).replace(/[.!?]+$/, "");
  if (state.open) {
    if (/^(?:pune )?(?:pauza(?: la)? ?(?:video(?:ul)?|clip(?:ul)?)|(?:videoul|clipul) pe pauza)$|^opreste (?:videoul|clipul)$/.test(t)) return { type: "video_control", value: "pause" };
    if (/^(?:continua|porneste|reia) (?:videoul|clipul)$/.test(t)) return { type: "video_control", value: "play" };
    if (/^(?:inchide|scoate) (?:videoul|clipul)$/.test(t)) return { type: "video_control", value: "close" };
    if (/^(?:videoul|clipul|video|clip) urmator(?:ul)?$|^urmatorul (?:video|clip)$/.test(t)) return { type: "video_control", value: "next" };
    if (/^(?:videoul|clipul) de la inceput$/.test(t)) return { type: "video_control", value: "restart" };
  }
  const m = /^(?:te rog )?(?:pune(?:-mi)?|porneste(?:-mi)?|arata(?:-mi)?|reda(?:-mi)?|cauta(?:-mi)?|vreau)\s+(?:(?:un |niste )?(?:video(?:uri|clip|clipuri)?|clip(?:uri)?)(?: (?:pe|de pe) youtube)?(?: (?:cu|despre|de))?|pe youtube)\s+(.{2,120})$/i.exec(raw.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!?]+$/, ""));
  return m ? { type: "video_play", query: m[1]!.trim() } : null;
}
