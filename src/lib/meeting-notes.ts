/**
 * Notițe de întâlnire: formatul datelor și funcțiile pure (folosite de server, de aplicație și de teste).
 * Înregistrarea se taie în bucăți scurte; fiecare devine text separat, ca o pană de internet să nu piardă întâlnirea.
 */
export const SEGMENT_SECONDS = 180;
export const MAX_MEETING_SECONDS = 3 * 3600;
export const MAX_IMPORT_SECONDS = 30 * 60;
/** Sub nivelul ăsta (RMS maxim, 0–1) bucata e liniște: nu se trimite și nu costă. */
export const SILENCE_PEAK = 0.002;

export interface MeetingTask {
  title: string;
  owner?: string;
  due?: string;
  added?: boolean;
}

export interface MeetingNotes {
  title: string;
  summary: string;
  decisions: string[];
  tasks: MeetingTask[];
  questions: string[];
}

export interface MeetingSegment {
  n: number;
  seconds: number;
  state: "pending" | "done" | "silent" | "failed";
  text?: string;
}

export interface Meeting {
  id: string;
  title: string;
  startedAt: string;
  seconds: number;
  /** recording = se înregistrează; pending = are bucăți sau rezumat de făcut; ready = gata. */
  status: "recording" | "pending" | "ready";
  segments: MeetingSegment[];
  notes?: MeetingNotes;
  /** Întreruptă (aplicația s-a închis sau telefonul a luat microfonul). */
  interrupted?: boolean;
  error?: string;
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown, max: number): string[] =>
  (Array.isArray(v) ? v : []).map((x) => text(x, 400)).filter(Boolean).slice(0, max);

/** Răspunsul modelului, curățat. Null când nu e un rezumat folosibil. */
export function normalizeNotes(raw: any): MeetingNotes | null {
  const summary = typeof raw?.summary === "string" ? raw.summary.trim().slice(0, 6000) : "";
  if (!summary) return null;
  const seen = new Set<string>();
  const tasks: MeetingTask[] = [];
  for (const t of Array.isArray(raw.tasks) ? raw.tasks : []) {
    const title = text(typeof t === "string" ? t : t?.title, 300);
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    tasks.push({ title, owner: text(t?.owner, 80) || undefined, due: text(t?.due, 80) || undefined });
  }
  return { title: text(raw.title, 90), summary, decisions: list(raw.decisions, 30), tasks: tasks.slice(0, 40), questions: list(raw.questions, 20) };
}

/** Textul întâlnirii, cu un semn acolo unde lipsește o bucată (nu ascundem golurile). */
export function meetingTranscript(m: Meeting): string {
  return [...m.segments]
    .sort((a, b) => a.n - b.n)
    .map((s) => (s.state === "done" ? s.text || "" : s.state === "silent" ? "" : `[lipsește textul pentru minutele ${clock(s.n * SEGMENT_SECONDS)}–${clock(s.n * SEGMENT_SECONDS + s.seconds)}]`))
    .filter(Boolean)
    .join("\n\n");
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
}

/** Taie un text lung la capăt de propoziție, ca fiecare parte să încapă într-o cerere. */
export function splitText(input: string, max = 24_000): string[] {
  const out: string[] = [];
  let rest = input.trim();
  while (rest.length > max) {
    const part = rest.slice(0, max);
    const cut = Math.max(part.lastIndexOf("\n"), part.lastIndexOf(". ") + 1, part.lastIndexOf("? ") + 1, part.lastIndexOf("! ") + 1);
    const at = cut > max / 2 ? cut : max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function notesToMarkdown(m: Meeting): string {
  const n = m.notes;
  const block = (title: string, rows: string[]) => (rows.length ? `## ${title}\n\n${rows.map((r) => `- ${r}`).join("\n")}` : "");
  return [
    `${new Date(m.startedAt).toLocaleString("ro-RO", { dateStyle: "long", timeStyle: "short" })} · ${clock(m.seconds)}`,
    n ? `## Rezumat\n\n${n.summary}` : "",
    n ? block("Decizii", n.decisions) : "",
    n ? block("De făcut", n.tasks.map(taskLine)) : "",
    n ? block("Întrebări rămase", n.questions) : "",
    `## Textul întâlnirii\n\n${meetingTranscript(m) || "(fără vorbire)"}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const taskLine = (t: MeetingTask): string => [t.title, t.owner && `(${t.owner})`, t.due && `— ${t.due}`].filter(Boolean).join(" ");
