/**
 * PILLAR 1: Monitorul Oficial, EUR-Lex, TED EU Tenders & data.gov.ro
 *
 * 100% Zero-Key live public APIs (0 EUR via AP Cost Guard):
 * - data.gov.ro official CKAN API (Romanian public datasets, UPA, procurement)
 * - EU TED v3 Public Notices API (European public procurement tenders)
 * - EUR-Lex official CELEX directives tracker + Romanian transposition portal links
 */

import { safeConnectorFetch } from "../../server/ap-connector-universal";
import type { DataGovRoDataset, EurLexDirectiveItem, TedEuTender } from "./contracts";

export const CORE_EU_RO_DIRECTIVES: EurLexDirectiveItem[] = [
  {
    celex: "32019L0882",
    title: "Directiva (UE) 2019/882 — European Accessibility Act (EAA)",
    category: "accesibilitate",
    status: "Aplicabilă din 28 iunie 2025 (Legea nr. 232/2022 în România)",
    officialEurLexUrl: "https://eur-lex.europa.eu/legal-content/RO/TXT/?uri=CELEX:32019L0882",
    romaniaTranspositionUrl: "https://legislatie.just.ro/Public/DetaliiDocument/257774",
    summaryRo:
      "Stabilește cerințe obligatorii de accesibilitate pentru produse și servicii digitale (e-commerce, banking, terminale self-service, transport, comunicații) conform EN 301 549 și WCAG 2.1/2.2.",
  },
  {
    celex: "32016L2102",
    title: "Directiva (UE) 2016/2102 — Accesibilitatea site-urilor și aplicațiilor sectorului public",
    category: "accesibilitate",
    status: "În vigoare (OUG nr. 112/2018 în România)",
    officialEurLexUrl: "https://eur-lex.europa.eu/legal-content/RO/TXT/?uri=CELEX:32016L2102",
    romaniaTranspositionUrl: "https://legislatie.just.ro/Public/DetaliiDocument/209457",
    summaryRo:
      "Obligă instituțiile publice din România și UE să respecte standardul EN 301 549, să publice Declarația de Accesibilitate și să ofere mecanisme de feedback accesibile.",
  },
  {
    celex: "32024R1689",
    title: "Regulamentul (UE) 2024/1689 — EU AI Act (Regulamentul privind Inteligența Artificială)",
    category: "inteligenta_artificiala",
    status: "Intrat în vigoare 2024, aplicare fazată 2025–2027",
    officialEurLexUrl: "https://eur-lex.europa.eu/legal-content/RO/TXT/?uri=CELEX:32024R1689",
    romaniaTranspositionUrl: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj/ron",
    summaryRo:
      "Clasifică sistemele AI pe niveluri de risc, interzice practicile manipulează/biometrice abuzive și impune transparență, guvernanță de date și supraveghere umană.",
  },
  {
    celex: "32016R0679",
    title: "Regulamentul (UE) 2016/679 — GDPR (Protecția Datelor cu Caracter Personal)",
    category: "protectia_datelor",
    status: "Aplicabil direct în toate statele UE (Legea nr. 190/2018 RO)",
    officialEurLexUrl: "https://eur-lex.europa.eu/legal-content/RO/TXT/?uri=CELEX:32016R0679",
    romaniaTranspositionUrl: "https://legislatie.just.ro/Public/DetaliiDocument/203151",
    summaryRo:
      "Reglementează prelucrarea datelor personale, minimizarea datelor, consimțământul, portabilitatea și securitatea by-design.",
  },
  {
    celex: "32014L0024",
    title: "Directiva 2014/24/UE — Achiziții Publice & Contracte Rezervate (Unități Protejate / UPA)",
    category: "achizitii_publice",
    status: "În vigoare (Legea nr. 98/2016 & Legea nr. 448/2006 RO)",
    officialEurLexUrl: "https://eur-lex.europa.eu/legal-content/RO/TXT/?uri=CELEX:32014L0024",
    romaniaTranspositionUrl: "https://legislatie.just.ro/Public/DetaliiDocument/178667",
    summaryRo:
      "Art. 20 permite statelor membre rezervarea procedurilor de achiziții publice pentru ateliere protejate și operatori cu integrare socială a persoanelor cu dizabilități.",
  },
];

/**
 * Live search against Romania's official open data portal (data.gov.ro CKAN API),
 * with automatic live fallback to the official EU Open Data Portal mirror of
 * `data-gov-ro` (`data.europa.eu`) when direct access to data.gov.ro is geoblocked.
 */
