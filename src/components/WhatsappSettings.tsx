import { apiOrigin } from "../lib/server-base";
import { useEffect, useState } from "react";
import { readWaInbox, refreshWaInbox, type WaInbox } from "../lib/whatsapp";

/** Starea legăturii WhatsApp Business (API Meta, coexistență) și ultimele mesaje. */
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
    <section aria-label="WhatsApp Business" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-3">
      <h3 className="text-base font-bold text-white">WhatsApp Business</h3>
      <p className="text-sm text-purple-200/80">
        Numărul rămâne în aplicația WhatsApp Business de pe telefon. Agentul vede mesajele primite și poate răspunde, dar
        <strong> doar după „da”-ul tău</strong> și doar celor care ți-au scris în ultimele 24 de ore (regula WhatsApp).
      </p>
      <p className="text-sm text-purple-100" aria-live="polite">
        {!c
          ? "Verific…"
          : c.ok
          ? `Legat${c.webhook ? "" : " (fără mesaje primite: lipsesc WHATSAPP_VERIFY_TOKEN / WHATSAPP_APP_SECRET)"}. ${c.messages.length} mesaje păstrate.`
          : `Nelegat. Lipsesc din Secrets: ${c.missing.join(", ")}.`}
      </p>
      {c?.ok && c.messages.length > 0 && (
        <ul className="flex flex-col gap-1">
          {c.messages.slice(-8).map((m) => (
            <li key={m.id} className="text-sm text-purple-100">
              <span className="text-purple-300">{m.dir === "in" ? "De la" : "Către"} {m.name || m.phone}:</span> {m.text}
            </li>
          ))}
        </ul>
      )}
      <details className="text-xs text-purple-300/80">
        <summary className="cursor-pointer min-h-[44px] flex items-center">Adresa pentru webhook (la configurarea în Meta)</summary>
        <p className="mt-1 break-all">{origin}/api/whatsapp/webhook</p>
      </details>
    </section>
  );
}
