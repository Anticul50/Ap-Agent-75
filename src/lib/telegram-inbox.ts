/** Ia de pe server ce s-a vorbit pe Telegram și îl aduce în conversație, o singură dată. */
import { apiFetch } from "./access-key";
import type { AgentAction } from "./agent-types";

export interface TelegramEntry {
  id: string;
  at: number;
  text: string;
  reply: string;
  voice?: boolean;
  actions: AgentAction[];
}

export function takeTelegram(onEntry: (e: TelegramEntry) => void): () => void {
  let stopped = false;
  let busy = false;
  const look = async () => {
    if (busy || stopped || document.visibilityState === "hidden") return;
    busy = true;
    try {
      const res = await apiFetch("/api/telegram/inbox");
      const list: TelegramEntry[] = res.ok ? (await res.json()).entries || [] : [];
      if (!list.length || stopped) return;
      // Confirmăm întâi: dacă două dispozitive întreabă deodată, acțiunile rămân la unul singur.
      const ack = await apiFetch("/api/telegram/ack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: list.map((e) => e.id) }) });
      const mine: string[] = ack.ok ? (await ack.json()).ids || [] : [];
      list.filter((e) => mine.includes(e.id)).forEach(onEntry);
    } catch {
      /* fără internet: rămân pe server */
    } finally {
      busy = false;
    }
  };
  void look();
  const t = window.setInterval(() => void look(), 30_000);
  document.addEventListener("visibilitychange", look);
  return () => {
    stopped = true;
    window.clearInterval(t);
    document.removeEventListener("visibilitychange", look);
  };
}
