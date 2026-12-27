import { useState } from "react";
import { AUTONOMY, getAutonomy, setAutonomy, type Autonomy } from "../lib/autonomy";
import { card } from "./ui-kit";

/** Setări → Confidențialitate: un singur comutator pentru cât lucrează Aura fără să întrebe. */
export function AutonomySettings() {
  const [mode, setMode] = useState(getAutonomy);
  return (
    <fieldset className={`${card} mb-4`}>
      <legend className="sr-only">Câtă libertate are Aura</legend>
      <h3 aria-hidden="true" className="text-base font-bold text-white">Câtă libertate are Aura</h3>
      {(Object.keys(AUTONOMY) as Autonomy[]).map((k) => (
        <label key={k} className={`min-h-[44px] flex items-start gap-3 p-3 rounded-xl border text-base text-white ${mode === k ? "border-purple-400 bg-purple-900/40" : "border-purple-900/50"}`}>
          <input type="radio" name="ap-libertate" checked={mode === k} onChange={() => { setAutonomy(k); setMode(k); }} className="w-6 h-6 mt-0.5 shrink-0" />
          <span className="flex flex-col gap-1">
            <span className="font-semibold">{AUTONOMY[k].name}</span>
            <span className="text-sm text-purple-100">{AUTONOMY[k].what}</span>
          </span>
        </label>
      ))}
      <p className="text-sm text-amber-100">Pe oricare o alegi, te întreb mereu înainte să trimit un mesaj, să plătesc, să șterg sau să public ceva. Alegerea e valabilă pe acest dispozitiv.</p>
    </fieldset>
  );
}
