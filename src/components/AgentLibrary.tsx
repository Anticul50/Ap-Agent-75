import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Scale,
  Search,
  RefreshCw,
  ExternalLink,
  Volume2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  TrendingUp,
  Building2,
  FileSpreadsheet,
  Upload,
  ShieldCheck,
} from "lucide-react";
import { AtfAuditPanel } from "./AtfAuditPanel";
import {
  LEVEL_LABEL,
  type ApsChapter,
  type ApsParagraph,
  type ApsRequirement,
  type RequirementLevel,
} from "../lib/library-search";
import { formatRon } from "../lib/company-search";
import {
  DATAGOV_2025_CSV_URL,
  DATAGOV_2025_DATASET_URL,
  parseDataGov2025File,
  type DataGovParseProgress,
  type DataGovParseResult,
} from "../lib/datagov-balances";
import type { LawEntry } from "../lib/laws";

interface ManifestResponse {
  standard: string;
  version: string;
  status: string;
  normativeReference: string[];
  chapters: ApsChapter[];
  totalRequirements: number;
  countsByLevel: Record<RequirementLevel, number>;
}

interface SearchItem extends ApsRequirement {
  context?: {
    heading: string | null;
    paragraph: ApsParagraph | null;
  };
}

interface LawReadResponse {
  ok: boolean;
  law: LawEntry;
  baseLaw: LawEntry;
  sourceUrl: string;
  checkedAt: string;
  article?: string;
  articleText?: string;
  matches?: { n: string; text: string }[];
  totalArticles?: number;
  excerpt?: string;
  error?: string;
}

interface TopCompanyRow {
  cui: string;
  name: string;
  sector: string;
  caen: string;
  county: string;
  turnover: number;
  netProfit: number;
  employees: number;
}

interface TopCompaniesResponse {
  title: string;
  fiscalYear: number;
  rankingYear: number;
  sourceLabel: string;
  sourceUrl: string;
  sharedUrl: string;
  sectors: string[];
  companies: TopCompanyRow[];
}

interface LargeTaxpayerRow {
  nr: number;
  cui: string;
  name: string;
  county: string;
  criterion: string;
}

interface LargeTaxpayersResponse {
  title: string;
  legalBasis: string;
  effectiveDate: string;
  sourceUrl: string;
  totalDataset: number;
  totalMatched: number;
  counties: string[];
  criteria: string[];
  entries: LargeTaxpayerRow[];
}

interface AgentLibraryProps {
  onBackHome: () => void;
  onSpeak?: (text: string) => void;
  onOpenInHunter?: (cui: string) => void;
  initialTab?: "aps" | "laws" | "top2026" | "mari" | "datagov" | "atf";
}

