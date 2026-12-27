import { endLesson, stepText, useLesson, useTaughtTasks, taughtTasks, type TaughtTask } from "../lib/taught-tasks";
import { card, ghost, primary } from "./ui-kit";

/** Cât timp Aura învață o treabă, vezi pașii ținuți minte, în orice secțiune. */
export function TeachBar({ onSay }: { onSay: (text: string) => void }) {
  const l = useLesson();
  if (!l) return null;
  const b = "min-h-[44px] px-4 rounded-xl text-sm font-semibold";
  const finish = (keep: boolean) => onSay(endLesson(keep).replace(/^[✓✗]\s*/, "") + ".");
  return (
    <div role="region" aria-label={`Învăț: ${l.name}`} className="bg-emerald-950 border-b border-emerald-600 px-4 py-2 text-white flex flex-col gap-2">
      <p className="text-sm"><strong>Învăț „{l.name}”.</strong> Fă pașii pe rând: vorbește, scrie sau deschide secțiuni.</p>
      <p role="status" className="text-sm text-emerald-100 break-words">{l.steps.length ? `Pasul ${l.steps.length}: ${stepText(l.steps.at(-1)!)}` : "Încă niciun pas."}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => finish(true)} className={`${b} bg-white text-emerald-950`}>Gata</button>
        <button type="button" onClick={() => finish(false)} className={`${b} border border-emerald-300`}>Renunță</button>
      </div>
    </div>
  );
}

/** Treburile învățate, cu pașii lor. */
export function TaughtTasksPanel({ onRun, onDelete }: { onRun: (t: TaughtTask) => void; onDelete: (t: TaughtTask) => void }) {
  const list = useTaughtTasks();
  return (
    <section aria-labelledby="treburi-titlu" className={card}>
      <h3 id="treburi-titlu" className="text-base font-bold text-white">Treburi învățate</h3>
      <p className="text-sm text-purple-200/90">Spune „învață o treabă, raportul de dimineață”, arată pașii o dată, apoi „gata”. Pe urmă e destul să spui „fă raportul de dimineață”.</p>
      {list.length === 0 && <p className="text-sm text-purple-200/90">Încă nu m-ai învățat nimic.</p>}
      {list.map((t) => (
        <article key={t.id} aria-label={t.name} className="border border-purple-900/50 rounded-xl p-3 flex flex-col gap-2">
          <h4 className="font-bold text-white">{t.name}</h4>
          <ol className="list-decimal pl-5 text-sm text-purple-100 flex flex-col gap-1">
            {t.steps.map((s, i) => (
              <li key={i}>
                {stepText(s)}{" "}
                {t.steps.length > 1 && (
                  <button type="button" aria-label={`Scoate pasul ${i + 1} din ${t.name}`} onClick={() => taughtTasks.set(taughtTasks.get().map((x) => (x.id === t.id ? { ...x, steps: x.steps.filter((_, j) => j !== i), updatedAt: new Date().toISOString() } : x)))} className="min-h-[44px] px-2 underline text-purple-300">
                    Scoate
                  </button>
                )}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-label={`Fă acum: ${t.name}`} onClick={() => onRun(t)} className={primary}>Fă acum</button>
            <button type="button" aria-label={`Șterge: ${t.name}`} onClick={() => onDelete(t)} className={ghost}>Șterge</button>
          </div>
        </article>
      ))}
    </section>
  );
}
