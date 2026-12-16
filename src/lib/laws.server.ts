import { findArticle, LAWS, searchArticles, splitArticles, type LawEntry } from "./laws";
import { readWebPage } from "./web-search.server";

const TTL_MS = 6 * 60 * 60 * 1000;

interface CachedLaw {
  text: string;
  sourceUrl: string;
  checkedAt: number;
}

const lawCache = new Map<string, CachedLaw>();

export interface ReadLawResult {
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

async function fetchConsolidatedLawText(targetLaw: LawEntry): Promise<CachedLaw> {
  const existing = lawCache.get(targetLaw.id);
  if (existing && Date.now() - existing.checkedAt < TTL_MS) {
    return existing;
  }

  const candidateUrls = [targetLaw.official];
  if (targetLaw.official.includes("/DetaliiDocumentAfis/")) {
    candidateUrls.push(targetLaw.official.replace("/DetaliiDocumentAfis/", "/DetaliiDocument/"));
  } else if (targetLaw.official.includes("/DetaliiDocument/")) {
    candidateUrls.unshift(targetLaw.official.replace("/DetaliiDocument/", "/DetaliiDocumentAfis/"));
  }

  let lastError = "Nu s-a putut accesa portalul oficial legislatie.just.ro.";
  for (const url of candidateUrls) {
    const res = await readWebPage(url, 260_000);
    if (res.ok && res.text.length > 300) {
      const entry: CachedLaw = {
        text: res.text,
        sourceUrl: res.url,
        checkedAt: Date.now(),
      };
      lawCache.set(targetLaw.id, entry);
      return entry;
    }
    if (res.error) lastError = res.error;
  }

  throw new Error(lastError);
}

export async function readLaw(
  lawOrId: string | LawEntry,
  options?: { article?: string; query?: string; forceRefresh?: boolean }
): Promise<ReadLawResult> {
  const law =
    typeof lawOrId === "string"
      ? LAWS.find((l) => l.id === lawOrId) ?? null
      : lawOrId;

  if (!law) {
    throw new Error(`Legea "${String(lawOrId)}" nu există în catalogul oficial.`);
  }

  const baseLaw = law.readFrom
    ? LAWS.find((l) => l.id === law.readFrom) ?? law
    : law;

  if (options?.forceRefresh) {
    lawCache.delete(baseLaw.id);
  }

  try {
    const cached = await fetchConsolidatedLawText(baseLaw);
    const articles = splitArticles(cached.text);
    const checkedAt = new Date(cached.checkedAt).toISOString();

    if (options?.article) {
      const artText = findArticle(cached.text, options.article);
      if (!artText) {
        return {
          ok: false,
          law,
          baseLaw,
          sourceUrl: cached.sourceUrl,
          checkedAt,
          article: options.article,
          totalArticles: articles.length,
          error: `Articolul ${options.article} nu a fost identificat în forma extrasă din ${baseLaw.short}. Poți verifica direct documentul oficial.`,
        };
      }
      return {
        ok: true,
        law,
        baseLaw,
        sourceUrl: cached.sourceUrl,
        checkedAt,
        article: options.article,
        articleText: artText,
        totalArticles: articles.length,
      };
    }

    if (options?.query && options.query.trim()) {
      const matches = searchArticles(cached.text, options.query.trim(), 5);
      return {
        ok: true,
        law,
        baseLaw,
        sourceUrl: cached.sourceUrl,
        checkedAt,
        matches,
        totalArticles: articles.length,
        excerpt: matches.length === 0 ? cached.text.slice(0, 1800) : undefined,
      };
    }

    return {
      ok: true,
      law,
      baseLaw,
      sourceUrl: cached.sourceUrl,
      checkedAt,
      totalArticles: articles.length,
      excerpt: cached.text.slice(0, 2600),
    };
  } catch (err: any) {
    return {
      ok: false,
      law,
      baseLaw,
      sourceUrl: baseLaw.official,
      checkedAt: new Date().toISOString(),
      article: options?.article,
      error: `${err?.message || "Portalul legislatie.just.ro nu a răspuns."} Deschide sursa oficială pentru textul complet consolidat.`,
    };
  }
}
