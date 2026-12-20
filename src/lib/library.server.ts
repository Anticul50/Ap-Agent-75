import manifestData from "../../data/library/aps-manifest.json";
import requirementsData from "../../data/library/aps-requirements.json";
import standardData from "../../data/library/aps-standard.json";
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

export function libraryManifest() {
  return {
    ...MANIFEST,
    totalRequirements: REQUIREMENTS.length,
    totalParagraphs: PARAGRAPHS.length,
    totalTopCompanies: 0,
    totalLargeTaxpayers: 0,
    countsByLevel: {
      MUST: REQUIREMENTS.filter((r) => r.level === "MUST").length,
      MUST_NOT: REQUIREMENTS.filter((r) => r.level === "MUST_NOT").length,
      SHOULD: REQUIREMENTS.filter((r) => r.level === "SHOULD").length,
      COMPOSITE: REQUIREMENTS.filter((r) => r.level === "COMPOSITE").length,
    },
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

