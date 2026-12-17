import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { PROSPECT_STAGES, loadProspects, removeProspect, upsertProspect, type ProspectStage } from "../lib/hunter-prospects";

/** Prospecții Hunter: etapă, ultimul contact, pasul următor. Aceeași listă pe care o vede și o actualizează agentul. */
export function HunterProspectsPanel() {
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  const prospects = loadProspects();
  const today = new Date().toISOString().slice(0, 10);
  const field = "bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 min-h-[44px] text-sm text-white";

  if (prospects.length === 0) {
    return (
      <p className="p-4 text-xs text-purple-300/75">
        Niciun prospect încă. Apasă „Salvează” pe o firmă cercetată sau spune-i agentului „adaugă firma X în Hunter”.
      </p>
    );
  }
  return (
    <section aria-label="Prospecți Hunter" className="p-4 flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-white">Prospecți ({prospects.length})</h3>
      <ul className="flex flex-col gap-3">
        {prospects.map((p) => {
          const due = p.nextDate && p.nextDate <= today && p.stage !== "câștigat" && p.stage !== "pierdut";
          return (
            <li key={p.key} className={`rounded-xl border p-3 flex flex-col gap-2 ${due ? "border-amber-500/60" : "border-purple-900/50"}`}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm text-white font-medium">
                  {p.name}
                  {p.cui ? <span className="text-xs text-purple-300/80"> · CUI {p.cui}</span> : null}
                  {p.lastContact ? <span className="block text-[11px] text-purple-300/70">Ultimul contact: {p.lastContact}</span> : null}
                  {due ? <span className="block text-[11px] text-amber-300">Pasul următor are termen azi sau a trecut.</span> : null}
                </span>
                <button
                  type="button"
                  aria-label={`Scoate ${p.name} din prospecți`}
                  onClick={() => {
                    removeProspect(p.key);
                    refresh();
                  }}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-purple-300 hover:text-red-300"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={`Etapa pentru ${p.name}`}
                  value={p.stage}
                  onChange={(e) => {
                    upsertProspect({ cui: p.cui, name: p.cui ? undefined : p.name, stage: e.target.value as ProspectStage });
                    refresh();
                  }}
                  className={field}
                >
                  {PROSPECT_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Pasul următor pentru ${p.name}`}
                  defaultValue={p.nextStep || ""}
                  placeholder="Pasul următor"
                  onBlur={(e) => {
                    if ((e.target.value || "") !== (p.nextStep || "")) {
                      upsertProspect({ cui: p.cui, name: p.cui ? undefined : p.name, nextStep: e.target.value });
                      refresh();
                    }
                  }}
                  className={`${field} flex-1 min-w-[160px]`}
                />
                <input
                  type="date"
                  aria-label={`Data pasului următor pentru ${p.name}`}
                  defaultValue={p.nextDate || ""}
                  onChange={(e) => {
                    upsertProspect({ cui: p.cui, name: p.cui ? undefined : p.name, nextDate: e.target.value });
                    refresh();
                  }}
                  className={field}
                />
              </div>
              {p.notes[0] ? <p className="text-xs text-purple-200/80">Notă: {p.notes[0].text}</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
