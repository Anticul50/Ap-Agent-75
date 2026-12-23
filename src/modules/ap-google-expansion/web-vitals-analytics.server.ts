/**
 * ITEM #5: Google PageSpeed Insights / Core Web Vitals + Optional Search Console & GA4
 *
 * - 100% Zero-Key live Core Web Vitals via Google PageSpeed Insights v5 API
 *   (automatically attaches optional `process.env.PAGESPEED_API_KEY` if present for higher quota)
 * - Strictly enforces `assertSafePublicHttpsUrl` to block internal/private/metadata targets
 * - Optionally correlates with AURA's live WCAG 2.2 AA Auditor
 * - Supports optional server-side Google Search Console (`GSC_SITE_URL` + `GSC_ACCESS_TOKEN`)
 *   and Google Analytics 4 (`GA4_PROPERTY_ID` + `GA4_ACCESS_TOKEN`) queries without faking connection state
 */

import {
  apConnectorUniversal,
  assertSafePublicHttpsUrl,
  safeConnectorFetch,
} from "../../server/ap-connector-universal";
import { runLiveWcagAudit } from "../ap-open-ecosystem/wcag-auditor.server";
import type { CoreWebVitalMetric, PageSpeedAuditResult } from "./contracts";

function scoreToStatus(score: number | null): CoreWebVitalMetric["status"] {
  if (score === null || !Number.isFinite(score)) return "indisponibil";
  if (score >= 0.9) return "bun";
  if (score >= 0.5) return "imbunatatire";
  return "slab";
}

function toPct(rawScore: unknown): number | null {
  return typeof rawScore === "number" && Number.isFinite(rawScore)
    ? Math.round(rawScore * 100)
    : null;
}

