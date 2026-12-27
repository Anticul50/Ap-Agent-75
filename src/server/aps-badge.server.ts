/**
 * Certificatul APS viu (ecuson de accesibilitate care se verifică periodic și nu minte când site-ul cade).
 *
 * - Rute protejate (necesită AP_ACCESS_KEY prin accessGuard):
 *   GET    /api/aps-badge           — lista ecusoanelor
 *   POST   /api/aps-badge           — emite ecuson nou și face verificarea inițială
 *   POST   /api/aps-badge/:id/check — reverifică site-ul acum
 *   DELETE /api/aps-badge/:id       — șterge ecusonul
 *
 * - Doar două rute publice (fără cheie, doar GET/HEAD):
 *   GET /api/aps-badge/:id.svg        — ecusonul SVG de pus pe site-ul clientului
 *   GET /api/aps-badge/:id/certificat — pagina publică accesibilă cu rezultatul real
 */
import crypto from "node:crypto";
import fs from "node:fs";
import express, { type Request, type Response, type Router } from "express";
import { durableFile } from "../lib/durable-data.server";
import { problemText, type SiteAudit } from "../lib/site-offer";
import { auditSite } from "./site-offer.server";

export type ApsBadgeStatus = "verified" | "issues" | "unverified";

export interface ApsBadgeFinding {
  id: string;
  title: string;
  problem: string;
  criterion: string;
  severity: "critical" | "serious" | "moderate";
  count: number;
  pages: number;
}

export interface ApsBadgeHistoryEntry {
  at: string;
  status: ApsBadgeStatus;
  findingTypesCount: number;
  findingsCount: number;
  error?: string;
}

export interface ApsBadgeRecord {
  id: string;
  url: string;
  host: string;
  client: string;
  createdAt: string;
  updatedAt: string;
  lastCheckedAt: string;
  status: ApsBadgeStatus;
  error?: string;
  findingsCount: number;
  findingTypesCount: number;
  criticalCount: number;
  seriousCount: number;
  moderateCount: number;
  pagesChecked: string[];
  failedPages: string[];
  thin: boolean;
  findings: ApsBadgeFinding[];
  passed: string[];
  history: ApsBadgeHistoryEntry[];
}

export interface ApsBadgeStore {
  list(): ApsBadgeRecord[];
  save(items: ApsBadgeRecord[]): void;
}

export const BADGE_ID_RE = /^[a-z0-9_-]{4,64}$/;
export const BADGE_RECHECK_INTERVAL_MS = 7 * 24 * 3600_000;
const MAX_BADGES = 200;
const MAX_HISTORY = 12;

export function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Normalizează și validează o adresă http(s) publică pentru ecuson. */
export function normalizeBadgeUrl(raw: string): { ok: true; url: string; host: string } | { ok: false; error: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed || trimmed.length > 500) {
    return { ok: false, error: "Scrie adresa site-ului, de exemplu firma.ro." };
  }
  if (/^(?:javascript|data|file|ftp|vbscript):/i.test(trimmed)) {
    return { ok: false, error: "Adresa trebuie să fie un site web (https://...)." };
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname || !parsed.hostname.includes(".")) {
      return { ok: false, error: "Scrie o adresă de site validă, de exemplu firma.ro." };
    }
    parsed.hash = "";
    return { ok: true, url: parsed.href, host: parsed.hostname.toLowerCase() };
  } catch {
    return { ok: false, error: "Adresa site-ului nu este validă." };
  }
}

function explainAuditError(e: any): string {
  if (e?.name === "TimeoutError" || e?.name === "AbortError") {
    return "Site-ul nu a răspuns la timp.";
  }
  const msg = String(e?.message || "").trim();
  if (!msg || msg === "fetch failed") return "Site-ul nu a răspuns la verificare.";
  return msg.slice(0, 220);
}

function formatRoDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

function formatRoDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function statusLabelRo(status: ApsBadgeStatus): string {
  if (status === "verified") return "Verificat APS";
  if (status === "issues") return "Cu probleme";
  return "Neverificat";
}

