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

interface AgentLibraryProps {
  onBackHome: () => void;
  onSpeak?: (text: string) => void;
  initialTab?: "aps" | "laws" | "atf";
}

export function AgentLibrary({
  onBackHome,
  onSpeak,
  initialTab = "aps",
}: AgentLibraryProps) {
  const [tab, setTab] = useState<"aps" | "laws" | "atf">(initialTab);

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

      {tab === "atf" && <AtfAuditPanel onSpeak={onSpeak} />}
    </div>
  );
}
