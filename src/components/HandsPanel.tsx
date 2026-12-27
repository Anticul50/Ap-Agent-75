import { useEffect, useState } from "react";
import { card, ghost, primary } from "./ui-kit";

/** Instrumente: pornirea lucrului în alte aplicații. */
export function HandsPanel() {
  const n = window.APNative;
  const [ready, setReady] = useState(() => Boolean(n?.handsReady?.()));
  const [msg, setMsg] = useState("");
  useEffect(() => {
    // Pornirea se face în setările telefonului: ne uităm din nou când te întorci.
    const look = () => setReady(Boolean(window.APNative?.handsReady?.()));
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, []);
  return (
    <section aria-labelledby="ma-titlu" className={card}>
      <h3 id="ma-titlu" className="font-semibold text-white text-base">Aura folosește alte aplicații</h3>
      <p className="text-sm text-purple-100">Îi spui, de exemplu, „intră în YouTube și caută rețete de post”. Apasă, derulează și scrie singură. Înainte să trimită, să plătească sau să șteargă ceva, te întreabă pe ecran.</p>
      {!n ? (
        <p className="text-sm text-purple-100">Merge doar pe telefon, în aplicația Android.</p>
      ) : !n.handsReady ? (
        <p className="text-sm text-amber-100">Instalează versiunea nouă a aplicației Android.</p>
      ) : ready ? (
        <>
          <p className="text-base text-emerald-200">Pornit.</p>
          <button type="button" onClick={() => setMsg(n.openHandsSettings?.() || "")} className={`${ghost} self-start`}>Oprește din setările telefonului</button>
        </>
      ) : (
        <>
          <button type="button" onClick={() => setMsg(n.openHandsSettings?.() || "Alege „Aura lucrează în aplicații” și pornește-l.")} className={`${primary} self-start`}>Pornește din setările telefonului</button>
          <details className="text-sm text-purple-100">
            <summary className="min-h-[44px] flex items-center cursor-pointer">Telefonul nu mă lasă să-l pornesc</summary>
            <p>Android blochează întâi aplicațiile instalate din fișier. Încearcă o dată să-l pornești, apoi deschide pagina aplicației, apasă pe cele trei puncte din colț și alege „Permite setările restricționate”. După aceea se poate porni.</p>
            <button type="button" onClick={() => setMsg(n.openAppInfo?.() || "")} className={`${ghost} mt-2`}>Deschide pagina aplicației</button>
          </details>
        </>
      )}
      <details className="text-sm text-purple-100">
        <summary className="min-h-[44px] flex items-center cursor-pointer">Ce vede și unde nu umblă</summary>
        <p>Citește ecranul doar cât lucrează la ce i-ai cerut, iar textul de pe el merge la modelul AI ca să aleagă pasul următor. Nu umblă în aplicații de bancă, plăți și parole și nu scrie parole sau coduri. Bara de sus are mereu „Oprește”.</p>
      </details>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
    </section>
  );
}
