import { useEffect, useState } from "react";
import { allOldMessages, clearHistory, historyOn, setHistoryOn } from "../lib/chat-history";
import { card, ghost } from "./ui-kit";

/** Setări → Memorie: discuțiile păstrate, ca Aura să-și amintească ce ați vorbit. Fără listă de conversații. */
export function HistoryPanel() {
  const [on, setOn] = useState(historyOn);
  const [info, setInfo] = useState("");
  const [sure, setSure] = useState(false);
  const count = () => allOldMessages().then((l) => setInfo(l.length ? `${l.length} mesaje păstrate, din ${new Date(l[0]!.at).toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric" })}.` : "Niciun mesaj păstrat încă."), () => setInfo("Nu pot citi istoricul pe acest dispozitiv."));
  useEffect(() => void count(), []);
  return (
    <section aria-labelledby="hi-title" className={card}>
      <h3 id="hi-title" className="text-base font-bold text-white">Discuțiile vechi</h3>
      <p className="text-sm text-purple-100">Aura poate răspunde la „ce am vorbit despre oferta de la primărie luna trecută?”. Mesajele stau doar pe acest dispozitiv.</p>
      <label className="min-h-[44px] flex items-center gap-3 text-base text-purple-100">
        <input type="checkbox" checked={on} onChange={(e) => { setHistoryOn(e.target.checked); setOn(e.target.checked); }} className="w-6 h-6 shrink-0" />
        Ține minte ce vorbim
      </label>
      <p role="status" className="text-sm text-amber-100">{info}</p>
      {sure ? (
        <div role="group" aria-label="Confirmă ștergerea" className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void clearHistory().then(() => { setSure(false); void count(); })} className="min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-red-700 text-white">Da, șterge discuțiile</button>
          <button type="button" onClick={() => setSure(false)} className={ghost}>Nu</button>
        </div>
      ) : (
        <button type="button" onClick={() => setSure(true)} className={`${ghost} self-start`}>Șterge discuțiile păstrate</button>
      )}
    </section>
  );
}
