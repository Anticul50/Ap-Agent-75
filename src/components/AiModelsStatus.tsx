import { useEffect, useState } from "react";

type Provider = { id: string; label: string; configured: boolean };

/** Meniu → Modele AI: ce model lucrează la fiecare lucru, după starea reală a serverului. */
export function AiModelsStatus() {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/sdk/budget", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => setProviders(d.providers || []))
      .catch(() => setFailed(true));
  }, []);

  const active = (id: string) => Boolean(providers?.some((p) => p.id === id && p.configured));
  const flash = active("gemini") ? "Gemini Flash-Lite" : "niciun model (lipsește cheia Gemini de pe server)";
  const rows = [
    ["Convorbirea vocală", active("gemini") ? "Gemini Live" : "oprită: lipsește cheia Gemini de pe server"],
    ["Conversația scrisă și sarcinile lungi", active("groq") ? "Groq; dacă nu răspunde, Gemini Flash-Lite" : `${flash}. Groq nu e activ pe server.`],
    ["Internet, fișiere atașate și documente scanate", flash],
  ];

  return (
    <section aria-label="Modelele folosite" className="bg-[#120f24] border border-purple-900/40 p-6 rounded-2xl text-sm text-purple-100">
      {failed || !providers ? (
        <p role="status">{failed ? "Nu am putut întreba serverul." : "Verific…"}</p>
      ) : (
        <dl className="flex flex-col gap-4">
          {rows.map(([what, model]) => (
            <div key={what}>
              <dt className="text-xs text-purple-300/85">{what}</dt>
              <dd className="font-semibold text-white">{model}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
