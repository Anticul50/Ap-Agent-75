import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { apiFetch } from "../lib/access-key";
import { readProfile, useProfile } from "../lib/business-profile";
import { createDraft, googleConnected } from "../lib/google-workspace";
import { newId } from "../lib/local-list";
import { apiOrigin } from "../lib/server-base";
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

interface ApsBadgeItem {
  id: string;
  url: string;
  host: string;
  client: string;
  lastCheckedAt: string;
  status: "verified" | "issues" | "unverified";
  error?: string;
  findingTypesCount: number;
  findingsCount: number;
  embedHtml: string;
}

const SEV = { critical: "Blochează folosirea", serious: "Îngreunează mult", moderate: "Îngreunează" } as const;
const BADGE_STATUS_LABEL = { verified: "Verificat APS", issues: "Cu probleme", unverified: "Neverificat" } as const;

/** „Oferte”: verifici un site și primești raportul pe înțelesul clientului, cu oferta de reparare și Certificatul APS viu. */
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
          <p className="text-sm text-purple-200/90">Dai adresa unui site și primești raportul de accesibilitate cu oferta pentru client și Certificatul APS viu.</p>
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
          <ApsBadgesSection />
        </>
      )}
    </div>
  );
}

function ApsBadgesSection() {
  const [badges, setBadges] = useState<ApsBadgeItem[]>([]);
  const [siteUrl, setSiteUrl] = useState("");
  const [clientName, setClientName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await apiFetch("/api/aps-badge");
      const d = await r.json().catch(() => null);
      if (r.ok && Array.isArray(d?.badges)) setBadges(d.badges);
    } catch {
      /* server indisponibil */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createBadge = async () => {
    setBusyId("new");
    setStatusMsg("Verific site-ul și emit certificatul APS viu…");
    try {
      const r = await apiFetch("/api/aps-badge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: siteUrl, client: clientName }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.badge) throw new Error(d?.error || "Nu am putut emite certificatul.");
      setBadges((prev) => [d.badge, ...prev]);
      setSiteUrl("");
      setClientName("");
      setStatusMsg(
        d.badge.status === "unverified"
          ? `Certificatul a fost emis, dar site-ul nu a răspuns și apare „Neverificat” (${d.badge.error || "fără răspuns"}).`
          : `Certificatul APS viu pentru ${d.badge.host} este gata: ${BADGE_STATUS_LABEL[d.badge.status as keyof typeof BADGE_STATUS_LABEL]}.`
      );
    } catch (e: any) {
      setStatusMsg(e?.message || "Nu am putut emite certificatul.");
    } finally {
      setBusyId(null);
    }
  };

  const recheckBadge = async (id: string, host: string) => {
    setBusyId(id);
    setStatusMsg(`Reverific ${host}…`);
    try {
      const r = await apiFetch(`/api/aps-badge/${encodeURIComponent(id)}/check`, { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.badge) throw new Error(d?.error || "Nu am putut reverifica site-ul.");
      setBadges((prev) => prev.map((b) => (b.id === id ? d.badge : b)));
      setStatusMsg(
        d.badge.status === "unverified"
          ? `${host} nu a răspuns și apare acum „Neverificat”.`
          : `${host}: ${BADGE_STATUS_LABEL[d.badge.status as keyof typeof BADGE_STATUS_LABEL]}.`
      );
    } catch (e: any) {
      setStatusMsg(e?.message || "Nu am putut reverifica site-ul.");
    } finally {
      setBusyId(null);
    }
  };

  const deleteBadge = async (id: string, host: string) => {
    setBusyId(id);
    try {
      const r = await apiFetch(`/api/aps-badge/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) {
        const d = await r.json().catch(() => null);
        throw new Error(d?.error || "Nu am putut șterge ecusonul.");
      }
      setBadges((prev) => prev.filter((b) => b.id !== id));
      setStatusMsg(`Am șters ecusonul pentru ${host}.`);
    } catch (e: any) {
      setStatusMsg(e?.message || "Nu am putut șterge ecusonul.");
    } finally {
      setBusyId(null);
    }
  };

  const copyEmbed = async (html: string, host: string) => {
    try {
      await navigator.clipboard.writeText(html);
      setStatusMsg(`Am copiat codul ecusonului pentru ${host}.`);
    } catch {
      setStatusMsg("Selectează codul din casetă și copiază-l manual.");
    }
  };

  const base = typeof window !== "undefined" ? apiOrigin() : "";

  return (
    <section aria-labelledby="aps-badges" className={card}>
      <div>
        <h3 id="aps-badges" className="text-base font-bold text-white">Certificate APS vii (ecusoane)</h3>
        <p className="text-sm text-purple-200/90">
          Ecuson public pentru site-ul clientului, cu pagină de verificare și reverificare săptămânală. Dacă site-ul nu răspunde, apare automat „Neverificat”.
        </p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void createBadge();
        }}
      >
        <label className={label}>
          Adresa site-ului pentru certificat
          <input required inputMode="url" autoCapitalize="none" placeholder="firma.ro" value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} className={field} />
        </label>
        <label className={label}>
          Clientul (opțional)
          <input value={clientName} maxLength={120} onChange={(e) => setClientName(e.target.value)} className={field} />
        </label>
        <button type="submit" disabled={busyId === "new"} className={`${primary} self-start`}>
          {busyId === "new" ? "Verific și emit…" : "Emite certificat APS viu"}
        </button>
      </form>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{statusMsg}</p>
      {badges.length > 0 && (
        <ul className="flex flex-col gap-3">
          {badges.map((b) => {
            const svgUrl = `${base}/api/aps-badge/${encodeURIComponent(b.id)}.svg?v=${encodeURIComponent(b.lastCheckedAt)}`;
            const certUrl = `${base}/api/aps-badge/${encodeURIComponent(b.id)}/certificat`;
            return (
              <li key={b.id} className="rounded-xl bg-[#0b0914] border border-purple-900/40 p-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{b.client || b.host}</div>
                    <div className="text-xs text-purple-300">
                      {b.host} · {BADGE_STATUS_LABEL[b.status]} · {new Date(b.lastCheckedAt).toLocaleDateString("ro-RO")}
                    </div>
                  </div>
                  <img src={svgUrl} alt={`Ecuson ${BADGE_STATUS_LABEL[b.status]} pentru ${b.host}`} width={280} height={44} className="max-w-full h-auto" />
                </div>
                {b.status === "unverified" && b.error && (
                  <p className="text-xs text-amber-200">{b.error}</p>
                )}
                <label className={label}>
                  Cod HTML de pus pe site-ul clientului
                  <textarea readOnly rows={2} value={b.embedHtml} className={`${field} text-xs font-mono`} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void copyEmbed(b.embedHtml, b.host)} className={ghost}>
                    Copiază codul pentru site
                  </button>
                  <a href={certUrl} target="_blank" rel="noopener noreferrer" className={`${ghost} inline-flex items-center`}>
                    Deschide certificatul public
                  </a>
                  <button type="button" disabled={busyId === b.id} onClick={() => void recheckBadge(b.id, b.host)} className={ghost}>
                    {busyId === b.id ? "Verific…" : "Verifică acum"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => void deleteBadge(b.id, b.host)}
                    aria-label={`Șterge ecusonul pentru ${b.host}`}
                    className="min-h-[44px] px-4 rounded-xl border border-rose-500/70 text-rose-100 text-sm font-semibold"
                  >
                    Șterge ecusonul
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Offer({ o, onGone }: { o: SiteOffer; onGone: () => void }) {
  const p = useProfile();
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState(false);
  const [emittedBadge, setEmittedBadge] = useState<ApsBadgeItem | null>(null);
  const save = (x: Partial<SiteOffer>) => siteOffers.set(siteOffers.get().map((y) => (y.id === o.id ? { ...y, ...x, updatedAt: new Date().toISOString() } : y)));
  const line = (id: string, x: object) => save({ lines: o.lines.map((l) => (l.id === id ? { ...l, ...x } : l)) });
  const t = offerTotals(o, p.rate);
  const text = offerMarkdown(o, p);
  const base = typeof window !== "undefined" ? apiOrigin() : "";

  const emitForOffer = async () => {
    setBadgeBusy(true);
    setMsg("Emit Certificatul APS viu pentru acest site…");
    try {
      const r = await apiFetch("/api/aps-badge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: o.audit.url, client: o.client }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.badge) throw new Error(d?.error || "Nu am putut emite certificatul.");
      setEmittedBadge(d.badge);
      setMsg(`Certificat APS viu emis: ${BADGE_STATUS_LABEL[d.badge.status as keyof typeof BADGE_STATUS_LABEL]}.`);
    } catch (e: any) {
      setMsg(e?.message || "Nu am putut emite certificatul.");
    } finally {
      setBadgeBusy(false);
    }
  };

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
      <section aria-labelledby="of-badge" className={card}>
        <h3 id="of-badge" className="text-base font-bold text-white">Certificat APS viu</h3>
        <p className="text-sm text-purple-200/90">Emite ecusonul viu pentru {o.audit.host} (cu pagină publică de verificare).</p>
        <button type="button" disabled={badgeBusy} onClick={() => void emitForOffer()} className={`${ghost} self-start`}>
          {badgeBusy ? "Emit…" : "Emite certificat APS viu"}
        </button>
        {emittedBadge && (
          <div className="flex flex-col gap-2 pt-1">
            <img
              src={`${base}/api/aps-badge/${encodeURIComponent(emittedBadge.id)}.svg`}
              alt={`Ecuson ${BADGE_STATUS_LABEL[emittedBadge.status]} pentru ${emittedBadge.host}`}
              width={280}
              height={44}
              className="max-w-full h-auto"
            />
            <label className={label}>
              Cod HTML pentru site
              <textarea readOnly rows={2} value={emittedBadge.embedHtml} className={`${field} text-xs font-mono`} />
            </label>
            <a
              href={`${base}/api/aps-badge/${encodeURIComponent(emittedBadge.id)}/certificat`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${ghost} self-start inline-flex items-center`}
            >
              Deschide certificatul public
            </a>
          </div>
        )}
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
