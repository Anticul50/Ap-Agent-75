import { Router } from "express";

export const publicInstantApisRouter = Router();

const TIMEOUT_MS = 10_000;
const USER_AGENT = "AURA-AP-Agent/1.0 (+https://aura-ap-agent.local)";

async function fetchPublic(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "User-Agent": USER_AGENT,
      ...(init.headers || {}),
    },
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : "";
}

// Small in-memory TTL cache for rate-limited public endpoints
const memoryCache = new Map<string, { expiresAt: number; value: unknown }>();
function getCached<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  if (!hit || Date.now() >= hit.expiresAt) return null;
  return hit.value as T;
}
function setCached(key: string, value: unknown, ttlMs: number): void {
  if (memoryCache.size > 120) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

// ============================================================================
// 1. PORTALUL INSTANȚELOR DE JUDECATĂ (portal.just.ro) — Official RO SOAP API
// ============================================================================

publicInstantApisRouter.get("/just/dosare", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  if (q.length < 3) {
    return res.status(400).json({
      error: "Introdu un număr de dosar (ex: 1234/3/2024) sau un nume de firmă/parte (minim 3 caractere).",
    });
  }

  const looksLikeCaseNumber = /^\d+\/\d+\/\d{4}/.test(q);
  const escaped = escapeXml(q);
  const soapBody = looksLikeCaseNumber
    ? `<numarDosar>${escaped}</numarDosar>`
    : `<numeParte>${escaped}</numeParte>`;

  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CautareDosare xmlns="portalquery.just.ro">
      ${soapBody}
    </CautareDosare>
  </soap:Body>
</soap:Envelope>`;

  try {
    const resp = await fetchPublic("http://portalquery.just.ro/Query.asmx", {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: '"portalquery.just.ro/CautareDosare"',
      },
      body: envelope,
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Portalul instanțelor a răspuns cu HTTP ${resp.status}.` });
    }
    const xml = await resp.text();
    const matches = xml.match(/<Dosar>[\s\S]*?<\/Dosar>/gi) || [];
    const dosare = matches.slice(0, 15).map((block) => ({
      numar: extractTag(block, "numar"),
      data: extractTag(block, "data").slice(0, 10),
      institutie: extractTag(block, "institutie"),
      departament: extractTag(block, "departament"),
      categorieCaz: extractTag(block, "categorieCazNume") || extractTag(block, "categorieCaz"),
      stadiuProcesual: extractTag(block, "stadiuProcesualNume") || extractTag(block, "stadiuProcesual"),
      obiect: extractTag(block, "obiect"),
      ultimaModificare: extractTag(block, "dataModificare").slice(0, 10),
    }));
    return res.json({
      query: q,
      mode: looksLikeCaseNumber ? "numarDosar" : "numeParte",
      totalFound: matches.length,
      dosare,
      sourceUrl: "https://portal.just.ro",
    });
  } catch {
    return res.status(502).json({ error: "Serviciul public portal.just.ro nu a răspuns la timp." });
  }
});

// ============================================================================
// 2. VIES (Comisia Europeană) — Validare cod TVA intracomunitar UE
// ============================================================================

