/**
 * Urmărirea licitațiilor: SEAP/SICAP (e-licitatie.ro: anunțuri de participare + achiziții directe)
 * și TED (portalul oficial UE, licitațiile românești peste prag). Filtrare după cuvintele utilizatorului.
 *
 * SEAP nu are API documentat public: folosim aceleași cereri ca site-ul public; dacă se schimbă,
 * sursa apare cu eroare în panou, fără să blocheze restul. Rulează la 6 ore și la cerere.
 */
import fs from "fs";
import { durableFile } from "./durable-data.server";

const file = durableFile("tenders.json", { reload: load });
const UA = "Mozilla/5.0 (AP Agent; urmarire licitatii)";

export type Tender = {
  id: string;
  source: "SEAP" | "SEAP-AD" | "TED";
  title: string;
  buyer: string;
  value?: number;
  cpv?: string;
  date: string;
  deadline?: string;
  url: string;
  matched: string[];
  foundAt: number;
  /** Numerele cu care SEAP dă documentele anunțului. */
  cNoticeId?: number;
  sysNoticeTypeId?: number;
};

type State = {
  keywords: string[];
  items: Tender[];
  seen: string[];
  lastRun: number;
  lastErrors: Record<string, string>;
};

const DEFAULT_KEYWORDS = ["rezervat", "protejat", "art. 56", "dizabilit"];

let state: State = { keywords: DEFAULT_KEYWORDS, items: [], seen: [], lastRun: 0, lastErrors: {} };
load();
function load() {
  try {
    const s = JSON.parse(fs.readFileSync(file.path, "utf8"));
    if (s && Array.isArray(s.items)) state = { ...state, ...s };
  } catch {}
}

function save() {
  try {
    file.write(JSON.stringify(state));
  } catch {}
}

export function norm(s: string): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchKeywords(text: string, keywords: string[]): string[] {
  const t = norm(text);
  return keywords.filter((k) => {
    const q = norm(k);
    return q.length >= 3 && t.includes(q);
  });
}

async function postJson(url: string, body: unknown, timeoutMs = 20000): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA, Referer: "https://www.e-licitatie.ro/" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`răspuns ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

async function fetchSeapNotices(days: number): Promise<Omit<Tender, "matched" | "foundAt">[]> {
  const out: Omit<Tender, "matched" | "foundAt">[] = [];
  for (let page = 0; page < 4; page++) {
    const j = await postJson("https://www.e-licitatie.ro/api-pub/NoticeCommon/GetCNoticeList/", {
      sysNoticeTypeIds: [],
      sortProperties: [],
      pageSize: 50,
      hasUnansweredQuestions: false,
      startPublicationDate: isoDaysAgo(days),
      endPublicationDate: new Date().toISOString(),
      pageIndex: page,
    });
    const items: any[] = j?.items || [];
    for (const it of items) {
      const id = it.noticeId ?? it.cNoticeId;
      if (!id) continue;
      out.push({
        id: `seap-${id}`,
        source: "SEAP",
        title: String(it.contractTitle || it.noticeNo || "Anunț SEAP"),
        buyer: String(it.contractingAuthorityNameAndFN || it.contractingAuthorityName || ""),
        value: Number(it.estimatedValueRon ?? it.estimatedValue) || undefined,
        cpv: String(it.cpvCodeAndName || ""),
        date: String(it.noticeStateDate || it.publicationDate || ""),
        deadline: it.tenderReceiptDeadline ? String(it.tenderReceiptDeadline) : undefined,
        url: `https://www.e-licitatie.ro/pub/notices/c-notice/v2/view/${it.cNoticeId ?? id}`,
        cNoticeId: Number(it.cNoticeId) || undefined,
        sysNoticeTypeId: Number(it.sysNoticeTypeId) || undefined,
      });
    }
    if (items.length < 50) break;
  }
  return out;
}