export function AgentLibrary({
  onBackHome,
  onSpeak,
  onOpenInHunter,
  initialTab = "aps",
}: AgentLibraryProps) {
  const [tab, setTab] = useState<"aps" | "laws" | "top2026" | "mari" | "datagov" | "atf">(initialTab);

  // APS Standard State
  const [manifest, setManifest] = useState<ManifestResponse | null>(null);
  const [apsQuery, setApsQuery] = useState("");
  const [apsLevel, setApsLevel] = useState<RequirementLevel | "ALL">("ALL");
  const [apsChapter, setApsChapter] = useState<number | null>(null);
  const [apsResults, setApsResults] = useState<SearchItem[]>([]);
  const [apsLoading, setApsLoading] = useState(true);
  const [apsError, setApsError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Laws State
  const [laws, setLaws] = useState<LawEntry[]>([]);
  const [selectedLawId, setSelectedLawId] = useState<string>("legea-448-2006");
  const [articleInput, setArticleInput] = useState("78");
  const [lawQueryInput, setLawQueryInput] = useState("");
  const [lawResult, setLawResult] = useState<LawReadResponse | null>(null);
  const [lawLoading, setLawLoading] = useState(false);
  const [lawError, setLawError] = useState("");

  // Top Firme 2026 State
  const [topData, setTopData] = useState<TopCompaniesResponse | null>(null);
  const [topQuery, setTopQuery] = useState("");
  const [topSector, setTopSector] = useState("Toate");
  const [topSort, setTopSort] = useState<"turnover" | "profit" | "employees">("turnover");
  const [topLoading, setTopLoading] = useState(false);

  // Mari Contribuabili ANAF State
  const [mariData, setMariData] = useState<LargeTaxpayersResponse | null>(null);
  const [mariQuery, setMariQuery] = useState("");
  const [mariCounty, setMariCounty] = useState("Toate");
  const [mariCriterion, setMariCriterion] = useState("Toate");
  const [mariPage, setMariPage] = useState(0);
  const [mariLoading, setMariLoading] = useState(false);

  // Data.gov.ro Situații Financiare 2025 State
  const [dgResult, setDgResult] = useState<DataGovParseResult | null>(null);
  const [dgProgress, setDgProgress] = useState<DataGovParseProgress | null>(null);
  const [dgLoading, setDgLoading] = useState(false);
  const [dgNotice, setDgNotice] = useState("");
  const [dgImportUpaOnly, setDgImportUpaOnly] = useState(false);
  const [dgFilterUpaOnly, setDgFilterUpaOnly] = useState(false);
  const [dgSearch, setDgSearch] = useState("");
  const [dgSort, setDgSort] = useState<"turnover" | "profit" | "employees">("turnover");
  const [dgPage, setDgPage] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [mRes, lRes] = await Promise.all([
          fetch("/api/library/manifest"),
          fetch("/api/laws"),
        ]);
        if (mRes.ok && active) {
          setManifest(await mRes.json());
        }
        if (lRes.ok && active) {
          const lData = await lRes.json();
          if (Array.isArray(lData.laws)) setLaws(lData.laws);
        }
      } catch {
        // Handled per-tab when searching
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setApsLoading(true);
      setApsError("");
      try {
        const params = new URLSearchParams();
        if (apsQuery.trim()) params.set("q", apsQuery.trim());
        if (apsLevel !== "ALL") params.set("level", apsLevel);
        if (apsChapter !== null) params.set("chapter", String(apsChapter));
        params.set("limit", "30");

        const res = await fetch(`/api/library/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Nu am putut încărca cerințele APS.");
        const data = await res.json();
        if (active) {
          setApsResults(Array.isArray(data.results) ? data.results : []);
        }
      } catch (err: any) {
        if (active && err?.name !== "AbortError") {
          setApsError(err?.message || "Eroare la căutarea în AccessPower Standard.");
        }
      } finally {
        if (active) setApsLoading(false);
      }
    }, 140);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [apsQuery, apsLevel, apsChapter]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setTopLoading(true);
      try {
        const params = new URLSearchParams();
        if (topQuery.trim()) params.set("q", topQuery.trim());
        if (topSector !== "Toate") params.set("sector", topSector);
        params.set("sort", topSort);

        const res = await fetch(`/api/library/top-companies?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok && active) {
          setTopData(await res.json());
        }
      } catch {
        // Ignore abort errors
      } finally {
        if (active) setTopLoading(false);
      }
    }, 100);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [topQuery, topSector, topSort]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setMariLoading(true);
      try {
        const params = new URLSearchParams();
        if (mariQuery.trim()) params.set("q", mariQuery.trim());
        if (mariCounty !== "Toate") params.set("county", mariCounty);
        if (mariCriterion !== "Toate") params.set("criterion", mariCriterion);
        params.set("offset", String(mariPage * 50));
        params.set("limit", "50");

        const res = await fetch(`/api/library/large-taxpayers?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok && active) {
          setMariData(await res.json());
        }
      } catch {
        // Ignore abort errors
      } finally {
        if (active) setMariLoading(false);
      }
    }, 120);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [mariQuery, mariCounty, mariCriterion, mariPage]);

  const fetchLawFromPortal = async (forceRefresh = false) => {
    if (!selectedLawId) return;
    setLawLoading(true);
    setLawError("");
    try {
      const params = new URLSearchParams();
      if (articleInput.trim()) params.set("article", articleInput.trim());
      if (lawQueryInput.trim()) params.set("query", lawQueryInput.trim());
      if (forceRefresh) params.set("refresh", "1");

      const res = await fetch(`/api/laws/${encodeURIComponent(selectedLawId)}?${params.toString()}`);
      const data: LawReadResponse = await res.json();
      setLawResult(data);
      if (!data.ok && data.error) {
        setLawError(data.error);
      }
    } catch (err: any) {
      setLawError(err?.message || "Nu am putut comunica cu serverul pentru citirea legii.");
    } finally {
      setLawLoading(false);
    }
  };

  const selectedLaw = laws.find((l) => l.id === selectedLawId) ?? null;

  const loadKnownCuiMap = async (): Promise<Map<string, { name: string; county?: string }>> => {
    try {
      const res = await fetch("/api/library/cui-index");
      if (!res.ok) return new Map();
      const data = await res.json();
      const entries = Object.entries(data?.index || {}) as [
        string,
        { name: string; county?: string },
      ][];
      return new Map(entries);
    } catch {
      return new Map();
    }
  };

  const handleDataGovFile = async (file: File) => {
    setDgLoading(true);
    setDgNotice("");
    setDgProgress({ bytesRead: 0, totalBytes: file.size, rowsProcessed: 0, keptCount: 0 });
    try {
      const knownLookup = await loadKnownCuiMap();
      const parsed = await parseDataGov2025File(file, {
        knownLookup,
        onlyUpaEligible: dgImportUpaOnly,
        maxKept: 2500,
        onProgress: (p) => setDgProgress(p),
      });
      setDgResult(parsed);
      setDgPage(0);
      setDgNotice(
        `Procesat cu succes (${parsed.detectedFormat}): ${parsed.totalRows.toLocaleString(
          "ro-RO"
        )} bilanțuri parcurse, ${parsed.upaEligibleCount.toLocaleString(
          "ro-RO"
        )} companii cu ≥ 50 salariați.`
      );
    } catch (err: any) {
      setDgNotice(err?.message || "Nu am putut procesa fișierul CSV.");
    } finally {
      setDgLoading(false);
    }
  };

  const handleDataGovServerSync = async () => {
    setDgLoading(true);
    setDgNotice("");
    try {
      const res = await fetch("/api/library/datagov-sync", { method: "POST" });
      const data = await res.json();
      if (data?.ok && typeof data.sampleCsvText === "string") {
        const previewFile = new File([data.sampleCsvText], "web_bl_bs_sl_an2025.csv", {
          type: "text/csv",
        });
        await handleDataGovFile(previewFile);
      } else {
        setDgNotice(
          data?.message ||
            "Portalul data.gov.ro nu este accesibil din acest server. Descarcă CSV-ul oficial și încarcă-l direct mai jos."
        );
      }
    } catch (err: any) {
      setDgNotice(err?.message || "Eroare la sincronizarea cu data.gov.ro.");
    } finally {
      setDgLoading(false);
    }
  };

  const filteredDataGovRows = (dgResult?.records || [])
    .filter((r) => {
      if (dgFilterUpaOnly && (r.employees ?? 0) < 50) return false;
      const q = dgSearch.trim().toLowerCase();
      if (!q) return true;
      return `${r.cui} ${r.name || ""} ${r.county || ""} ${r.caen}`.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (dgSort === "profit") return (b.netProfit ?? 0) - (a.netProfit ?? 0);
      if (dgSort === "employees") return (b.employees ?? 0) - (a.employees ?? 0);
      return (b.turnover ?? 0) - (a.turnover ?? 0);
    });

  return (
    <div className="flex-1 w-full flex flex-col gap-6 py-4 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white">Bibliotecă Juridică & AccessPower Standard</h2>
          <p className="text-xs text-purple-300/75 mt-0.5">
            {manifest
              ? `${manifest.standard} v${manifest.version} · ${manifest.totalRequirements} cerințe normative · ${laws.length} acte oficiale`
              : "Consultare directă fără halucinații AI"}
          </p>
        </div>

        <button
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl border border-purple-800/50 text-xs font-medium text-purple-300 hover:text-white hover:border-purple-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400"
        >
          Înapoi
        </button>
      </div>

      {/* Mode Switch Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#120f24] border border-purple-900/40 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab("aps")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
            tab === "aps"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>AccessPower Standard</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("laws")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
            tab === "laws"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          <span>Legislație Oficială</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("top2026")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
            tab === "top2026"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>Top Firme 2026</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("mari")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
            tab === "mari"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Mari Contribuabili (1.423)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("datagov")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
            tab === "datagov"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Situații 2025 (data.gov.ro)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("atf")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-purple-400 ${
            tab === "atf"
              ? "bg-purple-600 text-white"
              : "text-purple-300/80 hover:text-white"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Audit Google ATF & Contrast</span>
        </button>
      </div>

      {tab === "aps" && (
        <div className="flex flex-col gap-5">
          {/* Search & Filters */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="flex-1 relative">
                <Search className="w-4 h-4 text-purple-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={apsQuery}
                  onChange={(e) => setApsQuery(e.target.value)}
                  placeholder="Caută în APS (ex: contrast, tastatură, ARIA, PDF, AP.REQ.KBD.B201)..."
                  aria-label="Caută în AccessPower Standard"
                  className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
              </div>

              <select
                value={apsChapter === null ? "" : String(apsChapter)}
                onChange={(e) =>
                  setApsChapter(e.target.value === "" ? null : Number(e.target.value))
                }
                aria-label="Filtrează după capitol"
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden focus:border-purple-500"
              >
                <option value="">Toate capitolele (1–12)</option>
                {manifest?.chapters.map((ch) => (
                  <option key={ch.n} value={String(ch.n)}>
                    Cap. {ch.n}: {ch.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["ALL", "MUST", "MUST_NOT", "SHOULD"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setApsLevel(lvl)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      apsLevel === lvl
                        ? "bg-indigo-600 text-white"
                        : "bg-[#1a1533] text-purple-300/80 hover:text-white border border-purple-900/50"
                    }`}
                  >
                    {lvl === "ALL" ? "Toate nivelurile" : lvl.replace("_", " ")}
                  </button>
                ))}
              </div>

              <span className="text-xs text-purple-300/70 tabular-nums">
                {apsLoading ? "Se caută..." : `${apsResults.length} cerințe afișate`}
              </span>
            </div>
          </div>

          {apsError && (
            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{apsError}</span>
            </div>
          )}

          {/* APS Requirements List */}
          {apsLoading ? (
            <div className="flex flex-col gap-3">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-2xl bg-[#120f24] border border-purple-900/30 animate-pulse"
                />
              ))}
            </div>
          ) : apsResults.length === 0 ? (
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-8 text-center flex flex-col items-center gap-3">
              <p className="text-sm text-purple-200">
                Nu există cerințe care să corespundă criteriilor selectate.
              </p>
              <button
                type="button"
                onClick={() => {
                  setApsQuery("");
                  setApsLevel("ALL");
                  setApsChapter(null);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
              >
                Resetează filtrele
              </button>
            </div>
          ) : (
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl divide-y divide-purple-900/40 overflow-hidden">
              {apsResults.map((req) => {
                const isExpanded = expandedId === req.id;
                const levelTone =
                  req.level === "MUST"
                    ? "text-emerald-300"
                    : req.level === "MUST_NOT"
                    ? "text-rose-300"
                    : "text-amber-300";

                return (
                  <div key={req.id} className="p-4 md:p-5 flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2 text-purple-300/75">
                        <span className="font-mono font-semibold text-purple-200 tabular-nums">
                          {req.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${levelTone}`}>
                          {LEVEL_LABEL[req.level]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Cap. {req.c}</span>
                        <span aria-hidden="true">·</span>
                        <span>{req.s}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {onSpeak && (
                          <button
                            type="button"
                            onClick={() => onSpeak(`${req.id}. ${req.text}`)}
                            className="p-1.5 rounded-lg text-purple-300 hover:text-white hover:bg-purple-900/40 transition-colors"
                            title="Citește vocal cerința"
                            aria-label={`Citește vocal ${req.id}`}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : req.id)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-purple-300 hover:text-white hover:bg-purple-900/40 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>{isExpanded ? "Ascunde context" : "Context"}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-100 leading-relaxed">{req.text}</p>

                    {isExpanded && req.context?.paragraph && (
                      <div className="mt-1 pt-3 border-t border-purple-900/40 text-xs text-purple-200/80 leading-relaxed">
                        <span className="font-semibold text-purple-300">
                          Paragraf normativ §{req.context.paragraph.i}:{" "}
                        </span>
                        {req.context.paragraph.t}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "laws" && (
        <div className="flex flex-col gap-5">
          {/* Law Selector Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {laws.map((law) => {
              const selected = law.id === selectedLawId;
              return (
                <button
                  key={law.id}
                  type="button"
                  onClick={() => {
                    setSelectedLawId(law.id);
                    setLawResult(null);
                    setLawError("");
                    if (law.id === "legea-448-2006" || law.id === "legea-153-2025") {
                      setArticleInput("78");
                    } else {
                      setArticleInput("");
                    }
                  }}
                  className={`text-left p-4 rounded-2xl border transition-colors flex flex-col gap-1.5 ${
                    selected
                      ? "bg-[#1a1533] border-purple-500"
                      : "bg-[#120f24] border-purple-900/40 hover:border-purple-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white">{law.short}</span>
                    <span className="text-[11px] text-purple-300/75">{law.status}</span>
                  </div>
                  <p className="text-xs text-purple-200/80 line-clamp-2">{law.about}</p>
                  <p className="text-[11px] text-purple-300/85 truncate">
                    {law.topics.join(" · ")}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Lookup Controls */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchLawFromPortal(false);
            }}
            className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-purple-200">
                  Număr articol (opțional)
                </label>
                <input
                  type="text"
                  value={articleInput}
                  onChange={(e) => setArticleInput(e.target.value)}
                  placeholder="Ex: 78 sau 7"
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-xs font-medium text-purple-200">
                  Sau caută subiect în textul legii
                </label>
                <input
                  type="text"
                  value={lawQueryInput}
                  onChange={(e) => setLawQueryInput(e.target.value)}
                  placeholder="Ex: unitate protejată, sancțiuni, accesibilitate..."
                  className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={lawLoading}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{lawLoading ? "Se citește..." : "Citește din portalul oficial"}</span>
                </button>
                <button
                  type="button"
                  disabled={lawLoading}
                  onClick={() => void fetchLawFromPortal(true)}
                  className="px-3.5 py-2 rounded-xl bg-[#1a1533] border border-purple-900/60 hover:border-purple-500 text-purple-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${lawLoading ? "animate-spin" : ""}`} />
                  <span>Reîmprospătează</span>
                </button>
              </div>

              {selectedLaw && (
                <a
                  href={selectedLaw.official}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-purple-300 hover:text-white flex items-center gap-1 underline underline-offset-4"
                >
                  <span>Deschide pe legislatie.just.ro</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </form>

          {/* Law Result Panel */}
          {lawError && (
            <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex flex-col gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Portalul legislativ oficial nu a putut fi citit automat din acest mediu</span>
              </div>
              <p className="text-amber-100/80 leading-relaxed">{lawError}</p>
              {lawResult?.sourceUrl && (
                <a
                  href={lawResult.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-white font-semibold underline underline-offset-4 w-fit"
                >
                  <span>Consultă forma oficială consolidată pe legislatie.just.ro</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {lawResult?.ok && (
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-900/40 pb-3 text-xs text-purple-300/75">
                <div>
                  <span className="font-bold text-white text-sm">{lawResult.baseLaw.title}</span>
                  <div className="mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                    <span>Sursă: legislatie.just.ro</span>
                    <span aria-hidden="true">·</span>
                    <span>Verificat: {new Date(lawResult.checkedAt).toLocaleString()}</span>
                    {typeof lawResult.totalArticles === "number" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{lawResult.totalArticles} articole indexate</span>
                      </>
                    )}
                  </div>
                </div>

                {onSpeak && (lawResult.articleText || lawResult.excerpt) && (
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak(
                        lawResult.articleText ||
                          lawResult.matches?.[0]?.text ||
                          lawResult.excerpt ||
                          ""
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#1a1533] border border-purple-800/50 text-purple-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Ascultă</span>
                  </button>
                )}
              </div>

              {lawResult.articleText && (
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-100 leading-relaxed">
                  {lawResult.articleText}
                </pre>
              )}

              {lawResult.matches && lawResult.matches.length > 0 && (
                <div className="flex flex-col gap-4 divide-y divide-purple-900/40">
                  {lawResult.matches.map((m) => (
                    <div key={m.n} className="pt-3 first:pt-0 flex flex-col gap-1.5">
                      <span className="text-xs font-bold text-purple-300">Articolul {m.n}</span>
                      <pre className="whitespace-pre-wrap font-sans text-sm text-slate-100 leading-relaxed">
                        {m.text}
                      </pre>
                    </div>
                  ))}
                </div>
              )}

              {!lawResult.articleText &&
                (!lawResult.matches || lawResult.matches.length === 0) &&
                lawResult.excerpt && (
                  <pre className="whitespace-pre-wrap font-sans text-sm text-slate-100 leading-relaxed">
                    {lawResult.excerpt}
                  </pre>
                )}
            </div>
          )}
        </div>
      )}

      {tab === "top2026" && (
        <div className="flex flex-col gap-5">
          {/* Header & Source Reference */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {topData?.title || "Topul firmelor din România în anul 2026"}
                </h3>
                <p className="text-xs text-purple-300/75 mt-0.5">
                  {topData?.sourceLabel || "Bilanțuri ANAF 2025 · Referință FirmeOnLine"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <a
                  href={topData?.sourceUrl || "https://www.firme-on-line.ro/"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-purple-300 hover:text-white inline-flex items-center gap-1 underline underline-offset-4"
                >
                  <span>FirmeOnLine</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={topData?.sharedUrl || "https://share.google/Aft5taun42MnggQCr"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-purple-300 hover:text-white inline-flex items-center gap-1 underline underline-offset-4"
                >
                  <span>Link sursă partajat</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-3">
              <div className="flex-1 relative">
                <Search className="w-4 h-4 text-purple-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={topQuery}
                  onChange={(e) => setTopQuery(e.target.value)}
                  placeholder="Caută firmă, CUI, județ sau cod CAEN..."
                  className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
              </div>
              <select aria-label="Sectorul"
                value={topSector}
                onChange={(e) => setTopSector(e.target.value)}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white"
              >
                <option value="Toate">Toate sectoarele</option>
                {topData?.sectors.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "turnover", label: "Cifră de afaceri" },
                    { id: "profit", label: "Profit net" },
                    { id: "employees", label: "Salariați" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setTopSort(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      topSort === s.id
                        ? "bg-indigo-600 text-white"
                        : "bg-[#1a1533] text-purple-300/80 hover:text-white border border-purple-900/50"
                    }`}
                  >
                    Sortare: {s.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-purple-300/75 tabular-nums">
                {topLoading ? "Se încarcă..." : `${topData?.companies.length ?? 0} companii`}
              </span>
            </div>
          </div>

          {/* Ranking Table */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-[#1a1533] text-purple-300 border-b border-purple-900/40">
                  <tr>
                    <th className="py-3 px-3 font-semibold">#</th>
                    <th className="py-3 px-3 font-semibold">Companie</th>
                    <th className="py-3 px-3 font-semibold text-right">Cifră de afaceri</th>
                    <th className="py-3 px-3 font-semibold text-right">Profit net</th>
                    <th className="py-3 px-3 font-semibold text-right">Salariați</th>
                    <th className="py-3 px-3 font-semibold text-right">Acțiune</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-900/30">
                  {(topData?.companies || []).map((c, idx) => (
                    <tr key={c.cui} className="hover:bg-purple-950/20">
                      <td className="py-3 px-3 font-bold text-purple-300">{idx + 1}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-[11px] text-purple-300/70">
                          CUI {c.cui} · {c.county} · CAEN {c.caen} · {c.sector}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-slate-100 whitespace-nowrap">
                        {formatRon(c.turnover)}
                      </td>
                      <td className="py-3 px-3 text-right text-emerald-300 whitespace-nowrap">
                        {c.netProfit > 0 ? formatRon(c.netProfit) : "—"}
                      </td>
                      <td className="py-3 px-3 text-right text-purple-200">
                        {c.employees.toLocaleString("ro-RO")}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {onOpenInHunter && (
                          <button
                            type="button"
                            onClick={() => onOpenInHunter(c.cui)}
                            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            Analizează în Hunter
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "mari" && (
        <div className="flex flex-col gap-5">
          {/* Header & Official ANAF PDF link */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {mariData?.title || "Lista nominală a marilor contribuabili (ANAF)"}
                </h3>
                <p className="text-xs text-purple-300/75 mt-0.5">
                  {mariData?.legalBasis || "OPANAF nr. 665/2024"} · Aplicabilă din 1 iulie 2024 ·{" "}
                  <span className="tabular-nums">{mariData?.totalDataset ?? 1423} companii</span>
                </p>
              </div>
              <a
                href={
                  mariData?.sourceUrl ||
                  "https://static.anaf.ro/static/10/Anaf/legislatie/Anexa2_ListaMariContribuabili1iulie2024.pdf"
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-purple-300 hover:text-white inline-flex items-center gap-1 underline underline-offset-4"
              >
                <span>PDF Oficial ANAF</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-purple-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mariQuery}
                  onChange={(e) => {
                    setMariQuery(e.target.value);
                    setMariPage(0);
                  }}
                  placeholder="Caută denumire, CUI sau nr..."
                  className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                />
              </div>

              <select aria-label="Județul"
                value={mariCounty}
                onChange={(e) => {
                  setMariCounty(e.target.value);
                  setMariPage(0);
                }}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white"
              >
                <option value="Toate">Toate județele (42)</option>
                {mariData?.counties.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select aria-label="Criteriul"
                value={mariCriterion}
                onChange={(e) => {
                  setMariCriterion(e.target.value);
                  setMariPage(0);
                }}
                className="bg-[#1a1533] border border-purple-900/60 rounded-xl px-4 py-2.5 text-sm text-white"
              >
                <option value="Toate">Toate criteriile de selecție</option>
                {mariData?.criteria.map((cr) => (
                  <option key={cr} value={cr}>
                    {cr}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-purple-300/75 tabular-nums">
              <span>
                {mariLoading
                  ? "Se caută..."
                  : `${mariData?.totalMatched ?? 0} contribuabili găsiți (pagina ${mariPage + 1} din ${Math.max(
                      1,
                      Math.ceil((mariData?.totalMatched ?? 0) / 50)
                    )})`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={mariPage === 0 || mariLoading}
                  onClick={() => setMariPage((p) => Math.max(0, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-[#1a1533] border border-purple-900/50 disabled:opacity-40 text-purple-200 hover:text-white"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={
                    mariLoading ||
                    (mariPage + 1) * 50 >= (mariData?.totalMatched ?? 0)
                  }
                  onClick={() => setMariPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg bg-[#1a1533] border border-purple-900/50 disabled:opacity-40 text-purple-200 hover:text-white"
                >
                  Următor
                </button>
              </div>
            </div>
          </div>

          {/* Large Taxpayers Table */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-[#1a1533] text-purple-300 border-b border-purple-900/40">
                  <tr>
                    <th className="py-3 px-3 font-semibold">Nr.</th>
                    <th className="py-3 px-3 font-semibold">CUI</th>
                    <th className="py-3 px-3 font-semibold">Denumire contribuabil</th>
                    <th className="py-3 px-3 font-semibold">Județ</th>
                    <th className="py-3 px-3 font-semibold text-right">Acțiune</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-900/30">
                  {(mariData?.entries || []).map((row) => (
                    <tr key={`${row.nr}-${row.cui}`} className="hover:bg-purple-950/20">
                      <td className="py-2.5 px-3 text-purple-300/80">{row.nr}</td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-purple-200">
                        {row.cui}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-white">{row.name}</div>
                        <div className="text-[11px] text-purple-300/70">{row.criterion}</div>
                      </td>
                      <td className="py-2.5 px-3 text-purple-200 whitespace-nowrap">
                        {row.county}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {onOpenInHunter && (
                          <button
                            type="button"
                            onClick={() => onOpenInHunter(row.cui)}
                            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            Analizează în Hunter
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "datagov" && (
        <div className="flex flex-col gap-5">
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Situații Financiare Anuale 2025 — Ministerul Finanțelor
                </h3>
                <p className="text-xs text-purple-300/75 mt-0.5">
                  Set oficial <span className="font-mono">web_bl_bs_sl_an2025.csv</span> (CUI, CAEN, Active, Datorii, Capitaluri, Cifră de afaceri, Profit/Pierdere, Salariați)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <a
                  href={DATAGOV_2025_DATASET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-purple-300 hover:text-white inline-flex items-center gap-1 underline underline-offset-4"
                >
                  <span>Portal data.gov.ro</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={DATAGOV_2025_CSV_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-purple-300 hover:text-white inline-flex items-center gap-1 underline underline-offset-4"
                >
                  <span>Descarcă CSV oficial</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={dgLoading}
                onClick={() => void handleDataGovServerSync()}
                className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${dgLoading ? "animate-spin" : ""}`} />
                <span>Sincronizează din data.gov.ro</span>
              </button>

              <label className="px-4 py-2.5 rounded-xl bg-[#1a1533] border border-purple-700/60 hover:border-purple-400 text-xs font-semibold text-purple-100 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5 text-purple-300" />
                <span>Încarcă web_bl_bs_sl_an2025.csv / .txt</span>
                <input
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleDataGovFile(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dgImportUpaOnly}
                  onChange={(e) => setDgImportUpaOnly(e.target.checked)}
                  className="w-4 h-4 accent-purple-600 rounded"
                />
                <span>Reține la import doar firme ≥ 50 salariați (Legea 448 / UPA)</span>
              </label>
            </div>

            {dgProgress && dgLoading && (
              <div className="flex flex-col gap-1.5 text-xs text-purple-200 tabular-nums">
                <div className="flex items-center justify-between">
                  <span>
                    Se procesează în flux: {dgProgress.rowsProcessed.toLocaleString("ro-RO")} rânduri ({dgProgress.keptCount} indexate)
                  </span>
                  <span>
                    {dgProgress.totalBytes > 0
                      ? `${Math.min(100, Math.round((dgProgress.bytesRead / dgProgress.totalBytes) * 100))}%`
                      : "—"}
                  </span>
                </div>
                <div className="w-full h-2 bg-[#1a1533] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-500 transition-all"
                    style={{
                      width: `${
                        dgProgress.totalBytes > 0
                          ? Math.min(100, Math.round((dgProgress.bytesRead / dgProgress.totalBytes) * 100))
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {dgNotice && (
              <div className="px-4 py-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-100 text-xs leading-relaxed">
                {dgNotice}
              </div>
            )}
          </div>

          {dgResult && (
            <>
              <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex flex-col md:flex-row gap-3">
                  <div className="flex-1 relative">
                    <Search className="w-4 h-4 text-purple-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={dgSearch}
                      onChange={(e) => {
                        setDgSearch(e.target.value);
                        setDgPage(0);
                      }}
                      placeholder="Caută CUI, denumire, județ sau cod CAEN..."
                      className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-purple-300/80 focus:outline-hidden focus:border-purple-500"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-purple-200 px-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dgFilterUpaOnly}
                      onChange={(e) => {
                        setDgFilterUpaOnly(e.target.checked);
                        setDgPage(0);
                      }}
                      className="w-4 h-4 accent-purple-600 rounded"
                    />
                    <span>Doar ≥ 50 salariați</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "turnover", label: "Cifră de afaceri" },
                        { id: "profit", label: "Profit net" },
                        { id: "employees", label: "Salariați" },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setDgSort(s.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          dgSort === s.id
                            ? "bg-indigo-600 text-white"
                            : "bg-[#1a1533] text-purple-300/80 hover:text-white border border-purple-900/50"
                        }`}
                      >
                        Sortare: {s.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 text-purple-300/75 tabular-nums">
                    <span>
                      {filteredDataGovRows.length} rezultate · pag. {dgPage + 1} /{" "}
                      {Math.max(1, Math.ceil(filteredDataGovRows.length / 50))}
                    </span>
                    <button
                      type="button"
                      disabled={dgPage === 0}
                      onClick={() => setDgPage((p) => Math.max(0, p - 1))}
                      className="px-2.5 py-1 rounded-lg bg-[#1a1533] border border-purple-900/50 disabled:opacity-40"
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      disabled={(dgPage + 1) * 50 >= filteredDataGovRows.length}
                      onClick={() => setDgPage((p) => p + 1)}
                      className="px-2.5 py-1 rounded-lg bg-[#1a1533] border border-purple-900/50 disabled:opacity-40"
                    >
                      Următor
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="bg-[#1a1533] text-purple-300 border-b border-purple-900/40">
                      <tr>
                        <th className="py-3 px-3 font-semibold">CUI / Companie</th>
                        <th className="py-3 px-3 font-semibold">CAEN</th>
                        <th className="py-3 px-3 font-semibold text-right">Cifră de afaceri</th>
                        <th className="py-3 px-3 font-semibold text-right">Profit / Pierdere</th>
                        <th className="py-3 px-3 font-semibold text-right">Salariați</th>
                        <th className="py-3 px-3 font-semibold text-right">Acțiune</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-900/30">
                      {filteredDataGovRows
                        .slice(dgPage * 50, dgPage * 50 + 50)
                        .map((row) => (
                          <tr key={row.cui} className="hover:bg-purple-950/20">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-white">
                                {row.name || `CUI ${row.cui}`}
                              </div>
                              <div className="text-[11px] text-purple-300/70">
                                CUI {row.cui}
                                {row.county ? ` · ${row.county}` : ""}
                                {(row.employees ?? 0) >= 50 ? " · Eligibil UPA (Legea 448)" : ""}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-purple-200">
                              {row.caen || "—"}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-100 whitespace-nowrap">
                              {formatRon(row.turnover)}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {row.netLoss && row.netLoss > 0 ? (
                                <span className="text-rose-300">-{formatRon(row.netLoss)}</span>
                              ) : (
                                <span className="text-emerald-300">{formatRon(row.netProfit)}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right text-purple-200">
                              {row.employees !== null ? row.employees.toLocaleString("ro-RO") : "—"}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {onOpenInHunter && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInHunter(row.cui)}
                                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold whitespace-nowrap"
                                >
                                  Analizează în Hunter
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "atf" && <AtfAuditPanel onSpeak={onSpeak} />}
    </div>
  );
}
