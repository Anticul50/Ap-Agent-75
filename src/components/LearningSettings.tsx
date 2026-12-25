import React, { useState } from "react";
import { Download, Trash2, BookOpen, Sparkles, Folder, Plus, Layers, AlertCircle } from "lucide-react";
import { addPreference, getActiveProject, loadPreferences, removePreference, setActiveProject } from "../sdk/preferences-profile";
import { touchStamp } from "../lib/sync-tombstones";
import { currentPlatform, nativeCanScheduleExactAlarms, nativeOpenExactAlarmSettings } from "../platform/native-bridge";
import { countByDestination, exportJsonl, loadFeedbackExamples, removeFeedbackExample } from "../sdk/feedback-examples";

/**
 * Setări → Asistent: Ce a învățat agentul (profil aprobat local) și exemple de feedback.
 * Prezentat sub formă de casete organizate pe categorii.
 */
export function LearningSettings() {
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  const [project, setProject] = useState(getActiveProject());
  const [newRule, setNewRule] = useState("");
  const [newScope, setNewScope] = useState<"general" | "proiect">("general");
  const [showExamples, setShowExamples] = useState(false);
  const [briefAuto, setBriefAuto] = useState(() => {
    try {
      return localStorage.getItem("ap_briefing_auto_v1") === "1";
    } catch {
      return false;
    }
  });
  const prefs = loadPreferences();
  const examples = loadFeedbackExamples();
  const counts = countByDestination(examples);

  const download = (dest: "evaluare" | "antrenare") => {
    const body = exportJsonl(dest);
    if (!body) return;
    const url = URL.createObjectURL(new Blob([body + "\n"], { type: "application/jsonl" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `ap-agent-${dest}-${new Date().toISOString().slice(0, 10)}.jsonl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Alarm notification notice on Android */}
      {currentPlatform() === "android" && !nativeCanScheduleExactAlarms() && (
        <div className="p-4 rounded-xl border border-amber-500/50 bg-amber-950/30 text-xs text-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block text-sm mb-1 text-white">Alarme & Memento-uri exacte</span>
              Memento-urile sună și cu aplicația închisă, dar pot întârzia câteva minute fără permisiunea de sistem. Permite „Alarme și memento-uri” pentru precizie la minut.
            </div>
          </div>
          <button
            type="button"
            onClick={() => nativeOpenExactAlarmSettings()}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold transition-colors"
          >
            Permite
          </button>
        </div>
      )}

      {/* 1. Casetă Briefing Automat de Dimineață */}
      <div className="bg-[#181330] border border-purple-900/40 p-4 rounded-xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-purple-900/40 text-purple-300">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">Briefing automat la prima oră</h4>
            <p className="text-xs text-purple-300/70 mt-0.5">
              Generare automată a sintezei operative la prima deschidere după ora 06:00 (taskuri, Hunter, piață).
            </p>
          </div>
        </div>
        <label className="relative inline-flex items-center cursor-pointer shrink-0">
          <input
            type="checkbox"
            aria-label="Briefing automat la prima oră"
            checked={briefAuto}
            onChange={(e) => {
              setBriefAuto(e.target.checked);
              try {
                localStorage.setItem("ap_briefing_auto_v1", e.target.checked ? "1" : "0");
                touchStamp("briefing");
              } catch {
                /* ignorăm */
              }
            }}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-[#0e0b1c] peer-focus-visible:ring-2 peer-focus-visible:ring-purple-300 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#181330] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600 border border-purple-800"></div>
        </label>
      </div>

      {/* 2. Casetă Proiect activ & Reguli învățate */}
      <div className="bg-[#181330] border border-purple-900/40 p-5 rounded-xl flex flex-col gap-4">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-purple-400" />
            <span>Reguli învățate de agent (Profil operațional local)</span>
          </h4>
          <p className="text-xs text-purple-300/70 mt-0.5">
            Instrucțiuni confirmate de tine. Se injectează în contextul cererilor fără recalcularea modelului.
          </p>
        </div>

        {/* Proiect selector */}
        <div className="flex items-center gap-2 bg-[#0e0b1c] border border-purple-900/60 p-2 rounded-xl">
          <Folder className="w-4 h-4 text-purple-400 ml-1 shrink-0" />
          <input
            value={project}
            onChange={(e) => setProject(e.target.value)}
            onBlur={() => setActiveProject(project)}
            placeholder="Proiect activ (ex. Etichal UPA, Expansiune Google...)"
            className="bg-transparent text-xs text-white placeholder-purple-400/50 w-full focus:outline-hidden"
          />
          {project && (
            <span className="text-[10px] uppercase font-semibold text-purple-300 bg-purple-900/50 px-2 py-0.5 rounded">
              Activ
            </span>
          )}
        </div>

        {/* Adăugare regulă nouă */}
        <form
          className="flex flex-col sm:flex-row gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setActiveProject(project);
            if (addPreference({ text: newRule, scope: newScope, project, source: "manual" })) {
              setNewRule("");
              refresh();
            }
          }}
        >
          <input
            value={newRule}
            onChange={(e) => setNewRule(e.target.value)}
            placeholder="Adaugă o regulă nouă (ex. Când compari oferte, include mereu garanția)..."
            className="flex-1 bg-[#0e0b1c] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-purple-400"
          />
          <select
            aria-label="Unde se aplică regula"
            value={newScope}
            onChange={(e) => setNewScope(e.target.value as "general" | "proiect")}
            className="bg-[#0e0b1c] border border-purple-900/60 rounded-xl px-3 py-2 text-xs text-purple-200"
          >
            <option value="general">General (toate discuțiile)</option>
            <option value="proiect" disabled={!project.trim()}>
              Doar în proiectul curent
            </option>
          </select>
          <button
            type="submit"
            disabled={!newRule.trim()}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adaugă</span>
          </button>
        </form>

        {/* Grid de casete reguli */}
        {prefs.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-purple-900/40 text-center text-xs text-purple-400">
            Nicio regulă personalizată adăugată încă.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {prefs.map((p) => (
              <div
                key={p.id}
                className="p-2.5 sm:p-3.5 rounded-xl border bg-[#120f24] border-purple-900/50 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300 px-1.5 py-0.5 rounded bg-purple-900/40 border border-purple-800/40">
                    {p.scope === "general" ? "General" : `Proiect: ${p.project}`}
                  </span>
                  <button
                    type="button"
                    aria-label={`Șterge regula: ${p.text}`}
                    onClick={() => {
                      removePreference(p.id);
                      refresh();
                    }}
                    className="p-1 rounded-lg text-purple-400 hover:text-red-300 hover:bg-red-950/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-purple-100 font-medium leading-relaxed">
                  {p.text}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Casetă Exemple de Feedback & Bază de Evaluare */}
      <div className="bg-[#181330] border border-purple-900/40 p-5 rounded-xl flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              <span>Exemple de feedback & date de evaluare</span>
            </h4>
            <p className="text-xs text-purple-300/70 mt-0.5">
              Stocate exclusiv pe acest dispozitiv. Nu pleacă nicăieri fără acțiunea ta explicită de export.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-purple-300 bg-purple-950/60 px-2.5 py-1 rounded-lg border border-purple-900/60">
              Evaluare: {counts.evaluare} · Antrenare: {counts.antrenare}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!counts.evaluare}
            onClick={() => download("evaluare")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-purple-800/60 bg-[#120f24] hover:bg-purple-900/40 text-purple-200 hover:text-white text-xs font-medium transition-colors disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportă set evaluare (.jsonl)</span>
          </button>
          <button
            type="button"
            disabled={!counts.antrenare}
            onClick={() => download("antrenare")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-purple-800/60 bg-[#120f24] hover:bg-purple-900/40 text-purple-200 hover:text-white text-xs font-medium transition-colors disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportă set antrenare (.jsonl)</span>
          </button>
          <button
            type="button"
            onClick={() => setShowExamples((v) => !v)}
            className="px-3 py-1.5 rounded-xl border border-purple-800/60 bg-[#120f24] hover:bg-purple-900/40 text-purple-200 hover:text-white text-xs font-medium transition-colors"
          >
            {showExamples ? "Ascunde casetele de exemple" : "Vizualizează exemplele înregistrate"}
          </button>
        </div>

        {showExamples && (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 mt-1">
            {examples.length === 0 ? (
              <p className="text-xs text-purple-400 col-span-2 text-center py-2">
                Niciun exemplu colectat încă.
              </p>
            ) : (
              examples.map((e) => (
                <div
                  key={e.id}
                  className="p-3.5 rounded-xl border bg-[#120f24] border-purple-900/40 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        e.verdict === "bun"
                          ? "bg-emerald-950/60 text-emerald-300 border border-emerald-500/30"
                          : "bg-amber-950/60 text-amber-300 border border-amber-500/30"
                      }`}
                    >
                      {e.verdict === "bun" ? "Răspuns Bun" : "Răspuns Corectabil"} · {e.destination}
                    </span>
                    <button
                      type="button"
                      aria-label="Retrage exemplul"
                      onClick={() => {
                        removeFeedbackExample(e.id);
                        refresh();
                      }}
                      className="p-1 rounded text-purple-400 hover:text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-purple-200/90 line-clamp-3">
                    {e.request || "(fără cerere text)"}
                  </p>
                  <span className="text-[10px] text-purple-400/60 font-mono">
                    {new Date(e.createdAt).toLocaleDateString("ro-RO")}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
