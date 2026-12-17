/** Licitațiile găsite de server (SEAP/SICAP + TED), pentru panou și pentru contextul agentului. */
export type TenderItem = {
  id: string;
  source: string;
  title: string;
  buyer: string;
  value?: number;
  cpv?: string;
  date: string;
  deadline?: string;
  url: string;
  matched: string[];
  foundAt: number;
};
export type TendersState = { keywords: string[]; items: TenderItem[]; lastRun: number; errors: Record<string, string>; running: boolean };

const KEY = "ap_tenders_cache_v1";
const SEEN = "ap_tenders_seen_v1";

export function readTenders(): TendersState | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

function store(j: TendersState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(j));
  } catch {}
  window.dispatchEvent(new CustomEvent("ap-tenders-updated"));
}

export async function refreshTenders(): Promise<TendersState | null> {
  try {
    const r = await fetch("/api/tenders");
    if (!r.ok) return readTenders();
    const j = await r.json();
    store(j);
    return j;
  } catch {
    return readTenders();
  }
}

export async function runTendersNow(): Promise<TendersState | null> {
  const r = await fetch("/api/tenders/run", { method: "POST" });
  const j = await r.json();
  store(j);
  return j;
}

export async function saveTenderKeywords(keywords: string[]): Promise<string[]> {
  const r = await fetch("/api/tenders/keywords", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords }) });
  const j = await r.json();
  return j.keywords || keywords;
}

export function unseenTenders(): TenderItem[] {
  const c = readTenders();
  if (!c) return [];
  let seen: string[] = [];
  try {
    seen = JSON.parse(localStorage.getItem(SEEN) || "[]");
  } catch {}
  return c.items.filter((i) => !seen.includes(i.id));
}

export function markTendersSeen(): void {
  const c = readTenders();
  if (!c) return;
  try {
    localStorage.setItem(SEEN, JSON.stringify(c.items.map((i) => i.id).slice(0, 500)));
  } catch {}
  window.dispatchEvent(new CustomEvent("ap-tenders-updated"));
}

export function fmtRon(v?: number): string {
  return v ? `${Math.round(v).toLocaleString("ro-RO")} lei` : "";
}

/** Rezumat pentru model. */
export function tendersSnapshot(): string {
  const c = readTenders();
  if (!c || !c.items.length) return "";
  const fresh = unseenTenders();
  const lines = [`LICITAȚII GĂSITE (SEAP/TED, după cuvintele: ${c.keywords.join(", ")}); noi nevăzute: ${fresh.length}:`];
  c.items.slice(0, 12).forEach((t) =>
    lines.push(`- [${t.source}] ${t.title} — ${t.buyer}${t.value ? `, ${fmtRon(t.value)}` : ""}${t.deadline ? `, termen ${t.deadline.slice(0, 10)}` : ""} (${t.url})`)
  );
  return lines.join("\n").slice(0, 3000);
}
