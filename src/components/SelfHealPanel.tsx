import React, { useState } from "react";
import { useSyncExternalStore } from "react";
import { selfHealJournal, checkDailySelfHeal, retryProbeSimulation, type SelfHealErrorEntry } from "../lib/self-heal.ts";
import { learnFrom } from "../lib/own-skills.ts";

export function SelfHealPanel() {
  const entries = useSyncExternalStore(
    selfHealJournal.subscribe,
    selfHealJournal.get,
    selfHealJournal.get
  ) as SelfHealErrorEntry[];
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [simulationResult, setSimulationResult] = useState<{ id: string; before: string; after: string } | null>(null);

  React.useEffect(() => {
    checkDailySelfHeal();
  }, []);

  const handleApply = async (entry: SelfHealErrorEntry) => {
    if (!entry.repair) return;
    if (confirmText.trim().toLowerCase() !== "da") {
      alert("Te rog să scrii exact „da” pentru confirmare.");
      return;
    }
    // Apply repair
    if (entry.repair.type === "skill") {
      await learnFrom({ goal: entry.text, course: "Remediat prin autovindecare" }).catch(() => {});
    }
    const updated = entries.map((e: SelfHealErrorEntry) => {
      if (e.id === entry.id && e.repair) {
        return {
          ...e,
          resolved: true,
          repair: { ...e.repair, applied: true, rolledBack: false },
        };
      }
      return e;
    });
    selfHealJournal.set(updated);
    setConfirmingId(null);
    setConfirmText("");
  };

  const handleRollback = (entry: SelfHealErrorEntry) => {
    if (!entry.repair) return;
    const updated = entries.map((e: SelfHealErrorEntry) => {
      if (e.id === entry.id && e.repair) {
        return {
          ...e,
          resolved: false,
          repair: { ...e.repair, applied: false, rolledBack: true },
        };
      }
      return e;
    });
    selfHealJournal.set(updated);
  };

  const handleDismiss = (entry: SelfHealErrorEntry) => {
    const updated = entries.map((e: SelfHealErrorEntry) => (e.id === entry.id ? { ...e, resolved: true } : e));
    selfHealJournal.set(updated);
  };

  const handleSimulate = (entry: SelfHealErrorEntry) => {
    const res = retryProbeSimulation(entry.text);
    setSimulationResult({ id: entry.id, before: res.before, after: res.after });
  };

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-6 text-zinc-100">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Ce am greșit și ce repar (Autovindecare)</h2>
          <p className="text-sm text-zinc-400 mt-1">Jurnalul local de erori, reparații propuse și simulări de probă (sandbox).</p>
        </div>
        <button
          onClick={() => checkDailySelfHeal()}
          aria-label="Verifică zilnic greșelile pentru noi propuneri"
          className="min-h-[44px] min-w-[44px] px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-white font-medium shadow-sm transition"
        >
          Verifică greșeli noi
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="p-8 text-center bg-zinc-900/50 rounded-xl border border-zinc-800 text-zinc-400">
          Nu există nicio greșeală înregistrată în jurnal. Felicitari, totul funcționează perfect!
        </div>
      ) : (
        <div className="space-y-4">
          {entries.map((entry: SelfHealErrorEntry) => (
            <div key={entry.id} className={`p-4 rounded-xl border ${entry.resolved ? "bg-zinc-900/30 border-zinc-800 opacity-75" : "bg-zinc-900 border-zinc-700"}`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 text-xs font-semibold rounded ${entry.category === "failure" ? "bg-red-950 text-red-300 border border-red-800" : "bg-amber-950 text-amber-300 border border-amber-800"}`}>
                      {entry.category}
                    </span>
                    <span className="text-xs text-zinc-400">{new Date(entry.timestamp).toLocaleString("ro-RO")}</span>
                    {entry.resolved && <span className="text-xs px-2 py-0.5 bg-emerald-950 text-emerald-300 rounded font-medium">Rezolvat / Închis</span>}
                  </div>
                  <p className="text-sm font-medium text-zinc-200 mt-1">{entry.text}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleSimulate(entry)}
                    aria-label={`Simulează din nou proba pentru ${entry.text}`}
                    className="min-h-[44px] px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium rounded-lg transition"
                  >
                    Simulare probă
                  </button>
                  {!entry.resolved && entry.repair && !entry.repair.applied && (
                    <button
                      onClick={() => setConfirmingId(confirmingId === entry.id ? null : entry.id)}
                      aria-label={`Pune reparația pentru ${entry.text}`}
                      className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium rounded-lg transition"
                    >
                      Pune (Apply)
                    </button>
                  )}
                  {entry.repair?.applied && (
                    <button
                      onClick={() => handleRollback(entry)}
                      aria-label={`Dă înapoi reparația pentru ${entry.text}`}
                      className="min-h-[44px] px-3 py-2 bg-amber-700 hover:bg-amber-600 text-white text-sm font-medium rounded-lg transition"
                    >
                      Dă înapoi (Rollback)
                    </button>
                  )}
                  {!entry.resolved && (
                    <button
                      onClick={() => handleDismiss(entry)}
                      aria-label={`Nu, ignoră greșeala ${entry.text}`}
                      className="min-h-[44px] px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium rounded-lg transition"
                    >
                      Nu (Dismiss)
                    </button>
                  )}
                </div>
              </div>

              {entry.repair && (
                <div className="mt-3 p-3 bg-zinc-950/60 rounded-lg border border-zinc-800/80 text-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-indigo-400">Propunere reparație ({entry.repair.type === "code_jules" ? "Cod / Jules" : "Abilitate"})</span>
                    {entry.repair.applied && <span className="text-xs text-emerald-400 font-semibold">Aplicat activ</span>}
                    {entry.repair.rolledBack && <span className="text-xs text-amber-400 font-semibold">Dat înapoi (Rollback)</span>}
                  </div>
                  <p className="text-zinc-300">{entry.repair.description}</p>
                  {entry.repair.promptReady && (
                    <div className="p-2 bg-zinc-900 rounded font-mono text-xs text-zinc-400 overflow-x-auto">
                      {entry.repair.promptReady}
                    </div>
                  )}
                </div>
              )}

              {confirmingId === entry.id && entry.repair && (
                <div className="mt-3 p-3 bg-emerald-950/40 border border-emerald-800 rounded-lg space-y-3">
                  <p className="text-sm font-medium text-emerald-200">
                    Confirmare obligatorie: tastează exact <span className="font-bold underline">da</span> pentru a aplica reparația.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="Scrie „da” aici"
                      aria-label="Confirmă cu da"
                      className="min-h-[44px] px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      onClick={() => handleApply(entry)}
                      aria-label="Confirmă și aplică"
                      className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-lg transition"
                    >
                      Confirmă aplicarea
                    </button>
                    <button
                      onClick={() => { setConfirmingId(null); setConfirmText(""); }}
                      aria-label="Anulează confirmarea"
                      className="min-h-[44px] px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition"
                    >
                      Anulează
                    </button>
                  </div>
                </div>
              )}

              {simulationResult && simulationResult.id === entry.id && (
                <div className="mt-3 p-3 bg-indigo-950/40 border border-indigo-800 rounded-lg space-y-2 text-xs">
                  <div className="font-semibold text-indigo-300">Rezultat simulare probă (sandbox):</div>
                  <div className="text-zinc-300">{simulationResult.before}</div>
                  <div className="text-emerald-300">{simulationResult.after}</div>
                  <button
                    onClick={() => setSimulationResult(null)}
                    aria-label="Închide simularea"
                    className="mt-1 px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded"
                  >
                    Închide simularea
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
