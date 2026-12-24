import { apiOrigin } from "../lib/server-base";
import { useEffect, useState } from "react";
import { readWaInbox, refreshWaInbox, type WaInbox } from "../lib/whatsapp";
import { MessageSquare, ArrowDownLeft, ArrowUpRight, CheckCircle2, AlertCircle } from "lucide-react";

/** Starea legăturii WhatsApp Business (API Meta, coexistență) și ultimele mesaje prezentate în casete. */
export function WhatsappSettings() {
  const [c, setC] = useState<WaInbox | null>(readWaInbox());
  useEffect(() => {
    void refreshWaInbox().then(setC);
    const on = () => setC(readWaInbox());
    window.addEventListener("ap-wa-updated", on);
    return () => window.removeEventListener("ap-wa-updated", on);
  }, []);
  const origin = typeof window !== "undefined" ? apiOrigin() : "";

  return (
    <section aria-label="WhatsApp Business" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-400" />
            <span>WhatsApp Business API</span>
          </h3>
          <p className="text-xs text-purple-300/70 mt-0.5">
            Canal bidirecțional pentru clienți și comenzi. Răspunsurile automate necesită aprobarea ta explicită.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {c?.ok ? (
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Conectat</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 text-xs font-semibold text-amber-300">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Neconfigurat</span>
            </span>
          )}
        </div>
      </div>

      <p className="text-xs text-purple-200/80 leading-relaxed" aria-live="polite">
        {!c
          ? "Se verifică starea conexiunii WhatsApp..."
          : c.ok
          ? `Conexiune stabilită cu succes${c.webhook ? "" : " (lipsesc token-urile de webhook pentru primire)"}. ${c.messages.length} mesaje în jurnal.`
          : `Canal neconfigurat. Secrete lipsă în mediu: ${c.missing.join(", ")}.`}
      </p>

      {/* Grid de casete pentru ultimele mesaje */}
      {c?.ok && c.messages.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
            Ultimele conversații ({Math.min(c.messages.length, 6)})
          </span>
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
            {c.messages.slice(-6).map((m) => {
              const isIn = m.dir === "in";
              return (
                <div
                  key={m.id}
                  className="p-3 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {isIn ? (
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <ArrowUpRight className="w-3.5 h-3.5 text-purple-400" />
                      )}
                      <span className="text-xs font-bold text-white">
                        {m.name || m.phone}
                      </span>
                    </div>
                    <span className="text-[10px] text-purple-400/70 font-mono">
                      {isIn ? "Primit" : "Trimis"}
                    </span>
                  </div>
                  <p className="text-xs text-purple-200/90 line-clamp-2 leading-relaxed">
                    {m.text}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <details className="text-xs text-purple-300/80 mt-1">
        <summary className="cursor-pointer py-1 text-purple-300 hover:text-white flex items-center gap-1">
          <span>Adresă endpoint Webhook (pentru Meta Developers Console)</span>
        </summary>
        <div className="mt-2 p-2.5 rounded-lg bg-[#0e0b1c] border border-purple-900/50 font-mono text-[11px] text-purple-200 break-all select-all">
          {origin}/api/whatsapp/webhook
        </div>
      </details>
    </section>
  );
}