export async function runBadgeAudit(
  url: string,
  host: string,
  auditFn: (u: string) => Promise<SiteAudit> = auditSite,
  now = new Date()
): Promise<Omit<ApsBadgeRecord, "id" | "client" | "createdAt" | "history"> & { historyEntry: ApsBadgeHistoryEntry }> {
  const checkedAt = now.toISOString();
  try {
    const audit = await auditFn(url);
    const findings: ApsBadgeFinding[] = audit.findings.map((f) => ({
      id: f.id,
      title: f.title,
      problem: problemText(f),
      criterion: f.criterion,
      severity: f.severity,
      count: f.count,
      pages: f.pages,
    }));
    const findingsCount = findings.reduce((sum, f) => sum + Math.max(1, f.count), 0);
    const findingTypesCount = findings.length;
    const criticalCount = findings.filter((f) => f.severity === "critical").length;
    const seriousCount = findings.filter((f) => f.severity === "serious").length;
    const moderateCount = findings.filter((f) => f.severity === "moderate").length;
    const status: ApsBadgeStatus = findingTypesCount === 0 ? "verified" : "issues";
    return {
      url: audit.url || url,
      host: (audit.host || host).toLowerCase(),
      updatedAt: checkedAt,
      lastCheckedAt: checkedAt,
      status,
      error: undefined,
      findingsCount,
      findingTypesCount,
      criticalCount,
      seriousCount,
      moderateCount,
      pagesChecked: audit.pages || [],
      failedPages: audit.failedPages || [],
      thin: Boolean(audit.thin),
      findings,
      passed: audit.passed || [],
      historyEntry: { at: checkedAt, status, findingTypesCount, findingsCount },
    };
  } catch (e: any) {
    const error = explainAuditError(e);
    return {
      url,
      host,
      updatedAt: checkedAt,
      lastCheckedAt: checkedAt,
      status: "unverified",
      error,
      findingsCount: 0,
      findingTypesCount: 0,
      criticalCount: 0,
      seriousCount: 0,
      moderateCount: 0,
      pagesChecked: [],
      failedPages: [],
      thin: false,
      findings: [],
      passed: [],
      historyEntry: { at: checkedAt, status: "unverified", findingTypesCount: 0, findingsCount: 0, error },
    };
  }
}

export function buildBadgeEmbedHtml(badge: Pick<ApsBadgeRecord, "id" | "host" | "client">, origin: string): string {
  const base = origin.replace(/\/+$/, "");
  const certUrl = `${base}/api/aps-badge/${encodeURIComponent(badge.id)}/certificat`;
  const svgUrl = `${base}/api/aps-badge/${encodeURIComponent(badge.id)}.svg`;
  const alt = `Certificat APS viu de accesibilitate pentru ${badge.client || badge.host}`;
  return `<a href="${escapeHtml(certUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(svgUrl)}" alt="${escapeHtml(alt)}" width="280" height="44" loading="lazy" /></a>`;
}

/** Generează ecusonul SVG viu, cu contrast ridicat (WCAG AAA) și titlu accesibil pentru cititoare de ecran. */
export function renderBadgeSvg(badge: ApsBadgeRecord): string {
  const dateText = formatRoDate(badge.lastCheckedAt);
  let rightBg = "#7f1d1d"; // dark red — contrast > 9:1 cu alb
  let rightText = "Neverificat";
  let srTitle = `Certificat APS pentru ${badge.host}: Neverificat`;
  let srDesc = badge.error || "Site-ul nu a răspuns la ultima verificare.";

  if (badge.status === "verified") {
    rightBg = "#065f46"; // dark emerald — contrast > 7.5:1 cu alb
    rightText = `Verificat · ${dateText}`;
    srTitle = `Certificat APS pentru ${badge.host}: Verificat la ${dateText}`;
    srDesc = "Controlul automat de accesibilitate nu a găsit probleme.";
  } else if (badge.status === "issues") {
    rightBg = "#92400e"; // dark amber — contrast > 7.0:1 cu alb
    const n = badge.findingTypesCount;
    rightText = `${n === 1 ? "1 problemă" : `${n} probleme`} · ${dateText}`;
    srTitle = `Certificat APS pentru ${badge.host}: ${n === 1 ? "o problemă" : `${n} tipuri de probleme`} la ${dateText}`;
    srDesc = "Există probleme de accesibilitate găsite la ultima verificare automată.";
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="44" viewBox="0 0 280 44" role="img" aria-labelledby="aps-t aps-d">`,
    `<title id="aps-t">${escapeHtml(srTitle)}</title>`,
    `<desc id="aps-d">${escapeHtml(srDesc)}</desc>`,
    `<clipPath id="aps-r"><rect width="280" height="44" rx="8" fill="#ffffff"/></clipPath>`,
    `<g clip-path="url(#aps-r)" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="12.5" font-weight="700">`,
    `<rect width="122" height="44" fill="#111827"/>`,
    `<rect x="122" width="158" height="44" fill="${rightBg}"/>`,
    `<text x="61" y="26" text-anchor="middle" fill="#ffffff">AccessPower APS</text>`,
    `<text x="201" y="26" text-anchor="middle" fill="#ffffff">${escapeHtml(rightText)}</text>`,
    `</g>`,
    `</svg>`,
  ].join("");
}

export function renderNotFoundSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="44" viewBox="0 0 280 44" role="img" aria-label="Certificat APS inexistent">`,
    `<title>Certificat APS inexistent</title>`,
    `<rect width="280" height="44" rx="8" fill="#374151"/>`,
    `<text x="140" y="26" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="12.5" font-weight="700">Certificat APS inexistent</text>`,
    `</svg>`,
  ].join("");
}

