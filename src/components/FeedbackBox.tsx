import React, { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { addFeedbackExample, type FeedbackDestination, type FeedbackScope, type FeedbackVerdict } from "../sdk/feedback-examples";
import { addPreference, getActiveProject } from "../sdk/preferences-profile";

/**
 * „Răspuns bun / Răspuns slab” sub fiecare răspuns (Specificația de antrenare, §2).
 * Nimic nu se salvează fără confirmare; nimic nu pleacă din aplicație.
 */
export function FeedbackBox({
  request,
  response,
  engineNote,
  initialVerdict = null,
  onCancel,
}: {
  request: string;
  response: string;
  engineNote?: string;
  initialVerdict?: FeedbackVerdict | null;
  onCancel?: () => void;
}) {
  const [verdict, setVerdict] = useState<FeedbackVerdict | null>(initialVerdict);
  const [betterAnswer, setBetterAnswer] = useState("");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<FeedbackScope>("doar-aici");
  const [destination, setDestination] = useState<FeedbackDestination>("evaluare");
  const [trainingConsent, setTrainingConsent] = useState(false);
  const [done, setDone] = useState("");
  const project = getActiveProject();

  if (done) return <p className="text-sm text-emerald-300/90 mt-1" role="status">{done}</p>;

  const save = () => {
    const effectiveScope: FeedbackScope = scope === "proiect" && !project ? "doar-aici" : scope;
    const ex = addFeedbackExample({
      verdict: verdict!,
      request,
      response,
      engineNote,
      betterAnswer,
      reason,
      scope: effectiveScope,
      project: effectiveScope === "proiect" ? project : undefined,
      destination,
      trainingConsent,
    });
    const notes: string[] = [];
    if (ex && destination !== "nimic") notes.push(`Exemplu păstrat pentru ${ex.destination}.`);
    if (!ex && destination !== "nimic") notes.push("Nu am putut salva exemplul (stocare plină sau indisponibilă).");
    // Doar o regulă confirmată, cu domeniu ales, devine preferință (§1). „Doar aici” nu.
    if (effectiveScope !== "doar-aici" && reason.trim()) {
      const pref = addPreference({ text: reason, scope: effectiveScope, project, source: "corectie" });
      if (pref) notes.push(effectiveScope === "general" ? "Regula se aplică de acum peste tot." : `Regula se aplică în proiectul „${project}”.`);
    }
    if (scope === "proiect" && !project) notes.push("Nu ai un proiect activ (Setări → Asistent), așa că regula a rămas doar aici.");
    setDone(notes.join(" ") || "Mulțumesc, am notat.");
  };

  if (!verdict) {
    return (
      <div className="flex gap-2 mt-1" aria-label="Evaluează răspunsul">
        <button type="button" onClick={() => setVerdict("bun")} className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-purple-900/50 text-purple-300 hover:text-white hover:border-purple-400 flex items-center gap-1.5 text-xs">
          <ThumbsUp className="w-4 h-4" aria-hidden="true" />
          <span>Răspuns bun</span>
        </button>
        <button type="button" onClick={() => setVerdict("slab")} className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-purple-900/50 text-purple-300 hover:text-white hover:border-purple-400 flex items-center gap-1.5 text-xs">
          <ThumbsDown className="w-4 h-4" aria-hidden="true" />
          <span>Răspuns slab</span>
        </button>
      </div>
    );
  }

  const field = "w-full bg-[#0d0a1c] border border-purple-900/60 rounded-xl p-2 text-sm text-purple-100";
  return (
    <form
      className="mt-2 p-3 rounded-2xl border border-purple-800/50 bg-[#120f24] flex flex-col gap-3 text-xs text-purple-200"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="font-semibold text-sm">{verdict === "bun" ? "Ce a făcut bine?" : "Ce trebuia altfel?"}</p>
      {verdict === "slab" && (
        <label className="flex flex-col gap-1">
          <span>Cum trebuia să răspund (opțional)</span>
          <textarea value={betterAnswer} onChange={(e) => setBetterAnswer(e.target.value)} rows={3} className={field} />
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span>{verdict === "bun" ? "De ce e bun (și ce nu trebuie copiat)" : "De ce / regula de reținut"}</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={field} />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1">Se aplică</legend>
        {([
          ["doar-aici", "Doar aici (nu devine regulă)"],
          ["proiect", project ? `În proiectul „${project}”` : "În proiectul activ (niciunul setat)"],
          ["general", "General, peste tot"],
        ] as const).map(([val, label]) => (
          <label key={val} className="flex items-center gap-2 min-h-[44px]">
            <input type="radio" name="scope" checked={scope === val} onChange={() => setScope(val)} className="w-5 h-5 accent-purple-600" />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1">Păstrează exemplul pentru</legend>
        {([
          ["evaluare", "Evaluare (testul care nu intră niciodată în antrenare)"],
          ["antrenare", "Antrenare (doar cu acordul de mai jos)"],
          ["nimic", "Nimic (nu păstra exemplul)"],
        ] as const).map(([val, label]) => (
          <label key={val} className="flex items-center gap-2 min-h-[44px]">
            <input type="radio" name="dest" checked={destination === val} onChange={() => setDestination(val)} className="w-5 h-5 accent-purple-600" />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {destination === "antrenare" && (
        <label className="flex items-center gap-2 min-h-[44px]">
          <input type="checkbox" checked={trainingConsent} onChange={(e) => setTrainingConsent(e.target.checked)} className="w-5 h-5 accent-purple-600" />
          <span>Accept ca acest exemplu să fie folosit la antrenarea unui model. Fără bifă, rămâne la evaluare.</span>
        </label>
      )}
      <div className="flex gap-2">
        <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white font-semibold">Salvează</button>
        <button
          type="button"
          onClick={() => {
            setVerdict(null);
            onCancel?.();
          }}
          className="min-h-[44px] px-4 rounded-xl border border-purple-900/50 text-sm"
        >
          Renunță
        </button>
      </div>
    </form>
  );
}
