import { useId, useState } from "react";
import { runPython, stopPython, usePythonBusy, type PyResult } from "../lib/python-run";
import { card, field, ghost, label, primary } from "./ui-kit";

function Result({ r }: { r: PyResult }) {
  return (
    <div role="status" className="flex flex-col gap-2 w-full min-w-0">
      <p className={`text-sm font-semibold ${r.ok ? "text-emerald-300" : "text-rose-300"}`}>{r.ok ? `✓ A rulat în ${(r.ms / 1000).toFixed(1).replace(".", ",")} s` : "✗ Nu a mers"}</p>
      {(r.out || !r.plots.length) && <pre tabIndex={0} aria-label="Rezultat" className="max-h-72 overflow-auto p-3 rounded-xl bg-black/50 text-sm text-white whitespace-pre-wrap break-words">{r.out || "(codul nu a afișat nimic)"}</pre>}
      {r.plots.map((p, i) => <img key={i} src={`data:image/png;base64,${p}`} alt={`Graficul ${i + 1} făcut de cod`} className="ap-keep-colors rounded-xl max-w-full bg-white" />)}
    </div>
  );
}

/** Butonul de sub un răspuns care conține cod Python. */
export function RunPythonButton({ code }: { code: string }) {
  const [r, setR] = useState<PyResult | null>(null);
  const busy = usePythonBusy();
  return (
    <div className="flex flex-col items-start gap-2 mt-2 w-full min-w-0">
      <button type="button" disabled={busy} onClick={() => { setR(null); void runPython(code).then(setR); }} className={ghost}>{busy ? "Rulează…" : "Rulează codul Python"}</button>
      {r && <Result r={r} />}
    </div>
  );
}

/** Instrumente → Python. */
export function PythonPanel() {
  const id = useId();
  const [code, setCode] = useState("preturi = [120, 80, 45.5]\nprint('Total:', sum(preturi))\nprint('Cu TVA 21%:', round(sum(preturi) * 1.21, 2))");
  const [r, setR] = useState<PyResult | null>(null);
  const busy = usePythonBusy();
  return (
    <section aria-labelledby={id} className={card}>
      <h3 id={id} className="text-base font-bold text-white">Python</h3>
      <p className="text-sm text-purple-100">Codul rulează pe telefonul tău, închis într-un loc separat: nu vede datele tale și nu trimite nimic. Prima pornire descarcă motorul, cam 13 MB.</p>
      <label className={label}>Codul<textarea value={code} onChange={(e) => setCode(e.target.value)} rows={7} spellCheck={false} autoCapitalize="off" autoCorrect="off" className={`${field} font-mono`} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !code.trim()} onClick={() => { setR(null); void runPython(code).then(setR); }} className={primary}>{busy ? "Rulează…" : "Rulează"}</button>
        {busy && <button type="button" onClick={stopPython} className={ghost}>Oprește</button>}
      </div>
      {r && <Result r={r} />}
      <p className="text-sm text-purple-200/90">Poți cere și în chat: „calculează cu Python…”.</p>
    </section>
  );
}