export async function runLivePageSpeedInsights(input: {
  url: string;
  strategy?: "mobile" | "desktop";
  includeWcagCorrelation?: boolean;
}): Promise<PageSpeedAuditResult> {
  const raw = (input.url || "").trim();
  if (!raw) {
    throw new Error("Introdu o adresă HTTPS publică (ex: https://example.com).");
  }

  const normalized = raw.startsWith("http") ? raw : `https://${raw}`;
  const safeUrl = await assertSafePublicHttpsUrl(normalized);
  const strategy: "mobile" | "desktop" = input.strategy === "desktop" ? "desktop" : "mobile";

  const params = new URLSearchParams();
  params.append("url", safeUrl.toString());
  params.append("strategy", strategy);
  params.append("category", "performance");
  params.append("category", "accessibility");
  params.append("category", "best-practices");
  params.append("category", "seo");

  const optionalKey = process.env.PAGESPEED_API_KEY?.trim() || "";
  if (optionalKey) {
    params.append("key", optionalKey);
  }

  const endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`;
  // PageSpeed Lighthouse runs can take up to ~25s on cold URLs
  const resp = await fetch(endpoint, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(28_000),
    headers: {
      "User-Agent": "AURA-AccessPower-WebVitals/1.0",
      Accept: "application/json",
    },
  });

  if (!resp.ok) {
    if (resp.status === 429) {
      return await runLiveServerFallbackAudit(safeUrl, strategy);
    }
    const errText = await resp.text().catch(() => "");
    throw new Error(
      `Google PageSpeed Insights a răspuns cu HTTP ${resp.status}${errText ? ` (${errText.slice(0, 120)})` : ""}.`
    );
  }

  const data = (await resp.json()) as any;
  const lr = data?.lighthouseResult || {};
  const categories = lr?.categories || {};
  const audits = lr?.audits || {};

  const pickMetric = (id: string, label: string): CoreWebVitalMetric => {
    const a = audits[id];
    const score = typeof a?.score === "number" ? a.score : null;
    return {
      id,
      label,
      displayValue: typeof a?.displayValue === "string" ? a.displayValue : "N/A",
      numericValue: typeof a?.numericValue === "number" ? Number(a.numericValue.toFixed(2)) : null,
      score,
      status: scoreToStatus(score),
    };
  };

  const vitals: CoreWebVitalMetric[] = [
    pickMetric("largest-contentful-paint", "LCP (Largest Contentful Paint)"),
    pickMetric("cumulative-layout-shift", "CLS (Cumulative Layout Shift)"),
    pickMetric("first-contentful-paint", "FCP (First Contentful Paint)"),
    pickMetric("total-blocking-time", "TBT (Total Blocking Time / proxy INP)"),
    pickMetric("speed-index", "Speed Index"),
    pickMetric("interactive", "TTI (Time to Interactive)"),
  ];

  const topOpportunities: PageSpeedAuditResult["topOpportunities"] = [];
  for (const [key, audit] of Object.entries(audits) as Array<[string, any]>) {
    if (
      audit &&
      audit.details?.type === "opportunity" &&
      typeof audit.score === "number" &&
      audit.score < 0.9
    ) {
      topOpportunities.push({
        id: key,
        title: String(audit.title || key),
        savings: String(audit.displayValue || ""),
      });
    }
  }

  let wcagCorrelationScore: number | null = null;
  let wcagCorrelationGrade: string | null = null;
  if (input.includeWcagCorrelation) {
    try {
      const wcag = await runLiveWcagAudit(safeUrl.toString());
      wcagCorrelationScore = wcag.score;
      wcagCorrelationGrade = wcag.grade;
    } catch {
      // Non-fatal if site blocks direct HTML fetch while PageSpeed succeeded
    }
  }

  return {
    id: `psi-${Date.now().toString(36)}`,
    url: safeUrl.toString(),
    finalUrl: String(lr?.finalUrl || safeUrl.toString()),
    strategy,
    auditedAt: new Date().toISOString(),
    usedApiKey: Boolean(optionalKey),
    scores: {
      performance: toPct(categories?.performance?.score),
      accessibility: toPct(categories?.accessibility?.score),
      bestPractices: toPct(categories?.["best-practices"]?.score),
      seo: toPct(categories?.seo?.score),
    },
    vitals,
    topOpportunities: topOpportunities.slice(0, 5),
    wcagCorrelationScore,
    wcagCorrelationGrade,
  };
}

/**
 * Optional Google Search Console live query (only when configured on server).
 */
export async function fetchSearchConsoleSummary(): Promise<{
  configured: boolean;
  siteUrl?: string;
  rows: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
  note?: string;
}> {
  const gate = apConnectorUniversal.assertCallable("google_search_console");
  if (!gate.ok) {
    return { configured: false, rows: [], note: gate.error };
  }

  const siteUrl = process.env.GSC_SITE_URL!.trim();
  const token = process.env.GSC_ACCESS_TOKEN!.trim();
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10);

  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const resp = await safeConnectorFetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      startDate,
      endDate,
      dimensions: ["query"],
      rowLimit: 10,
    }),
  });

  if (!resp.ok) {
    throw new Error(`Google Search Console API a răspuns cu HTTP ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }>;
  };

  return {
    configured: true,
    siteUrl,
    rows: (data.rows || []).map((r) => ({
      query: r.keys?.[0] || "",
      clicks: Number(r.clicks || 0),
      impressions: Number(r.impressions || 0),
      ctr: Number(((r.ctr || 0) * 100).toFixed(2)),
      position: Number((r.position || 0).toFixed(1)),
    })),
  };
}

/**
 * Optional Google Analytics 4 live report (only when configured on server).
 */
