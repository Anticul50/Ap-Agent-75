export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  source?: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeHtmlEntities(m[1] || "") : "";
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "metadata.google.internal" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
      host === "[::1]" ||
      host === "::1" ||
      host.startsWith("[::ffff:127.") ||
      host.startsWith("[fc") ||
      host.startsWith("[fd") ||
      host.startsWith("[fe80:")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function safeFetchPublicUrl(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = 3
): Promise<Response> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isSafePublicHttpUrl(currentUrl)) {
      throw new Error(`URL blocat de politica anti-SSRF: ${currentUrl}`);
    }
    const resp = await fetch(currentUrl, {
      ...init,
      redirect: "manual",
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get("location");
      if (!location) return resp;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return resp;
  }
  throw new Error("Prea multe redirecționări HTTP.");
}

function cleanSearchQuery(rawQuery: string): string {
  const stopWords = new Set([
    "ce", "care", "cum", "cand", "când", "unde", "cine", "sunt", "este", "e", "fi",
    "ai", "am", "are", "un", "o", "niște", "niste", "de", "din", "la", "in", "în",
    "pe", "cu", "si", "și", "sau", "pentru", "despre", "ca", "că", "sa", "să",
    "mi", "imi", "îmi", "spune", "zice", "spunemi", "cauta", "caută", "cauta-mi",
    "gaseste", "găsește", "verifica", "verifică", "recomanzi", "recomand", "recomanda",
    "recomandări", "recomandari", "merita", "merită", "acum", "moment", "internet", "net",
    "online", "te", "rog", "poti", "poți",
  ]);
  const tokens = rawQuery
    .replace(/[?!.,;:()"]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !stopWords.has(t.toLowerCase()));
  const cleaned = tokens.join(" ").trim();
  return cleaned.length >= 3 ? cleaned : rawQuery.trim();
}

async function fetchBingRss(query: string, limit = 6): Promise<WebSearchResult[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&mkt=ro-RO&setlang=ro&cc=RO`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
      Accept: "application/rss+xml, application/xml, text/xml",
      "Accept-Language": "ro-RO,ro;q=0.9,en;q=0.8",
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!resp.ok) return [];
  const xml = await resp.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const results: WebSearchResult[] = [];
  for (const m of items.slice(0, limit)) {
    const block = m[1] || "";
    const title = extractXmlTag(block, "title");
    const link = extractXmlTag(block, "link");
    const snippet = extractXmlTag(block, "description");
    const pubDate = extractXmlTag(block, "pubDate");
    if (title && link && isSafePublicHttpUrl(link)) {
      results.push({
        title,
        url: link,
        snippet,
        publishedAt: pubDate || undefined,
        source: "Bing Web",
      });
    }
  }
  return results;
}

async function fetchGoogleNewsRss(query: string, limit = 5): Promise<WebSearchResult[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ro&gl=RO&ceid=RO:ro`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; APAgent/1.0)",
      Accept: "application/rss+xml, application/xml, text/xml",
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!resp.ok) return [];
  const xml = await resp.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const results: WebSearchResult[] = [];
  for (const m of items.slice(0, limit)) {
    const block = m[1] || "";
    const title = extractXmlTag(block, "title");
    const link = extractXmlTag(block, "link");
    const pubDate = extractXmlTag(block, "pubDate");
    const source = extractXmlTag(block, "source") || "Google News";
    const desc = extractXmlTag(block, "description");
    if (title && link && isSafePublicHttpUrl(link)) {
      results.push({
        title,
        url: link,
        snippet: desc || title,
        publishedAt: pubDate || undefined,
        source,
      });
    }
  }
  return results;
}

async function fetchWikipediaRo(query: string, limit = 3): Promise<WebSearchResult[]> {
  const url = `https://ro.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=${limit}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "APAgent/1.0" },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return [];
  const json = (await resp.json()) as any;
  const rows = json?.query?.search;
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => ({
    title: String(r.title || ""),
    url: `https://ro.wikipedia.org/wiki/${encodeURIComponent(String(r.title || "").replace(/\s+/g, "_"))}`,
    snippet: decodeHtmlEntities(String(r.snippet || "")),
    source: "Wikipedia RO",
  }));
}

