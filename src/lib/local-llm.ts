/**
 * Modelul AI de pe telefon (Gemma 4 / Qwen3 prin LiteRT-LM, în aplicația Android).
 * Merge fără internet și fără chei. Îl folosim:
 *  - când nu ai internet;
 *  - când serverul nu ajunge la niciun model (lipsesc cheile, limită de cost, furnizori căzuți);
 *  - mereu, dacă alegi „Mereu pe telefon” în setări.
 * Răspunsul e marcat: „Răspuns de: Gemma 4 pe telefon”.
 */
import { onNativeEvent } from "../platform/native-bridge";

export type LocalModelInfo = {
  id: string;
  label: string;
  approxBytes: number;
  ready: boolean;
  bytes: number;
  download?: { status: string; done: number; total: number };
};
export type LocalStatus = {
  models: LocalModelInfo[];
  active: string | null;
  activeLabel: string | null;
  loaded: boolean;
  backend: string;
  busy: boolean;
  error: string;
};

export type LocalMode = "auto" | "always" | "off";
const MODE_KEY = "ap_local_llm_mode_v1";

export function localAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.APNative?.localModelStatus === "function";
}

export function localStatus(): LocalStatus | null {
  if (!localAvailable()) return null;
  try {
    return JSON.parse(window.APNative!.localModelStatus!()) as LocalStatus;
  } catch {
    return null;
  }
}

export function localReady(): boolean {
  return Boolean(localStatus()?.active);
}

export function getLocalMode(): LocalMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === "always" || v === "off" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function setLocalMode(m: LocalMode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {}
}

/** Generează un răspuns cu modelul de pe telefon. */
export function localGenerate(system: string, prompt: string, temperature = 0.4, timeoutMs = 180_000): Promise<{ text: string; model: string; backend: string; ms: number }> {
  return new Promise((resolve, reject) => {
    if (!localAvailable() || !window.APNative?.localModelGenerate) return reject(new Error("Modelul de pe telefon există doar în aplicația Android."));
    const id = `llm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let done = false;
    const off = onNativeEvent((ev) => {
      if (ev.type !== "llm" || ev.id !== id) return;
      done = true;
      off();
      clearTimeout(t);
      if (ev.ok) resolve({ text: ev.text || "", model: ev.model || "model local", backend: ev.backend || "", ms: ev.ms || 0 });
      else reject(new Error(ev.error || "Modelul de pe telefon nu a răspuns."));
    });
    const t = setTimeout(() => {
      if (done) return;
      off();
      reject(new Error("Modelul de pe telefon a răspuns prea greu."));
    }, timeoutMs);
    window.APNative.localModelGenerate(id, system, prompt, temperature);
  });
}

/** Acțiunile pe care modelul mic le poate propune (puține și sigure). */
const LOCAL_ACTIONS =
  'add_task {title, dueDate "YYYY-MM-DD"}, complete_task {title}, add_reminder {title, remindAt "YYYY-MM-DDTHH:mm"}, save_memory {key, value}, finance_add {value suma, category incasare|cheltuiala|factura, to cine}, grant_permission {value}';

export type LocalTurnInput = {
  message: string;
  history: Array<{ role: string; text: string }>;
  memory: Array<{ key: string; value: string }>;
  tasks: Array<{ title: string; completed?: boolean; dueDate?: string }>;
  extraContext?: string;
  assistantName?: string;
};

/** Construiește promptul scurt pentru modelul mic și interpretează răspunsul (JSON {reply, actions}). */
export async function localAgentTurn(input: LocalTurnInput): Promise<{ reply: string; actions: any[]; provider: string }> {
  const now = new Date();
  const mem = input.memory.slice(0, 25).map((m) => `- ${m.key}: ${String(m.value).slice(0, 160)}`).join("\n");
  const open = input.tasks.filter((t) => !t.completed).slice(0, 10).map((t) => `- ${t.title}${t.dueDate ? ` (${t.dueDate})` : ""}`).join("\n");
  const system = [
    `Ești ${input.assistantName || "AP Agent"}, agentul personal al lui CJ (PFA, ecosistemul Access Power). Răspunzi în română, scurt și clar.`,
    `Acum: ${now.toLocaleString("ro-RO", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}.`,
    "Rulezi direct pe telefon, fără internet: nu poți căuta pe web și nu inventa fapte; dacă nu știi, spune.",
    mem ? `Ce știi despre utilizator:\n${mem}` : "",
    open ? `Task-uri deschise:\n${open}` : "",
    input.extraContext ? input.extraContext.slice(0, 1500) : "",
    `Răspunde DOAR cu JSON: {"reply": "textul pentru utilizator", "actions": []}. Acțiuni posibile (doar dacă utilizatorul le cere clar): ${LOCAL_ACTIONS}.`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const hist = input.history
    .slice(-6)
    .map((m) => `${m.role === "model" ? "Agent" : "CJ"}: ${String(m.text).slice(0, 400)}`)
    .join("\n");
  const prompt = `${hist ? `Conversația recentă:\n${hist}\n\n` : ""}CJ: ${input.message}`;
  const r = await localGenerate(system, prompt);
  const parsed = parseLocalJson(r.text);
  return {
    reply: parsed.reply,
    actions: parsed.actions,
    provider: `${r.model} pe telefon${r.backend ? ` (${r.backend})` : ""}`,
  };
}

/** JSON tolerant: modelele mici pun uneori text sau ```json în jur. */
export function parseLocalJson(text: string): { reply: string; actions: any[] } {
  const raw = String(text || "").trim();
  const candidates = [raw, raw.replace(/^```(?:json)?\s*|\s*```$/g, "")];
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) candidates.push(m[0]);
  for (const c of candidates) {
    try {
      const o = JSON.parse(c);
      if (o && typeof o === "object" && typeof o.reply === "string") {
        const allowed = new Set(["add_task", "complete_task", "add_reminder", "save_memory", "finance_add", "grant_permission"]);
        const actions = Array.isArray(o.actions) ? o.actions.filter((a: any) => a && allowed.has(a.type)) : [];
        return { reply: o.reply.trim() || "…", actions };
      }
    } catch {}
  }
  return { reply: raw.replace(/^\{?\s*"reply"\s*:\s*"?/, "").slice(0, 4000) || "Modelul de pe telefon nu a dat un răspuns.", actions: [] };
}
