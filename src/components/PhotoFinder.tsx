import { useEffect, useState, useSyncExternalStore } from "react";
import { findPhotos, photoSearch, photoStatus, type FoundPhoto, type PhotoStatus } from "../lib/photos";
import { onNativeEvent } from "../platform/native-bridge";
import { card, field, ghost, label, primary } from "./ui-kit";

/** Instrumente: caută în pozele de pe telefon după ce e în ele. */
export function PhotoFinder({ onAsk }: { onAsk: (image: Blob) => void }) {
  const n = window.APNative;
  const asked = useSyncExternalStore(photoSearch.subscribe, photoSearch.get)[0];
  const [allowed, setAllowed] = useState(() => Boolean(n?.mediaAccess?.("photos")));
  const [status, setStatus] = useState<PhotoStatus | null>(() => (allowed ? photoStatus() : null));
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundPhoto[] | null>(null);
  const [msg, setMsg] = useState("");
  const search = (q: string, period = "") => {
    const r = findPhotos(q, period);
    setFound(r);
    setMsg(r.length ? `${r.length === 24 ? "Primele 24 de poze" : r.length === 1 ? "O poză" : `${r.length} ${r.length >= 20 ? "de " : ""}poze`} cu „${q}”.${r.some((p) => !p.full) ? " Unele se potrivesc doar în parte." : ""}` : `Nu găsesc poze cu „${q}”.`);
  };
  useEffect(() => onNativeEvent((ev) => {
    if (ev.type === "photos") setStatus(ev.status);
    else if (ev.type === "media_access") {
      const ok = Boolean(window.APNative?.mediaAccess?.("photos"));
      setAllowed(ok);
      if (ok) setStatus(photoStatus());
    }
  }), []);
  // Căutarea cerută prin voce apare aici.
  useEffect(() => {
    if (!asked || Date.now() - asked.at > 60_000) return;
    setQuery(asked.query);
    search(asked.query, asked.period);
  }, [asked?.at]);
  if (!n) return null;
  const old = !n.photoSearch;
  return (
    <section aria-labelledby="pz-titlu" className={card}>
      <h3 id="pz-titlu" className="font-semibold text-white text-base">Caută în poze</h3>
      <p className="text-sm text-purple-100">După ce se vede sau ce scrie în ele: „câine la mare”, „bon de la farmacie”, „munte iarna trecută”.</p>
      {old ? (
        <p className="text-sm text-amber-100">Instalează versiunea nouă a aplicației Android.</p>
      ) : !allowed ? (
        <button type="button" onClick={() => setMsg(n.askMediaAccess?.("photos") || "")} className={`${primary} self-start`}>Dă voie să vadă pozele</button>
      ) : (
        <>
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim()) search(query.trim()); }}>
            <label className={label}>Ce cauți
              <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" className={field} />
            </label>
            <button type="submit" disabled={!query.trim() || !status?.done} className={`${primary} self-start`}>Caută</button>
          </form>
          {status && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-purple-100">Am citit {status.done} din {status.total}{status.total >= 20 ? " de" : ""} poze.</p>
              <div className="flex flex-wrap gap-2">
                {status.done < status.total &&
                  (status.running ? (
                    <button type="button" onClick={() => n.photoIndexPause?.()} className={ghost}>Oprește citirea</button>
                  ) : (
                    <button type="button" onClick={() => { setMsg(n.photoIndexStart?.() || "Citesc pozele. Durează mai mult dacă ai multe; poți folosi telefonul."); setStatus({ ...status, running: true }); }} className={ghost}>{status.done ? "Citește și restul" : "Citește pozele"}</button>
                  ))}
                {status.done > 0 && !status.running && <button type="button" onClick={() => { n.photoIndexForget?.(); setStatus(photoStatus()); setFound(null); setMsg("Am uitat ce am citit. Pozele tale au rămas la locul lor."); }} className={ghost}>Uită ce ai citit</button>}
              </div>
              <p className="text-sm text-purple-100">Citirea se face pe telefon. Pozele nu pleacă nicăieri, decât dacă întrebi tu ceva despre una.</p>
            </div>
          )}
        </>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      {found && found.length > 0 && (
        <ul className="grid grid-cols-2 gap-3">
          {found.map((p) => {
            const day = new Date(p.at).toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric" });
            return (
              <li key={p.id} className="flex flex-col gap-2">
                <img src={`data:image/jpeg;base64,${p.thumb}`} alt={`Poză din ${day}`} className="w-full aspect-square object-cover rounded-xl" />
                <span className="text-sm text-purple-100">{day}</span>
                <button type="button" onClick={() => setMsg(n.openPhoto?.(p.id) || "")} aria-label={`Deschide poza din ${day}`} className={ghost}>Deschide</button>
                <button type="button" aria-label={`Întreabă despre poza din ${day}`} className={ghost} onClick={() => {
                  const b = n.photoImage?.(p.id);
                  if (b) onAsk(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: "image/jpeg" }));
                  else setMsg("Nu am putut deschide poza.");
                }}>Întreabă</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