publicInstantApisRouter.get("/vies", async (req, res) => {
  const country = typeof req.query.country === "string" ? req.query.country.trim().toUpperCase() : "RO";
  const rawVat = typeof req.query.vat === "string" ? req.query.vat.trim().toUpperCase() : "";
  const vat = rawVat.replace(new RegExp(`^${country}`), "").replace(/[^A-Z0-9]/g, "");

  if (!/^[A-Z]{2}$/.test(country)) {
    return res.status(400).json({ error: "Cod de țară UE invalid (2 litere, ex: RO, DE, FR, IT, NL)." });
  }
  if (!/^[A-Z0-9]{2,14}$/.test(vat)) {
    return res.status(400).json({ error: "Cod TVA invalid (introdu cifrele fără prefixul de țară)." });
  }

  try {
    const resp = await fetchPublic(
      `https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${encodeURIComponent(country)}/vat/${encodeURIComponent(vat)}`,
      { headers: { Accept: "application/json" } }
    );
    if (!resp.ok) {
      return res.status(502).json({ error: `VIES a răspuns cu HTTP ${resp.status}.` });
    }
    const data = (await resp.json()) as {
      isValid?: boolean;
      name?: string;
      address?: string;
      requestDate?: string;
      vatNumber?: string;
      userError?: string;
    };
    return res.json({
      country,
      vatNumber: data.vatNumber || vat,
      isValid: Boolean(data.isValid),
      name: data.name && data.name !== "---" ? data.name.trim() : "",
      address: data.address && data.address !== "---" ? data.address.trim() : "",
      requestDate: data.requestDate || new Date().toISOString(),
      statusNote: data.userError || (data.isValid ? "VALID" : "INVALID"),
    });
  } catch {
    return res.status(502).json({ error: "Serviciul european VIES nu a răspuns la timp." });
  }
});

// ============================================================================
// 3. SĂRBĂTORI LEGALE ROMÂNIA & UE (Nager.Date)
// ============================================================================

publicInstantApisRouter.get("/holidays", async (req, res) => {
  const country = typeof req.query.country === "string" ? req.query.country.trim().toUpperCase() : "RO";
  const yearNum = Number.parseInt(String(req.query.year || new Date().getFullYear()), 10);
  if (!/^[A-Z]{2}$/.test(country) || !Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2050) {
    return res.status(400).json({ error: "Parametri invalizi pentru țară sau an." });
  }

  const cacheKey = `holidays:${country}:${yearNum}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const resp = await fetchPublic(`https://date.nager.at/api/v3/PublicHolidays/${yearNum}/${country}`, {
      headers: { Accept: "application/json" },
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `Calendarul oficial a răspuns cu HTTP ${resp.status}.` });
    }
    const raw = (await resp.json()) as Array<{
      date: string;
      localName: string;
      name: string;
      global: boolean;
    }>;
    const todayIso = new Date().toISOString().slice(0, 10);
    const holidays = raw.map((h) => ({
      date: h.date,
      localName: h.localName,
      englishName: h.name,
      isPast: h.date < todayIso,
    }));
    const nextHoliday = holidays.find((h) => h.date >= todayIso) || null;
    const payload = { country, year: yearNum, count: holidays.length, nextHoliday, holidays };
    setCached(cacheKey, payload, 6 * 60 * 60 * 1000);
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: "Nu am putut prelua calendarul sărbătorilor legale." });
  }
});

// ============================================================================
// 4. OPEN-METEO (Prognoză Meteo + Calitatea Aerului AQI)
// ============================================================================

const WEATHER_CODES_RO: Record<number, string> = {
  0: "Cer senin",
  1: "Predominant senin",
  2: "Parțial noros",
  3: "Înnorat",
  45: "Ceață",
  48: "Ceață cu chiciură",
  51: "Burniță ușoară",
  53: "Burniță moderată",
  55: "Burniță densă",
  61: "Ploaie ușoară",
  63: "Ploaie moderată",
  65: "Ploaie puternică",
  71: "Ninsoare ușoară",
  73: "Ninsoare moderată",
  75: "Ninsoare puternică",
  80: "Averse ușoare",
  81: "Averse moderate",
  82: "Averse torențiale",
  95: "Furtună cu descărcări electrice",
};

