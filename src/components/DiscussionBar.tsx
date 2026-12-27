import { useDiscussion } from "../lib/discussion";

/** Cât timp Aura ascultă discuția, bara se vede în orice secțiune: nimeni nu e ascultat fără să se vadă. */
export function DiscussionBar({ onAsk, onEnd }: { onAsk: () => void; onEnd: (notes: boolean) => void }) {
  const d = useDiscussion();
  if (!d.on) return d.notice ? <p role="status" className="bg-amber-950 text-amber-50 text-sm px-4 py-2">{d.notice}</p> : null;
  const b = "min-h-[44px] px-3 rounded-xl text-sm font-semibold";
  const last = d.heard.at(-1)?.text;
  return (
    <div role="region" aria-label="Aura ascultă discuția" className="bg-sky-950 border-b border-sky-600 px-4 py-2 text-white flex flex-col gap-2">
      <p className="text-sm">
        <strong>Ascult discuția.</strong> Zi „Aura, …” când vrei să răspund. Spune-le celor din cameră că ascult.
      </p>
      <p role="status" className="text-sm text-sky-100 break-words">{d.notice || (last ? `Am auzit: „${last.length > 160 ? `…${last.slice(-160)}` : last}”` : "Încă nu am auzit nimic.")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!d.heard.length} onClick={onAsk} className={`${b} bg-white text-sky-950 disabled:opacity-60`}>Ce părere ai?</button>
        <button type="button" onClick={() => onEnd(true)} className={`${b} border border-sky-300`}>Oprește și fă notițe</button>
        <button type="button" onClick={() => onEnd(false)} className={`${b} border border-sky-300`}>Oprește</button>
      </div>
    </div>
  );
}