async function fetchSeapDirect(days: number): Promise<Omit<Tender, "matched" | "foundAt">[]> {
  const out: Omit<Tender, "matched" | "foundAt">[] = [];
  for (let page = 0; page < 4; page++) {
    const j = await postJson("https://www.e-licitatie.ro/api-pub/DirectAcquisitionCommon/GetDirectAcquisitionList/", {
      pageSize: 50,
      pageIndex: page,
      showOngoingDa: true,
      cookieContext: null,
      publicationDateStart: isoDaysAgo(days),
      publicationDateEnd: new Date().toISOString(),
    });
    const items: any[] = j?.items || [];
    for (const it of items) {
      const id = it.directAcquisitionId;
      if (!id) continue;
      out.push({
        id: `seapad-${id}`,
        source: "SEAP-AD",
        title: String(it.directAcquisitionName || "Achiziție directă"),
        buyer: String(it.contractingAuthority || ""),
        value: Number(it.estimatedValueRon ?? it.estimatedValue) || undefined,
        cpv: String(it.cpvCode || ""),
        date: String(it.publicationDate || ""),
        deadline: it.finalizationDate ? String(it.finalizationDate) : undefined,
        url: `https://www.e-licitatie.ro/pub/direct-acquisition/view/${id}`,
      });
    }
    if (items.length < 50) break;
  }
  return out;
}

function tedText(v: any): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return tedText(v[0]);
  return String(v.ron || v.RON || v.eng || v.ENG || Object.values(v)[0] || "");
}

async function fetchTed(days: number): Promise<Omit<Tender, "matched" | "foundAt">[]> {
  const d = new Date(Date.now() - days * 86400_000);
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const j = await postJson("https://api.ted.europa.eu/v3/notices/search", {
    query: `buyer-country=ROU AND publication-date>=${ymd}`,
    fields: ["notice-title", "buyer-name", "publication-date", "publication-number", "links"],
    limit: 250,
    page: 1,
  });
  return (j?.notices || []).map((n: any) => {
    const pn = String(n["publication-number"] || "");
    const html = n.links?.html;
    return {
      id: `ted-${pn}`,
      source: "TED" as const,
      title: tedText(n["notice-title"]) || `Anunț TED ${pn}`,
      buyer: tedText(n["buyer-name"]),
      date: String(n["publication-date"] || ""),
      url: tedText(html) || `https://ted.europa.eu/ro/notice/-/detail/${pn}`,
    };
  });
}

let running: Promise<void> | null = null;

export function runTenders(days = 3): Promise<void> {
  if (running) return running;
  running = (async () => {
    const sources: Array<[string, () => Promise<Omit<Tender, "matched" | "foundAt">[]>]> = [
      ["SEAP", () => fetchSeapNotices(days)],
      ["SEAP achiziții directe", () => fetchSeapDirect(days)],
      ["TED", () => fetchTed(days)],
    ];
    const errors: Record<string, string> = {};
    const seen = new Set(state.seen);
    const results = await Promise.allSettled(sources.map(([, f]) => f()));
    results.forEach((r, i) => {
      const name = sources[i][0];
      if (r.status === "rejected") {
        errors[name] = String((r.reason as any)?.message || r.reason).slice(0, 200);
        return;
      }
      for (const t of r.value) {
        if (seen.has(t.id)) {
          // Anunțurile găsite înainte primesc numerele care le lipsesc.
          const old = t.cNoticeId ? state.items.find((x) => x.id === t.id && !x.cNoticeId) : undefined;
          if (old) Object.assign(old, { cNoticeId: t.cNoticeId, sysNoticeTypeId: t.sysNoticeTypeId, url: t.url });
          continue;
        }
        seen.add(t.id);
        const matched = matchKeywords(`${t.title} ${t.cpv || ""} ${t.buyer}`, state.keywords);
        if (matched.length) state.items.push({ ...t, matched, foundAt: Date.now() });
      }
    });
    state.items = state.items.sort((a, b) => b.foundAt - a.foundAt).slice(0, 150);
    state.seen = [...seen].slice(-6000);
    state.lastRun = Date.now();
    state.lastErrors = errors;
    save();
  })().finally(() => {
    running = null;
  });
  return running;
}

export const findTender = (id: string) => state.items.find((t) => t.id === id);

export function tendersStatus() {
  return { keywords: state.keywords, items: state.items.slice(0, 60), lastRun: state.lastRun, errors: state.lastErrors, running: Boolean(running) };
}

export function setTenderKeywords(list: unknown): string[] {
  const kw = (Array.isArray(list) ? list : [])
    .map((x) => String(x || "").trim().slice(0, 60))
    .filter((x) => x.length >= 3)
    .slice(0, 40);
  state.keywords = kw.length ? [...new Set(kw)] : DEFAULT_KEYWORDS;
  // Cuvinte noi: reverifică ultimele zile (anunțurile deja văzute se reevaluează).
  state.seen = [];
  save();
  return state.keywords;
}

export function startTenderSchedule(): void {
  setTimeout(() => void runTenders(7).catch(() => {}), 30_000);
  setInterval(() => void runTenders(3).catch(() => {}), 6 * 3600_000);
}