publicInstantApisRouter.get("/weather", async (req, res) => {
  const city = typeof req.query.city === "string" ? req.query.city.trim().slice(0, 80) : "Bucuresti";
  if (city.length < 2) return res.status(400).json({ error: "Introdu numele unei localități." });

  const cacheKey = `weather:${city.toLowerCase()}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const geoResp = await fetchPublic(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=ro&format=json`
    );
    if (!geoResp.ok) return res.status(502).json({ error: "Eroare la localizarea orașului." });
    const geo = (await geoResp.json()) as {
      results?: Array<{ name: string; country?: string; admin1?: string; latitude: number; longitude: number }>;
    };
    const place = geo.results?.[0];
    if (!place) return res.status(404).json({ error: `Nu am găsit localitatea „${city}”.` });

    const [fcResp, aqResp] = await Promise.all([
      fetchPublic(
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`
      ),
      fetchPublic(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}&current=european_aqi,pm2_5,pm10,uv_index`
      ),
    ]);

    if (!fcResp.ok) return res.status(502).json({ error: "Nu am putut prelua prognoza meteo." });
    const fc = (await fcResp.json()) as any;
    const aq = aqResp.ok ? ((await aqResp.json()) as any) : null;

    const code = Number(fc.current?.weather_code ?? 0);
    const dailyTimes: string[] = fc.daily?.time || [];
    const forecast = dailyTimes.map((date: string, i: number) => {
      const dc = Number(fc.daily?.weather_code?.[i] ?? 0);
      return {
        date,
        minC: fc.daily?.temperature_2m_min?.[i],
        maxC: fc.daily?.temperature_2m_max?.[i],
        rainProb: fc.daily?.precipitation_probability_max?.[i] ?? 0,
        condition: WEATHER_CODES_RO[dc] || `Cod meteo ${dc}`,
      };
    });

    const payload = {
      location: {
        name: place.name,
        region: place.admin1 || "",
        country: place.country || "",
        lat: place.latitude,
        lon: place.longitude,
      },
      current: {
        tempC: fc.current?.temperature_2m,
        feelsLikeC: fc.current?.apparent_temperature,
        humidity: fc.current?.relative_humidity_2m,
        windKmh: fc.current?.wind_speed_10m,
        condition: WEATHER_CODES_RO[code] || `Cod meteo ${code}`,
      },
      airQuality: aq?.current
        ? {
            europeanAqi: aq.current.european_aqi,
            pm25: aq.current.pm2_5,
            pm10: aq.current.pm10,
            uvIndex: aq.current.uv_index,
          }
        : null,
      forecast,
    };
    setCached(cacheKey, payload, 10 * 60 * 1000);
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: "Serviciul meteo Open-Meteo nu a răspuns la timp." });
  }
});

// ============================================================================
// 5. OPENSTREETMAP (Nominatim Geocoding + OSRM Route Distance/Time)
// ============================================================================

async function geocodeOsm(query: string): Promise<{ displayName: string; lat: number; lon: number } | null> {
  const resp = await fetchPublic(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&accept-language=ro`
  );
  if (!resp.ok) return null;
  const rows = (await resp.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  if (!rows.length) return null;
  return {
    displayName: rows[0].display_name,
    lat: Number.parseFloat(rows[0].lat),
    lon: Number.parseFloat(rows[0].lon),
  };
}

publicInstantApisRouter.get("/osm/route", async (req, res) => {
  const from = typeof req.query.from === "string" ? req.query.from.trim().slice(0, 120) : "";
  const to = typeof req.query.to === "string" ? req.query.to.trim().slice(0, 120) : "";
  const rawProfile = typeof req.query.profile === "string" ? req.query.profile.trim().toLowerCase() : "driving";
  const profile = rawProfile === "foot" || rawProfile === "bike" ? rawProfile : "driving";

  if (from.length < 2 || to.length < 2) {
    return res.status(400).json({ error: "Introdu atât punctul de plecare, cât și destinația." });
  }

  try {
    const [origin, dest] = await Promise.all([geocodeOsm(from), geocodeOsm(to)]);
    if (!origin) return res.status(404).json({ error: `Nu am găsit locația de plecare: „${from}”.` });
    if (!dest) return res.status(404).json({ error: `Nu am găsit destinația: „${to}”.` });

    const routeResp = await fetchPublic(
      `https://router.project-osrm.org/route/v1/${profile}/${origin.lon},${origin.lat};${dest.lon},${dest.lat}?overview=false`
    );
    if (!routeResp.ok) return res.status(502).json({ error: "Serviciul de rutare OSRM nu a răspuns." });
    const routeData = (await routeResp.json()) as {
      routes?: Array<{ distance: number; duration: number }>;
    };
    const route = routeData.routes?.[0];
    if (!route) return res.status(404).json({ error: "Nu a fost găsită o rută între cele două locații." });

    const distanceKm = Number((route.distance / 1000).toFixed(1));
    const durationMin = Math.round(route.duration / 60);

    return res.json({
      profile,
      origin,
      destination: dest,
      distanceKm,
      durationMin,
      osmMapUrl: `https://www.openstreetmap.org/directions?engine=fossgis_osrm_${profile === "foot" ? "foot" : profile === "bike" ? "bike" : "car"}&route=${origin.lat}%2C${origin.lon}%3B${dest.lat}%2C${dest.lon}`,
    });
  } catch {
    return res.status(502).json({ error: "Eroare la calcularea rutei prin OpenStreetMap / OSRM." });
  }
});

