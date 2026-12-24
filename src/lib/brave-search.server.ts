import { isSafePublicHttpUrl, readLimited, safeFetch } from "./safe-fetch.server";
import { WebSearchResult, decodeHtmlEntities } from "./web-search.server";

/**
 * Brave Search API Integration (Real Independent Web Index & LLM Context)
 * Endpoint: https://api.search.brave.com/res/v1/web/search
 */
export async function fetchBraveSearchLive(query: string, limit = 8): Promise<WebSearchResult[]> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    return []; // Fără cheie configurată, fallback la motoarele existente
  }

  try {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}&country=RO&search_lang=ro`;
    const resp = await fetch(url, {
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey,
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!resp.ok) return [];
    const data = (await resp.json()) as any;
    const results = data?.web?.results;
    if (!Array.isArray(results)) return [];

    return results.map((r: any) => ({
      title: String(r.title || ""),
      url: String(r.url || ""),
      snippet: decodeHtmlEntities(String(r.description || r.snippet || "")),
      publishedAt: r.page_age || undefined,
      source: "Brave Search Index",
    })).filter((item: WebSearchResult) => isSafePublicHttpUrl(item.url));
  } catch {
    return [];
  }
}
