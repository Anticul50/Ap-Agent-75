/**
 * Scientific Knowledge Acquisition (05.06) — zero-cost, zero-API-key connectors
 * for public academic repositories (arXiv, OpenAlex, Crossref) with SSRF guard
 * and prompt-injection / PII screening.
 */
import { safeFetchPublicUrl } from "./web-search.server";
import { sanitizeForAi } from "./privacy-filter";
import { guardUntrustedContent } from "../sdk/security-cost-guard";

export type ScientificOriginGroup = "arxiv.org" | "openalex.org" | "crossref.org";

export interface ScientificPaperCandidate {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  doi?: string;
  url: string;
  abstract: string;
  originGroup: ScientificOriginGroup;
  sourceLabel: string;
  tier: "primary";
}

function cleanExternalText(raw: string, label: string, maxLen = 1400): string {
  const flat = String(raw || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!flat) return "";
  const guarded = guardUntrustedContent(flat, label, maxLen);
  return sanitizeForAi(guarded.safeText).sanitizedText;
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? (m[1] || "").trim() : "";
}

export function reconstructOpenAlexAbstract(inverted?: Record<string, number[]> | null): string {
  if (!inverted || typeof inverted !== "object") return "";
  const words: Array<{ pos: number; word: string }> = [];
  for (const [word, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === "number" && Number.isFinite(pos) && pos >= 0 && pos < 1500) {
        words.push({ pos, word });
      }
    }
  }
  words.sort((a, b) => a.pos - b.pos);
  return words.map((w) => w.word).join(" ").trim();
}

export function parseArxivAtomXml(xml: string, limit = 5): ScientificPaperCandidate[] {
  const entries = Array.from(xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi));
  const out: ScientificPaperCandidate[] = [];
  for (const m of entries.slice(0, limit)) {
    const block = m[1] || "";
    const rawTitle = extractXmlTag(block, "title");
    const rawSummary = extractXmlTag(block, "summary");
    const rawId = extractXmlTag(block, "id");
    const published = extractXmlTag(block, "published");
    const authorMatches = Array.from(block.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi));
    const authors = authorMatches
      .map((a) => cleanExternalText(a[1] || "", "arxiv_author", 80))
      .filter(Boolean)
      .slice(0, 6);
    const title = cleanExternalText(rawTitle, "arxiv_title", 240);
    const abstract = cleanExternalText(rawSummary, "arxiv_abstract", 1200);
    if (!title || !rawId) continue;
    const yearMatch = published.match(/^(\d{4})/);
    const arxivId = rawId.split("/").pop() || rawId;
    out.push({
      id: `arxiv-${arxivId.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
      title,
      authors,
      year: yearMatch ? Number(yearMatch[1]) : undefined,
      url: rawId.startsWith("http") ? rawId : `https://arxiv.org/abs/${arxivId}`,
      abstract: abstract || title,
      originGroup: "arxiv.org",
      sourceLabel: "arXiv API",
      tier: "primary",
    });
  }
  return out;
}

