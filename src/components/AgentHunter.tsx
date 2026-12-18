import React, { useEffect, useState } from "react";
import {
  Search,
  Bookmark,
  Calculator,
  Download,
  SlidersHorizontal,
  RotateCcw,
  Trash2,
  AlertCircle,
  Loader2,
  Building2,
  Camera,
} from "lucide-react";
import {
  DEFAULT_HUNTER_FILTERS,
  ROMANIA_COUNTIES,
  calculateLaw448Obligation,
  formatRon,
  matchesHunterFilters,
  type CompanyProfile,
  type HunterFilters,
  type ResearchDepth,
  type SavedHunterSearch,
} from "../lib/company-search";
import { exportCompaniesCsv } from "../lib/company-dossier";
import { auth } from "../lib/firebase-client";
import { saveHunterCompanyToCloud } from "../lib/firebase-sync";
import { upsertProspect } from "../lib/hunter-prospects";
import { HunterProspectsPanel } from "./HunterProspectsPanel";
import { AgentCompanyResults } from "./AgentCompanyResults";
import { DocumentScannerModal } from "./DocumentScannerModal";

interface AgentHunterProps {
  onBackHome: () => void;
  onSpeak?: (text: string) => void;
  initialCompany?: CompanyProfile | null;
  autoSearchCui?: string | null;
  onAutoSearchConsumed?: () => void;
}

const STORAGE_SAVED_KEY = "ap_hunter_saved";
const STORAGE_HISTORY_KEY = "ap_hunter_results";

