import { useState } from "react";
import { getServerBase, isBundledApp, setServerBase } from "../lib/server-base";

/** Doar în aplicația Android cu interfața inclusă: serverul opțional (Gemini, licitații, WhatsApp, vocea Mihai). */
export function ServerSettings() {
  const [url, setUrl] = useState(getServerBase());
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (!isBundledApp()) return null;
  const current = getServerBase();
  return (
    <section aria-label="Server" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-2 text-sm text-purple-100">
      <h3 className="font-semibold text-white">Server (opțional)</h3>
      <p className="text-xs text-purple-300/80">
        Aplicația merge și fără server: răspunde modelul de pe telefon, iar memoria, task-urile, finanțele și echipa stau pe telefon. Cu adresa
        Aurei publicate (se termină de obicei în „.run.app”) primești în plus Gemini, căutarea pe internet, licitațiile, WhatsApp Business și vocea Mihai.
      </p>
      <p className="text-xs" aria-live="polite">
        {current ? `Conectat la: ${current}` : "Fără server: doar pe telefon."}
      </p>
      <label className="text-xs flex flex-col gap-1">
        Adresa serverului
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          inputMode="url"
          placeholder="https://…run.app"
          className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-3 text-white"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const clean = url.trim();
            if (clean && !/^https:\/\//.test(clean)) {
              setMsg("Adresa trebuie să înceapă cu https://");
              return;
            }
            setBusy(true);
            const saved = setServerBase(clean);
            if (!saved) {
              setMsg("Am scos serverul: aplicația merge doar pe telefon.");
              setBusy(false);
              return;
            }
            try {
              const r = await fetch("/api/health", { cache: "no-store" });
              setMsg(r.ok ? "Serverul răspunde. Gata." : `Serverul a răspuns cu ${r.status}. Verifică adresa sau cheia de acces.`);
            } catch (e: any) {
              setMsg(`Serverul nu răspunde: ${e?.message || e}`);
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-xs font-semibold disabled:opacity-50"
        >
          {busy ? "Verific…" : "Salvează și verifică"}
        </button>
        {current && (
          <button
            type="button"
            onClick={() => {
              setServerBase("");
              setUrl("");
              setMsg("Am scos serverul: aplicația merge doar pe telefon.");
            }}
            className="min-h-[44px] px-4 rounded-xl border border-purple-600/60 text-xs"
          >
            Fără server
          </button>
        )}
      </div>
      {msg && <p role="status" className="text-xs text-amber-200">{msg}</p>}
    </section>
  );
}
