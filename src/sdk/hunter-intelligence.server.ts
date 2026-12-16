import type {
  HunterFinding,
  HunterMode,
  HunterResearchRequest,
  HunterResearchResult,
} from "./types";
import type { MemoryType } from "../lib/agent-types";
import { guardUntrustedContent } from "./security-cost-guard";
import { searchCompanyPublic } from "../lib/company-search.server";
import { calculateLaw448Obligation, formatRon } from "../lib/company-search";
import { searchWebLive } from "../lib/web-search.server";
import { LAWS, findLaw } from "../lib/laws";
import { apsSearch, largeTaxpayers, topCompanies2026 } from "../lib/library.server";

interface HunterModeProfile {
  label: string;
  description: string;
  queryFocus: string;
  includeCompanyLookup: boolean;
  includeCorporateDatasets: boolean;
  includeLegislativeDatasets: boolean;
  preferredMemoryType: MemoryType;
  scoreResult: (text: string) => number;
  buildApproach: (mode: HunterMode, title: string, metadata?: Record<string, unknown>) => string;
}

export const HUNTER_MODE_PROFILES: Record<HunterMode, HunterModeProfile> = {
  business: {
    label: "Business Hunter",
    description: "Modele de business, oportunități B2B și ROI",
    queryFocus: "model de business B2B ROI parteneriat România",
    includeCompanyLookup: true,
    includeCorporateDatasets: true,
    includeLegislativeDatasets: true,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/b2b|roi|venit|contract|client|saas/i.test(t) ? 0.14 : 0.05),
    buildApproach: () => "Structurează o ofertă B2B orientată pe ROI măsurabil în primele 30 de zile.",
  },
  company: {
    label: "Company Hunter",
    description: "Date fiscale ANAF, bilanț, LEI și obligații UPA",
    queryFocus: "CUI date fiscale bilanț acționariat România",
    includeCompanyLookup: true,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: true,
    preferredMemoryType: "relationala",
    scoreResult: (t) => (/cui|anaf|bilanț|cifra de afaceri|salariați/i.test(t) ? 0.18 : 0.04),
    buildApproach: (_m, _t, meta) =>
      meta?.cui
        ? `Validează indicatorii ANAF/bilanț pentru CUI ${meta.cui} și verifică decidenții din ONRC.`
        : "Identifică CUI-ul oficial pentru profilare financiară completă.",
  },
  client: {
    label: "Client Hunter",
    description: "Companii eligibile ca beneficiari UPA / accesibilitate",
    queryFocus: "companii mari România peste 50 angajați achiziții UPA incluziune",
    includeCompanyLookup: true,
    includeCorporateDatasets: true,
    includeLegislativeDatasets: true,
    preferredMemoryType: "relationala",
    scoreResult: (t) => (/50|upa|448|accesibilitate|angajați/i.test(t) ? 0.17 : 0.05),
    buildApproach: (_m, _t, meta) =>
      typeof meta?.employees === "number" && meta.employees >= 50
        ? `Pregătește ofertă UPA art. 78 alin. (3) lit. b) adaptată pentru ${meta.employees} salariați.`
        : "Califică numărul de angajați și bugetul anual de conformitate accesibilitate.",
  },
  partner: {
    label: "Partner Hunter",
    description: "Parteneri tehnologici, ONG-uri și integratori",
    queryFocus: "parteneriat tehnologic integrator software ONG accesibilitate România",
    includeCompanyLookup: true,
    includeCorporateDatasets: true,
    includeLegislativeDatasets: false,
    preferredMemoryType: "relationala",
    scoreResult: (t) => (/partener|integrator|api|ecosistem|ong/i.test(t) ? 0.15 : 0.04),
    buildApproach: () => "Propune protocol de colaborare cu împărțire clară a livrabilelor și comisioanelor.",
  },
  sponsor: {
    label: "Sponsor Hunter",
    description: "Mari contribuabili și companii cu bugete CSR/UPA",
    queryFocus: "sponsorizări corporate CSR educație incluziune digitală România",
    includeCompanyLookup: true,
    includeCorporateDatasets: true,
    includeLegislativeDatasets: false,
    preferredMemoryType: "relationala",
    scoreResult: (t) => (/csr|sponsor|fundație|incluziune|profit/i.test(t) ? 0.16 : 0.05),
    buildApproach: () => "Trimite dosar de impact social + beneficii fiscale de sponsorizare/UPA.",
  },
  funding: {
    label: "Funding Hunter",
    description: "Granturi UE, PNRR, scheme de stat și investitori",
    queryFocus: "finanțare nerambursabilă PNRR IMM digitalizare Start-Up Nation fonduri europene",
    includeCompanyLookup: false,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: false,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/pnrr|grant|apel|finanțare|eur|proiect|imm|eligibil/i.test(t) ? 0.19 : 0.03),
    buildApproach: () => "Verifică ghidul solicitantului, procentul de cofinanțare și termenul de depunere.",
  },
  technology: {
    label: "Tech Hunter",
    description: "Stack-uri AI, LLM locale, unelte accesibilitate",
    queryFocus: "open source Apache-2.0 MIT local LLM ONNX SDK TypeScript Kotlin",
    includeCompanyLookup: false,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: true,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/open source|apache|mit|onnx|local|sdk|github|model/i.test(t) ? 0.18 : 0.04),
    buildApproach: () => "Verifică licența (MIT/Apache-2.0), amprenta hardware și integrarea fără lock-in.",
  },
  talent: {
    label: "Talent Hunter",
    description: "Roluri cheie, echipe și competențe necesare",
    queryFocus: "angajare inginer AI TypeScript Kotlin Android accesibilitate senior",
    includeCompanyLookup: false,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: false,
    preferredMemoryType: "relationala",
    scoreResult: (t) => (/inginer|specialist|developer|senior|competențe|rol/i.test(t) ? 0.16 : 0.04),
    buildApproach: () => "Definește fișa de rol orientată pe livrabile măsurabile și test tehnic practic.",
  },
  speaker: {
    label: "Speaker Hunter",
    description: "Evenimente, conferințe și vorbitori relevanți",
    queryFocus: "conferință tech business AI accesibilitate România 2025 2026 speaker summit",
    includeCompanyLookup: false,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: false,
    preferredMemoryType: "episodica",
    scoreResult: (t) => (/conferință|summit|forum|speaker|eveniment|panel/i.test(t) ? 0.17 : 0.04),
    buildApproach: () => "Pregătește pitch de panel/keynote orientat pe studii de caz reale și demo live.",
  },
  legislative: {
    label: "Legislative Hunter",
    description: "Legea 448/2006, EAA 232/2022, EN 301 549",
    queryFocus: "Monitorul Oficial Legea 448 OUG 232/2022 EN 301 549 WCAG obligații amenzi",
    includeCompanyLookup: false,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: true,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/lege|art\.|ordonan|en 301 549|wcag|monitorul|anaf/i.test(t) ? 0.2 : 0.04),
    buildApproach: () => "Ancorează obligațiile în articolul exact din lege și atașează linkul oficial legislatie.just.ro.",
  },
  market: {
    label: "Market Hunter",
    description: "Dimensiunea pieței, tendințe și cerere sectorială",
    queryFocus: "analiză piață statistici INS creștere cerere B2B România 2025 2026",
    includeCompanyLookup: false,
    includeCorporateDatasets: true,
    includeLegislativeDatasets: false,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/piață|creștere|procent|ins|raport|sector|cerere/i.test(t) ? 0.16 : 0.05),
    buildApproach: () => "Extrage TAM/SAM/SOM verificabil și validează cererea printr-un pilot plătit.",
  },
  opportunity: {
    label: "Opportunity Hunter",
    description: "Nișe neacoperite și puncte de intrare rapidă",
    queryFocus: "licitații SEAP SICAP nevoi digitale accesibilitate nișă oportunitate B2B",
    includeCompanyLookup: false,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: true,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/oportunitate|licitaț|seap|sicap|nișă|cerere|deficit/i.test(t) ? 0.17 : 0.05),
    buildApproach: () => "Evaluează timpul până la primul contract și barierele de intrare ale competitorilor.",
  },
  risk: {
    label: "Risk Hunter",
    description: "Riscuri fiscale, de conformitate, blocaje și dependențe",
    queryFocus: "risc insolvență datorii ANAF sancțiuni GDPR accesibilitate blocaj",
    includeCompanyLookup: true,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: true,
    preferredMemoryType: "corectiva",
    scoreResult: (t) => (/risc|amend|insolvenț|inactiv|blocaj|litigiu|sancțiun/i.test(t) ? 0.2 : 0.04),
    buildApproach: () => "Stabilește imediat măsura de atenuare și pragul de oprire (stop-loss) înainte de angajament.",
  },
  competitive: {
    label: "Competitive Hunter",
    description: "Analiză competitori, poziționare și diferențiere",
    queryFocus: "competitori alternative prețuri diferențiere comparație piață România",
    includeCompanyLookup: true,
    includeCorporateDatasets: false,
    includeLegislativeDatasets: false,
    preferredMemoryType: "strategica",
    scoreResult: (t) => (/competitor|alternativ|comparaț|preț|avantaj|cotă/i.test(t) ? 0.17 : 0.05),
    buildApproach: () => "Mapează 3 puncte slabe ale competitorilor și diferențiatorul verificabil al Access Power.",
  },
};

