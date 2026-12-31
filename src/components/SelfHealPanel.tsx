import { useState, useSyncExternalStore } from "react";
import { analyzeFaults, applyFix, faults, fixes, refuseFix, toAnalyze, tryFix, undoFix, type Fix, type Trial } from "../lib/self-heal";
import { card, ghost, primary } from "./ui-kit";

/** Setări → Ce am greșit: greșelile strânse și reparațiile propuse. Nimic nu se schimbă fără „Pune”. */
export function SelfHealPanel({ onTry, onJules }: { onTry: (request: string, method: string) => Promise<string>; onJules: (prompt: string) => void }) {
  const list = useSyncExternalStore(faults.subscribe, faults.get);
  const fixList = useSyncExternalStore(fixes.subscribe, fixes.get);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [trial, setTrial] = useState<Record<string, Trial>>({});
  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setMsg("");
    try {
      setMsg(await fn());
    } catch (e: any) {
      setMsg(e?.message === "Failed to fetch" ? "Nu am internet acum." : e?.message || "Nu a mers. Încearcă din nou.");
    } finally {
      setBusy("");
    }
  };
  const act = (fn: () => void, ok: string) => {
    try {
      fn();
      setMsg(ok);
    } catch {
      setMsg("Nu am putut salva. Memoria telefonului e plină.");
    }
  };
  const waiting = toAnalyze(list).length;
  const show = fixList.filter((f) => f.state !== "no");
  const item = (f: Fix) => (
    <li key={f.id} className={card}>
      <h4 className="text-base font-bold text-white">{f.kind === "method" ? f.skill!.name : "O schimbare în program"}</h4>
      <p className="text-sm text-purple-100">Ai cerut: „{f.request}”</p>
      <p className="text-sm text-purple-100">Ce n-a mers: {f.what}</p>
      <p className="text-sm text-white">De ce: {f.cause}</p>
      {f.skill && <ol className="list-decimal pl-5 text-sm text-white">{f.skill.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
      {f.prompt && <p className="text-sm text-white whitespace-pre-wrap break-words">{f.prompt}</p>}
      {trial[f.id] && (
        <div className="flex flex-col gap-2 text-sm text-white">
          <p className="whitespace-pre-wrap break-words"><strong>Fără reparație:</strong> {trial[f.id]!.before}</p>
          <p className="whitespace-pre-wrap break-words"><strong>Cu reparația:</strong> {trial[f.id]!.after}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {f.kind === "method" && f.state !== "on" && (
          <>
            <button type="button" disabled={Boolean(busy)} onClick={() => act(() => applyFix(f.id), `Am pus „${f.skill!.name}”. O vezi și în Competențe.`)} className={primary}>Pune<span className="sr-only"> {f.skill!.name}</span></button>
            <button type="button" disabled={Boolean(busy)} onClick={() => void run(f.id, async () => { const t = await tryFix(f, onTry); setTrial((x) => ({ ...x, [f.id]: t })); return "Am încercat de două ori, fără să execut nimic. Compară răspunsurile."; })} className={ghost}>{busy === f.id ? "Încerc…" : "Încearcă fără să execuți"}</button>
          </>
        )}
        {f.state === "on" && <button type="button" onClick={() => act(() => undoFix(f.id), "Am dat înapoi. Metoda nu se mai folosește.")} className={ghost}>Dă înapoi<span className="sr-only"> {f.skill?.name}</span></button>}
        {f.prompt && (
          <>
            <button type="button" onClick={() => void run("copy", async () => { await navigator.clipboard.writeText(f.prompt!); return "Am copiat. Îl lipești în AI Studio."; })} className={primary}>Copiază pentru AI Studio</button>
            <button type="button" onClick={() => { onJules(f.prompt!); setMsg("Am cerut o previzualizare de la Jules. Răspunsul vine în conversație."); }} className={ghost}>Cere-i lui Jules</button>
          </>
        )}
        {f.state !== "on" && <button type="button" onClick={() => act(() => refuseFix(f.id), "Bine, o las așa.")} className={ghost}>Nu</button>}
      </div>
    </li>
  );
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="sr-titlu" className={card}>
        <h3 id="sr-titlu" className="text-base font-bold text-white">Ce am greșit și ce repar</h3>
        <p className="text-sm text-purple-100">Notez aici ce nu mi-a ieșit și ce mi-ai corectat. O dată pe zi, când deschizi aplicația, caut cauza. Nimic nu se schimbă până nu apeși „Pune”.</p>
        <button type="button" disabled={Boolean(busy) || !waiting} onClick={() => void run("caut", async () => { const n = await analyzeFaults(); return n ? `Am ${n === 1 ? "o propunere" : `${n} propuneri`}.` : "Nu am găsit ceva ce pot repara singură."; })} className={`${primary} self-start`}>{busy === "caut" ? "Caut cauza…" : waiting ? "Caută cauza acum" : "Nimic nou de căutat"}</button>
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      </section>
      {show.length > 0 && <ul aria-label="Reparații propuse" className="flex flex-col gap-3">{show.map(item)}</ul>}
      <section aria-labelledby="sr-jurnal" className={card}>
        <h3 id="sr-jurnal" className="text-base font-bold text-white">Jurnalul greșelilor</h3>
        {list.length ? (
          <>
            <ul className="flex flex-col gap-2">
              {list.slice(0, 20).map((f) => (
                <li key={f.id} className="text-sm text-white break-words">
                  {f.kind === "corrected" ? "M-ai corectat: " : ""}{f.what}{f.times > 1 ? ` (de ${f.times} ori)` : ""}
                  <span className="block text-purple-100">La „{f.request}”, {new Date(f.at).toLocaleDateString("ro-RO")}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => act(() => faults.set([]), "Am golit jurnalul.")} className={`${ghost} self-start`}>Golește jurnalul</button>
          </>
        ) : (
          <p className="text-sm text-purple-100">Nu am nimic notat încă.</p>
        )}
        <p className="text-sm text-purple-100">Stă pe dispozitiv. Parolele, codurile, numerele lungi și adresele de e-mail nu se notează. La căutarea cauzei, cel mult trei rânduri merg la modelul AI.</p>
      </section>
    </div>
  );
}