// ============================================================================
// 6. PIEȚE & FINANȚE (BCE Frankfurter + CoinGecko Crypto Live)
// ============================================================================

publicInstantApisRouter.get("/markets", async (_req, res) => {
  const cacheKey = "markets:summary";
  const cached = getCached<any>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const dEnd = new Date();
    const dStart = new Date(dEnd.getTime() - 10 * 24 * 60 * 60 * 1000);
    const startIso = dStart.toISOString().slice(0, 10);

    const [ecbResp, cgResp] = await Promise.all([
      fetchPublic(`https://api.frankfurter.dev/v1/${startIso}..?base=EUR&symbols=RON,USD,GBP,CHF`),
      fetchPublic(
        "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,binancecoin&vs_currencies=eur,ron&include_24hr_change=true"
      ),
    ]);

    const ecbData = ecbResp.ok ? ((await ecbResp.json()) as { rates?: Record<string, Record<string, number>> }) : null;
    const cgData = cgResp.ok ? ((await cgResp.json()) as Record<string, any>) : null;

    const ecbHistory = Object.entries(ecbData?.rates || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([date, rates]) => ({
        date,
        RON: rates.RON,
        USD: rates.USD,
        GBP: rates.GBP,
        CHF: rates.CHF,
      }));

    const crypto = [
      { id: "bitcoin", symbol: "BTC", name: "Bitcoin" },
      { id: "ethereum", symbol: "ETH", name: "Ethereum" },
      { id: "solana", symbol: "SOL", name: "Solana" },
      { id: "binancecoin", symbol: "BNB", name: "BNB" },
    ]
      .filter((c) => cgData?.[c.id])
      .map((c) => {
        const entry = cgData?.[c.id];
        return {
          symbol: c.symbol,
          name: c.name,
          eur: Number(entry?.eur || 0),
          ron: Number(entry?.ron || 0),
          change24h: Number((entry?.eur_24h_change || 0).toFixed(2)),
        };
      });

    const payload = {
      updatedAt: new Date().toISOString(),
      ecbHistory,
      crypto,
    };
    setCached(cacheKey, payload, 5 * 60 * 1000);
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: "Nu am putut prelua datele de piață BCE / CoinGecko." });
  }
});

// ============================================================================
// 7. ȘTIRI LIVE (Profit.ro RSS, HotNews.ro RSS, Hacker News)
// ============================================================================

const ALLOWED_NEWS_SOURCES: Record<string, { label: string; rssUrl?: string }> = {
  profit: { label: "Profit.ro (Economie & Business RO)", rssUrl: "https://www.profit.ro/rss" },
  hotnews: { label: "HotNews.ro (Știri România)", rssUrl: "https://hotnews.ro/feed" },
  hackernews: { label: "Hacker News (Tech & AI Global)" },
};