export async function fetchGa4Summary(): Promise<{
  configured: boolean;
  propertyId?: string;
  activeUsers28d: number;
  sessions28d: number;
  screenPageViews28d: number;
  note?: string;
}> {
  const gate = apConnectorUniversal.assertCallable("google_analytics_4");
  if (!gate.ok) {
    return {
      configured: false,
      activeUsers28d: 0,
      sessions28d: 0,
      screenPageViews28d: 0,
      note: gate.error,
    };
  }

  const propertyId = process.env.GA4_PROPERTY_ID!.trim().replace(/^properties\//, "");
  if (!/^\d{4,20}$/.test(propertyId)) {
    throw new Error("GA4_PROPERTY_ID trebuie să conțină doar cifre (ex: 123456789).");
  }

  const token = process.env.GA4_ACCESS_TOKEN!.trim();
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`;
  const resp = await safeConnectorFetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      dateRanges: [{ startDate: "28daysAgo", endDate: "today" }],
      metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }],
    }),
  });

  if (!resp.ok) {
    throw new Error(`Google Analytics 4 Data API a răspuns cu HTTP ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    rows?: Array<{ metricValues?: Array<{ value?: string }> }>;
  };
  const vals = data.rows?.[0]?.metricValues || [];
  return {
    configured: true,
    propertyId,
    activeUsers28d: Number.parseInt(vals[0]?.value || "0", 10) || 0,
    sessions28d: Number.parseInt(vals[1]?.value || "0", 10) || 0,
    screenPageViews28d: Number.parseInt(vals[2]?.value || "0", 10) || 0,
  };
}

export function getWebVitalsSuiteStatus() {
  return {
    pageSpeedZeroKeyLive: true,
    pageSpeedApiKeyConfigured: Boolean(process.env.PAGESPEED_API_KEY?.trim()),
    searchConsole: apConnectorUniversal.getConnectorView("google_search_console"),
    analytics4: apConnectorUniversal.getConnectorView("google_analytics_4"),
  };
}

/**
 * Automatic 0-EUR resilience fallback when Google PageSpeed anonymous IP quota returns HTTP 429.
 * Measures real live HTTP latency (TTFB), payload size, compression, SEO meta tags, and AURA WCAG 2.2 AA score.
 */
