import { readWebPage, searchWebLive, type WebSearchResult } from "./web-search.server";
import { searchCompanyPublic } from "./company-search.server";
import { calculateLaw448Obligation, formatRon } from "./company-search";
import { findLaw } from "./laws";
import { readLaw } from "./laws.server";
import { apsSearch } from "./library.server";

export type AuditType = "person" | "company" | "business" | "industry" | "institutional";

export interface DeepScrapeResult {
  ok: boolean;
  url: string;
  title?: string;
  description?: string;
  headings: string[];
  publicEmails: string[];
  publicPhones: string[];
  socialLinks: string[];
  textExcerpt: string;
  error?: string;
}

export interface StructuredAuditEvidence {
  auditType: AuditType;
  target: string;
  focus?: string;
  timestamp: string;
  companyProfile?: Record<string, any>;
  legalReferences?: Array<{ law: string; excerpt: string; url: string }>;
  apsStandards?: Array<{ id: string; text: string }>;
  webResults: WebSearchResult[];
  scrapedOfficialSite?: DeepScrapeResult | null;
  sources: Array<{ title: string; url: string }>;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function scrapeWebDeep(rawUrl: string): Promise<DeepScrapeResult> {
  if (!isSafeHttpUrl(rawUrl)) {
    return {
      ok: false,
      url: rawUrl,
      headings: [],
      publicEmails: [],
      publicPhones: [],
      socialLinks: [],
      textExcerpt: "",
      error: "URL invalid sau restricționat.",
    };
  }

  try {
    const resp = await fetch(rawUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; APAgent-Director/2.0)",
        Accept: "text/html,application/xhtml+xml,text/plain",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return {
        ok: false,
        url: rawUrl,
        headings: [],
        publicEmails: [],
        publicPhones: [],
        socialLinks: [],
        textExcerpt: "",
        error: `Pagina a răspuns cu cod ${resp.status}.`,
      };
    }

    const html = await resp.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["'][^>]*>/i
    );

    const headings: string[] = [];
    const headingRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
    let hm: RegExpExecArray | null;
    while ((hm = headingRegex.exec(html)) !== null && headings.length < 15) {
      const cleanH = (hm[1] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (cleanH.length >= 3) headings.push(cleanH);
    }

    const publicEmails = Array.from(
      new Set(
        (html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])
          .filter((e) => !/example\.com|sentry\.io|wixpress/i.test(e))
          .slice(0, 5)
      )
    );

    const publicPhones = Array.from(
      new Set(
        (html.match(/(?:\+40|0)\s?[237]\d{1,2}[\s.-]?\d{3}[\s.-]?\d{3,4}/g) || []).slice(0, 5)
      )
    );

    const socialLinks = Array.from(
      new Set(
        (
          html.match(
            /https?:\/\/(?:www\.)?(?:linkedin\.com|facebook\.com|instagram\.com|github\.com|youtube\.com)\/[^\s"'<>]+/gi
          ) || []
        ).slice(0, 6)
      )
    );

    const pageText = await readWebPage(rawUrl, 5500);

    return {
      ok: true,
      url: resp.url || rawUrl,
      title: titleMatch?.[1]?.replace(/\s+/g, " ").trim() || pageText.title,
      description: descMatch?.[1]?.trim(),
      headings,
      publicEmails,
      publicPhones,
      socialLinks,
      textExcerpt: pageText.text,
    };
  } catch (err: any) {
    return {
      ok: false,
      url: rawUrl,
      headings: [],
      publicEmails: [],
      publicPhones: [],
      socialLinks: [],
      textExcerpt: "",
      error: err?.message || "Eroare la scraping.",
    };
  }
}

export async function gatherAuditEvidence({
  target,
  auditType,
  focus,
  websiteUrl,
}: {
  target: string;
  auditType: AuditType;
  focus?: string;
  websiteUrl?: string;
}): Promise<StructuredAuditEvidence> {
  const sources: Array<{ title: string; url: string }> = [];
  const seenUrls = new Set<string>();
  const addSource = (title: string, url: string) => {
    if (title && url && !seenUrls.has(url)) {
      seenUrls.add(url);
      sources.push({ title, url });
    }
  };

  let companyProfile: Record<string, any> | undefined;
  const legalReferences: Array<{ law: string; excerpt: string; url: string }> = [];
  const apsStandards: Array<{ id: string; text: string }> = [];
  let webResults: WebSearchResult[] = [];
  let scrapedOfficialSite: DeepScrapeResult | null = null;

  const jobs: Promise<void>[] = [];

  // 1. Company financial/ANAF lookup for company or business audits
  if (auditType === "company" || auditType === "business") {
    jobs.push(
      searchCompanyPublic(target, "deep")
        .then((profile) => {
          const b = profile.balances?.[0];
          const law448 =
            b?.employees !== null && b?.employees !== undefined && b.employees >= 50
              ? calculateLaw448Obligation(b.employees)
              : null;
          companyProfile = {
            name: profile.name,
            cui: profile.cui,
            county: profile.county,
            address: profile.address,
            caen: profile.caenDescription || profile.caenCode,
            isInactive: profile.isInactive,
            isVatPayer: profile.isVatPayer,
            latestBalance: b
              ? {
                  year: b.year,
                  turnoverFormatted: formatRon(b.turnover),
                  netProfitFormatted: formatRon(b.netProfit),
                  netLossFormatted: b.netLoss ? formatRon(b.netLoss) : undefined,
                  employees: b.employees,
                }
              : null,
            law448Obligation: law448
              ? {
                  requiredQuota: law448.requiredQuota,
                  maxUpaAnnualSpendFormatted: formatRon(law448.maxUpaAnnualSpend),
                }
              : null,
            wikipediaExtract: profile.wikipedia?.extract?.slice(0, 450),
          };
          if (profile.wikipedia?.url) {
            addSource(`Wikipedia: ${profile.name}`, profile.wikipedia.url);
          }
        })
        .catch(() => {})
    );
  }

  // 2. Targeted live web OSINT / industry / institutional query
  const queryByType: Record<AuditType, string> = {
    person: `${target} profil profesional companii linkedin realizari ${focus || ""}`.trim(),
    company: `${target} Romania recenzii stiri clienti actionariat ${focus || ""}`.trim(),
    business: `${target} model afacere piata Romania concurenta ${focus || ""}`.trim(),
    industry: `piata sector ${target} Romania tendinte 2025 2026 reglementari ${focus || ""}`.trim(),
    institutional: `${target} institutie atributii achizitii rapoarte Romania ${focus || ""}`.trim(),
  };

  jobs.push(
    searchWebLive(queryByType[auditType], true)
      .then((res) => {
        webResults = res;
        for (const r of res.slice(0, 5)) addSource(r.title, r.url);
      })
      .catch(() => {})
  );

  // 3. Official site scraping if URL provided or found
  if (websiteUrl) {
    jobs.push(
      scrapeWebDeep(websiteUrl)
        .then((res) => {
          scrapedOfficialSite = res;
          if (res.ok) addSource(res.title || res.url, res.url);
        })
        .catch(() => {})
    );
  }

  // 4. Institutional / Legal / APS Standard cross-check
  if (auditType === "institutional" || auditType === "industry" || auditType === "company") {
    const matchedLaw = findLaw(`${target} ${focus || ""}`);
    if (matchedLaw) {
      jobs.push(
        readLaw(matchedLaw, { query: focus || target })
          .then((lRes) => {
            if (lRes.ok) {
              legalReferences.push({
                law: lRes.baseLaw.short,
                excerpt: (lRes.matches?.[0]?.text || lRes.excerpt || "").slice(0, 700),
                url: lRes.sourceUrl,
              });
              addSource(lRes.baseLaw.short, lRes.sourceUrl);
            }
          })
          .catch(() => {})
      );
    }

    try {
      const apsHits = apsSearch(`${target} ${focus || ""}`, { limit: 3 });
      for (const hit of apsHits) {
        apsStandards.push({ id: hit.id, text: hit.text.slice(0, 260) });
      }
    } catch {}
  }

  await Promise.allSettled(jobs);

  // Auto-scrape first credible non-aggregator website if none provided
  if (!scrapedOfficialSite && webResults.length > 0) {
    const firstCandidate = webResults.find(
      (r) =>
        !/facebook\.com|instagram\.com|youtube\.com|wikipedia\.org|news\.google/i.test(r.url)
    );
    if (firstCandidate) {
      scrapedOfficialSite = await scrapeWebDeep(firstCandidate.url).catch(() => null);
      if (scrapedOfficialSite?.ok) {
        addSource(scrapedOfficialSite.title || scrapedOfficialSite.url, scrapedOfficialSite.url);
      }
    }
  }

  return {
    auditType,
    target,
    focus,
    timestamp: new Date().toISOString(),
    companyProfile,
    legalReferences: legalReferences.length > 0 ? legalReferences : undefined,
    apsStandards: apsStandards.length > 0 ? apsStandards : undefined,
    webResults: webResults.slice(0, 6),
    scrapedOfficialSite,
    sources: sources.slice(0, 6),
  };
}