export async function searchDataGovRo(query: string, rows = 8): Promise<{
  source: string;
  query: string;
  totalCount: number;
  datasets: DataGovRoDataset[];
}> {
  const cleanQuery = query.trim().slice(0, 120) || "accesibilitate";
  const limit = Math.min(Math.max(rows, 1), 20);
  const directUrl = `https://data.gov.ro/api/3/action/package_search?q=${encodeURIComponent(cleanQuery)}&rows=${limit}`;

  // 1. Try direct data.gov.ro CKAN API (fast 3.5s timeout)
  try {
    const resp = await fetch(directUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(3500),
      headers: { Accept: "application/json", "User-Agent": "AURA-AP-OpenEcosystem/1.0" },
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        success?: boolean;
        result?: {
          count?: number;
          results?: Array<{
            id: string;
            name?: string;
            title?: string;
            notes?: string;
            metadata_modified?: string;
            organization?: { title?: string; name?: string };
            resources?: Array<{ format?: string }>;
          }>;
        };
      };

      if (data.success && data.result) {
        const datasets: DataGovRoDataset[] = (data.result.results || []).map((item) => {
          const formats = Array.from(
            new Set(
              (item.resources || [])
                .map((r) => String(r.format || "").trim().toUpperCase())
                .filter(Boolean)
            )
          ).slice(0, 5);

          return {
            id: item.id,
            title: String(item.title || item.name || "Set de date public").trim(),
            notes: String(item.notes || "").replace(/\s+/g, " ").trim().slice(0, 260),
            organization: String(item.organization?.title || item.organization?.name || "Instituție publică RO"),
            updatedAt: item.metadata_modified || "",
            url: `https://data.gov.ro/dataset/${encodeURIComponent(item.name || item.id)}`,
            resourcesCount: Array.isArray(item.resources) ? item.resources.length : 0,
            formats,
          };
        });

        return {
          source: "data.gov.ro (API oficial CKAN România)",
          query: cleanQuery,
          totalCount: Number(data.result.count || datasets.length),
          datasets,
        };
      }
    }
  } catch {
    // Fall through to official EU Open Data Portal mirror of data-gov-ro
  }

  // 2. Official EU Open Data Portal live mirror of Romania's data.gov.ro catalog
  const facets = encodeURIComponent(JSON.stringify({ country: ["ro"] }));
  const euUrl = `https://data.europa.eu/api/hub/search/search?q=${encodeURIComponent(cleanQuery)}&filter=dataset&limit=${limit}&facets=${facets}`;
  const euResp = await safeConnectorFetch(euUrl, { headers: { Accept: "application/json" } });
  if (!euResp.ok) {
    throw new Error(`Serviciul de date publice RO/UE a răspuns cu HTTP ${euResp.status}.`);
  }

  const euData = (await euResp.json()) as {
    result?: {
      count?: number;
      results?: Array<{
        id: string;
        title?: Record<string, string> | string;
        description?: Record<string, string> | string;
        publisher?: { name?: string };
        modified?: string;
        distributions?: Array<{ format?: { id?: string; label?: string } }>;
      }>;
    };
  };

  const pickRoText = (val: Record<string, string> | string | undefined): string => {
    if (!val) return "";
    if (typeof val === "string") return val;
    return val.ro || val.en || Object.values(val)[0] || "";
  };

  const datasets: DataGovRoDataset[] = (euData.result?.results || []).map((item) => {
    const formats = Array.from(
      new Set(
        (item.distributions || [])
          .map((d) => String(d.format?.id || d.format?.label || "").trim().toUpperCase())
          .filter(Boolean)
      )
    ).slice(0, 5);

    return {
      id: item.id,
      title: pickRoText(item.title).trim() || "Set de date public România",
      notes: pickRoText(item.description).replace(/\s+/g, " ").trim().slice(0, 260),
      organization: String(item.publisher?.name || "Instituție publică România (data.gov.ro)"),
      updatedAt: item.modified || "",
      url: `https://data.europa.eu/data/datasets/${encodeURIComponent(item.id)}`,
      resourcesCount: Array.isArray(item.distributions) ? item.distributions.length : 0,
      formats,
    };
  });

  return {
    source: "data.europa.eu — Catalog Oficial România (data.gov.ro)",
    query: cleanQuery,
    totalCount: Number(euData.result?.count || datasets.length),
    datasets,
  };
}

/**
 * Live search against the official EU TED (Tenders Electronic Daily) v3 public search API.
 */