export async function searchWebLive(query: string, includeNews = true): Promise<WebSearchResult[]> {
  const cleaned = cleanSearchQuery(query);
  if (!cleaned) return [];

  const isNewsQuery = /\b(stiri|știri|stire|știre|noutati|noutăți|azi|astazi|astăzi|curs|euro|dolar|bnr)\b/i.test(query);

  const [bingRes, newsRes] = await Promise.allSettled([
    fetchBingRss(cleaned, 6),
    includeNews ? fetchGoogleNewsRss(cleaned, 5) : Promise.resolve([]),
  ]);

  const combined: WebSearchResult[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (list: WebSearchResult[]) => {
    for (const item of list) {
      if (!seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        combined.push(item);
      }
    }
  };

  if (isNewsQuery) {
    if (newsRes.status === "fulfilled") pushUnique(newsRes.value);
    if (bingRes.status === "fulfilled") pushUnique(bingRes.value);
  } else {
    if (bingRes.status === "fulfilled") pushUnique(bingRes.value);
    if (newsRes.status === "fulfilled") pushUnique(newsRes.value);
  }

  if (combined.length < 2) {
    try {
      const wiki = await fetchWikipediaRo(cleaned, 3);
      pushUnique(wiki);
    } catch {}
  }

  return combined.slice(0, 8);
}

const WEATHER_CODES_RO: Record<number, string> = {
  0: "Cer senin",
  1: "Predominant senin",
  2: "Parțial noros",
  3: "Cer acoperit",
  45: "Ceață",
  48: "Ceață cu chiciură",
  51: "Burniță slabă",
  53: "Burniță moderată",
  61: "Ploaie slabă",
  63: "Ploaie moderată",
  65: "Ploaie abundentă",
  71: "Ninsoare slabă",
  73: "Ninsoare moderată",
  75: "Ninsoare abundentă",
  80: "Averse slabe",
  81: "Averse moderate",
  95: "Furtună cu descărcări electrice",
};

export async function fetchWeatherLive(city: string): Promise<Record<string, any>> {
  const q = city.trim() || "București";
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=ro`;
  const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(5000) });
  if (!geoRes.ok) {
    return { error: `Nu am putut localiza orașul "${q}".` };
  }
  const geoData = (await geoRes.json()) as any;
  const loc = geoData?.results?.[0];
  if (!loc) {
    return { error: `Nu am găsit coordonatele pentru "${q}".` };
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`;

  const wRes = await fetch(forecastUrl, { signal: AbortSignal.timeout(5000) });
  if (!wRes.ok) {
    return { error: "Serviciul meteo nu a răspuns momentan." };
  }
  const wData = (await wRes.json()) as any;
  const cur = wData.current || {};

  return {
    city: loc.name,
    country: loc.country,
    temperatureC: cur.temperature_2m,
    feelsLikeC: cur.apparent_temperature,
    humidityPct: cur.relative_humidity_2m,
    windKmh: cur.wind_speed_10m,
    condition: WEATHER_CODES_RO[Number(cur.weather_code)] || "Condiții variabile",
    dailyMaxC: wData.daily?.temperature_2m_max,
    dailyMinC: wData.daily?.temperature_2m_min,
    rainProbPct: wData.daily?.precipitation_probability_max,
    sourceUrl: "https://open-meteo.com/",
  };
}

export async function readWebPage(
  rawUrl: string,
  maxChars = 6000
): Promise<{ ok: boolean; url: string; title?: string; text: string; error?: string }> {
  if (!isSafePublicHttpUrl(rawUrl)) {
    return { ok: false, url: rawUrl, text: "", error: "URL invalid sau restricționat." };
  }
  try {
    const resp = await fetch(rawUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; APAgent/1.0)",
        Accept: "text/html, text/plain, application/json",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return { ok: false, url: rawUrl, text: "", error: `Pagina a răspuns cu cod ${resp.status}.` };
    }
    const raw = await resp.text();
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const cleaned = raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
    const text = decodeHtmlEntities(cleaned).slice(0, maxChars);
    return {
      ok: true,
      url: resp.url || rawUrl,
      title: titleMatch ? decodeHtmlEntities(titleMatch[1] || "") : undefined,
      text,
    };
  } catch (err: any) {
    return { ok: false, url: rawUrl, text: "", error: err?.message || "Eroare la citirea paginii web." };
  }
}

export async function fetchWebPageText(
  rawUrl: string
): Promise<{ url: string; title?: string; content?: string; error?: string }> {
  const res = await readWebPage(rawUrl, 6000);
  if (!res.ok) {
    return { url: res.url, error: res.error };
  }
  return {
    url: res.url,
    title: res.title,
    content: res.text,
  };
}
