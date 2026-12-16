import {
  extractCui,
  matchesHunterFilters,
  type CompanyBalanceYear,
  type CompanyProfile,
  type GleifEntitySummary,
  type HunterFilters,
  type ResearchDepth,
  type WikiCompanySummary,
} from "./company-search";
import {
  findLargeTaxpayerByQuery,
  largeTaxpayers,
  topCompanies2026,
} from "./library.server";

const CACHE_TTL_MS = 60 * 60 * 1000;
const companyCache = new Map<string, { profile: CompanyProfile; cachedAt: number }>();

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

async function fetchJsonWithTimeout(url: string, init?: RequestInit, timeoutMs = 10_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "User-Agent": "AccessPowerAgent/1.0 (+https://accesspower.ai)",
        Accept: "application/json",
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAnafGeneral(cui: string) {
  const numericCui = Number(cui);
  if (!Number.isFinite(numericCui)) return null;

  const payload = JSON.stringify([{ cui: numericCui, data: todayIsoDate() }]);
  const endpoints = [
    "https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva",
    "https://webservicesp.anaf.ro/PlatitorTvaRest/api/v8/ws/tva",
  ];

  for (const url of endpoints) {
    try {
      const data = await fetchJsonWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (Array.isArray(data?.found) && data.found.length > 0) {
        return data.found[0];
      }
      if (Array.isArray(data?.notFound) && data.notFound.includes(numericCui)) {
        return { notFound: true };
      }
    } catch {
      // Try next endpoint
    }
  }
  return null;
}

function parseBalanceIndicators(raw: any): CompanyBalanceYear | null {
  if (!raw || !Array.isArray(raw.i) || raw.i.length === 0) return null;

  const byCode = new Map<string, number>();
  for (const row of raw.i) {
    if (row?.indicator && typeof row.val_indicator === "number") {
      byCode.set(String(row.indicator).toUpperCase(), row.val_indicator);
    }
  }

  const get = (code: string): number | null => {
    const val = byCode.get(code);
    return typeof val === "number" && Number.isFinite(val) ? val : null;
  };

  return {
    year: Number(raw.an),
    caen: typeof raw.caen === "number" ? raw.caen : undefined,
    caenName: typeof raw.den_caen === "string" ? raw.den_caen.trim() : undefined,
    fixedAssets: get("I1"),
    currentAssets: get("I2"),
    debts: get("I7"),
    equity: get("I10"),
    turnover: get("I13"),
    totalIncome: get("I14"),
    totalExpenses: get("I15"),
    netProfit: get("I18"),
    netLoss: get("I19"),
    employees: get("I20"),
  };
}

async function fetchAnafBalances(cui: string): Promise<CompanyBalanceYear[]> {
  const currentYear = new Date().getFullYear();
  const candidateYears = [currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4];
  const years: CompanyBalanceYear[] = [];

  for (const yr of candidateYears) {
    if (years.length >= 2) break;
    try {
      const raw = await fetchJsonWithTimeout(
        `https://webservicesp.anaf.ro/bilant?an=${yr}&cui=${encodeURIComponent(cui)}`,
        undefined,
        9000
      );
      const parsed = parseBalanceIndicators(raw);
      if (parsed) years.push(parsed);
    } catch {
      // Ignore year without balance sheet
    }
  }

  return years;
}

async function fetchGleifByName(name: string): Promise<GleifEntitySummary[]> {
  const clean = name
    .replace(/\b(S\.?R\.?L\.?|S\.?A\.?|S\.?C\.?|P\.?F\.?A\.?|I\.?I\.?)\b/gi, "")
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length < 2) return [];

  try {
    const url = `https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(
      clean
    )}&page%5Bsize%5D=3`;
    const json = await fetchJsonWithTimeout(url, undefined, 8000);
    const items = Array.isArray(json?.data) ? json.data : [];
    return items.map((item: any) => {
      const ent = item?.attributes?.entity || {};
      const hq = ent?.headquartersAddress || ent?.legalAddress || {};
      return {
        lei: String(item?.id || ""),
        legalName: String(ent?.legalName?.name || clean),
        country: String(hq?.country || ent?.jurisdiction || ""),
        city: hq?.city ? String(hq.city) : undefined,
        status: ent?.status ? String(ent.status) : undefined,
        category: ent?.category ? String(ent.category) : undefined,
      };
    });
  } catch {
    return [];
  }
}