export async function searchArxiv(query: string, limit = 4): Promise<ScientificPaperCandidate[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}`;
  const resp = await safeFetchPublicUrl(url, {
    headers: {
      "User-Agent": "APAgent-Scientific/1.0 (mailto:noreply@apagent.local)",
      Accept: "application/atom+xml, application/xml, text/xml",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return [];
  const xml = await resp.text();
  return parseArxivAtomXml(xml, limit);
}

export async function searchOpenAlex(query: string, limit = 4): Promise<ScientificPaperCandidate[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}`;
  const resp = await safeFetchPublicUrl(url, {
    headers: {
      "User-Agent": "APAgent-Scientific/1.0",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { results?: Array<Record<string, any>> };
  const results = Array.isArray(data?.results) ? data.results : [];
  const out: ScientificPaperCandidate[] = [];
  for (const w of results.slice(0, limit)) {
    const title = cleanExternalText(String(w?.title || ""), "openalex_title", 240);
    if (!title) continue;
    const rawDoi = typeof w?.doi === "string" ? w.doi.replace(/^https?:\/\/doi\.org\//i, "") : undefined;
    const abstractText = reconstructOpenAlexAbstract(w?.abstract_inverted_index);
    const abstract = cleanExternalText(abstractText || `${title} (${w?.publication_year || ""})`, "openalex_abstract", 1200);
    const authors = Array.isArray(w?.authorships)
      ? w.authorships
          .map((a: any) => cleanExternalText(String(a?.author?.display_name || ""), "openalex_author", 80))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const primaryUrl =
      (typeof w?.doi === "string" && w.doi.startsWith("http") ? w.doi : "") ||
      (typeof w?.id === "string" && w.id.startsWith("http") ? w.id : "https://openalex.org");
    out.push({
      id: `oa-${String(w?.id || title).split("/").pop() || Date.now()}`,
      title,
      authors,
      year: typeof w?.publication_year === "number" ? w.publication_year : undefined,
      doi: rawDoi,
      url: primaryUrl,
      abstract,
      originGroup: "openalex.org",
      sourceLabel: "OpenAlex API",
      tier: "primary",
    });
  }
  return out;
}

export async function searchCrossref(query: string, limit = 4): Promise<ScientificPaperCandidate[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`;
  const resp = await safeFetchPublicUrl(url, {
    headers: {
      "User-Agent": "APAgent-Scientific/1.0 (https://apagent.local)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { message?: { items?: Array<Record<string, any>> } };
  const items = Array.isArray(data?.message?.items) ? data.message.items : [];
  const out: ScientificPaperCandidate[] = [];
  for (const item of items.slice(0, limit)) {
    const rawTitle = Array.isArray(item?.title) ? String(item.title[0] || "") : String(item?.title || "");
    const title = cleanExternalText(rawTitle, "crossref_title", 240);
    if (!title) continue;
    const doi = typeof item?.DOI === "string" ? item.DOI : undefined;
    const rawAbstract = typeof item?.abstract === "string" ? item.abstract : "";
    const abstract = cleanExternalText(rawAbstract || `${title}${doi ? ` · DOI ${doi}` : ""}`, "crossref_abstract", 1200);
    const authors = Array.isArray(item?.author)
      ? item.author
          .map((a: any) => cleanExternalText(`${a?.given || ""} ${a?.family || ""}`.trim(), "crossref_author", 80))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const yearParts = item?.published?.["date-parts"]?.[0] || item?.created?.["date-parts"]?.[0];
    const year = Array.isArray(yearParts) && typeof yearParts[0] === "number" ? yearParts[0] : undefined;
    out.push({
      id: `cr-${(doi || title).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 60)}`,
      title,
      authors,
      year,
      doi,
      url: typeof item?.URL === "string" ? item.URL : doi ? `https://doi.org/${doi}` : "https://api.crossref.org",
      abstract,
      originGroup: "crossref.org",
      sourceLabel: "Crossref API",
      tier: "primary",
    });
  }
  return out;
}

export async function searchScientificSources(
  query: string,
  limitPerSource = 3
): Promise<{
  query: string;
  papers: ScientificPaperCandidate[];
  sourcesQueried: ScientificOriginGroup[];
  warnings: string[];
}> {
  const cleanQuery = String(query || "").trim().slice(0, 160);
  if (cleanQuery.length < 2) {
    return { query: cleanQuery, papers: [], sourcesQueried: [], warnings: ["Interogare prea scurtă."] };
  }
  const perSource = Math.max(1, Math.min(8, Math.floor(limitPerSource)));
  const warnings: string[] = [];
  const tasks = await Promise.allSettled([
    searchArxiv(cleanQuery, perSource),
    searchOpenAlex(cleanQuery, perSource),
    searchCrossref(cleanQuery, perSource),
  ]);
  const origins: ScientificOriginGroup[] = ["arxiv.org", "openalex.org", "crossref.org"];
  const papers: ScientificPaperCandidate[] = [];
  const sourcesQueried: ScientificOriginGroup[] = [];

  tasks.forEach((res, idx) => {
    const origin = origins[idx]!;
    if (res.status === "fulfilled") {
      sourcesQueried.push(origin);
      papers.push(...res.value);
    } else {
      warnings.push(`${origin}: ${res.reason?.message || "indisponibil temporar"}`);
    }
  });

  return {
    query: cleanQuery,
    papers,
    sourcesQueried,
    warnings,
  };
}
