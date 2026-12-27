import { useEffect, useState } from "react";
import { apiFetch } from "../lib/access-key";

interface Status { configured: boolean; connected?: boolean; missing?: string[]; error?: string; lastError?: string }

/** Telegram în ambele sensuri: scrii sau trimiți vocale botului tău, iar Aura răspunde acolo. */
export function TelegramSettings() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = () =>
    apiFetch("/api/telegram/status").then((r) => (r.ok ? r.json() : Promise.reject())).then(setS).catch(() => setMsg("Nu pot citi starea Telegram acum."));
  useEffect(() => void load(), []);
  const connect = async () => {
    setBusy(true);
    setMsg("");
    try {
      const r = await apiFetch("/api/telegram/connect", { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error || "Nu am putut lega Telegram.");
      setMsg(`Gata. Scrie-i lui @${d.username} pe Telegram.`);
      await load();
    } catch (e: any) {
      setMsg(e?.message || "Nu a mers.");
    } finally {
      setBusy(false);
    }
  };
  const needKey = s?.missing?.includes("AP_ACCESS_KEY");
  const needToken = s?.missing?.includes("TELEGRAM_BOT_TOKEN");
  const needChat = s?.missing?.includes("TELEGRAM_CHAT_ID");
  return (
    <section aria-labelledby="tg-title" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
      <h3 id="tg-title" className="text-base font-bold text-white">Vorbește cu Aura pe Telegram</h3>
      <p className="text-sm text-purple-200/90">
        {!s ? "Verific…" : s.error ? s.error : needKey ? "Nepornit. Pune întâi o parolă în AI Studio, la Secrets, cu numele AP_ACCESS_KEY: fără ea, oricine ar putea citi discuția. Apoi urmează codul botului." : needToken ? "Nepornit. În Telegram, scrie-i lui @BotFather „/newbot”, apoi pune codul primit în AI Studio, la Secrets, cu numele TELEGRAM_BOT_TOKEN." : s.connected ? (needChat ? "Botul e legat. Scrie-i orice: îți spune numărul de pus în AI Studio, la Secrets, cu numele TELEGRAM_CHAT_ID. Până atunci nu răspunde la întrebări." : "Pornit. Scrie-i botului sau trimite-i un mesaj vocal; răspunde numai ție.") : "Codul botului e pus. Mai apasă o dată butonul, din aplicația publicată."}
      </p>
      {s?.lastError && <p className="text-sm text-amber-100">Ultima eroare de la Telegram: {s.lastError}</p>}
      {s && !needKey && !needToken && (
        <button type="button" disabled={busy} onClick={connect} className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold self-start disabled:opacity-60">
          {busy ? "Leg…" : s.connected ? "Leagă din nou" : "Pornește Telegram"}
        </button>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
    </section>
  );
}
