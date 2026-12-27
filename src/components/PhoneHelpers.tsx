import { useRef, useState } from "react";
import { card, ghost, primary } from "./ui-kit";

/** Ce poate face Aura în afara ei: vede ecranul când o chemi și scrie după dictare în orice aplicație. */
export function PhoneHelpers({ onImage }: { onImage: (image: Blob) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const n = window.APNative;
  const run = (fn: (() => string) | undefined, ok: string) => setMsg(fn ? fn() || ok : "Instalează versiunea nouă a aplicației Android.");
  return (
    <>
      <section aria-labelledby="ec-titlu" className={card}>
        <h3 id="ec-titlu" className="font-semibold text-white text-base">Întreabă despre o poză sau despre ecran</h3>
        <p className="text-sm text-purple-200/90">Încercuiești partea care te interesează și întrebi.</p>
        <input ref={input} type="file" accept="image/*" aria-label="Poza despre care întrebi" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onImage(f); }} />
        <button type="button" onClick={() => input.current?.click()} className={`${primary} self-start`}>Alege poza</button>
        {n ? (
          <>
            <p className="text-sm text-purple-200/90">Pentru ecranul altei aplicații, pune butonul „Întreabă Aura” lângă Wi-Fi și Bluetooth. Îl apeși oriunde ai fi; telefonul te întreabă de fiecare dată dacă lași ecranul văzut.</p>
            <button type="button" onClick={() => run(n.addScreenTile && (() => n.addScreenTile!()), "Confirmă în fereastra telefonului.")} className={`${ghost} self-start`}>Pune butonul „Întreabă Aura”</button>
          </>
        ) : (
          <p className="text-sm text-purple-200/90">Ecranul altor aplicații se vede doar din aplicația Android.</p>
        )}
      </section>
      {n && (
        <section aria-labelledby="dict-titlu" className={card}>
          <h3 id="dict-titlu" className="font-semibold text-white text-base">Dictare în orice aplicație</h3>
          <p className="text-sm text-purple-200/90">E o tastatură cu un buton mare de vorbit. O pornești o dată, apoi o alegi când vrei să dictezi în WhatsApp, e-mail sau oriunde.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => run(n.openKeyboardSettings && (() => n.openKeyboardSettings!()), "Pornește „Dictare AP Agent” din listă, apoi întoarce-te aici.")} className={primary}>1. Pornește tastatura</button>
            <button type="button" onClick={() => run(n.chooseKeyboard && (() => n.chooseKeyboard!()), "Alege „Dictare AP Agent”.")} className={ghost}>2. Alege tastatura</button>
          </div>
        </section>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
    </>
  );
}