async function runLiveServerFallbackAudit(
  safeUrl: URL,
  strategy: "mobile" | "desktop"
): Promise<PageSpeedAuditResult> {
  const started = Date.now();
  const resp = await fetch(safeUrl.toString(), {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "User-Agent": "AURA-AccessPower-WebVitals/1.0",
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    },
  });
  const ttfbMs = Date.now() - started;
  const html = await resp.text();
  const totalMs = Date.now() - started;
  const kb = Number((Buffer.byteLength(html, "utf8") / 1024).toFixed(1));

  const hasTitle = /<title\b[^>]*>[\s\S]+?<\/title>/i.test(html);
  const hasMetaDesc = /<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i.test(html);
  const hasViewport = /<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i.test(html);
  const hasH1 = /<h1\b/i.test(html);
  const hasLang = /<html\b[^>]*\blang\s*=/i.test(html);
  const hasCanonical = /<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i.test(html);
  const hasHsts = Boolean(resp.headers.get("strict-transport-security"));
  const hasCsp = Boolean(resp.headers.get("content-security-policy"));
  const encoding = resp.headers.get("content-encoding") || "necomprimat";

  const seoChecks = [hasTitle, hasMetaDesc, hasViewport, hasH1, hasLang, hasCanonical].filter(Boolean).length;
  const seoScore = Math.round((seoChecks / 6) * 100);
  const perfScore = Math.max(25, Math.min(100, Math.round(100 - Math.max(0, ttfbMs - 250) / 25 - Math.max(0, kb - 150) / 20)));
  const bestPracticesScore = Math.min(100, 65 + (hasHsts ? 15 : 0) + (hasCsp ? 10 : 0) + (resp.ok ? 10 : 0));

  let wcagScore: number | null = null;
  let wcagGrade: string | null = null;
  try {
    const wcag = await runLiveWcagAudit(safeUrl.toString());
    wcagScore = wcag.score;
    wcagGrade = wcag.grade;
  } catch {
    // ignore if secondary fetch fails
  }

  const opportunities: PageSpeedAuditResult["topOpportunities"] = [
    {
      id: "pagespeed-quota-note",
      title: "Notă: Limita anonimă Google PageSpeed a fost atinsă temporar — afișăm telemetria live măsurată direct de serverul AURA. Adaugă opțional PAGESPEED_API_KEY pentru scoruri Lighthouse dedicate.",
      savings: "0 EUR",
    },
  ];
  if (!hasMetaDesc) opportunities.push({ id: "meta-description", title: "Adaugă <meta name='description'> pentru SEO", savings: "+16% SEO" });
  if (!hasHsts) opportunities.push({ id: "hsts", title: "Activează header-ul Strict-Transport-Security (HSTS)", savings: "Securitate HTTPS" });

  return {
    id: `psi-live-${Date.now().toString(36)}`,
    url: safeUrl.toString(),
    finalUrl: safeUrl.toString(),
    strategy,
    auditedAt: new Date().toISOString(),
    usedApiKey: false,
    scores: {
      performance: perfScore,
      accessibility: wcagScore,
      bestPractices: bestPracticesScore,
      seo: seoScore,
    },
    vitals: [
      {
        id: "ttfb",
        label: "TTFB (Time to First Byte · live)",
        displayValue: `${ttfbMs} ms`,
        numericValue: ttfbMs,
        score: ttfbMs <= 600 ? 0.95 : ttfbMs <= 1400 ? 0.7 : 0.35,
        status: ttfbMs <= 600 ? "bun" : ttfbMs <= 1400 ? "imbunatatire" : "slab",
      },
      {
        id: "html-download",
        label: "Descărcare completă HTML (live)",
        displayValue: `${totalMs} ms`,
        numericValue: totalMs,
        score: totalMs <= 1000 ? 0.95 : totalMs <= 2200 ? 0.7 : 0.35,
        status: totalMs <= 1000 ? "bun" : totalMs <= 2200 ? "imbunatatire" : "slab",
      },
      {
        id: "html-size",
        label: "Dimensiune document HTML",
        displayValue: `${kb} KB (${encoding})`,
        numericValue: kb,
        score: kb <= 120 ? 0.95 : kb <= 300 ? 0.7 : 0.4,
        status: kb <= 120 ? "bun" : kb <= 300 ? "imbunatatire" : "slab",
      },
      {
        id: "seo-tags",
        label: "Tag-uri esențiale SEO (Title/Meta/H1/Lang)",
        displayValue: `${seoChecks}/6 prezente`,
        numericValue: seoChecks,
        score: seoChecks >= 5 ? 0.95 : seoChecks >= 3 ? 0.65 : 0.3,
        status: seoChecks >= 5 ? "bun" : seoChecks >= 3 ? "imbunatatire" : "slab",
      },
      {
        id: "https-headers",
        label: "Antete securitate HTTPS (HSTS/CSP)",
        displayValue: `${hasHsts ? "HSTS" : "fără HSTS"} · ${hasCsp ? "CSP" : "fără CSP"}`,
        numericValue: (hasHsts ? 1 : 0) + (hasCsp ? 1 : 0),
        score: hasHsts && hasCsp ? 1 : hasHsts || hasCsp ? 0.7 : 0.4,
        status: hasHsts && hasCsp ? "bun" : hasHsts || hasCsp ? "imbunatatire" : "slab",
      },
      {
        id: "wcag-live",
        label: "Audit live AURA WCAG 2.2 AA",
        displayValue: wcagScore !== null ? `${wcagScore}/100 (${wcagGrade})` : "N/A",
        numericValue: wcagScore,
        score: wcagScore !== null ? wcagScore / 100 : null,
        status: wcagScore === null ? "indisponibil" : wcagScore >= 85 ? "bun" : wcagScore >= 60 ? "imbunatatire" : "slab",
      },
    ],
    topOpportunities: opportunities,
    wcagCorrelationScore: wcagScore,
    wcagCorrelationGrade: wcagGrade,
  };
}

