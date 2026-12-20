import React, { useEffect, useState } from "react";
import { Download, ExternalLink, Search, Building2, CheckCircle2, AlertCircle } from "lucide-react";
import {
  formatMoney,
  type CompanyResult,
  type CompanySearchResponse,
} from "../lib/company-search";
import { downloadCompanyDossier } from "../lib/company-dossier";

interface CompanySearchPanelProps {
  initialResponse?: CompanySearchResponse | null;
  onResponse?: (res: CompanySearchResponse) => void;
  onBackHome: () => void;
}

export function CompanySearchPanel({
  initialResponse = null,
  onResponse,
  onBackHome,
}: CompanySearchPanelProps) {
  const [query, setQuery] = useState(initialResponse?.query || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<CompanySearchResponse | null>(initialResponse);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState("");

  useEffect(() => {
    if (initialResponse) {
      setData(initialResponse);
      setQuery(initialResponse.query);
    }
  }, [initialResponse]);

  const handleSearch = async (e?: React.FormEvent, override?: string) => {
    e?.preventDefault();
    const q = (override ?? query).trim();
    if (q.length < 2) {
      setError("Introdu numele firmei sau CUI-ul (minim 2 caractere).");
      return;
    }
    setLoading(true);
    setError("");
    setPdfNotice("");
    try {
      const res = await fetch(`/api/company/search?q=${encodeURIComponent(q)}`);
      const json = (await res.json()) as CompanySearchResponse & { error?: string };
      if (!res.ok) {
        setError(json.error || "Nu am putut interoga sursele publice.");
        return;
      }
      setData(json);
      onResponse?.(json);
    } catch {
      setError("Eroare de conexiune la serverul de căutare.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (company: CompanyResult) => {
    if (!data) return;
    setPdfBusyId(company.id);
    setPdfNotice("");
    setError("");
    try {
      const where = await downloadCompanyDossier(company, data);
      setPdfNotice(
        where === "app"
          ? `Dosarul PDF pentru ${company.name} a fost salvat pe telefon.`
          : `Dosarul PDF pentru ${company.name} a fost descărcat.`
      );
    } catch (err: any) {
      setError(err?.message || "Nu am putut genera dosarul PDF.");
    } finally {
      setPdfBusyId(null);
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col gap-5 py-4">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
        <div>
          <h2 className="text-xl font-bold text-white">Hunter · Căutare firme &amp; Dosar PDF</h2>
          <p className="text-xs text-purple-300/70">
            Surse publice gratuite: ANAF (identitate fiscală, TVA, bilanț), GLEIF (LEI) și Wikipedia România.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[44px] px-2 text-xs text-purple-400 hover:text-white"
        >
          Înapoi la Acasă
        </button>
      </div>

      <form
        onSubmit={(e) => void handleSearch(e)}
        className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col sm:flex-row gap-3"
      >
        <label className="sr-only" htmlFor="hunter-company-query">
          Nume firmă sau CUI
        </label>
        <input
          id="hunter-company-query"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ex: 14399840, RO 14399840 sau Dedeman"
          className="flex-1 min-h-[44px] bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 text-sm text-white focus:outline-hidden focus:border-purple-400"
        />
        <button
          type="submit"
          disabled={loading}
          className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? "Caut..." : "Caută"}</span>
        </button>
      </form>

      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => {
            setQuery("14399840");
            void handleSearch(undefined, "14399840");
          }}
          className="min-h-[36px] px-3 rounded-xl border border-purple-800/50 text-purple-200 hover:border-purple-400"
        >
          Exemplu CUI: 14399840
        </button>
        <button
          type="button"
          onClick={() => {
            setQuery("Dedeman");
            void handleSearch(undefined, "Dedeman");
          }}
          className="min-h-[36px] px-3 rounded-xl border border-purple-800/50 text-purple-200 hover:border-purple-400"
        >
          Exemplu nume: Dedeman
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-rose-200 bg-rose-950/60 border border-rose-500/40 px-4 py-3 rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {pdfNotice && (
        <p role="status" className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{pdfNotice}</span>
        </p>
      )}

      {data && (
        <div className="flex flex-col gap-4">
          {data.sources.length > 0 && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              {data.sources.map((s) => (
                <span
                  key={s.name}
                  className={`px-2.5 py-1 rounded-full border ${
                    s.ok
                      ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                      : "bg-amber-950/40 border-amber-500/40 text-amber-200"
                  }`}
                >
                  {s.name}: {s.ok ? `${s.count} rezultate` : s.message || "indisponibil"}
                </span>
              ))}
            </div>
          )}

          {data.note && (
            <p className="text-xs text-purple-300/80">{data.note}</p>
          )}

          {data.results.length === 0 ? (
            <div className="bg-[#120f24] border border-purple-900/40 p-6 rounded-2xl text-sm text-purple-200/80">
              Nu am găsit rezultate pentru „{data.query}”. Încearcă cu CUI-ul firmei pentru date directe din ANAF.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {data.results.map((company) => (
                <article
                  key={company.id}
                  className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-purple-950/60 border border-purple-700/40 flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5 text-purple-300" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-white">{company.name}</h3>
                        <p className="text-xs text-purple-300/80">{company.kind}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={pdfBusyId === company.id}
                      onClick={() => void handleDownload(company)}
                      className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" />
                      <span>{pdfBusyId === company.id ? "Generez PDF..." : "Descarcă dosar PDF"}</span>
                    </button>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-200">
                    {company.cui && (
                      <div><dt className="inline text-purple-300/80">CUI: </dt><dd className="inline font-semibold">{company.cui}</dd></div>
                    )}
                    {company.regCom && (
                      <div><dt className="inline text-purple-300/80">Reg. Com.: </dt><dd className="inline">{company.regCom}</dd></div>
                    )}
                    {company.status && (
                      <div><dt className="inline text-purple-300/80">Stare: </dt><dd className="inline">{company.status}</dd></div>
                    )}
                    {company.vat && (
                      <div><dt className="inline text-purple-300/80">TVA: </dt><dd className="inline">{company.vat}</dd></div>
                    )}
                    {company.caen && (
                      <div className="sm:col-span-2">
                        <dt className="inline text-purple-300/80">CAEN: </dt>
                        <dd className="inline">{company.caen}{company.caenLabel ? ` – ${company.caenLabel}` : ""}</dd>
                      </div>
                    )}
                    {company.phone && (
                      <div><dt className="inline text-purple-300/80">Telefon: </dt><dd className="inline">{company.phone}</dd></div>
                    )}
                    {company.address && (
                      <div className="sm:col-span-2"><dt className="inline text-purple-300/80">Adresă: </dt><dd className="inline">{company.address}</dd></div>
                    )}
                  </dl>

                  {company.financials && company.financials.length > 0 && (
                    <div className="border-t border-purple-900/40 pt-3 flex flex-col gap-2">
                      <h4 className="text-xs font-semibold text-purple-200">Bilanț ANAF (ultimii ani raportați)</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {company.financials.map((f) => (
                          <div key={f.year} className="bg-[#1a1533] border border-purple-900/50 rounded-xl p-3 text-xs flex flex-col gap-1">
                            <span className="font-bold text-white">Anul {f.year}</span>
                            {f.turnover !== undefined && (
                              <span className="text-slate-200">Cifră de afaceri: <strong>{formatMoney(f.turnover)}</strong></span>
                            )}
                            {f.netProfit ? (
                              <span className="text-emerald-300">Profit net: <strong>{formatMoney(f.netProfit)}</strong></span>
                            ) : null}
                            {f.netLoss ? (
                              <span className="text-rose-300">Pierdere netă: <strong>{formatMoney(f.netLoss)}</strong></span>
                            ) : null}
                            {f.employees !== undefined && (
                              <span className="text-slate-200">Salariați (medie): <strong>{f.employees}</strong></span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {company.summary && (
                    <p className="text-xs text-slate-300 leading-relaxed">{company.summary}</p>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-purple-300/80 border-t border-purple-900/30 pt-2">
                    <span>Sursă: {company.sourceName}</span>
                    <a
                      href={company.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-purple-300 hover:text-white underline underline-offset-2"
                    >
                      <span>Deschide sursa</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
