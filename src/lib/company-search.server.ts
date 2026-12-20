/**
 * Hunter's company search engine, on the server: ANAF (by CUI: identity, VAT, annual
 * financial statements), GLEIF (by name, firms with an LEI) and Wikipedia (by name).
 * All free and public; nothing is invented when a source does not answer.
 */
import { extractCui, type CompanyFinancialYear, type CompanyResult, type CompanySearchResponse, type CompanySourceStatus } from "./company-search";

const USER_AGENT = "AccessPowerAgent/1.0 (+https://access-power-hunter.lovable.app)";

async function get(url: string, init: RequestInit = {}, timeoutMs = 9000): Promise<Response> {
  return fetch(url, { ...init, headers: { "User-Agent": USER_AGENT, ...(init.headers ?? {}) }, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
const errText = (e: unknown, fallback: string) => (e instanceof Error && e.name !== "TimeoutError" ? e.message : fallback).slice(0, 120);

async function anafIdentity(cui: number, day: string): Promise<{ result: CompanyResult | null; status: CompanySourceStatus }> {
  const name = "ANAF (date fiscale)";
  try {
    const res = await get("https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([{ cui, data: day }]),
    });
    if (!res.ok) return { result: null, status: { name, ok: false, count: 0, message: `HTTP ${res.status}` } };
    const payload = (await res.json()) as {
      found?: Array<{
        date_generale?: { cui?: number; denumire?: string; adresa?: string; nrRegCom?: string; telefon?: string; cod_CAEN?: string; stare_inregistrare?: string };
        inregistrare_scop_Tva?: { scpTVA?: boolean };
        stare_inactiv?: { statusInactivi?: boolean };
      }>;
    };
    const entry = payload.found?.find((f) => f.date_generale?.denumire);
    if (!entry) return { result: null, status: { name, ok: true, count: 0 } };
    const dg = entry.date_generale!;
    const result: CompanyResult = {
      id: `anaf-${dg.cui ?? cui}`,
      name: dg.denumire!.trim(),
      kind: "Firmă înregistrată la ANAF",
      cui: String(dg.cui ?? cui),
      ...(dg.nrRegCom?.trim() ? { regCom: dg.nrRegCom.trim() } : {}),
      ...(dg.adresa?.trim() ? { address: dg.adresa.trim() } : {}),
      ...(dg.cod_CAEN?.trim() ? { caen: dg.cod_CAEN.trim() } : {}),
      ...(dg.telefon?.trim() ? { phone: dg.telefon.trim() } : {}),
      status: entry.stare_inactiv?.statusInactivi ? "Inactivă fiscal" : (dg.stare_inregistrare?.trim() || "Activă fiscal"),
      vat: entry.inregistrare_scop_Tva?.scpTVA ? "Plătitoare de TVA" : "Neplătitoare de TVA",
      sourceName: "ANAF – Registrul contribuabililor",
      sourceUrl: "https://www.anaf.ro/RegistruTVA/",
    };
    return { result, status: { name, ok: true, count: 1 } };
  } catch (e) {
    return { result: null, status: { name, ok: false, count: 0, message: errText(e, "nu a răspuns la timp") } };
  }
}

/** Descarcă bilanțul contabil anual raportat la ANAF */
async function anafBalance(cui: number, year: number): Promise<{ year: CompanyFinancialYear | null; caenLabel?: string }> {
  try {
    const res = await get(`https://webservicesp.anaf.ro/bilant?an=${year}&cui=${cui}`);
    if (!res.ok) return { year: null };
    const payload = (await res.json()) as { den_caen?: string; i?: Array<{ val_indicator?: number; val_den_indicator?: string }> };
    const rows = payload.i ?? [];
    if (!rows.length) return { year: null };
    const pick = (re: RegExp) => {
      const row = rows.find((r) => r.val_den_indicator && re.test(r.val_den_indicator.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()));
      return typeof row?.val_indicator === "number" ? row.val_indicator : undefined;
    };
    const fy: CompanyFinancialYear = { year };
    const turnover = pick(/cifra de afaceri/);
    const profit = pick(/profit(ul)? net/);
    const loss = pick(/pierdere(a)? net/);
    const employees = pick(/numar mediu de salariati/);
    if (turnover !== undefined) fy.turnover = turnover;
    if (profit !== undefined) fy.netProfit = profit;
    if (loss !== undefined) fy.netLoss = loss;
    if (employees !== undefined) fy.employees = employees;
    return { year: fy, ...(payload.den_caen ? { caenLabel: payload.den_caen.trim() } : {}) };
  } catch {
    return { year: null };
  }
}

async function gleif(query: string, limit: number): Promise<{ results: CompanyResult[]; status: CompanySourceStatus }> {
  const name = "GLEIF (registrul LEI)";
  try {
    const params = new URLSearchParams({ "filter[fulltext]": query, "filter[entity.legalAddress.country]": "RO", "page[size]": String(limit) });
    const res = await get(`https://api.gleif.org/api/v1/lei-records?${params}`, { headers: { Accept: "application/vnd.api+json" } });
    if (!res.ok) return { results: [], status: { name, ok: false, count: 0, message: `HTTP ${res.status}` } };
    const payload = (await res.json()) as {
      data?: Array<{ id: string; attributes?: { lei?: string; entity?: { legalName?: { name?: string }; legalAddress?: { city?: string; addressLines?: string[] }; registeredAs?: string; status?: string } } }>;
    };
    const results: CompanyResult[] = (payload.data ?? [])
      .filter((row) => row.attributes?.entity?.legalName?.name)
      .map((row) => {
        const ent = row.attributes!.entity!;
        const lei = row.attributes?.lei ?? row.id;
        const address = [ent.legalAddress?.addressLines?.[0]?.trim(), ent.legalAddress?.city?.trim()].filter(Boolean).join(", ");
        const regAsCui = ent.registeredAs?.match(/^\D*(\d{2,10})$/)?.[1];
        return {
          id: `gleif-${lei}`,
          name: ent.legalName!.name!,
          kind: "Entitate juridică cu cod LEI",
          ...(regAsCui ? { cui: regAsCui } : {}),
          ...(address ? { address } : {}),
          ...(ent.status ? { status: ent.status === "ACTIVE" ? "Activă (LEI)" : ent.status } : {}),
          summary: `LEI ${lei}${ent.registeredAs ? ` · înregistrată ca ${ent.registeredAs}` : ""}`,
          sourceName: "GLEIF",
          sourceUrl: `https://search.gleif.org/#/record/${encodeURIComponent(lei)}`,
        };
      });
    return { results, status: { name, ok: true, count: results.length } };
  } catch (e) {
    return { results: [], status: { name, ok: false, count: 0, message: errText(e, "nu a răspuns la timp") } };
  }
}

async function wikipedia(query: string, limit: number): Promise<{ results: CompanyResult[]; status: CompanySourceStatus }> {
  const name = "Wikipedia";
  try {
    const params = new URLSearchParams({ action: "query", list: "search", srsearch: query, srlimit: String(limit), format: "json" });
    const res = await get(`https://ro.wikipedia.org/w/api.php?${params}`);
    if (!res.ok) return { results: [], status: { name, ok: false, count: 0, message: `HTTP ${res.status}` } };
    const payload = (await res.json()) as { query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> } };
    const results: CompanyResult[] = (payload.query?.search ?? []).map((hit) => ({
      id: `wiki-${hit.pageid}`,
      name: hit.title,
      kind: "Articol Wikipedia",
      summary: hit.snippet ? `${stripTags(hit.snippet)}…` : "Articol public Wikipedia.",
      sourceName: "Wikipedia România",
      sourceUrl: `https://ro.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`,
    }));
    return { results, status: { name, ok: true, count: results.length } };
  } catch (e) {
    return { results: [], status: { name, ok: false, count: 0, message: errText(e, "nu a răspuns la timp") } };
  }
}

async function withAnafDetails(cui: number, now: Date): Promise<{ result: CompanyResult | null; status: CompanySourceStatus }> {
  const year = now.getFullYear();
  const [identity, b1, b2] = await Promise.all([anafIdentity(cui, now.toISOString().slice(0, 10)), anafBalance(cui, year - 1), anafBalance(cui, year - 2)]);
  if (!identity.result) return identity;
  const financials = [b1.year, b2.year].filter((y): y is CompanyFinancialYear => Boolean(y));
  const caenLabel = b1.caenLabel ?? b2.caenLabel;
  return {
    result: { ...identity.result, ...(financials.length ? { financials } : {}), ...(caenLabel ? { caenLabel } : {}) },
    status: identity.status,
  };
}

export async function searchCompanies(rawQuery: string, now = new Date()): Promise<CompanySearchResponse> {
  const query = rawQuery.trim().slice(0, 120);
  const checkedAt = now.toISOString();
  if (query.length < 2) return { query, results: [], sources: [], checkedAt, note: "Spune numele firmei sau CUI-ul." };
  const cui = extractCui(query);
  if (cui !== null) {
    const anaf = await withAnafDetails(cui, now);
    return { query, results: anaf.result ? [anaf.result] : [], sources: [anaf.status], checkedAt };
  }
  const [lei, wiki] = await Promise.all([gleif(query, 5), wikipedia(query, 3)]);
  const enriched = await Promise.all(
    lei.results.slice(0, 2).map(async (r) => {
      const c = r.cui ? Number.parseInt(r.cui, 10) : NaN;
      if (!Number.isFinite(c)) return r;
      const anaf = await withAnafDetails(c, now);
      return anaf.result ? { ...anaf.result, ...(r.summary ? { summary: r.summary } : {}), sourceName: `${anaf.result.sourceName} + GLEIF` } : r;
    }),
  );
  return {
    query,
    results: [...enriched, ...lei.results.slice(2), ...wiki.results],
    sources: [lei.status, wiki.status],
    checkedAt,
    note: "Căutarea după nume găsește firmele mari (cu cod LEI) și articole Wikipedia. Pentru orice firmă, spune CUI-ul: atunci iau datele direct de la ANAF, inclusiv bilanțul.",
  };
}