export function AgentHunter({
  onBackHome,
  onSpeak,
  initialCompany = null,
  autoSearchCui = null,
  onAutoSearchConsumed,
}: AgentHunterProps) {
  const [section, setSection] = useState<"discovery" | "saved" | "calculator">("discovery");
  const [filters, setFilters] = useState<HunterFilters>(DEFAULT_HUNTER_FILTERS);
  const [showFiltersMobile, setShowFiltersMobile] = useState(true);

  const [results, setResults] = useState<CompanyProfile[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_HISTORY_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return initialCompany ? [initialCompany] : [];
  });

  const [savedSearches, setSavedSearches] = useState<SavedHunterSearch[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SAVED_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);

  // Law 448 Calculator State
  const [calcEmployees, setCalcEmployees] = useState(120);
  const [calcDisabled, setCalcDisabled] = useState(0);
  const [calcMinWage, setCalcMinWage] = useState(4050);

  useEffect(() => {
    if (initialCompany) {
      setResults((prev) => {
        const filtered = prev.filter(
          (c) => (c.cui && c.cui !== initialCompany.cui) || c.name !== initialCompany.name
        );
        return [initialCompany, ...filtered].slice(0, 12);
      });
    }
  }, [initialCompany]);

  useEffect(() => {
    if (autoSearchCui) {
      setFilters((f) => ({ ...f, query: autoSearchCui, depth: "deep" }));
      void runSearch(autoSearchCui, "deep");
      onAutoSearchConsumed?.();
    }
  }, [autoSearchCui]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(results));
    } catch {}
  }, [results]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(savedSearches));
    } catch {}
  }, [savedSearches]);

  const runSearch = async (overrideQuery?: string, overrideDepth?: ResearchDepth) => {
    const query = (overrideQuery ?? filters.query).trim();
    const depth = overrideDepth ?? filters.depth;

    setLoading(true);
    setError("");
    setNotice("");
    try {
      const hasAnyFilter =
        filters.judet !== "Toate" ||
        filters.industrie !== "Toate" ||
        filters.angajatiRange !== "Toate" ||
        filters.angajatiDizabilitati !== "Toate" ||
        filters.contracteUpa !== "Toate" ||
        filters.cifraAfaceriRange !== "Toate" ||
        filters.profitRange !== "Toate" ||
        filters.codCaen !== "Toate";

      if (!query) {
        if (!hasAnyFilter && results.length === 0) {
          // Run broad discovery across Mari Contribuabili & Top 2026 even with default filters
        }
        const res = await fetch("/api/company/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filters: { ...filters, depth },
            limit: 5,
          }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          throw new Error(data.error || "Nu am putut finaliza descoperirea de oportunități.");
        }
        const discovered: CompanyProfile[] = Array.isArray(data.companies) ? data.companies : [];
        if (discovered.length === 0) {
          setError(
            `Nicio companie din primele ${data.inspectedCount ?? 0} candidate verificate live la ANAF nu a corespuns tuturor filtrelor active.`
          );
          return;
        }
        setResults((prev) => {
          const seenCuis = new Set(discovered.map((d) => d.cui).filter(Boolean));
          const rest = prev.filter((c) => !c.cui || !seenCuis.has(c.cui));
          return [...discovered, ...rest].slice(0, 20);
        });
        setNotice(
          `Descoperire finalizată: ${discovered.length} companii reale afișate (din ${data.totalCandidatesInPool ?? 0} candidate eligibile, ${data.inspectedCount ?? 0} verificate live la ANAF).`
        );
        setSection("discovery");
        return;
      }

      const res = await fetch("/api/company/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, depth }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Nu am putut finaliza căutarea.");
      }

      const profile: CompanyProfile = data.company;
      setResults((prev) => {
        const rest = prev.filter(
          (c) =>
            profile.cui ? c.cui !== profile.cui : c.name.toLowerCase() !== profile.name.toLowerCase()
        );
        return [profile, ...rest].slice(0, 15);
      });
      setSection("discovery");
    } catch (err: any) {
      setError(err?.message || "Eroare la interogarea surselor publice.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCompanySearch = (company: CompanyProfile) => {
    const entry: SavedHunterSearch = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `${company.name}${company.cui ? ` (CUI ${company.cui})` : ""}`,
      filters: { ...filters, query: company.cui || company.name },
      cui: company.cui,
      companyName: company.name,
      savedAt: new Date().toISOString(),
    };
    setSavedSearches((prev) => [
      entry,
      ...prev.filter((s) => s.label !== entry.label),
    ]);
    // Intră și în lista de prospecți (etapa „identificat”), pe care o vede agentul.
    upsertProspect({ name: company.name, cui: company.cui || undefined, createIfMissing: true });
    if (auth.currentUser && company.cui) {
      const emp = company.balances?.[0]?.employees ?? 0;
      const upaBudget = emp ? calculateLaw448Obligation(emp).maxUpaAnnualSpend : 0;
      void saveHunterCompanyToCloud(company, upaBudget)
        .then(() => setNotice(`Salvat local și în Cloud Firebase: ${entry.label}`))
        .catch(() => setNotice(`Salvat local în Căutări salvate: ${entry.label}`));
    } else {
      setNotice(`Salvat în Căutări salvate: ${entry.label}`);
    }
  };

  const handleExportCsv = () => {
    if (filteredResults.length === 0) {
      setError("Nu există companii afișate pentru export CSV.");
      return;
    }
    const file = exportCompaniesCsv(filteredResults);
    setNotice(`Export CSV generat: ${file}`);
  };

  const resetFilters = () => {
    setFilters((prev) => ({
      ...DEFAULT_HUNTER_FILTERS,
      query: prev.query,
    }));
    setError("");
  };

  const filteredResults = results.filter((c) => matchesHunterFilters(c, filters).matches);
  const law448Calc = calculateLaw448Obligation(calcEmployees, calcDisabled, calcMinWage);

  return (
    <div className="flex-1 w-full flex flex-col gap-5 py-4 max-w-6xl mx-auto">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white">Access Power Hunter</h2>
          <p className="text-xs text-purple-300/75 mt-0.5">
            Cercetare firme (ANAF, Bilanț 2 ani, GLEIF, Wikipedia) · Cota Legea 448 · Dosar PDF
          </p>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl border border-purple-800/50 text-xs font-medium text-purple-300 hover:text-white hover:border-purple-500 transition-colors whitespace-nowrap shrink-0"
        >
          Înapoi
        </button>
      </div>

      {/* Section Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#120f24] border border-purple-900/40 rounded-xl">
          <button
            type="button"
            onClick={() => setSection("discovery")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === "discovery"
                ? "bg-purple-600 text-white"
                : "text-purple-300/80 hover:text-white"
            }`}
          >
            Discovery & Deep Search
          </button>
          <button
            type="button"
            onClick={() => setSection("saved")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === "saved"
                ? "bg-purple-600 text-white"
                : "text-purple-300/80 hover:text-white"
            }`}
          >
            Căutări salvate ({savedSearches.length})
          </button>
          <button
            type="button"
            onClick={() => setSection("calculator")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === "calculator"
                ? "bg-purple-600 text-white"
                : "text-purple-300/80 hover:text-white"
            }`}
          >
            Calculator Legea 448
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="px-4 py-2 rounded-xl bg-[#120f24] border border-purple-900/50 hover:border-purple-500 text-xs font-medium text-purple-200 flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} className="underline">
            Închide
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {section === "discovery" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Filtre rapide (matching mobile screenshots) */}
          <div className="lg:col-span-4 bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-purple-400" />
                <h3 className="text-base font-bold text-white">Filtre rapide</h3>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-purple-400 hover:text-purple-300 underline underline-offset-4 flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Resetează filtre</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowFiltersMobile((v) => !v)}
                  className="lg:hidden text-xs text-purple-300 underline"
                >
                  {showFiltersMobile ? "Ascunde" : "Arată"}
                </button>
              </div>
            </div>

            {/* Direct CUI / Name Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch();
              }}
              className="flex flex-col gap-2"
            >
              <label className="text-xs font-medium text-purple-200">
                CUI sau Nume companie
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={filters.query}
                  onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
                  placeholder="Ex: 160796 sau Automobile Dacia"
                  className="flex-1 min-w-0 bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="px-3 rounded-xl bg-[#1a1533] border border-purple-800/60 hover:border-purple-500 text-purple-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                  title="Scanează CUI / Factură cu camera telefonului (Google ML Kit)"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-purple-300/75">
                <span>Exemple CUI:</span>
                {[
                  { cui: "160796", label: "Dacia" },
                  { cui: "1590082", label: "Petrom" },
                  { cui: "14056826", label: "Romgaz" },
                ].map((ex) => (
                  <button
                    key={ex.cui}
                    type="button"
                    onClick={() => {
                      setFilters((f) => ({ ...f, query: ex.cui }));
                      void runSearch(ex.cui);
                    }}
                    className="px-2 py-0.5 rounded-md bg-[#1a1533] border border-purple-900/50 hover:border-purple-500 text-purple-200"
                  >
                    {ex.label} ({ex.cui})
                  </button>
                ))}
              </div>
            </form>

            {showFiltersMobile && (
              <div className="flex flex-col gap-3 pt-1 border-t border-purple-900/30">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Județ / Localitate</label>
                  <select aria-label="Județ"
                    value={filters.judet}
                    onChange={(e) => setFilters((f) => ({ ...f, judet: e.target.value }))}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    {ROMANIA_COUNTIES.map((county) => (
                      <option key={county} value={county}>
                        {county === "Toate" ? "Toate județele (42)" : county}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Industrie</label>
                  <select aria-label="Industrie"
                    value={filters.industrie}
                    onChange={(e) => setFilters((f) => ({ ...f, industrie: e.target.value }))}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="Producție & Auto">Producție & Auto</option>
                    <option value="IT & Software">IT & Software</option>
                    <option value="Retail & Comerț">Retail & Comerț</option>
                    <option value="Energie">Energie</option>
                    <option value="Construcții">Construcții</option>
                    <option value="Servicii">Servicii</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Număr angajați</label>
                  <select aria-label="Număr de angajați"
                    value={filters.angajatiRange}
                    onChange={(e) => setFilters((f) => ({ ...f, angajatiRange: e.target.value }))}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="Sub 50">Sub 50</option>
                    <option value="50–249">50–249</option>
                    <option value="250+">250+</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Angajați cu dizabilități</label>
                  <select aria-label="Angajați cu dizabilități"
                    value={filters.angajatiDizabilitati}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, angajatiDizabilitati: e.target.value }))
                    }
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="Sub cota 4%">Sub cota 4%</option>
                    <option value="Conform 4%">Conform 4%</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Contracte UPA</label>
                  <select aria-label="Contracte cu unități protejate"
                    value={filters.contracteUpa}
                    onChange={(e) => setFilters((f) => ({ ...f, contracteUpa: e.target.value }))}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="Eligibil achiziții UPA">Eligibil achiziții UPA</option>
                    <option value="Fără obligație">Fără obligație</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Cifră de afaceri</label>
                  <select aria-label="Cifra de afaceri"
                    value={filters.cifraAfaceriRange}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, cifraAfaceriRange: e.target.value }))
                    }
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="Sub 1 mil. RON">Sub 1 mil. RON</option>
                    <option value="1–10 mil. RON">1–10 mil. RON</option>
                    <option value="Peste 10 mil. RON">Peste 10 mil. RON</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Profit</label>
                  <select aria-label="Profit"
                    value={filters.profitRange}
                    onChange={(e) => setFilters((f) => ({ ...f, profitRange: e.target.value }))}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="Profitabil">Profitabil</option>
                    <option value="Pierdere">Pierdere</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs text-purple-300/80">Cod CAEN</label>
                  <select aria-label="Cod CAEN"
                    value={filters.codCaen}
                    onChange={(e) => setFilters((f) => ({ ...f, codCaen: e.target.value }))}
                    className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="Toate">Toate</option>
                    <option value="2910 - Fabricarea autovehiculelor">2910 - Fabricarea autovehiculelor</option>
                    <option value="0610 - Extracția petrolului">0610 - Extracția petrolului</option>
                    <option value="6201 - Software la comandă">6201 - Software la comandă</option>
                    <option value="4711 - Comerț cu amănuntul">4711 - Comerț cu amănuntul</option>
                    <option value="4120 - Construcții clădiri">4120 - Construcții clădiri</option>
                  </select>
                </div>

                {/* Nivel cercetare */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-purple-900/30">
                  <span className="text-xs text-purple-300/80">Nivel cercetare</span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#1a1533] border border-purple-900/50 rounded-xl">
                    {(
                      [
                        { id: "quick", label: "Quick" },
                        { id: "full", label: "Full" },
                        { id: "deep", label: "Deep" },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setFilters((f) => ({ ...f, depth: mode.id }))}
                        className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                          filters.depth === mode.id
                            ? "bg-purple-600 text-white"
                            : "text-purple-300/75 hover:text-white"
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Opțiuni */}
                <div className="flex flex-col gap-2 pt-1">
                  <span className="text-xs text-purple-300/80">Opțiuni</span>
                  <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={filters.onlyCompleteData}
                      onChange={(e) =>
                        setFilters((f) => ({ ...f, onlyCompleteData: e.target.checked }))
                      }
                      className="w-4 h-4 accent-purple-600 rounded"
                    />
                    <span>Doar cu date complete</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={filters.onlyValidatedContact}
                      onChange={(e) =>
                        setFilters((f) => ({ ...f, onlyValidatedContact: e.target.checked }))
                      }
                      className="w-4 h-4 accent-purple-600 rounded"
                    />
                    <span>Doar cu contact validat</span>
                  </label>
                </div>
              </div>
            )}

            {/* Action Buttons matching Screenshot 3 */}
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void runSearch()}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-purple-600/30"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>{loading ? "Se cercetează..." : "Caută oportunități"}</span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setSection("saved")}
                  className="py-2.5 px-3 rounded-xl bg-[#1a1533] border border-purple-900/50 hover:border-purple-500 text-xs font-medium text-purple-200 flex items-center justify-center gap-2"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Căutări salvate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSection("calculator")}
                  className="py-2.5 px-3 rounded-xl bg-[#1a1533] border border-purple-900/50 hover:border-purple-500 text-xs font-medium text-purple-200 flex items-center justify-center gap-2"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Calculator Legea 448</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="py-2.5 px-3 rounded-xl bg-[#1a1533] border border-purple-900/50 hover:border-purple-500 text-xs font-medium text-purple-200 flex items-center justify-center gap-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Panel: Live Results */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {filteredResults.length === 0 ? (
              <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <Building2 className="w-8 h-8 text-purple-300/85" />
                <h3 className="text-base font-bold text-white">
                  {results.length === 0
                    ? "Caută o companie după CUI sau nume"
                    : "Nicio companie din listă nu corespunde filtrelor active"}
                </h3>
                <p className="text-xs text-purple-300/75 max-w-md leading-relaxed">
                  {results.length === 0
                    ? "Introdu un CUI / nume de companie sau selectează filtre (Județ, Salariați, Eligibil achiziții UPA) și apasă „Caută oportunități” pentru descoperire live din ANAF și lista Marilor Contribuabili."
                    : "Modifică sau resetează filtrele rapide pentru a afișa companiile cercetate."}
                </p>
                {results.length > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold"
                  >
                    Resetează filtre
                  </button>
                )}
              </div>
            ) : (
              filteredResults.map((company) => (
                <AgentCompanyResults
                  key={`${company.cui || company.name}-${company.fetchedAt}`}
                  company={company}
                  onSaveSearch={handleSaveCompanySearch}
                  onSpeak={onSpeak}
                  onOpenCalculatorWithEmployees={(emp) => {
                    setCalcEmployees(emp);
                    setSection("calculator");
                  }}
                />
              ))
            )}
          </div>
        </div>
      )}

      {section === "saved" && (
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden divide-y divide-purple-900/40">
          <HunterProspectsPanel />
          {savedSearches.length === 0 ? (
            <div className="p-8 text-center text-xs text-purple-300/75">
              Nu ai salvat încă nicio căutare în Modulul Hunter. Apasă „Salvează” pe orice companie cercetată.
            </div>
          ) : (
            savedSearches.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-purple-950/20"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{item.label}</p>
                  <p className="text-xs text-purple-300/70 tabular-nums mt-0.5">
                    Nivel: {item.filters.depth.toUpperCase()} · Salvat:{" "}
                    {new Date(item.savedAt).toLocaleString("ro-RO")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFilters(item.filters);
                      void runSearch(item.cui || item.companyName, item.filters.depth);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                  >
                    Rulează din nou
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSavedSearches((prev) => prev.filter((s) => s.id !== item.id))
                    }
                    className="p-2 rounded-xl text-purple-400 hover:text-rose-400"
                    aria-label="Șterge căutare salvată"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === "calculator" && (
        <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-5 max-w-2xl">
          <div>
            <h3 className="text-base font-bold text-white">
              Calculator Legea 448/2006 & Legea 153/2025 (Art. 78)
            </h3>
            <p className="text-xs text-purple-300/75 mt-1">
              Calculează cota de 4% pentru angajatorii cu cel puțin 50 de salariați, obligația lunară către bugetul de stat și bugetul eligibil pentru achiziții de produse/servicii proprii de la Unități Protejate Autorizate (UPA).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-purple-200">Număr total salariați</label>
              <input aria-label="Număr total de angajați"
                type="number"
                min={0}
                value={calcEmployees}
                onChange={(e) => setCalcEmployees(Math.max(0, Number(e.target.value) || 0))}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-purple-200">Angajați cu dizabilități</label>
              <input aria-label="Angajați cu dizabilități"
                type="number"
                min={0}
                value={calcDisabled}
                onChange={(e) => setCalcDisabled(Math.max(0, Number(e.target.value) || 0))}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-purple-200">Salariu minim brut (RON)</label>
              <input aria-label="Salariul minim brut"
                type="number"
                min={0}
                value={calcMinWage}
                onChange={(e) => setCalcMinWage(Math.max(0, Number(e.target.value) || 0))}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-purple-900/40 text-xs tabular-nums">
            <div className="p-4 rounded-xl bg-[#1a1533] border border-purple-900/40">
              <span className="text-purple-300/80">Cotă minimă 4%</span>
              <p className="text-lg font-bold text-white mt-1">
                {law448Calc.applicable ? `${law448Calc.requiredQuota} poziții` : "Neaplicabil (< 50)"}
              </p>
              <span className="text-purple-300/85">
                Poziții neacoperite: {law448Calc.uncoveredPositions}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[#1a1533] border border-purple-900/40">
              <span className="text-purple-300/80">Obligație integrală buget (100%)</span>
              <p className="text-lg font-bold text-white mt-1">
                {formatRon(law448Calc.monthlyBudgetContribution)} / lună
              </p>
              <span className="text-purple-300/85">
                {formatRon(law448Calc.annualBudgetContribution)} / an
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[#1a1533] border border-emerald-500/30 sm:col-span-2">
              <span className="text-emerald-300 font-semibold">
                Opțiune alternativă UPA (50% buget + 50% achiziții UPA producție proprie)
              </span>
              <p className="text-lg font-bold text-white mt-1">
                {formatRon(law448Calc.maxUpaMonthlySpend)} / lună ({formatRon(law448Calc.maxUpaAnnualSpend)} / an) eligibili UPA
              </p>
              <span className="text-purple-300/75">
                Rest minim virat la bugetul de stat: {formatRon(law448Calc.minimumStatePayIfUpaUsed)} / lună
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Document & CUI Camera Scanner Modal */}
      <DocumentScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSelectCui={(cui) => {
          setFilters((f) => ({ ...f, query: cui, depth: "deep" }));
          void runSearch(cui, "deep");
        }}
      />
    </div>
  );
}
