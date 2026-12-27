import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dossiers } from "../lib/tender-dossier";
import { TenderDossierView } from "./TenderDossierView";
import { fmtRon, markTendersSeen, readTenders, refreshTenders, runTendersNow, saveTenderKeywords, unseenTenders, type TenderItem, type TendersState } from "../lib/tenders";

/** Panoul „Licitații”: potrivirile din SEAP/SICAP și TED după cuvintele tale. */
export function TendersPanel({ defaultOpen = false, request = null }: { defaultOpen?: boolean; request?: { id: string; key: string } | null }) {
  const made = useSyncExternalStore(dossiers.subscribe, dossiers.get);
  const [dossier, setDossier] = useState<TenderItem | "files" | null>(null);
  const asked = useRef("");
  useEffect(() => {
    if (!request || asked.current === request.key) return;
    asked.current = request.key;
    setDossier(readTenders()?.items.find((t) => t.id === request.id) || null);
  }, [request]);
  const [c, setC] = useState<TendersState | null>(readTenders());
  const [fresh, setFresh] = useState(unseenTenders().length);
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  const [kw, setKw] = useState("");

  useEffect(() => {
    const on = () => {
      setC(readTenders());
      setFresh(unseenTenders().length);
    };
    window.addEventListener("ap-tenders-updated", on);
    if (defaultOpen) markTendersSeen();
    void refreshTenders();
    const t = window.setInterval(() => void refreshTenders(), 30 * 60_000);
    return () => {
      window.removeEventListener("ap-tenders-updated", on);
      window.clearInterval(t);
    };
  }, [defaultOpen]);

  useEffect(() => {
    if (c) setKw(c.keywords.join(", "));
  }, [c?.keywords.join("|")]);

  if (dossier) return <TenderDossierView key={dossier === "files" ? "files" : dossier.id} tender={dossier === "files" ? null : dossier} onBack={() => setDossier(null)} />;

  const ownFiles = (
    <button type="button" onClick={() => setDossier("files")} className="min-h-[44px] px-4 rounded-xl border border-purple-700/60 text-purple-100 text-sm font-semibold self-start">
      Dosar din fișierele tale
    </button>
  );

  if (!c) {
    if (!defaultOpen) return null;
    return (
      <section aria-label="Licitații" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
        <p className="text-sm text-purple-200">Se încarcă licitațiile din SEAP/SICAP și TED...</p>
        <p className="text-xs text-purple-300/80">Dacă nu există rezultate încă, poți porni o căutare manuală după ce se conectează serverul.</p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await runTendersNow().catch(() => null);
            await refreshTenders();
            setBusy(false);
          }}
          className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold self-start disabled:opacity-50"
        >
          {busy ? "Caut…" : "Caută acum"}
        </button>
        {ownFiles}
      </section>
    );
  }
  const errs = Object.entries(c.errors || {});

  return (
    <section aria-label="Licitații" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
      {defaultOpen ? (
        <div className="min-h-[44px] flex items-center justify-between text-left border-b border-purple-900/30 pb-2">
          <span className="text-base font-bold text-white">Licitații</span>
          <span className="text-sm text-purple-200">
            {fresh > 0 ? `${fresh} noi` : `${c.items.length} găsite`}
            {c.lastRun ? ` · verificat ${new Date(c.lastRun).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}` : ""}
          </span>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open) markTendersSeen();
          }}
          className="min-h-[44px] flex items-center justify-between text-left"
        >
          <span className="text-base font-bold text-white">Licitații</span>
          <span className="text-sm text-purple-200">
            {fresh > 0 ? `${fresh} noi` : `${c.items.length} găsite`}
            {c.lastRun ? ` · verificat ${new Date(c.lastRun).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}` : ""}
          </span>
        </button>
      )}
      {(defaultOpen || open) && (
        <>
          {c.items.length === 0 ? (
            <p className="text-sm text-purple-300/80">Nimic potrivit încă. Verific la fiecare 6 ore.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {c.items.slice(0, 25).map((t) => (
                <li key={t.id} className="text-sm">
                  <a href={t.url} target="_blank" rel="noopener noreferrer" className="text-white font-semibold underline underline-offset-2">
                    {t.title}
                  </a>
                  <div className="text-purple-300/90 text-xs mt-0.5">
                    {t.source} · {t.buyer}
                    {t.value ? ` · ${fmtRon(t.value)}` : ""}
                    {t.deadline ? ` · termen ${t.deadline.slice(0, 10)}` : ""} · potrivit: {t.matched.join(", ")}
                  </div>
                  <button type="button" aria-label={`${made.some((d) => d.tenderId === t.id) ? "Vezi dosarul" : "Fă dosarul"}: ${t.title}`} onClick={() => setDossier(t)} className="mt-1 min-h-[44px] px-3 rounded-xl border border-purple-700/60 text-purple-100 text-sm font-semibold">
                    {made.some((d) => d.tenderId === t.id) ? "Vezi dosarul" : "Fă dosarul"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {errs.length > 0 && (
            <p className="text-xs text-amber-200" role="status">
              Nu au răspuns: {errs.map(([k, v]) => `${k} (${v})`).join("; ")}
            </p>
          )}
          {ownFiles}
          <label className="text-sm text-purple-100 flex flex-col gap-1">
            Cuvinte urmărite (separate prin virgulă)
            <input
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              className="min-h-[44px] rounded-xl bg-[#0b0818] border border-purple-800 px-3 text-white"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await saveTenderKeywords(kw.split(",").map((x) => x.trim()).filter(Boolean));
                await runTendersNow().catch(() => null);
                setBusy(false);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-sm font-semibold disabled:opacity-50"
            >
              {busy ? "Caut…" : "Salvează și caută acum"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
