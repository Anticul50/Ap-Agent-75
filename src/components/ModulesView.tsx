import React, { useState } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import {
  AP_MODULES,
  MODULE_STATUSES,
  addModuleNote,
  addModuleStep,
  completeModuleStep,
  getModuleState,
  removeModuleStep,
  updateModuleInfo,
} from "../lib/ap-modules";

/**
 * Module AP: fiecare modul are un dosar (adresă, stadiu, obiectiv, pași, note) pe care îl vede și agentul.
 * Hunter se deschide în ecranul lui.
 */
export function ModulesView({ onOpenHunter, onBack }: { onOpenHunter: () => void; onBack: () => void }) {
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  const [open, setOpen] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const field = "bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 min-h-[44px] text-sm text-white";

  return (
    <div className="flex-1 w-full flex flex-col gap-4 py-4">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
        <div>
          <h2 className="text-xl font-bold text-white">Module AP</h2>
          <p className="text-xs text-purple-300/70">
            Fiecare modul rămâne proiectul lui; de aici îl deschizi (sau îi spui agentului „deschide revista”) și îi ții dosarul: stadiu, obiectiv, pași, note.
          </p>
        </div>
        <button type="button" onClick={onBack} className="min-h-[44px] px-3 text-xs text-purple-400 hover:text-white">
          Înapoi
        </button>
      </div>

      <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        {AP_MODULES.map((def) => {
          const st = getModuleState(def.id);
          const openSteps = st.steps.filter((x) => !x.done);
          const due = openSteps.filter((x) => x.date && x.date <= today).length;
          const isOpen = open === def.id;
          return (
            <li key={def.id} className={`bg-[#120f24] border rounded-2xl ${isOpen ? "lg:col-span-2 " : ""}${due ? "border-amber-500/60" : "border-purple-900/40"}`}>
              <div className="flex items-stretch">
              <button
                type="button"
                aria-expanded={def.id === "hunter" ? undefined : isOpen}
                onClick={() => (def.id === "hunter" ? onOpenHunter() : setOpen(isOpen ? null : def.id))}
                className="w-full min-h-[44px] p-4 flex items-center justify-between gap-3 text-left"
              >
                <span>
                  <span className="font-bold text-white block">{def.name}</span>
                  <span className="text-xs text-purple-300/70 block">{def.desc}</span>
                  {def.id !== "hunter" && (openSteps.length > 0 || due > 0) && (
                    <span className={`text-xs block mt-1 ${due ? "text-amber-300" : "text-purple-300/80"}`}>
                      {openSteps.length} pași deschiși{due ? `, ${due} cu termen azi sau depășit` : ""}
                    </span>
                  )}
                </span>
                <span className="text-xs bg-purple-950/80 border border-purple-800/40 px-2.5 py-1 rounded-full text-purple-300 shrink-0">
                  {def.id === "hunter" ? "deschide" : st.status || def.defaultStatus}
                </span>
              </button>
              {def.id !== "hunter" && (st.url || st.adminUrl) && (
                <div className="flex flex-col justify-center gap-1 pr-3">
                  {st.url && (
                    <a
                      href={st.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Deschide ${def.name}`}
                      className="min-h-[44px] px-3 rounded-xl bg-purple-600 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" /> Deschide
                    </a>
                  )}
                  {st.adminUrl && (
                    <a
                      href={st.adminUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Deschide administrarea ${def.name}`}
                      className="min-h-[44px] px-3 rounded-xl border border-purple-700/60 text-purple-100 text-xs flex items-center"
                    >
                      Administrare
                    </a>
                  )}
                </div>
              )}
              </div>

              {isOpen && def.id !== "hunter" && (
                <div className="px-4 pb-4 flex flex-col gap-3 text-sm text-purple-100">
                  <div className="flex flex-wrap gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs">Stadiu</span>
                      <select
                        value={st.status || def.defaultStatus}
                        onChange={(e) => {
                          updateModuleInfo(def.id, { status: e.target.value });
                          refresh();
                        }}
                        className={field}
                      >
                        {MODULE_STATUSES.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 flex-1 min-w-[200px]">
                      <span className="text-xs">Adresa aplicației (https://)</span>
                      <input
                        defaultValue={st.url || ""}
                        onBlur={(e) => {
                          updateModuleInfo(def.id, { url: e.target.value });
                          refresh();
                        }}
                        placeholder="https://..."
                        className={field}
                      />
                    </label>
                    <label className="flex flex-col gap-1 flex-1 min-w-[200px]">
                      <span className="text-xs">Adresa administrării / redacției (opțional)</span>
                      <input
                        defaultValue={st.adminUrl || ""}
                        onBlur={(e) => {
                          updateModuleInfo(def.id, { adminUrl: e.target.value });
                          refresh();
                        }}
                        placeholder="https://.../redactie"
                        className={field}
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs">Obiectivul acum</span>
                    <input
                      defaultValue={st.goal || ""}
                      onBlur={(e) => {
                        updateModuleInfo(def.id, { goal: e.target.value });
                        refresh();
                      }}
                      placeholder="ex. 10 instituții înscrise până în martie"
                      className={field}
                    />
                  </label>

                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold">Pași</span>
                    {st.steps.length === 0 && <p className="text-xs text-purple-300/85">Niciun pas.</p>}
                    <ul className="flex flex-col gap-1">
                      {st.steps.map((x) => (
                        <li key={x.id} className="flex items-center gap-2">
                          <label className="flex items-center gap-2 flex-1 min-h-[44px]">
                            <input
                              type="checkbox"
                              checked={x.done}
                              disabled={x.done}
                              onChange={() => {
                                completeModuleStep(def.id, x.id);
                                refresh();
                              }}
                              className="accent-purple-600 w-5 h-5"
                            />
                            <span className={x.done ? "line-through text-purple-300/50" : x.date && x.date <= today ? "text-amber-200" : ""}>
                              {x.text}
                              {x.date ? <span className="text-xs text-purple-300/70"> · {x.date}</span> : null}
                            </span>
                          </label>
                          <button
                            type="button"
                            aria-label={`Șterge pasul ${x.text}`}
                            onClick={() => {
                              removeModuleStep(def.id, x.id);
                              refresh();
                            }}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-purple-300 hover:text-red-300"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <form
                      className="flex flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = e.currentTarget;
                        const text = (f.elements.namedItem("step") as HTMLInputElement).value;
                        const date = (f.elements.namedItem("date") as HTMLInputElement).value;
                        if (addModuleStep(def.id, text, date)) {
                          f.reset();
                          refresh();
                        }
                      }}
                    >
                      <input name="step" aria-label={`Pas nou pentru ${def.name}`} placeholder="Pas nou" className={`${field} flex-1 min-w-[160px]`} />
                      <input name="date" type="date" aria-label="Termen (opțional)" className={field} />
                      <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold">
                        Adaugă
                      </button>
                    </form>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold">Note</span>
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const input = e.currentTarget.elements.namedItem("note") as HTMLInputElement;
                        if (addModuleNote(def.id, input.value)) {
                          input.value = "";
                          refresh();
                        }
                      }}
                    >
                      <input name="note" aria-label={`Notă nouă pentru ${def.name}`} placeholder="Notă" className={`${field} flex-1`} />
                      <button type="submit" className="min-h-[44px] px-4 rounded-xl border border-purple-700/60 text-sm">
                        Notează
                      </button>
                    </form>
                    <ul className="flex flex-col gap-1">
                      {st.notes.map((n, i) => (
                        <li key={i} className="text-xs text-purple-200/90">
                          <span className="text-purple-400">{new Date(n.at).toLocaleDateString("ro-RO")}:</span> {n.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