publicInstantApisRouter.get("/news", async (req, res) => {
  const sourceKey =
    typeof req.query.source === "string" && ALLOWED_NEWS_SOURCES[req.query.source]
      ? req.query.source
      : "profit";
  const cacheKey = `news:${sourceKey}`;
  const cached = getCached<any>(cacheKey);
  if (cached) return res.json(cached);

  try {
    if (sourceKey === "hackernews") {
      const idsResp = await fetchPublic("https://hacker-news.firebaseio.com/v0/topstories.json");
      if (!idsResp.ok) return res.status(502).json({ error: "Hacker News indisponibil." });
      const ids = ((await idsResp.json()) as number[]).slice(0, 8);
      const stories = await Promise.all(
        ids.map(async (id) => {
          const r = await fetchPublic(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
          if (!r.ok) return null;
          const s = (await r.json()) as { id: number; title?: string; url?: string; score?: number; time?: number };
          return {
            title: s.title || "Fără titlu",
            link: s.url || `https://news.ycombinator.com/item?id=${s.id}`,
            publishedAt: s.time ? new Date(s.time * 1000).toISOString().slice(0, 16).replace("T", " ") : "",
            summary: `Scor: ${s.score || 0} puncte`,
          };
        })
      );
      const payload = {
        source: ALLOWED_NEWS_SOURCES.hackernews.label,
        items: stories.filter(Boolean),
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    }

    const feedUrl = ALLOWED_NEWS_SOURCES[sourceKey].rssUrl!;
    const resp = await fetchPublic(feedUrl, { headers: { Accept: "application/rss+xml, application/xml, text/xml" } });
    if (!resp.ok) return res.status(502).json({ error: `Fluxul de știri a răspuns cu HTTP ${resp.status}.` });
    const xml = await resp.text();
    const rawItems = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const items = rawItems.slice(0, 8).map((block) => ({
      title: extractTag(block, "title"),
      link: extractTag(block, "link"),
      publishedAt: extractTag(block, "pubDate").slice(0, 22),
      summary: extractTag(block, "description").slice(0, 180),
    })).filter((i) => i.title && i.link.startsWith("https://"));

    const payload = { source: ALLOWED_NEWS_SOURCES[sourceKey].label, items };
    setCached(cacheKey, payload, 5 * 60 * 1000);
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: "Nu am putut încărca fluxul de știri." });
  }
});

// ============================================================================
// 8. CERCETARE ȘTIINȚIFICĂ INSTANT (arXiv + CrossRef + PubMed)
// ============================================================================