/** Pagina publică accesibilă de verificare a Certificatului APS viu. */
export function renderCertificateHtml(badge: ApsBadgeRecord, origin: string): string {
  const SEV_LABEL: Record<ApsBadgeFinding["severity"], string> = {
    critical: "Blochează folosirea",
    serious: "Îngreunează mult",
    moderate: "Îngreunează",
  };
  const statusTitle =
    badge.status === "verified"
      ? "Verificat automat APS — fără probleme găsite"
      : badge.status === "issues"
        ? `Cu probleme de accesibilitate (${badge.findingTypesCount === 1 ? "un tip" : `${badge.findingTypesCount} tipuri`})`
        : "Neverificat — site-ul nu a răspuns";
  const statusClass =
    badge.status === "verified" ? "st-ok" : badge.status === "issues" ? "st-warn" : "st-err";

  const svgUrl = `${origin.replace(/\/+$/, "")}/api/aps-badge/${encodeURIComponent(badge.id)}.svg`;
  const findingsHtml =
    badge.status === "unverified"
      ? `<p class="notice">${escapeHtml(badge.error || "Site-ul nu a răspuns la ultima verificare, așa că acest certificat apare ca neverificat.")}</p>`
      : badge.findings.length === 0
        ? `<p class="ok-note">Ultima verificare automată nu a găsit probleme pe paginile citite.</p>`
        : `<ul class="list">${badge.findings
            .map(
              (f) =>
                `<li><strong>${escapeHtml(SEV_LABEL[f.severity])}</strong> · ${f.count === 1 ? "un caz" : `${f.count} cazuri`} (${f.pages === 1 ? "o pagină" : `${f.pages} pagini`})<br/>${escapeHtml(f.problem)}<br/><span class="muted">${escapeHtml(f.criterion)}</span></li>`
            )
            .join("")}</ul>`;

  const passedHtml = badge.passed.length
    ? `<section aria-labelledby="h-passed">
        <h2 id="h-passed">Verificări trecute (${badge.passed.length})</h2>
        <ul class="list">${badge.passed.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>
      </section>`
    : "";

  const historyHtml = badge.history.length
    ? `<section aria-labelledby="h-hist">
        <h2 id="h-hist">Istoric verificări</h2>
        <table>
          <thead><tr><th scope="col">Dată</th><th scope="col">Stare</th><th scope="col">Detalii</th></tr></thead>
          <tbody>
            ${badge.history
              .slice(0, 10)
              .map(
                (h) =>
                  `<tr><td>${escapeHtml(formatRoDateTime(h.at))}</td><td>${escapeHtml(statusLabelRo(h.status))}</td><td>${escapeHtml(
                    h.status === "unverified"
                      ? h.error || "Nu a răspuns"
                      : h.findingTypesCount === 0
                        ? "0 probleme"
                        : `${h.findingTypesCount} tipuri (${h.findingsCount} cazuri)`
                  )}</td></tr>`
              )
              .join("")}
          </tbody>
        </table>
      </section>`
    : "";

  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Certificat APS viu — ${escapeHtml(badge.client || badge.host)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #0b0914; color: #f8fafc; line-height: 1.6; }
    .skip { position: absolute; left: -9999px; }
    .skip:focus { position: static; display: inline-block; margin: 12px; padding: 10px 14px; background: #ffffff; color: #111827; font-weight: 700; border-radius: 8px; }
    header, main, footer { max-width: 780px; margin: 0 auto; padding: 20px; }
    header { border-bottom: 1px solid #312e81; }
    h1 { margin: 0 0 8px; font-size: 1.5rem; }
    h2 { margin: 24px 0 10px; font-size: 1.15rem; }
    a { color: #c4b5fd; }
    a:focus-visible { outline: 3px solid #fde047; outline-offset: 2px; }
    .card { background: #141126; border: 1px solid #312e81; border-radius: 14px; padding: 16px; margin-top: 16px; }
    .badge { display: inline-block; padding: 6px 12px; border-radius: 8px; font-weight: 700; font-size: 0.95rem; }
    .st-ok { background: #065f46; color: #ffffff; }
    .st-warn { background: #92400e; color: #ffffff; }
    .st-err { background: #7f1d1d; color: #ffffff; }
    .muted { color: #cbd5e1; font-size: 0.9rem; }
    .notice { background: #450a0a; border: 1px solid #991b1b; padding: 12px; border-radius: 10px; }
    .ok-note { background: #052e16; border: 1px solid #166534; padding: 12px; border-radius: 10px; }
    .list { padding-left: 20px; display: flex; flex-direction: column; gap: 10px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 0.92rem; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid #312e81; }
    footer { border-top: 1px solid #312e81; font-size: 0.88rem; color: #cbd5e1; }
  </style>
</head>
<body>
  <a href="#continut" class="skip">Sari la conținut</a>
  <header>
    <h1>Certificat APS viu — ${escapeHtml(badge.client || badge.host)}</h1>
    <p class="muted">Site verificat: <a href="${escapeHtml(badge.url)}" rel="noopener noreferrer">${escapeHtml(badge.host)}</a></p>
    <p><img src="${escapeHtml(svgUrl)}" alt="Ecuson ${escapeHtml(statusLabelRo(badge.status))} pentru ${escapeHtml(badge.host)}" width="280" height="44" /></p>
  </header>
  <main id="continut">
    <section aria-labelledby="h-status" class="card">
      <h2 id="h-status">Stare actuală</h2>
      <p><span class="badge ${statusClass}">${escapeHtml(statusTitle)}</span></p>
      <p class="muted">Ultima verificare: ${escapeHtml(formatRoDateTime(badge.lastCheckedAt))} (ora României).</p>
      ${badge.pagesChecked.length ? `<p class="muted">Pagini verificate (${badge.pagesChecked.length}): ${escapeHtml(badge.pagesChecked.join(", "))}.</p>` : ""}
      ${badge.thin ? `<p class="muted">Notă: site-ul se construiește în mare parte în browser; verificarea automată vede doar o parte din conținut.</p>` : ""}
    </section>
    <section aria-labelledby="h-findings" class="card">
      <h2 id="h-findings">Rezultatul verificării</h2>
      ${findingsHtml}
    </section>
    ${passedHtml}
    ${historyHtml}
  </main>
  <footer>
    <p>Acest certificat APS viu este actualizat periodic și arată starea reală din ultima verificare automată (WCAG 2.1 / EN 301 549 / AccessPower Standard). Controlul automat acoperă doar o parte dintre cerințe; verificarea completă include testare manuală cu tastatura și cu cititorul de ecran.</p>
  </footer>
</body>
</html>`;
}

// ── Stocare durabilă implicită (JSON + sincronizare Firebase prin durableFile) ──

let memBadges: ApsBadgeRecord[] | null = null;
const file = durableFile("aps-badges.json", {
  reload: () => {
    memBadges = null;
  },
});

function loadDiskBadges(): ApsBadgeRecord[] {
  if (memBadges !== null) return memBadges;
  try {
    const raw = fs.readFileSync(file.path, "utf8");
    const parsed = JSON.parse(raw);
    memBadges = Array.isArray(parsed) ? parsed : [];
  } catch {
    memBadges = [];
  }
  return memBadges;
}

function saveDiskBadges(items: ApsBadgeRecord[]): void {
  const trimmed = items.slice(0, MAX_BADGES);
  memBadges = trimmed;
  file.write(JSON.stringify(trimmed, null, 2));
}

export const defaultApsBadgeStore: ApsBadgeStore = {
  list: loadDiskBadges,
  save: saveDiskBadges,
};

function requestOrigin(req: Request): string {
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0]!.trim();
  const host = String(req.headers["x-forwarded-host"] || req.get("host") || "localhost:3000").split(",")[0]!.trim();
  return `${proto}://${host}`;
}

/** Reverifică ecusoanele care nu au mai fost verificate de cel puțin 7 zile (folosit de motorul de fundal). */
export async function recheckDueBadges(
  now = new Date(),
  deps: { store?: ApsBadgeStore; audit?: (url: string) => Promise<SiteAudit>; maxPerRun?: number } = {}
): Promise<{ checked: number; updated: number; errors: number }> {
  const store = deps.store || defaultApsBadgeStore;
  const auditFn = deps.audit || auditSite;
  const maxPerRun = deps.maxPerRun ?? 5;
  const items = [...store.list()];
  const nowMs = now.getTime();
  let checked = 0;
  let updated = 0;
  let errors = 0;

  for (let i = 0; i < items.length && checked < maxPerRun; i++) {
    const b = items[i]!;
    const lastMs = Date.parse(b.lastCheckedAt) || 0;
    if (nowMs - lastMs < BADGE_RECHECK_INTERVAL_MS) continue;
    checked++;
    const res = await runBadgeAudit(b.url, b.host, auditFn, now);
    if (res.status === "unverified") errors++;
    const { historyEntry, ...fields } = res;
    items[i] = {
      ...b,
      ...fields,
      history: [historyEntry, ...(b.history || [])].slice(0, MAX_HISTORY),
    };
    updated++;
  }
  if (updated > 0) store.save(items);
  return { checked, updated, errors };
}

export interface ApsBadgeRouterDeps {
  store?: ApsBadgeStore;
  audit?: (url: string) => Promise<SiteAudit>;
  now?: () => Date;
}

export function createApsBadgeRouter(deps: ApsBadgeRouterDeps = {}): Router {
  const store = deps.store || defaultApsBadgeStore;
  const auditFn = deps.audit || auditSite;
  const getNow = deps.now || (() => new Date());
  const router = express.Router();

  const withEmbed = (b: ApsBadgeRecord, req: Request) => ({
    ...b,
    embedHtml: buildBadgeEmbedHtml(b, requestOrigin(req)),
  });

  // Protejat de accessGuard: lista ecusoanelor
  router.get("/", (req: Request, res: Response) => {
    const items = store.list();
    res.json({ badges: items.map((b) => withEmbed(b, req)) });
  });

  // Protejat de accessGuard: creează un ecuson viu și face verificarea inițială
  router.post("/", async (req: Request, res: Response) => {
    const norm = normalizeBadgeUrl(String(req.body?.url || ""));
    if (!norm.ok) return void res.status(400).json({ error: norm.error });
    const client = String(req.body?.client || "").trim().slice(0, 120);
    const now = getNow();
    const auditRes = await runBadgeAudit(norm.url, norm.host, auditFn, now);
    const { historyEntry, ...fields } = auditRes;
    const id = crypto.randomBytes(6).toString("hex");
    const badge: ApsBadgeRecord = {
      id,
      client,
      createdAt: now.toISOString(),
      ...fields,
      history: [historyEntry],
    };
    const all = [badge, ...store.list()];
    store.save(all);
    res.status(201).json({ badge: withEmbed(badge, req) });
  });

  // Protejat de accessGuard: reverifică acum un ecuson
  router.post("/:id/check", async (req: Request, res: Response) => {
    const id = String(req.params.id || "").toLowerCase();
    if (!BADGE_ID_RE.test(id)) return void res.status(404).json({ error: "Ecusonul nu există." });
    const items = [...store.list()];
    const idx = items.findIndex((b) => b.id === id);
    if (idx < 0) return void res.status(404).json({ error: "Ecusonul nu există." });
    const cur = items[idx]!;
    const now = getNow();
    const auditRes = await runBadgeAudit(cur.url, cur.host, auditFn, now);
    const { historyEntry, ...fields } = auditRes;
    const updated: ApsBadgeRecord = {
      ...cur,
      ...fields,
      history: [historyEntry, ...(cur.history || [])].slice(0, MAX_HISTORY),
    };
    items[idx] = updated;
    store.save(items);
    res.json({ badge: withEmbed(updated, req) });
  });

  // Protejat de accessGuard: șterge un ecuson
  router.delete("/:id", (req: Request, res: Response) => {
    const id = String(req.params.id || "").toLowerCase();
    if (!BADGE_ID_RE.test(id)) return void res.status(404).json({ error: "Ecusonul nu există." });
    const items = store.list();
    const next = items.filter((b) => b.id !== id);
    if (next.length === items.length) return void res.status(404).json({ error: "Ecusonul nu există." });
    store.save(next);
    res.json({ ok: true, id });
  });

  // Stare partajată pentru limitarea reverificărilor la afișare: cel mult una pe zi pentru un site și o singură reverificare simultană.
  const activeRechecks = new Set<string>();
  const lastLazyRecheckAttempt = new Map<string, number>();

  const maybeLazyRecheck = async (b: ApsBadgeRecord): Promise<void> => {
    const nowMs = Date.now();
    const lastMs = Date.parse(b.lastCheckedAt) || 0;
    if (nowMs - lastMs < BADGE_RECHECK_INTERVAL_MS) return;
    const lastAttempt = lastLazyRecheckAttempt.get(b.id) || 0;
    if (nowMs - lastAttempt < 24 * 3600_000) return;
    if (activeRechecks.has(b.id)) return;

    activeRechecks.add(b.id);
    lastLazyRecheckAttempt.set(b.id, nowMs);

    try {
      const items = [...store.list()];
      const idx = items.findIndex((x) => x.id === b.id);
      if (idx < 0) return;
      const auditRes = await runBadgeAudit(b.url, b.host, auditFn, new Date(nowMs));
      const { historyEntry, ...fields } = auditRes;
      const updated: ApsBadgeRecord = {
        ...items[idx]!,
        ...fields,
        history: [historyEntry, ...(items[idx]!.history || [])].slice(0, MAX_HISTORY),
      };
      items[idx] = updated;
      store.save(items);
    } catch {
      /* erorile de reverificare la afișare sunt ignorate pentru a servi conținutul actual */
    } finally {
      activeRechecks.delete(b.id);
    }
  };

  // Calea publică 1: ecusonul SVG viu
  router.get("/:id.svg", async (req: Request, res: Response) => {
    const id = String(req.params.id || "").toLowerCase();
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!BADGE_ID_RE.test(id)) return void res.status(404).send(renderNotFoundSvg());
    const found = store.list().find((b) => b.id === id);
    if (!found) return void res.status(404).send(renderNotFoundSvg());
    await maybeLazyRecheck(found);
    const latest = store.list().find((b) => b.id === id) || found;
    res.send(renderBadgeSvg(latest));
  });

  // Calea publică 2: pagina publică accesibilă a certificatului
  router.get("/:id/certificat", (req: Request, res: Response) => {
    const id = String(req.params.id || "").toLowerCase();
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!BADGE_ID_RE.test(id)) {
      return void res.status(404).send("<!DOCTYPE html><html lang=\"ro\"><head><meta charset=\"utf-8\"><title>Certificat inexistent</title></head><body><h1>Certificat APS inexistent</h1></body></html>");
    }
    const found = store.list().find((b) => b.id === id);
    if (!found) {
      return void res.status(404).send("<!DOCTYPE html><html lang=\"ro\"><head><meta charset=\"utf-8\"><title>Certificat inexistent</title></head><body><h1>Certificat APS inexistent</h1></body></html>");
    }
    res.send(renderCertificateHtml(found, requestOrigin(req)));
  });

  return router;
}

export const apsBadgeRouter = createApsBadgeRouter();
