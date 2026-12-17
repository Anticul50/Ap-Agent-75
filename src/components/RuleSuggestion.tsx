import React, { useState } from "react";
import { addPreference, getActiveProject } from "../sdk/preferences-profile";

/** „Să rețin asta ca regulă?”: apare când utilizatorul a dat o regulă de durată. Nimic nu se salvează fără apăsare. */
export function RuleSuggestion({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [done, setDone] = useState("");
  const project = getActiveProject();
  if (done) return <p role="status" className="text-[11px] text-emerald-300/90 mt-1">{done}</p>;

  const save = (scope: "general" | "proiect") => {
    const p = addPreference({ text, scope, project, source: "corectie" });
    setDone(p ? (scope === "general" ? "Reținut. Se aplică de acum peste tot." : `Reținut pentru proiectul „${project}”.`) : "Nu am putut salva regula.");
  };

  return (
    <div className="mt-2 p-3 rounded-2xl border border-purple-700/50 bg-[#120f24] flex flex-col gap-2 text-xs text-purple-200">
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-sm">Să rețin asta ca regulă?</span>
        <input value={text} onChange={(e) => setText(e.target.value)} className="bg-[#0d0a1c] border border-purple-900/60 rounded-xl px-3 min-h-[44px] text-sm text-purple-100" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save("general")} className="min-h-[44px] px-3 rounded-xl bg-purple-600 text-white font-semibold">
          Da, peste tot
        </button>
        {project && (
          <button type="button" onClick={() => save("proiect")} className="min-h-[44px] px-3 rounded-xl border border-purple-700/60">
            Doar în „{project}”
          </button>
        )}
        <button type="button" onClick={() => setDone("Bine, doar pentru acum.")} className="min-h-[44px] px-3 rounded-xl border border-purple-900/50">
          Nu, doar acum
        </button>
      </div>
    </div>
  );
}
