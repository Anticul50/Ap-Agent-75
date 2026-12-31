import { useEffect, useState } from "react";
import { addClip, forgetOwner, ownerStatus, PHRASES, recordClip, setOwnerOnly, testClip, type OwnerStatus } from "../lib/voice-owner";
import { card, ghost, primary } from "./ui-kit";

/** Setări → Voce: Aura învață vocea ta și, dacă vrei, răspunde doar ei când e chemată cu „Agent, …”. */
export function VoiceOwnerPanel() {
  const [s, setS] = useState<OwnerStatus | null>(null);
  const [step, setStep] = useState(-1); // fraza de citit acum; -1 = nu învăț
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => void ownerStatus().then(setS, (e) => setMsg(e.message)), []);

  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setMsg("");
    try {
      await job();
    } catch (e: any) {
      setMsg(e?.message || "Nu a mers. Încearcă din nou.");
    } finally {
      setBusy("");
    }
  };
  const read = () =>
    run("Te ascult… citește fraza.", async () => {
      const audio = await recordClip();
      setBusy("Învăț…");
      setS(await addClip(audio, step === 0));
      if (step + 1 < PHRASES.length) return setStep(step + 1);
      setStep(-1);
      setMsg("Gata, îți cunosc vocea. Acum poți bifa „Răspunde doar mie”.");
    });

  return (
    <section aria-labelledby="vo-title" className={card}>
      <h3 id="vo-title" className="text-base font-bold text-white">Vocea ta</h3>
      <p className="text-sm text-purple-100">
        Aura îți învață vocea din patru fraze. Apoi poate răspunde doar ție când o chemi cu „Agent, …” cu mâinile libere. Păstrează doar o amprentă a vocii, pe serverul tău, nu și înregistrarea.
      </p>
      {step >= 0 ? (
        <>
          <p className="text-sm text-purple-200">Fraza {step + 1} din {PHRASES.length}. Citește cu voce normală:</p>
          <p className="text-lg text-white font-semibold">{PHRASES[step]}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={Boolean(busy)} onClick={() => void read()} className={primary}>Citesc fraza</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => setStep(-1)} className={ghost}>Renunță</button>
          </div>
        </>
      ) : (
        <>
          {s?.enrolled && (
            <label className="min-h-[44px] flex items-center gap-3 text-base text-purple-100">
              <input type="checkbox" checked={s.only} disabled={Boolean(busy)} onChange={(e) => { const on = e.target.checked; void run("Schimb…", async () => { setS(await setOwnerOnly(on)); setMsg(on ? "De acum răspund doar vocii tale." : "Răspund oricui spune „Agent”."); }); }} className="w-6 h-6 shrink-0" />
              Răspunde doar mie
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={Boolean(busy)} onClick={() => { setMsg(""); setStep(0); }} className={s?.enrolled ? ghost : primary}>{s?.enrolled ? "Învață-mi vocea din nou" : "Învață-mi vocea"}</button>
            {s?.enrolled && <button type="button" disabled={Boolean(busy)} onClick={() => void run("Te ascult… spune ceva 3 secunde.", async () => { const audio = await recordClip(); setBusy("Verific…"); setMsg((await testClip(audio)).match ? "✓ Ești tu." : "✗ Nu te-am recunoscut. Dacă erai tu, învață-mi vocea din nou, într-un loc liniștit."); })} className={ghost}>Probează</button>}
            {Boolean(s?.clips) && <button type="button" disabled={Boolean(busy)} onClick={() => void run("Șterg…", async () => { setS(await forgetOwner()); setMsg("Am șters amprenta vocii."); })} className={ghost}>Șterge amprenta</button>}
          </div>
        </>
      )}
      <p role="status" className="text-sm text-amber-100 empty:hidden">{busy || msg}</p>
      <p className="text-sm text-purple-200/90">E un filtru, nu o parolă: o înregistrare cu vocea ta poate trece. La fraze foarte scurte poate fi nevoie să repeți. Când apeși tu pe microfon, Aura răspunde oricui vorbește.</p>
    </section>
  );
}