export const HUNTER_MODES: Array<{ mode: HunterMode; label: string; description: string }> = (
  Object.keys(HUNTER_MODE_PROFILES) as HunterMode[]
).map((mode) => ({
  mode,
  label: HUNTER_MODE_PROFILES[mode].label,
  description: HUNTER_MODE_PROFILES[mode].description,
}));

function canonicalDedupKey(f: HunterFinding): string {
  const metaCui = f.metadata?.cui ? `cui:${String(f.metadata.cui).trim()}` : "";
  if (metaCui) return metaCui;
  if (f.sourceUrl) {
    try {
      const u = new URL(f.sourceUrl);
      return `url:${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
    } catch {
      // ignore invalid URL
    }
  }
  return `title:${f.title.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

export interface HunterMemoryCandidate {
  key: string;
  value: string;
  memoryType: MemoryType;
  source: string;
  confidence: number;
}

/**
 * Executes structured intelligence research across all 14 Hunter modes,
 * using per-mode scoring profiles, dataset routing, deduplication, and
 * structured memory candidate outputs.
 */
export async function runHunterIntelligence(
  req: HunterResearchRequest
): Promise<HunterResearchResult & { memoryCandidates: HunterMemoryCandidate[] }> {
  const mode: HunterMode = HUNTER_MODE_PROFILES[req.mode] ? req.mode : "company";
  const profileSpec = HUNTER_MODE_PROFILES[mode];
  const query = req.query.trim();
  const limit = Math.min(Math.max(req.limit ?? 6, 1), 12);
  const warnings: string[] = [];
  const findings: HunterFinding[] = [];
  const knowledgeEdges: Array<{ from: string; relation: string; to: string }> = [];

  if (!query && !req.cui) {
    throw new Error("Specifică o temă, un nume de companie sau un CUI pentru cercetare.");
  }

  const targetQuery = req.cui?.trim() || query;

  // 1. Direct ANAF / GLEIF company profile when profile or CUI warrants it
  if (req.cui || profileSpec.includeCompanyLookup) {
    try {
      const companyProfile = await searchCompanyPublic(targetQuery, req.depth || "full");
      const b = companyProfile.balances[0];
      let upaSummary = "";
      if (b?.employees && b.employees >= 50) {
        const calc = calculateLaw448Obligation(b.employees);
        upaSummary = ` | Eligibilă Legea 448 (4% = ${calc.requiredQuota} posturi, buget UPA ~${formatRon(calc.maxUpaAnnualSpend)}/an)`;
      }

      const riskNote =
        mode === "risk"
          ? companyProfile.isInactive
            ? " RISC CRITIC: entitate inactivă fiscal."
            : b && typeof b.netProfit === "number" && b.netProfit < 0
            ? " ATENȚIE: profit net negativ."
            : " Fără indicatori imediați de inactivitate ANAF."
          : "";

      const meta = {
        cui: companyProfile.cui,
        county: companyProfile.county,
        employees: b?.employees ?? null,
        turnover: b?.turnover ?? null,
        netProfit: b?.netProfit ?? null,
        isInactive: companyProfile.isInactive,
      };

      const summary = b
        ? `Activă=${!companyProfile.isInactive}, CA ${formatRon(b.turnover)}, profit ${formatRon(b.netProfit)}, salariați ${b.employees ?? "N/A"}${upaSummary}.${riskNote}`
        : `Identificată în ${companyProfile.sourcesChecked.join(", ")}. ${companyProfile.wikipedia?.extract?.slice(0, 180) || ""}${riskNote}`;

      findings.push({
        id: `h-comp-${companyProfile.cui || companyProfile.name}`,
        title: `${companyProfile.name}${companyProfile.cui ? ` (CUI ${companyProfile.cui})` : ""}`,
        entityType: `${profileSpec.label} · Companie verificată`,
        relevanceScore: Math.min(0.99, 0.88 + profileSpec.scoreResult(summary)),
        epistemicStatus: "fact",
        summary,
        sourceLabel: companyProfile.sourcesChecked.join(" + "),
        recommendedApproach: profileSpec.buildApproach(mode, companyProfile.name, meta),
        metadata: meta,
      });

      if (companyProfile.cui) {
        knowledgeEdges.push({
          from: companyProfile.name,
          relation: `hunter_${mode}_CUI`,
          to: companyProfile.cui,
        });
      }
    } catch {
      // Non-fatal: continue with dataset & live web intelligence
    }
  }

  // 2. Local corporate datasets (Large Taxpayers + Top 2026) when relevant for mode
  if (profileSpec.includeCorporateDatasets) {
    const lt = largeTaxpayers({
      q: query,
      county: req.county || "Toate",
      limit: 4,
    });
    for (const entry of lt.entries) {
      const meta = { cui: entry.cui, county: entry.county };
      const sum = `Mare contribuabil în județul ${entry.county} (${entry.criterion}).`;
      findings.push({
        id: `h-lt-${entry.cui}`,
        title: `${entry.name} (CUI ${entry.cui})`,
        entityType: `${profileSpec.label} · Mare Contribuabil ANAF`,
        relevanceScore: Math.min(0.95, 0.76 + profileSpec.scoreResult(`${entry.name} ${sum}`)),
        epistemicStatus: "fact",
        summary: sum,
        sourceLabel: lt.legalBasis,
        recommendedApproach: profileSpec.buildApproach(mode, entry.name, meta),
        metadata: meta,
      });
      knowledgeEdges.push({
        from: query || mode,
        relation: `candidat_${mode}`,
        to: `${entry.name} (${entry.cui})`,
      });
    }

    const top = topCompanies2026({ q: query }).companies.slice(0, 3);
    for (const t of top) {
      const meta = { cui: t.cui, employees: t.employees, turnover: t.turnover, netProfit: t.netProfit };
      const sum = `CA: ${formatRon(t.turnover)}, Profit net: ${formatRon(t.netProfit)}, ${t.employees} salariați.`;
      findings.push({
        id: `h-top-${t.cui}`,
        title: `${t.name} (CUI ${t.cui})`,
        entityType: `${profileSpec.label} · Top Firme 2026`,
        relevanceScore: Math.min(0.94, 0.74 + profileSpec.scoreResult(sum)),
        epistemicStatus: "fact",
        summary: sum,
        sourceLabel: "Top Firme 2026",
        recommendedApproach: profileSpec.buildApproach(mode, t.name, meta),
        metadata: meta,
      });
    }
  }

  // 3. Legislative & AccessPower Standard intelligence
  if (profileSpec.includeLegislativeDatasets) {
    const matchedLaw = findLaw(query);
    if (matchedLaw) {
      findings.push({
        id: `h-law-${matchedLaw.id}`,
        title: `${matchedLaw.short} — ${matchedLaw.title}`,
        entityType: `${profileSpec.label} · Legislație oficială RO`,
        relevanceScore: Math.min(0.97, 0.82 + profileSpec.scoreResult(`${matchedLaw.short} ${matchedLaw.about}`)),
        epistemicStatus: "fact",
        summary: matchedLaw.about,
        sourceLabel: "legislatie.just.ro",
        sourceUrl: matchedLaw.official,
        recommendedApproach: profileSpec.buildApproach(mode, matchedLaw.short),
      });
    } else if (mode === "legislative" || mode === "risk") {
      for (const l of LAWS.slice(0, 3)) {
        findings.push({
          id: `h-law-${l.id}`,
          title: l.short,
          entityType: `${profileSpec.label} · Cadru normativ RO/UE`,
          relevanceScore: Math.min(0.92, 0.72 + profileSpec.scoreResult(`${l.short} ${l.about}`)),
          epistemicStatus: "fact",
          summary: l.about,
          sourceLabel: "legislatie.just.ro",
          sourceUrl: l.official,
          recommendedApproach: profileSpec.buildApproach(mode, l.short),
        });
      }
    }

    const apsHits = apsSearch(query || mode, { limit: mode === "technology" ? 3 : 2 });
    for (const r of apsHits) {
      findings.push({
        id: `h-aps-${r.id}`,
        title: `APS ${r.id} [${r.level}]`,
        entityType: `${profileSpec.label} · AccessPower Standard v1.0.0`,
        relevanceScore: Math.min(0.9, 0.7 + profileSpec.scoreResult(r.text)),
        epistemicStatus: "fact",
        summary: r.text.slice(0, 220),
        sourceLabel: "AccessPower Standard v1.0.0",
        recommendedApproach: profileSpec.buildApproach(mode, `APS ${r.id}`),
      });
    }
  }

  // 4. Mode-tailored live web intelligence with prompt-injection guard
  const webQuery = `${targetQuery} ${profileSpec.queryFocus}`.trim();
  try {
    const webResults = await searchWebLive(webQuery, mode !== "technology" && mode !== "talent");
    for (const w of webResults.slice(0, 5)) {
      const safeTitle = guardUntrustedContent(w.title, w.source || "web", 180).safeText;
      const safeSnippet = guardUntrustedContent(w.snippet || w.title, w.source || "web", 320).safeText;
      const boost = profileSpec.scoreResult(`${safeTitle} ${safeSnippet}`);
      findings.push({
        id: `h-web-${Buffer.from(w.url).toString("base64").slice(0, 12)}`,
        title: safeTitle,
        entityType: `${profileSpec.label} · Semnal Web (${w.source || "Web"})`,
        relevanceScore: Number(Math.min(0.89, 0.62 + boost).toFixed(2)),
        epistemicStatus: "inference",
        summary: safeSnippet,
        sourceLabel: w.source || "Web Search",
        sourceUrl: w.url,
        recommendedApproach: profileSpec.buildApproach(mode, safeTitle),
      });
    }
  } catch {
    warnings.push("Căutarea web live nu a răspuns; rezultatele folosesc exclusiv sursele oficiale locale/ANAF.");
  }

  // Canonical deduplication by CUI, normalized URL, or normalized title
  const deduped: HunterFinding[] = [];
  const seenKeys = new Set<string>();
  for (const f of findings.sort((a, b) => b.relevanceScore - a.relevanceScore)) {
    const k = canonicalDedupKey(f);
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      deduped.push(f);
      if (deduped.length >= limit) break;
    }
  }

  const memoryCandidates: HunterMemoryCandidate[] = deduped.slice(0, 4).map((f) => ({
    key: `[${profileSpec.label}] ${f.title.slice(0, 64)}`,
    value: `${f.summary.slice(0, 180)} | Recomandare: ${f.recommendedApproach}`,
    memoryType: profileSpec.preferredMemoryType,
    source: f.sourceLabel,
    confidence: f.epistemicStatus === "fact" ? 0.92 : 0.72,
  }));

  const factsCount = deduped.filter((f) => f.epistemicStatus === "fact").length;
  const strategicSynthesis =
    deduped.length > 0
      ? `${profileSpec.label} [${mode}] pentru „${query || targetQuery}”: ${deduped.length} rezultate deduplicate (${factsCount} fapte verificate, ${deduped.length - factsCount} semnale web). Direcție: ${deduped[0]?.recommendedApproach}`
      : `Nu s-au găsit date publice verificabile pentru „${query || targetQuery}” în modul ${profileSpec.label}. Încearcă un CUI sau un termen mai specific.`;

  return {
    mode,
    query: query || targetQuery,
    executedAt: new Date().toISOString(),
    findings: deduped,
    knowledgeEdges,
    strategicSynthesis,
    warnings,
    memoryCandidates,
  };
}