export async function searchTedEuTenders(params: {
  keyword: string;
  countryCode?: string;
  limit?: number;
}): Promise<{
  source: string;
  query: string;
  totalCount: number;
  tenders: TedEuTender[];
}> {
  const kw = params.keyword.trim().replace(/["\\]/g, "").slice(0, 80) || "accessibility";
  const country = (params.countryCode || "ROU").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
  const limit = Math.min(Math.max(params.limit || 8, 1), 15);

  const queryParts: string[] = [];
  if (country && country !== "ALL") {
    queryParts.push(`buyer-country = ${country}`);
  }
  if (kw) {
    queryParts.push(`FT ~ "${kw}"`);
  }
  const expertQuery = queryParts.join(" AND ") || "buyer-country = ROU";

  const resp = await safeConnectorFetch("https://api.ted.europa.eu/v3/notices/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      query: expertQuery,
      fields: [
        "publication-number",
        "notice-title",
        "buyer-name",
        "buyer-country",
        "publication-date",
        "deadline-receipt-tender-date-lot",
        "classification-cpv",
      ],
      limit,
      page: 1,
    }),
  });

  if (!resp.ok) {
    throw new Error(`TED EU API a răspuns cu HTTP ${resp.status}.`);
  }

  const raw = (await resp.json()) as {
    totalNoticeCount?: number;
    notices?: Array<Record<string, any>>;
  };

  const extractLocalized = (val: any): string => {
    if (!val) return "";
    if (typeof val === "string") return val;
    if (Array.isArray(val)) return extractLocalized(val[0]);
    if (typeof val === "object") {
      for (const lang of ["ron", "eng", "fra", "deu"]) {
        if (val[lang]) return extractLocalized(val[lang]);
      }
      const first = Object.values(val)[0];
      return extractLocalized(first);
    }
    return String(val);
  };

  const tenders: TedEuTender[] = (raw.notices || []).map((n) => {
    const pubNum = String(n["publication-number"] || "");
    const title = extractLocalized(n["notice-title"]) || `Anunț TED ${pubNum}`;
    const buyerName = extractLocalized(n["buyer-name"]) || "Autoritate contractantă UE";
    const buyerCountry = Array.isArray(n["buyer-country"])
      ? String(n["buyer-country"][0] || country)
      : String(n["buyer-country"] || country);
    const pubDate = String(n["publication-date"] || "").slice(0, 10);
    const deadlineRaw = Array.isArray(n["deadline-receipt-tender-date-lot"])
      ? String(n["deadline-receipt-tender-date-lot"][0] || "")
      : String(n["deadline-receipt-tender-date-lot"] || "");
    const cpvRaw = n["classification-cpv"];
    const cpvCodes = Array.isArray(cpvRaw)
      ? cpvRaw.map((c) => String(c)).slice(0, 4)
      : cpvRaw
      ? [String(cpvRaw)]
      : [];

    return {
      publicationNumber: pubNum,
      title: title.slice(0, 240),
      buyerName: buyerName.slice(0, 160),
      country: buyerCountry,
      publicationDate: pubDate,
      deadlineDate: deadlineRaw.slice(0, 10),
      cpvCodes,
      url: pubNum
        ? `https://ted.europa.eu/en/notice/-/detail/${encodeURIComponent(pubNum)}`
        : "https://ted.europa.eu/",
    };
  });

  return {
    source: "TED Europa v3 (Official EU Tenders API)",
    query: expertQuery,
    totalCount: Number(raw.totalNoticeCount || tenders.length),
    tenders,
  };
}

/**
 * Verifies live reachability of EUR-Lex CELEX documents and filters directives.
 */
export async function listEurLexDirectives(params?: {
  category?: string;
  verifyLive?: boolean;
}): Promise<EurLexDirectiveItem[]> {
  const cat = (params?.category || "").trim().toLowerCase();
  const base =
    cat && cat !== "all"
      ? CORE_EU_RO_DIRECTIVES.filter((d) => d.category === cat)
      : CORE_EU_RO_DIRECTIVES;

  if (!params?.verifyLive) {
    return base;
  }

  const now = new Date().toISOString();
  const checked = await Promise.all(
    base.map(async (item) => {
      try {
        const resp = await fetch(item.officialEurLexUrl, {
          method: "HEAD",
          redirect: "follow",
          signal: AbortSignal.timeout(5000),
          headers: { "User-Agent": "AURA-AP-OpenEcosystem/1.0" },
        });
        return { ...item, liveVerifiedAt: now, liveHttpStatus: resp.status };
      } catch {
        return { ...item, liveVerifiedAt: now, liveHttpStatus: null };
      }
    })
  );
  return checked;
}
