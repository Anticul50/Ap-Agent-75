import React, { useEffect, useState } from "react";
import { getAccessKey, setAccessKey } from "../lib/access-key";

/** Setări → Confidențialitate: starea protecției cu cheie și cheia de pe acest dispozitiv. */
export function AccessKeySettings() {
  const [required, setRequired] = useState<boolean | null>(null);
  const [value, setValue] = useState(getAccessKey());
  const [msg, setMsg] = useState("");
  useEffect(() => {
    fetch("/api/access/status")
      .then((r) => r.json())
      .then((d) => setRequired(Boolean(d?.required)))
      .catch(() => setRequired(null));
  }, []);
  return (
    <section aria-label="Cheia de acces" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-2 text-sm text-purple-100 mb-4">
      <h3 className="font-semibold text-white">Cheia de acces</h3>
      {required === false && (
        <p className="text-xs text-amber-200">
          Atenție: serverul nu cere nicio cheie, deci oricine află adresa aplicației publicate o poate folosi, pe cheile și banii tăi.
          Pune în AI Studio → Settings → Secrets o variabilă AP_ACCESS_KEY (un șir lung, doar al tău), apoi scrie-l aici.
        </p>
      )}
      {required === true && <p className="text-xs text-emerald-300">Serverul e protejat: doar dispozitivele cu cheia pot folosi agentul.</p>}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setAccessKey(value);
          setMsg(value.trim() ? "Cheia e salvată pe acest dispozitiv." : "Cheia a fost ștearsă de pe acest dispozitiv.");
        }}
      >
        <input
          type="password"
          aria-label="Cheia de acces pe acest dispozitiv"
          autoComplete="current-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="flex-1 min-w-[180px] bg-[#0d0a1c] border border-purple-900/60 rounded-xl px-3 min-h-[44px]"
        />
        <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white font-semibold">Salvează</button>
      </form>
      {msg && <p role="status" className="text-xs text-purple-300">{msg}</p>}
    </section>
  );
}
