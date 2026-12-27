import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { apiFetch } from "../lib/access-key";
import { readProfile, useProfile } from "../lib/business-profile";
import { createDraft, googleConnected } from "../lib/google-workspace";
import { newId } from "../lib/local-list";
import { offerLines, offerMarkdown, offerTitle, offerTotals, problemText, siteOffers, type SiteAudit, type SiteOffer } from "../lib/site-offer";
import { BusinessProfileForm } from "./BusinessProfileForm";
import { ExportButtons } from "./ExportButtons";
import { card, field, ghost, label, primary } from "./ui-kit";

export interface SiteRequest {
  url: string;
  client: string;
  /** Se schimbă la fiecare cerere, ca aceeași adresă să poată fi cerută din nou. */
  key: string;
}
const SEV = { critical: "Blochează folosirea", serious: "Îngreunează mult", moderate: "Îngreunează" } as const;

/** „Oferte”: verifici un site și primești raportul pe înțelesul clientului, cu oferta de reparare. */
export function OffersView({ onBack, request }: { onBack: () => void; request: SiteRequest | null }) {
  const offers = useSyncExternalStore(siteOffers.subscribe, siteOffers.get);
  const [url, setUrl] = useState("");
  const [client, setClient] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const open = offers.find((o) => o.id === openId);

  const check = async (address: string, name: string) => {
    setBusy(true);
    setMsg("Verific site-ul: pagina de start și încă patru pagini. Durează sub un minut.");
    try {
      const r = await apiFetch("/api/site-offer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: address }) });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) throw new Error(d?.error || "Serverul nu a răspuns. Încearcă din nou.");
      const audit: SiteAudit = d.audit;
      const o: SiteOffer = { id: newId(), client: name.trim(), audit, lines: offerLines(audit), days: 10, notes: "Oferta e valabilă 30 de zile.", updatedAt: new Date().toISOString() };
      siteOffers.set([o, ...siteOffers.get()]);
      setOpenId(o.id);
      setMsg(audit.findings.length ? `Gata: ${audit.findings.length} tipuri de probleme. Oferta e mai jos.` : "Gata: controlul automat nu a găsit probleme.");
    } catch (e: any) {
      setMsg(e?.message === "Failed to fetch" ? "Nu am internet sau serverul nu răspunde." : e?.message || "Nu am putut verifica site-ul.");
    } finally {
      setBusy(false);
    }
  };
  const done = useRef("");
  useEffect(() => {
    if (!request || done.current === request.key) return;
    done.current = request.key;
    setUrl(request.url);
    setClient(request.client);
    void check(request.url, request.client);
  }, [request]);

  return (
    <div className="flex-1 w-full flex flex-col gap-4 py-4 self-start">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3 gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Oferte</h2>
          <p className="text-sm text-purple-200/90">Dai adresa unui site și primești raportul de accesibilitate cu oferta pentru client.</p>
        </div>
        <button type="button" onClick={open ? () => setOpenId(null) : onBack} className="min-h-[44px] px-2 text-sm text-purple-300 hover:text-white">Înapoi</button>
      </div>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      {open ? (
        <Offer key={open.id} o={open} onGone={() => setOpenId(null)} />
      ) : (
        <>
          <form
            className={card}
            onSubmit={(e) => {
              e.preventDefault();
              void check(url, client);
            }}
          >
            <label className={label}>Adresa site-ului<input required inputMode="url" autoCapitalize="none" placeholder="firma.ro" value={url} onChange={(e) => setUrl(e.target.value)} className={field} /></label>
            <label className={label}>Clientul (opțional)<input value={client} maxLength={120} onChange={(e) => setClient(e.target.value)} className={field} /></label>
            <button type="submit" disabled={busy} className={`${primary} self-start`}>{busy ? "Verific…" : "Verifică și fă oferta"}</button>
          </form>
          {offers.length > 0 && (
            <section aria-labelledby="of-list" className={card}>
              <h3 id="of-list" className="text-base font-bold text-white">Ofertele tale</h3>
              <ul className="flex flex-col gap-2">
                {offers.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => setOpenId(o.id)} className={`${ghost} w-full text-left py-2`}>
                      {o.client || o.audit.host}
                      <span className="block font-normal text-purple-300">{o.audit.host} · {new Date(o.updatedAt).toLocaleDateString("ro-RO")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Offer({ o, onGone }: { o: SiteOffer; onGone: () => void }) {
  const p = useProfile();
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const save = (x: Partial<SiteOffer>) => siteOffers.set(siteOffers.get().map((y) => (y.id === o.id ? { ...y, ...x, updatedAt: new Date().toISOString() } : y)));
  const line = (id: string, x: object) => save({ lines: o.lines.map((l) => (l.id === id ? { ...l, ...x } : l)) });
  const t = offerTotals(o, p.rate);
  const text = offerMarkdown(o, p);
  return (
    <>
      <section aria-labelledby="of-found" className={card}>
        <h3 id="of-found" className="text-base font-bold text-white">Ce am găsit pe {o.audit.host}</h3>
        <p className="text-sm text-purple-200/90">
          Pagini verificate: {o.audit.pages.join(", ")}.
          {o.audit.failedPages.length ? ` Nu s-au deschis ${o.audit.failedPages.length}.` : ""}
          {o.audit.thin ? " Site-ul se construiește în browser, așa că programul a văzut puțin din el; verifică-l și cu mâna." : ""}
        </p>
        <ul className="flex flex-col gap-2">
          {o.audit.findings.map((f) => (
            <li key={f.id} className="border border-purple-900/50 rounded-xl p-3 text-sm text-purple-100">
              <strong className="text-white">{SEV[f.severity]}</strong> · {f.count === 1 ? "un caz" : `${f.count} cazuri`}
              <br />{problemText(f)}
              <br /><span className="text-purple-300">{f.criterion}{f.samples.length ? ` · de exemplu: ${f.samples.slice(0, 2).join(", ")}` : ""}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="of-edit" className={card}>
        <h3 id="of-edit" className="text-base font-bold text-white">Oferta</h3>
        <label className={label}>Clientul<input value={o.client} maxLength={120} onChange={(e) => save({ client: e.target.value })} className={field} /></label>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm text-purple-100 mb-1">Lucrările și orele, estimate; schimbă-le cum crezi</legend>
          {o.lines.map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <label className="flex-1 flex items-center gap-2 min-h-[44px] text-sm text-purple-100">
                <input type="checkbox" checked={l.on} onChange={(e) => line(l.id, { on: e.target.checked })} className="w-6 h-6 shrink-0" />
                {l.label}
              </label>
              <input type="number" min={0} step={0.5} inputMode="decimal" aria-label={`Ore pentru: ${l.label}`} value={l.hours} onChange={(e) => line(l.id, { hours: Math.max(0, Number(e.target.value) || 0) })} className={`${field} !w-20 shrink-0`} />
            </div>
          ))}
        </fieldset>
        <label className={label}>Termen, în zile lucrătoare<input type="number" min={0} inputMode="numeric" value={o.days || ""} onChange={(e) => save({ days: Math.max(0, Number(e.target.value) || 0) })} className={field} /></label>
        <label className={label}>Mențiuni<textarea rows={3} value={o.notes} onChange={(e) => save({ notes: e.target.value })} className={field} /></label>
        <BusinessProfileForm rate />
        <p role="status" className="text-base font-bold text-white">Total: {t.hours.toLocaleString("ro-RO")} ore{t.price ? `, ${t.price.toLocaleString("ro-RO")} lei` : ". Scrie tariful pe oră ca să apară prețul."}</p>
      </section>
      <section aria-labelledby="of-send" className={card}>
        <h3 id="of-send" className="text-base font-bold text-white">Descarcă sau pregătește e-mailul</h3>
        <ExportButtons title={offerTitle(o)} text={text} />
        <details>
          <summary className="min-h-[44px] flex items-center underline underline-offset-4 text-sm text-purple-100 cursor-pointer">Citește oferta întreagă</summary>
          <pre className="whitespace-pre-wrap font-sans text-sm text-purple-100">{text.replace(/\*\*/g, "").replace(/^## /gm, "")}</pre>
        </details>
        {googleConnected().connected && (
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMsg("");
              try {
                await createDraft({ to: to.trim() || undefined, subject: offerTitle(o), body: offerMarkdown(o, readProfile()).replace(/\*\*/g, "").replace(/^## /gm, "") });
                setMsg("Ciorna e în Gmail, la Ciorne. Nu am trimis nimic.");
              } catch (err: any) {
                setMsg(err?.message || "Nu am putut face ciorna.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className={label}>E-mailul clientului (opțional)<input type="email" value={to} onChange={(e) => setTo(e.target.value)} className={field} /></label>
            <button type="submit" disabled={busy} className={`${ghost} self-start`}>{busy ? "Pregătesc…" : "Fă ciorna în Gmail"}</button>
          </form>
        )}
        <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
        <button
          type="button"
          onClick={() => {
            siteOffers.set(siteOffers.get().filter((x) => x.id !== o.id));
            onGone();
          }}
          className="min-h-[44px] px-4 rounded-xl border border-rose-500/70 text-rose-100 text-sm font-semibold self-start"
        >
          Șterge oferta
        </button>
      </section>
    </>
  );
}
