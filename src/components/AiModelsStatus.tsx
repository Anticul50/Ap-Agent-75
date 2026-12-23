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
  const chain = (ids: Array<[string, string]>) => {
    const [first, ...rest] = ids.filter(([id]) => active(id)).map(([, name]) => name);
    if (!first) return "niciun model: lipsesc cheile de pe server";
    return rest.length ? `${first}. Rezerve: ${rest.join(", ")}` : first;
  };
  const luna: [string, string] = ["openai", "GPT-6 Luna"];
  const qwen: [string, string] = ["qwen", "Qwen 3.8"];
  const deepseek: [string, string] = ["deepseek", "DeepSeek"];
  const flash: [string, string] = ["gemini", "Gemini Flash-Lite"];
  const needsGemini = (name: string) => (active("gemini") ? name : "oprit: lipsește cheia Gemini de pe server");
  const rows = [
    ["Convorbirea vocală", needsGemini("Gemini Live")],
    ["Conversația scrisă și sarcinile lungi", chain([["groq", "Groq"], luna, qwen, deepseek, flash])],
    ["Imagini și documente scanate", chain([luna, qwen, flash])],
    ["Texte foarte lungi", chain([deepseek, ["groq", "Groq"], luna, flash])],
    ["Text din poze (Instrumente)", "PaddleOCR, pe telefon"],
    ["Căutarea în notițe și memorie", active("deepseek") ? "BGE-M3" : "modelul mic de pe server sau Gemini"],
    ["Căutarea Google din chat și din sarcinile lungi", needsGemini("Gemini Flash-Lite")],
    ["Videoclipuri YouTube", needsGemini("Gemini Helium")],
  ];

  return (
    <section aria-label="Modelele folosite" className="bg-[#120f24] border border-purple-900/40 p-6 rounded-2xl text-sm text-purple-100">
      {failed || !providers ? (
        <p role="status">{failed ? "Nu am putut întreba serverul." : "Verific…"}</p>
      ) : (
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5">
          {rows.map(([what, model]) => (
            <div key={what} className="min-w-0">
              <dt className="text-xs text-purple-300/85">{what}</dt>
              <dd className="font-semibold text-white leading-snug mt-0.5">{model}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
