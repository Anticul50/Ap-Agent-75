export type RequirementLevel = "MUST" | "MUST_NOT" | "SHOULD" | "COMPOSITE";

export interface ApsRequirement {
  id: string;
  level: RequirementLevel;
  text: string;
  c: number;
  s: string;
  p: number;
  d?: boolean;
}

export interface ApsParagraph {
  i: number;
  c: number;
  t: string;
}

export interface ApsChapter {
  n: number;
  title: string;
  summary: string;
}

export interface ApsManifest {
  standard: string;
  version: string;
  status: string;
  language: string;
  normativeReference: string[];
  chapters: ApsChapter[];
}

export const OPEN_LIBRARY_EVENT = "ap-open-library";

export const LEVEL_LABEL: Record<RequirementLevel, string> = {
  MUST: "OBLIGATORIU (MUST)",
  MUST_NOT: "INTERZIS (MUST NOT)",
  SHOULD: "RECOMANDAT (SHOULD)",
  COMPOSITE: "COMPUS",
};

export function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ș|ş/g, "s")
    .replace(/ț|ţ/g, "t")
    .replace(/[^a-z0-9.\s^-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "care",
  "pentru",
  "despre",
  "spune",
  "legea",
  "standard",
  "cerinta",
  "cerinte",
  "din",
  "sau",
  "este",
  "sunt",
  "fara",
  "prin",
  "catre",
  "acest",
  "aceasta",
  "toate",
  "trebuie",
  "cum",
  "cand",
  "unde",
  "aps",
]);

export function queryStems(query: string): string[] {
  const words = plain(query)
    .split(" ")
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  const unique = Array.from(new Set(words));
  return unique.map((w) => (w.length > 6 ? w.slice(0, 6) : w));
}

export function findRequirementId(input: string): string | null {
  const m = input.match(/\b(AP\.REQ\.[A-Z0-9]+(?:\.[A-Z0-9]+)*)\b/i);
  return m ? m[1]!.toUpperCase() : null;
}

export function searchRequirements(
  requirements: ApsRequirement[],
  query: string,
  options?: { level?: RequirementLevel | "ALL"; chapter?: number | null; limit?: number }
): ApsRequirement[] {
  const levelFilter = options?.level && options.level !== "ALL" ? options.level : null;
  const chapterFilter = options?.chapter ?? null;
  const limit = options?.limit ?? 12;

  const exactId = findRequirementId(query);
  if (exactId) {
    const exact = requirements.filter(
      (r) =>
        r.id.toUpperCase() === exactId &&
        (!levelFilter || r.level === levelFilter) &&
        (chapterFilter === null || r.c === chapterFilter)
    );
    if (exact.length > 0) return exact;
  }

  const stems = queryStems(query);
  const filtered = requirements.filter(
    (r) =>
      (!levelFilter || r.level === levelFilter) &&
      (chapterFilter === null || r.c === chapterFilter)
  );

  if (stems.length === 0) {
    return filtered.slice(0, limit);
  }

  const scored = filtered
    .map((req) => {
      const hay = plain(`${req.id} ${req.s} ${req.text}`);
      let score = 0;
      for (const stem of stems) {
        if (hay.includes(stem)) {
          score += plain(req.s).includes(stem) ? 2 : 1;
        }
      }
      return { req, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.req.c - b.req.c);

  return scored.slice(0, limit).map((x) => x.req);
}

export function requirementContext(
  paragraphs: ApsParagraph[],
  req: ApsRequirement
): { heading: string | null; paragraph: ApsParagraph | null } {
  const paragraph = paragraphs.find((p) => p.i === req.p) ?? null;
  let heading: string | null = req.s || null;
  if (!heading && paragraph) {
    const prev = [...paragraphs]
      .reverse()
      .find((p) => p.c === req.c && p.i < paragraph.i && /^\d+\.\d+/.test(p.t));
    heading = prev?.t ?? null;
  }
  return { heading, paragraph };
}

export function describeApsResults(
  results: ApsRequirement[],
  query: string
): string {
  if (results.length === 0) {
    return `Nu am găsit cerințe AccessPower Standard v1.0.0 pentru „${query}”. Încearcă termeni precum tastatură, contrast, ARIA, formulare, PDF sau Legea 232.`;
  }

  const top = results.slice(0, 4);
  const lines = top.map(
    (r) => `• ${r.id} [${LEVEL_LABEL[r.level]} — Cap. ${r.c}]: ${r.text}`
  );
  const more = results.length > 4 ? `\n(+ alte ${results.length - 4} cerințe în Bibliotecă)` : "";
  return `AccessPower Standard v1.0.0 (${results.length} rezultate pentru „${query}”):\n${lines.join("\n")}${more}`;
}

export function parseLibraryCommand(
  input: string
): { kind: "id"; id: string } | { kind: "search"; query: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const id = findRequirementId(trimmed);
  if (id) return { kind: "id", id };

  const norm = plain(trimmed);
  const triggers = [
    "aps",
    "accesspower standard",
    "access power standard",
    "standard accesspower",
    "ce spune standardul",
    "cauta in biblioteca",
    "cerinta de accesibilitate",
    "cerinte de accesibilitate",
    "normativ accesibilitate",
  ];

  const matched = triggers.some((t) => norm.includes(t));
  if (!matched) return null;

  const cleaned = trimmed
    .replace(/(?:caut[aă]\s+[îi]n\s+bibliotec[aă]|ce\s+spune\s+standardul|access\s*power\s*standard|aps)\s*(?:despre|pentru|la)?/gi, "")
    .trim();

  return { kind: "search", query: cleaned || trimmed };
}