publicInstantApisRouter.get("/research", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const source = typeof req.query.source === "string" ? req.query.source : "arxiv";
  if (q.length < 2) return res.status(400).json({ error: "Introdu un subiect de cercetare (minim 2 caractere)." });

  try {
    if (source === "crossref") {
      const resp = await fetchPublic(
        `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=6`,
        { headers: { Accept: "application/json" } }
      );
      if (!resp.ok) return res.status(502).json({ error: `CrossRef HTTP ${resp.status}.` });
      const data = (await resp.json()) as { message?: { items?: any[] } };
      const papers = (data.message?.items || []).map((item) => ({
        title: Array.isArray(item.title) ? String(item.title[0] || "") : "Lucrare fără titlu",
        authors: (item.author || [])
          .slice(0, 3)
          .map((a: any) => [a.given, a.family].filter(Boolean).join(" "))
          .join(", "),
        published: String(item.issued?.["date-parts"]?.[0]?.[0] || ""),
        url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : ""),
        summary: item.publisher || "CrossRef DOI",
      }));
      return res.json({ source: "CrossRef (DOI)", query: q, papers });
    }

    if (source === "pubmed") {
      const searchResp = await fetchPublic(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(q)}&retmode=json&retmax=6`
      );
      if (!searchResp.ok) return res.status(502).json({ error: `PubMed HTTP ${searchResp.status}.` });
      const searchJson = (await searchResp.json()) as { esearchresult?: { idlist?: string[] } };
      const ids = searchJson.esearchresult?.idlist || [];
      if (!ids.length) return res.json({ source: "PubMed (Medicină & Științe)", query: q, papers: [] });

      const sumResp = await fetchPublic(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(",")}&retmode=json`
      );
      const sumJson = sumResp.ok ? ((await sumResp.json()) as { result?: Record<string, any> }) : null;
      const papers = ids
        .map((id) => {
          const p = sumJson?.result?.[id];
          if (!p) return null;
          return {
            title: String(p.title || "Articol PubMed"),
            authors: (p.authors || []).slice(0, 3).map((a: any) => a.name).join(", "),
            published: String(p.pubdate || ""),
            url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
            summary: String(p.fulljournalname || p.source || "PubMed"),
          };
        })
        .filter(Boolean);
      return res.json({ source: "PubMed (Medicină & Științe)", query: q, papers });
    }

    // Default: arXiv
    const resp = await fetchPublic(
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}&start=0&max_results=6`
    );
    if (!resp.ok) return res.status(502).json({ error: `arXiv HTTP ${resp.status}.` });
    const xml = await resp.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
    const papers = entries.map((entry) => {
      const authors = (entry.match(/<name>[\s\S]*?<\/name>/gi) || [])
        .slice(0, 3)
        .map((n) => decodeXmlEntities(n))
        .join(", ");
      return {
        title: extractTag(entry, "title"),
        authors,
        published: extractTag(entry, "published").slice(0, 10),
        url: extractTag(entry, "id"),
        summary: extractTag(entry, "summary").slice(0, 220),
      };
    });
    return res.json({ source: "arXiv (AI, Fizică, Matematică)", query: q, papers });
  } catch {
    return res.status(502).json({ error: "Nu am putut interoga baza științifică." });
  }
});

// ============================================================================
// 9. OPEN FOOD FACTS — Verificare cod de bare produse alimentare
// ============================================================================

publicInstantApisRouter.get("/food/:barcode", async (req, res) => {
  const barcode = String(req.params.barcode || "").trim().replace(/\s+/g, "");
  if (!/^\d{8,14}$/.test(barcode)) {
    return res.status(400).json({ error: "Cod de bare invalid. Introdu 8–14 cifre (ex: 3017620422003)." });
  }

  try {
    const resp = await fetchPublic(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,nutriscore_grade,nova_group,nutriments,ingredients_text,allergens,quantity`,
      { headers: { Accept: "application/json" } }
    );
    if (!resp.ok) {
      return res.status(resp.status === 404 ? 404 : 502).json({
        error: resp.status === 404 ? "Produsul nu a fost găsit în Open Food Facts." : `Open Food Facts HTTP ${resp.status}.`,
      });
    }
    const data = (await resp.json()) as { status?: number; product?: any };
    if (data.status !== 1 || !data.product) {
      return res.status(404).json({ error: "Produsul nu există încă în baza publică Open Food Facts." });
    }
    const p = data.product;
    return res.json({
      barcode,
      name: p.product_name || "Produs fără denumire",
      brands: p.brands || "",
      quantity: p.quantity || "",
      nutriScore: p.nutriscore_grade ? String(p.nutriscore_grade).toUpperCase() : "N/A",
      novaGroup: p.nova_group || null,
      kcal100g: p.nutriments?.["energy-kcal_100g"] ?? null,
      sugars100g: p.nutriments?.sugars_100g ?? null,
      proteins100g: p.nutriments?.proteins_100g ?? null,
      fat100g: p.nutriments?.fat_100g ?? null,
      salt100g: p.nutriments?.salt_100g ?? null,
      ingredients: typeof p.ingredients_text === "string" ? p.ingredients_text.slice(0, 400) : "",
      allergens: typeof p.allergens === "string" ? p.allergens.replace(/en:/g, "") : "",
      sourceUrl: `https://world.openfoodfacts.org/product/${barcode}`,
    });
  } catch {
    return res.status(502).json({ error: "Serviciul Open Food Facts nu a răspuns la timp." });
  }
});