async function fetchWikipediaSummary(name: string): Promise<WikiCompanySummary | null> {
  const clean = name
    .replace(/\b(S\.?C\.?|S\.?R\.?L\.?|S\.?A\.?|P\.?F\.?A\.?)\b/gi, "")
    .replace(/[-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length < 3) return null;

  for (const lang of ["ro", "en"] as const) {
    try {
      const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        clean
      )}&limit=2&namespace=0&format=json`;
      const searchRes = await fetchJsonWithTimeout(searchUrl, undefined, 7000);
      const titles = Array.isArray(searchRes?.[1]) ? searchRes[1] : [];
      if (!titles.length) continue;

      const topTitle = String(titles[0]);
      const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        topTitle.replace(/\s+/g, "_")
      )}`;
      const sum = await fetchJsonWithTimeout(summaryUrl, undefined, 7000);
      if (sum?.extract) {
        return {
          title: String(sum.title || topTitle),
          extract: String(sum.extract).slice(0, 1100),
          url: String(
            sum?.content_urls?.desktop?.page ||
              `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(topTitle)}`
          ),
          lang,
        };
      }
    } catch {
      // Try next language
    }
  }
  return null;
}

export async function searchCompanyPublic(
  rawQuery: string,
  depth: ResearchDepth = "full",
  forceRefresh = false
): Promise<CompanyProfile> {
  const query = rawQuery.trim();
  const matchedLargeTaxpayer = !extractCui(query) ? findLargeTaxpayerByQuery(query) : null;
  const cui = extractCui(query) || matchedLargeTaxpayer?.cui || null;
  const cacheKey = `${cui || query.toLowerCase()}::${depth}`;

  if (!forceRefresh) {
    const hit = companyCache.get(cacheKey);
    if (hit && Date.now() - hit.cachedAt < CACHE_TTL_MS) {
      return hit.profile;
    }
  }

  const warnings: string[] = [];
  const sourcesChecked: string[] = [];

  if (cui) {
    sourcesChecked.push("ANAF Registrul Plătitorilor TVA (v9)");
    const anafData = await fetchAnafGeneral(cui);

    if (!anafData || anafData.notFound) {
      throw new Error(
        anafData?.notFound
          ? `CUI ${cui} nu a fost găsit în baza publică ANAF.`
          : `Nu am putut interoga serviciul ANAF pentru CUI ${cui} în acest moment.`
      );
    }

    const dg = anafData.date_generale || {};
    const tva = anafData.inregistrare_scop_Tva || {};
    const rtvai = anafData.inregistrare_RTVAI || {};
    const inactiv = anafData.stare_inactiv || {};
    const splitTva = anafData.inregistrare_SplitTVA || {};
    const sediu = anafData.adresa_sediu_social || {};

    let balances: CompanyBalanceYear[] = [];
    if (depth === "full" || depth === "deep") {
      sourcesChecked.push("ANAF Situații Financiare (Bilanț ultimii 2 ani)");
      balances = await fetchAnafBalances(cui);
      if (balances.length === 0) {
        warnings.push("Nu s-au găsit bilanțuri publice recente raportate la ANAF pentru acest CUI.");
      }
    }

    const companyName = String(dg.denumire || `Companie CUI ${cui}`).trim();

    let gleif: GleifEntitySummary[] = [];
    let wikipedia: WikiCompanySummary | null = null;
    if (depth === "deep") {
      sourcesChecked.push("GLEIF Global LEI Registry", "Wikipedia");
      const [gleifRes, wikiRes] = await Promise.all([
        fetchGleifByName(companyName),
        fetchWikipediaSummary(companyName),
      ]);
      gleif = gleifRes;
      wikipedia = wikiRes;
    }

    const profile: CompanyProfile = {
      cui,
      name: companyName,
      address: String(dg.adresa || "").trim(),
      county: String(sediu.sdenumire_Judet || "").trim(),
      city: String(sediu.sdenumire_Localitate || "").trim(),
      phone: String(dg.telefon || "").trim(),
      postalCode: String(dg.codPostal || sediu.scod_Postal || "").trim(),
      regCom: String(dg.nrRegCom || "").trim(),
      caenCode: String(dg.cod_CAEN || balances[0]?.caen || "").trim(),
      caenDescription: balances[0]?.caenName,
      legalForm: String(dg.forma_juridica || "").trim(),
      ownershipForm: String(dg.forma_de_proprietate || "").trim(),
      registrationStatus: String(dg.stare_inregistrare || "Nespecificat").trim(),
      registrationDate: String(dg.data_inregistrare || "").trim(),
      fiscalAuthority: String(dg.organFiscalCompetent || "").trim(),
      isInactive: Boolean(inactiv.statusInactivi),
      inactivationDate: inactiv.dataInactivare ? String(inactiv.dataInactivare) : undefined,
      isVatPayer: Boolean(tva.scpTVA),
      vatSince: tva.perioade_TVA?.[0]?.data_inceput_ScpTVA
        ? String(tva.perioade_TVA[0].data_inceput_ScpTVA)
        : undefined,
      isVatOnCollection: Boolean(rtvai.statusTvaIncasare),
      isSplitVat: Boolean(splitTva.statusSplitTVA),
      isEFactura: Boolean(dg.statusRO_e_Factura),
      balances,
      gleif,
      wikipedia,
      sourcesChecked,
      depth,
      fetchedAt: new Date().toISOString(),
      warnings,
    };

    companyCache.set(cacheKey, { profile, cachedAt: Date.now() });
    return profile;
  }

  // Name-based public search via GLEIF + Wikipedia when no CUI was provided
  sourcesChecked.push("GLEIF Global LEI Registry", "Wikipedia");
  const [gleif, wikipedia] = await Promise.all([
    fetchGleifByName(query),
    fetchWikipediaSummary(query),
  ]);

  if (gleif.length === 0 && !wikipedia) {
    throw new Error(
      `Nu am găsit rezultate publice în GLEIF sau Wikipedia pentru „${query}”. Pentru date fiscale complete ANAF (TVA, bilanț, angajați), introdu CUI-ul firmei.`
    );
  }

  warnings.push(
    "Căutarea după nume interoghează registrele publice globale (GLEIF și Wikipedia). Introdu CUI-ul firmei pentru date fiscale și bilanț ANAF."
  );

  const primaryGleif = gleif[0];
  const profile: CompanyProfile = {
    cui: null,
    name: primaryGleif?.legalName || wikipedia?.title || query,
    address: primaryGleif ? [primaryGleif.city, primaryGleif.country].filter(Boolean).join(", ") : "",
    county: "",
    city: primaryGleif?.city || "",
    phone: "",
    postalCode: "",
    regCom: primaryGleif ? `LEI ${primaryGleif.lei}` : "",
    caenCode: "",
    legalForm: primaryGleif?.category || "",
    ownershipForm: "",
    registrationStatus: primaryGleif?.status || "Identificat în surse publice",
    registrationDate: "",
    fiscalAuthority: "",
    isInactive: false,
    isVatPayer: false,
    isVatOnCollection: false,
    isSplitVat: false,
    isEFactura: false,
    balances: [],
    gleif,
    wikipedia,
    sourcesChecked,
    depth,
    fetchedAt: new Date().toISOString(),
    warnings,
  };

  companyCache.set(cacheKey, { profile, cachedAt: Date.now() });
  return profile;
}

