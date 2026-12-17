import React, { useEffect, useState } from "react";
import { getAccessKey, setAccessKey } from "../lib/access-key";

/**
 * Apare când serverul cere cheia de acces (AP_ACCESS_KEY) și dispozitivul n-o are sau o are greșit.
 * Cheia se scrie o dată pe dispozitiv și rămâne doar aici.
 */
export function AccessKeyPrompt() {
  const [needed, setNeeded] = useState(false);
  const [value, setValue] = useState("");

  useEffect(() => {
    const onNeed = () => setNeeded(true);
    window.addEventListener("ap-access-required", onNeed);
    // La pornire: dacă serverul cere cheie și nu avem una, întrebăm direct.
    fetch("/api/access/status")
      .then((r) => r.json())
      .then((d) => {
        if (d?.required && !getAccessKey()) setNeeded(true);
      })
      .catch(() => {});
    return () => window.removeEventListener("ap-access-required", onNeed);
  }, []);

  if (!needed) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ap-key-title" className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-6">
      <form
        className="w-full max-w-sm bg-[#120f24] border border-purple-700/60 rounded-2xl p-5 flex flex-col gap-3 text-purple-100"
        onSubmit={(e) => {
          e.preventDefault();
          setAccessKey(value);
          window.location.reload();
        }}
      >
        <h2 id="ap-key-title" className="text-lg font-bold text-white">Cheia de acces</h2>
        <p className="text-sm text-purple-300/80">
          AP Agent e protejat: scrie cheia de acces (cea din AI Studio → Secrets → AP_ACCESS_KEY). O scrii o singură dată pe acest dispozitiv.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          <span>Cheia</span>
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="bg-[#0d0a1c] border border-purple-900/60 rounded-xl px-3 min-h-[48px] text-base text-white"
          />
        </label>
        <button type="submit" disabled={!value.trim()} className="min-h-[48px] rounded-xl bg-purple-600 text-white font-semibold disabled:opacity-40">
          Intră
        </button>
      </form>
    </div>
  );
}
