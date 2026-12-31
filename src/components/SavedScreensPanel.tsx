import React, { useEffect, useState } from "react";
import { loadSavedScreens, saveSavedScreens, type DynamicScreenSpec, buildScreenForQuery } from "../lib/dynamic-screen";

interface SavedScreensPanelProps {
  onOpenScreen: (spec: DynamicScreenSpec) => void;
  tasks?: any[];
  reminders?: any[];
  things?: any[];
}

export function SavedScreensPanel({ onOpenScreen, tasks = [], reminders = [], things = [] }: SavedScreensPanelProps) {
  const [screens, setScreens] = useState<DynamicScreenSpec[]>([]);

  const refreshScreens = () => {
    setScreens(loadSavedScreens());
  };

  useEffect(() => {
    refreshScreens();
    const handleChanged = () => refreshScreens();
    window.addEventListener("ap-screens-changed", handleChanged);
    return () => window.removeEventListener("ap-screens-changed", handleChanged);
  }, []);

  const handleOpenFresh = (s: DynamicScreenSpec) => {
    // Redeschide cu date proaspete din sursele reale
    const fresh = buildScreenForQuery(s.title, tasks, reminders, things);
    fresh.id = s.id; // Păstrează id-ul original
    onOpenScreen(fresh);
  };

  const handleDelete = (id?: string) => {
    if (!id) return;
    const current = loadSavedScreens();
    const next = current.filter((s) => s.id !== id);
    saveSavedScreens(next);
    refreshScreens();
  };

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-6 text-purple-100">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Ecrane Păstrate</h2>
          <p className="text-xs text-purple-300 mt-1">
            Ecrane dinamice salvate (până la 20). Se redeschid oricând cu date proaspete și sunt incluse în backupul criptat.
          </p>
        </div>
        <span className="text-xs px-3 py-1 bg-purple-950/70 border border-purple-800 rounded-lg text-purple-200 self-start sm:self-auto">
          {screens.length} din 20 păstrate
        </span>
      </div>

      {screens.length === 0 ? (
        <div className="p-8 text-center bg-[#120f24] border border-purple-900/40 rounded-2xl text-purple-300">
          Nu ai niciun ecran păstrat încă. Când Aura îți creează un ecran dinamic, apasă butonul <strong>„Păstrează”</strong> pentru a-l salva aici.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {screens.map((s, idx) => (
            <div key={s.id || idx} className="p-4 bg-[#120f24] border border-purple-900/50 rounded-2xl flex flex-col justify-between gap-3 hover:border-purple-700 transition">
              <div>
                <h3 className="text-base font-bold text-white">{s.title}</h3>
                <div className="text-xs text-purple-300 mt-1 flex flex-wrap items-center gap-2">
                  <span>Sursă: {s.source}</span>
                  <span>•</span>
                  <span>Păstrat: {s.timestamp}</span>
                </div>
                <div className="text-xs text-purple-400 mt-2">
                  {s.components.length} {s.components.length === 1 ? "componentă" : "componente"}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-purple-900/40">
                <button
                  type="button"
                  onClick={() => handleOpenFresh(s)}
                  aria-label={`Deschide cu date proaspete ecranul ${s.title}`}
                  className="min-h-[44px] flex-1 px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold rounded-xl transition"
                >
                  Deschide (date proaspete)
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  aria-label={`Șterge ecranul păstrat ${s.title}`}
                  className="min-h-[44px] px-3 py-2 bg-purple-950 hover:bg-purple-900 text-purple-300 hover:text-white text-xs font-semibold rounded-xl border border-purple-800 transition"
                >
                  Șterge
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