export async function discoverCompaniesBatch(
  filters: HunterFilters,
  candidateCuis?: string[],
  limit = 5
): Promise<{
  companies: CompanyProfile[];
  totalCandidatesInPool: number;
  inspectedCount: number;
}> {
  const poolCuis: string[] = [];
  const seen = new Set<string>();
  const addCui = (cui: string | undefined | null) => {
    const clean = (cui || "").replace(/[^0-9]/g, "");
    if (clean.length >= 2 && !seen.has(clean)) {
      seen.add(clean);
      poolCuis.push(clean);
    }
  };

  if (Array.isArray(candidateCuis) && candidateCuis.length > 0) {
    for (const c of candidateCuis) addCui(c);
  }

  const countyFilter = filters.judet && filters.judet !== "Toate" ? filters.judet : "Toate";
  const largeMatches = largeTaxpayers({
    q: filters.query.trim(),
    county: countyFilter,
    limit: 60,
  });
  for (const e of largeMatches.entries) {
    addCui(e.cui);
  }

  if (poolCuis.length < 15) {
    const topMatches = topCompanies2026({ q: filters.query.trim() });
    for (const t of topMatches.companies) {
      if (
        countyFilter === "Toate" ||
        t.county.toLowerCase().includes(countyFilter.toLowerCase().replace("municipiul ", ""))
      ) {
        addCui(t.cui);
      }
    }
  }

  const targetCount = Math.min(Math.max(limit, 1), 8);
  const maxInspect = Math.min(poolCuis.length, 14);
  const depthForBatch: ResearchDepth = filters.depth === "quick" ? "quick" : "full";
  const matched: CompanyProfile[] = [];
  let inspectedCount = 0;

  for (let i = 0; i < maxInspect && matched.length < targetCount; i += 2) {
    const chunk = poolCuis.slice(i, i + 2);
    const profiles = await Promise.all(
      chunk.map(async (cui) => {
        inspectedCount++;
        try {
          return await searchCompanyPublic(cui, depthForBatch);
        } catch {
          return null;
        }
      })
    );

    for (const p of profiles) {
      if (!p) continue;
      if (matchesHunterFilters(p, filters).matches) {
        matched.push(p);
        if (matched.length >= targetCount) break;
      }
    }
  }

  return {
    companies: matched,
    totalCandidatesInPool: poolCuis.length,
    inspectedCount,
  };
}
