import React, { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { addPreference, getActiveProject, loadPreferences, removePreference, setActiveProject } from "../sdk/preferences-profile";
import { touchStamp } from "../lib/sync-tombstones";
import { currentPlatform, nativeCanScheduleExactAlarms, nativeOpenExactAlarmSettings } from "../platform/native-bridge";
import { countByDestination, exportJsonl, loadFeedbackExamples, removeFeedbackExample } from "../sdk/feedback-examples";

/** Setări → Asistent: ce a învățat agentul (profil aprobat) și exemplele păstrate. Totul local. */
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

  const field = "bg-[#0d0a1c] border border-purple-900/60 rounded-xl px-3 min-h-[44px] text-sm text-purple-100";
  return (
    <div className="flex flex-col gap-4 pt-2 border-t border-purple-900/40">
      {currentPlatform() === "android" && !nativeCanScheduleExactAlarms() && (
        <div className="p-3 rounded-xl border border-amber-500/50 text-xs text-amber-100 flex flex-col gap-2">
          <span>Memento-urile sună și cu aplicația închisă, dar pot întârzia câteva minute. Pentru memento-uri la minut, permite „Alarme și memento-uri” pentru AP Agent.</span>
          <button type="button" onClick={() => nativeOpenExactAlarmSettings()} className="self-start min-h-[44px] px-4 rounded-xl bg-amber-600 text-white font-semibold">
            Deschide setarea
          </button>
        </div>
      )}

      <label className="flex items-start gap-3 min-h-[44px]">
        <input
          type="checkbox"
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
          className="accent-purple-600 w-5 h-5 mt-0.5"
        />
        <span>
          <span className="text-sm font-medium block">Briefing automat dimineața</span>
          <span className="text-xs text-purple-300/60">La prima deschidere după ora 6, o dată pe zi: azi, Hunter și modulele. Îl ceri oricând cu „Briefingul zilei” sau „briefingul de dimineață”.</span>
        </span>
      </label>

      <div>
        <span className="text-sm font-medium block">Ce a învățat agentul</span>
        <p className="text-xs text-purple-300/60">
          Reguli confirmate de tine. Se aplică imediat, prin context; modelul nu se schimbă. Le adaugi și din „Răspuns bun / slab” sub fiecare răspuns.
        </p>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs">Proiectul activ (regulile „de proiect” se aplică doar când e setat)</span>
        <input
          value={project}
          onChange={(e) => setProject(e.target.value)}
          onBlur={() => setActiveProject(project)}
          placeholder="ex. Etichal UPA"
          className={field}
        />
      </label>

      <form
        className="flex flex-wrap gap-2 items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setActiveProject(project);
          if (addPreference({ text: newRule, scope: newScope, project, source: "manual" })) {
            setNewRule("");
            refresh();
          }
        }}
      >
        <label className="flex flex-col gap-1 flex-1 min-w-[200px]">
          <span className="text-xs">Regulă nouă</span>
          <input value={newRule} onChange={(e) => setNewRule(e.target.value)} className={field} placeholder="ex. Când compari documente, separă publicarea de intrarea în vigoare." />
        </label>
        <select aria-label="Unde se aplică regula" value={newScope} onChange={(e) => setNewScope(e.target.value as "general" | "proiect")} className={field}>
          <option value="general">General</option>
          <option value="proiect" disabled={!project.trim()}>În proiect</option>
        </select>
        <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold">Adaugă</button>
      </form>

      {prefs.length === 0 ? (
        <p className="text-xs text-purple-300/60">Nicio regulă încă.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {prefs.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-2 bg-[#1a1533] border border-purple-900/50 rounded-xl p-3">
              <span className="text-sm">
                <span className="text-[10px] uppercase text-purple-400 block">{p.scope === "general" ? "General" : `Proiect: ${p.project}`}</span>
                {p.text}
              </span>
              <button type="button" aria-label={`Șterge regula: ${p.text}`} onClick={() => { removePreference(p.id); refresh(); }} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-purple-300 hover:text-red-300">
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Exemple păstrate</span>
        <p className="text-xs text-purple-300/60">
          Evaluare: {counts.evaluare} · Antrenare (cu acordul tău): {counts.antrenare}. Stau doar pe acest dispozitiv; nu pleacă nicăieri până nu le exporți tu.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!counts.evaluare} onClick={() => download("evaluare")} className="min-h-[44px] px-3 rounded-xl border border-purple-800/50 text-xs flex items-center gap-1.5 disabled:opacity-40">
            <Download className="w-4 h-4" aria-hidden="true" /> Exportă evaluarea
          </button>
          <button type="button" disabled={!counts.antrenare} onClick={() => download("antrenare")} className="min-h-[44px] px-3 rounded-xl border border-purple-800/50 text-xs flex items-center gap-1.5 disabled:opacity-40">
            <Download className="w-4 h-4" aria-hidden="true" /> Exportă antrenarea
          </button>
          <button type="button" aria-expanded={showExamples} onClick={() => setShowExamples((v) => !v)} className="min-h-[44px] px-3 rounded-xl border border-purple-800/50 text-xs">
            {showExamples ? "Ascunde exemplele" : "Vezi și retrage exemple"}
          </button>
        </div>
        {showExamples && (
          <ul className="flex flex-col gap-2">
            {examples.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-2 bg-[#1a1533] border border-purple-900/50 rounded-xl p-3 text-xs">
                <span>
                  <span className="text-[10px] uppercase text-purple-400 block">
                    {e.verdict === "bun" ? "Bun" : "Slab"} · {e.destination} · {new Date(e.createdAt).toLocaleDateString("ro-RO")}
                  </span>
                  {e.request.slice(0, 140) || "(fără cerere)"}
                </span>
                <button type="button" aria-label="Retrage exemplul" onClick={() => { removeFeedbackExample(e.id); refresh(); }} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-purple-300 hover:text-red-300">
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
