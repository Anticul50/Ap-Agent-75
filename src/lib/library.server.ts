import manifestData from "../../data/library/aps-manifest.json";
import requirementsData from "../../data/library/aps-requirements.json";
import standardData from "../../data/library/aps-standard.json";
import topCompaniesData from "../../data/library/top-firme-2026.json";
import largeTaxpayersData from "../../data/library/mari-contribuabili.json";
import {
  plain,
  requirementContext,
  searchRequirements,
  type ApsManifest,
  type ApsParagraph,
  type ApsRequirement,
  type RequirementLevel,
} from "./library-search";

const MANIFEST = manifestData as ApsManifest;
const REQUIREMENTS = requirementsData as ApsRequirement[];
const PARAGRAPHS = standardData as ApsParagraph[];

export interface TopCompanyEntry {
  cui: string;
  name: string;
  sector: string;
  caen: string;
  county: string;
  turnover: number;
  netProfit: number;
  employees: number;
}

export interface LargeTaxpayerEntry {
  nr: number;
  cui: string;
  name: string;
  county: string;
  criterion: string;
}

const LARGE_TAXPAYERS = largeTaxpayersData.entries as LargeTaxpayerEntry[];
const LARGE_COUNTIES = Array.from(new Set(LARGE_TAXPAYERS.map((e) => e.county))).sort();
const LARGE_CRITERIA = Array.from(new Set(LARGE_TAXPAYERS.map((e) => e.criterion)));

export function libraryManifest() {
  return {
    ...MANIFEST,
    totalRequirements: REQUIREMENTS.length,
    totalParagraphs: PARAGRAPHS.length,
    totalTopCompanies: topCompaniesData.companies.length,
    totalLargeTaxpayers: LARGE_TAXPAYERS.length,
    countsByLevel: {
      MUST: REQUIREMENTS.filter((r) => r.level === "MUST").length,
      MUST_NOT: REQUIREMENTS.filter((r) => r.level === "MUST_NOT").length,
      SHOULD: REQUIREMENTS.filter((r) => r.level === "SHOULD").length,
      COMPOSITE: REQUIREMENTS.filter((r) => r.level === "COMPOSITE").length,
    },
  };
}

export function largeTaxpayers(options?: {
  q?: string;
  county?: string;
  criterion?: string;
  offset?: number;
  limit?: number;
}) {
  const q = plain(options?.q || "");
  const county = options?.county && options.county !== "Toate" ? options.county : null;
  const criterion =
    options?.criterion && options.criterion !== "Toate" ? options.criterion : null;
  const offset = Math.max(0, options?.offset ?? 0);
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);

  let filtered = LARGE_TAXPAYERS;
  if (county) {
    filtered = filtered.filter((e) => e.county === county);
  }
  if (criterion) {
    filtered = filtered.filter((e) => e.criterion === criterion);
  }
  if (q) {
    const terms = q.split(" ").filter(Boolean);
    filtered = filtered.filter((e) => {
      const hay = plain(`${e.nr} ${e.cui} ${e.name} ${e.county}`);
      return terms.every((t) => hay.includes(t));
    });
  }

  return {
    title: largeTaxpayersData.title,
    legalBasis: largeTaxpayersData.legalBasis,
    effectiveDate: largeTaxpayersData.effectiveDate,
    sourceUrl: largeTaxpayersData.sourceUrl,
    totalDataset: LARGE_TAXPAYERS.length,
    totalMatched: filtered.length,
    counties: LARGE_COUNTIES,
    criteria: LARGE_CRITERIA,
    entries: filtered.slice(offset, offset + limit),
  };
}

export function findLargeTaxpayerByQuery(query: string): LargeTaxpayerEntry | null {
  const q = plain(query)
    .replace(/\b(sc|srl|sa|s r l|s a)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (q.length < 3) return null;
  const terms = q.split(" ").filter((t) => t.length >= 2);
  if (terms.length === 0) return null;

  const exact = LARGE_TAXPAYERS.find((e) => plain(e.name).includes(q));
  if (exact) return exact;

  return (
    LARGE_TAXPAYERS.find((e) => {
      const hay = plain(e.name);
      return terms.every((t) => hay.includes(t));
    }) ?? null
  );
}

export function topCompanies2026(options?: {
  q?: string;
  sector?: string;
  sort?: "turnover" | "profit" | "employees";
}) {
  const q = plain(options?.q || "");
  const sector = options?.sector && options.sector !== "Toate" ? options.sector : null;
  const sort = options?.sort || "turnover";

  let list = [...(topCompaniesData.companies as TopCompanyEntry[])];

  if (sector) {
    list = list.filter((c) => c.sector === sector);
  }
  if (q) {
    list = list.filter((c) =>
      plain(`${c.name} ${c.cui} ${c.county} ${c.sector} ${c.caen}`).includes(q)
    );
  }

  list.sort((a, b) => {
    if (sort === "profit") return b.netProfit - a.netProfit;
    if (sort === "employees") return b.employees - a.employees;
    return b.turnover - a.turnover;
  });

  const sectors = Array.from(
    new Set((topCompaniesData.companies as TopCompanyEntry[]).map((c) => c.sector))
  );

  return {
    title: topCompaniesData.title,
    fiscalYear: topCompaniesData.fiscalYear,
    rankingYear: topCompaniesData.rankingYear,
    sourceLabel: topCompaniesData.sourceLabel,
    sourceUrl: topCompaniesData.sourceUrl,
    sharedUrl: topCompaniesData.sharedUrl,
    sectors,
    companies: list,
  };
}

export function apsSearch(
  query: string,
  options?: { level?: RequirementLevel | "ALL"; chapter?: number | null; limit?: number }
) {
  const results = searchRequirements(REQUIREMENTS, query, options);
  return results.map((req) => ({
    ...req,
    context: requirementContext(PARAGRAPHS, req),
  }));
}

export function apsRequirement(id: string) {
  const want = id.trim().toUpperCase();
  const req = REQUIREMENTS.find((r) => r.id.toUpperCase() === want) ?? null;
  if (!req) return null;
  return {
    ...req,
    context: requirementContext(PARAGRAPHS, req),
  };
}

export function apsChapter(chapterNum: number) {
  const chapter = MANIFEST.chapters.find((c) => c.n === chapterNum) ?? null;
  const paragraphs = PARAGRAPHS.filter((p) => p.c === chapterNum);
  const requirements = REQUIREMENTS.filter((r) => r.c === chapterNum);
  return {
    chapter,
    paragraphs,
    requirements,
  };
}

export function getKnownCompanyIndex(): Record<string, { name: string; county?: string }> {
  const index: Record<string, { name: string; county?: string }> = {};
  for (const e of LARGE_TAXPAYERS) {
    index[e.cui] = { name: e.name, county: e.county };
  }
  for (const c of topCompaniesData.companies as TopCompanyEntry[]) {
    if (!index[c.cui]) {
      index[c.cui] = { name: c.name, county: c.county };
    }
  }
  return index;
}
