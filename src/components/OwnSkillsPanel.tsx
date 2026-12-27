import { useState, useSyncExternalStore } from "react";
import { learningOn, ownSkills, setLearningOn } from "../lib/own-skills";
import { card, field, ghost, label, primary } from "./ui-kit";

const times = (n: number) => (n === 1 ? "o dată" : `de ${n}${n >= 20 ? " de" : ""} ori`);

/** Setări → Competențe: ce a învățat Aura singură, din munca ei. */
export function OwnSkillsPanel() {
  const list = useSyncExternalStore(ownSkills.subscribe, ownSkills.get);
  const [on, setOn] = useState(learningOn);
  const [edit, setEdit] = useState<{ id: string; when: string; steps: string } | null>(null);
  const [msg, setMsg] = useState("");
  return (
    <section aria-labelledby="os-title" className={card}>
      <h3 id="os-title" className="text-base font-bold text-white">Ce a învățat Aura din munca ei</h3>
      <p className="text-sm text-purple-100">După o treabă mai mare sau după ce îi spui „perfect” la capătul unor corecturi, Aura își notează metoda și o folosește data viitoare. Păstrează pașii, nu și datele.</p>
      <label className="min-h-[44px] flex items-center gap-3 text-base text-purple-100">
        <input type="checkbox" checked={on} onChange={(e) => { setLearningOn(e.target.checked); setOn(e.target.checked); }} className="w-6 h-6 shrink-0" />
        Învață singură
      </label>
      {!list.length && <p className="text-sm text-purple-200">Încă nimic. Poți spune și tu, după o treabă reușită: „ține minte cum ai făcut”.</p>}
      <ul className="flex flex-col gap-3">
        {list.map((s) => (
          <li key={s.id} className="border border-purple-900/60 rounded-xl p-3 flex flex-col gap-2 text-sm text-purple-100">
            <h4 className="font-bold text-white">{s.name}</h4>
            {edit?.id === s.id ? (
              <form className="flex flex-col gap-2" onSubmit={(e) => {
                e.preventDefault();
                const steps = edit.steps.split("\n").map((x) => x.trim()).filter(Boolean);
                if (!steps.length || !edit.when.trim()) return setMsg("Scrie când se folosește și cel puțin un pas.");
                ownSkills.set(list.map((x) => (x.id === s.id ? { ...x, when: edit.when.trim(), steps, updatedAt: new Date().toISOString() } : x)));
                setEdit(null);
                setMsg("Am salvat.");
              }}>
                <label className={label}>Când se folosește<input value={edit.when} onChange={(e) => setEdit({ ...edit, when: e.target.value })} className={field} /></label>
                <label className={label}>Pașii, câte unul pe rând<textarea rows={6} value={edit.steps} onChange={(e) => setEdit({ ...edit, steps: e.target.value })} className={field} /></label>
                <div className="flex flex-wrap gap-2"><button type="submit" className={primary}>Salvează</button><button type="button" onClick={() => setEdit(null)} className={ghost}>Renunță</button></div>
              </form>
            ) : (
              <>
                <p>Când: {s.when}</p>
                <ol className="list-decimal pl-5 flex flex-col gap-1">{s.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
                {s.avoid.length > 0 && <p>De evitat: {s.avoid.join("; ")}</p>}
                <p className="text-purple-200">{s.uses ? `Folosită ${times(s.uses)}` : "Încă nefolosită"}{s.version > 1 ? `, îmbunătățită ${times(s.version - 1)}` : ""}.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setEdit({ id: s.id, when: s.when, steps: s.steps.join("\n") })} aria-label={`Schimbă: ${s.name}`} className={ghost}>Schimbă</button>
                  {s.before && <button type="button" onClick={() => { ownSkills.set(list.map((x) => (x.id === s.id ? { ...x, ...s.before!, before: undefined, version: x.version - 1, updatedAt: new Date().toISOString() } : x))); setMsg("Am revenit la varianta dinainte."); }} aria-label={`Varianta dinainte: ${s.name}`} className={ghost}>Varianta dinainte</button>}
                  <button type="button" onClick={() => { ownSkills.set(list.filter((x) => x.id !== s.id)); setMsg(`Am șters „${s.name}”.`); }} aria-label={`Șterge: ${s.name}`} className={ghost}>Șterge</button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
    </section>
  );
}
