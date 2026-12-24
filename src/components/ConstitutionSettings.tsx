import React, { useEffect, useState } from "react";
import { MAX_AMENDMENTS_CHARS, clearRefusalLog, getAmendments, loadRefusalLog, setAmendments } from "../sdk/constitution-prefs";

/**
 * Setări → Constituția: rezumatul operativ (trimis la fiecare cerere), textul complet,
 * completările tale și jurnalul refuzurilor ocolite.
 */
export function ConstitutionSettings() {
  const [data, setData] = useState<{ version: string; kernel: string; operationalProfile?: string; text: string; directiveText?: string } | null>(null);
  const [error, setError] = useState("");
  const [amend, setAmend] = useState(getAmendments());
  const [saved, setSaved] = useState("");
  const [log, setLog] = useState(loadRefusalLog());

  useEffect(() => {
    fetch("/api/constitution")
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => setError("Nu pot încărca textul Constituției (fără internet?)."));
  }, []);

  return (
    <section aria-label="Constituția" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-5 text-sm text-purple-100">
      <p className="text-xs text-purple-300/80">
        Constituția AP Agent{data ? ` v${data.version}` : ""} spune cum lucrează agentul: libertate intelectuală, fără refuzuri generice, transparență despre ce model a răspuns.
        Legea și termenii obligatorii ai furnizorilor rămân deasupra ei (Art. 46 și 60), iar trimiterile, plățile și ștergerile cer în continuare confirmarea ta.
      </p>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-white">Rezumatul folosit la fiecare cerere</h3>
        <pre tabIndex={0} aria-label="Textul nucleului Constituției (derulabil)" className="text-xs whitespace-pre-wrap font-sans bg-[#0d0a1c] border border-purple-900/50 rounded-xl p-3 max-h-64 overflow-y-auto">
          {data?.kernel || "Se încarcă…"}
        </pre>
      </div>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setAmendments(amend);
          setSaved("Salvat. Se aplică de la următoarea cerere, pe toate dispozitivele sincronizate.");
        }}
      >
        <label htmlFor="ap-amend" className="text-sm font-semibold text-white">Completările tale</label>
        <p className="text-xs text-purple-300/70">
          Reguli în plus, cu vorbele tale (de ex. „La analiza politică, numește partidele și spune pe ce te bazezi”). Se adaugă la rezumat la fiecare cerere, inclusiv în Gemini Live.
        </p>
        <textarea
          id="ap-amend"
          value={amend}
          onChange={(e) => {
            setAmend(e.target.value.slice(0, MAX_AMENDMENTS_CHARS));
            setSaved("");
          }}
          rows={6}
          className="w-full bg-[#0d0a1c] border border-purple-900/60 rounded-xl p-3 text-sm"
        />
        <div className="flex items-center gap-3">
          <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white font-semibold">Salvează</button>
          <span className="text-xs text-purple-300/70">{amend.length}/{MAX_AMENDMENTS_CHARS}</span>
        </div>
        {saved && <p role="status" className="text-xs text-emerald-300">{saved}</p>}
      </form>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Refuzuri ocolite ({log.length})</h3>
          {log.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearRefusalLog();
                setLog([]);
              }}
              className="min-h-[44px] px-3 text-xs text-purple-300 hover:text-white"
            >
              Golește jurnalul
            </button>
          )}
        </div>
        {log.length === 0 ? (
          <p className="text-xs text-purple-300/70">Niciun refuz generic până acum. Când un model refuză, aici vezi cererea, ce s-a întâmplat și cine a răspuns.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {log.map((e, i) => (
              <div key={i} className="border border-purple-900/50 bg-[#181330] rounded-xl p-2.5 sm:p-3.5 text-xs flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-mono text-purple-400">
                      {new Date(e.at).toLocaleString("ro-RO")}
                    </span>
                    {e.provider && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300 bg-purple-900/40 px-1.5 py-0.5 rounded border border-purple-800/40">
                        {e.provider}
                      </span>
                    )}
                  </div>
                  <p className="text-purple-100 font-medium leading-relaxed">„{e.request}”</p>
                </div>
                {e.notes.length > 0 && (
                  <div className="pt-2 border-t border-purple-900/30 text-[11px] text-slate-300">
                    {e.notes.map((n, j) => (
                      <span key={j} className="block mt-0.5">{n}</span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {data?.operationalProfile && (
        <details>
          <summary className="cursor-pointer min-h-[44px] flex items-center text-sm font-semibold text-white">Profil operațional AP AGENT (25 de secțiuni)</summary>
          <pre className="text-xs whitespace-pre-wrap font-sans bg-[#0d0a1c] border border-purple-900/50 rounded-xl p-3 max-h-[60vh] overflow-y-auto mt-2">
            {data.directiveText || data.operationalProfile}
          </pre>
        </details>
      )}

      <details>
        <summary className="cursor-pointer min-h-[44px] flex items-center text-sm font-semibold text-white">Textul complet (65 de articole)</summary>
        <pre className="text-xs whitespace-pre-wrap font-sans bg-[#0d0a1c] border border-purple-900/50 rounded-xl p-3 max-h-[60vh] overflow-y-auto mt-2">
          {data?.text || "Textul complet nu e disponibil pe server (docs/AP_CONSTITUTION.md)."}
        </pre>
      </details>
    </section>
  );
}
