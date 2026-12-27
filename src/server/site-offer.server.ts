/** Verifică accesibilitatea unui site: pagina de start și încă cel mult patru pagini ale lui, apoi adună rezultatele. */
import type { Request, Response } from "express";
import type { SiteAudit, SiteFinding } from "../lib/site-offer";
import { htmlToText, readLimited, safeFetch } from "../lib/safe-fetch.server";
import { analyzeHtmlForWcag } from "../modules/ap-open-ecosystem/wcag-auditor.server";

const PAGES = 5;
export interface PageSource {
  html: string;
  url: string;
}

async function getHtml(url: string): Promise<PageSource> {
  const res = await safeFetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: { "User-Agent": "Mozilla/5.0 (AP Agent; verificare accesibilitate)", Accept: "text/html,application/xhtml+xml" },
  });
  if (!res.ok) throw new Error(res.status === 403 || res.status === 503 ? "Site-ul nu lasă programele să îl citească." : `Pagina a răspuns cu eroarea ${res.status}.`);
  if (!/html/i.test(res.headers.get("content-type") || "html")) throw new Error("Adresa nu duce la o pagină web.");
  return { html: (await readLimited(res, 3_000_000)).toString("utf8"), url: res.url || url };
}

/** Paginile aceluiași site, întâi cele pe care le folosesc clienții. */
export function siteLinks(html: string, base: string, max: number): string[] {
  const home = new URL(base);
  const host = home.hostname.replace(/^www\./, "");
  const found = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)/gi)) {
    try {
      const u = new URL(m[1]!.replace(/&amp;/g, "&"), home);
      u.hash = "";
      u.search = "";
      if (/^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, "") === host && !/\.(?:pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp[34]|xml|css|js)$/i.test(u.pathname) && u.pathname !== home.pathname) found.add(u.href);
    } catch {
      /* adresă scrisă greșit */
    }
  }
  const useful = (u: string) => (/contact|servici|produs|despre|about|shop|magazin|program|rezerv/i.test(u) ? 0 : 1);
  return [...found].sort((a, b) => useful(a) - useful(b) || a.length - b.length).slice(0, max);
}

export async function auditSite(raw: string, get: (url: string) => Promise<PageSource> = getHtml): Promise<SiteAudit> {
  const start = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  const first = await get(start);
  const host = new URL(first.url).hostname;
  const pages = [first];
  const failedPages: string[] = [];
  const more = siteLinks(first.html, first.url, PAGES - 1);
  (await Promise.allSettled(more.map(get))).forEach((r, i) => (r.status === "fulfilled" ? pages.push(r.value) : failedPages.push(more[i]!)));

  const byId = new Map<string, SiteFinding>();
  const passed = new Map<string, string>();
  let title = "";
  for (const p of pages) {
    const r = analyzeHtmlForWcag(p.html, { url: p.url, finalHost: host, httpStatus: 200 });
    title ||= r.pageTitle;
    for (const c of r.checks) {
      if (c.passed) {
        passed.set(c.id, c.title);
        continue;
      }
      const f = byId.get(c.id) || { id: c.id, title: c.title, criterion: c.criterion, severity: c.severity as SiteFinding["severity"], count: 0, pages: 0, samples: [] };
      f.count += Math.max(1, c.count);
      f.pages++;
      f.samples = [...new Set([...f.samples, ...(c.samples || [])])].slice(0, 5);
      byId.set(c.id, f);
    }
  }
  const order = { critical: 0, serious: 1, moderate: 2 };
  return {
    url: first.url,
    host,
    title,
    at: new Date().toISOString(),
    pages: pages.map((p) => new URL(p.url).pathname),
    failedPages,
    findings: [...byId.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.count - a.count),
    passed: [...passed].filter(([id]) => !byId.has(id)).map(([, t]) => t),
    thin: htmlToText(first.html).text.length < 300,
  };
}

export async function siteOfferRoute(req: Request, res: Response): Promise<void> {
  const url = String(req.body?.url || "").trim();
  if (!/^[^\s]+\.[^\s]{2,}/.test(url)) return void res.status(400).json({ error: "Scrie adresa site-ului, de exemplu firma.ro." });
  try {
    res.json({ audit: await auditSite(url) });
  } catch (e: any) {
    const slow = e?.name === "TimeoutError" || e?.name === "AbortError";
    res.status(502).json({ error: slow ? "Site-ul nu a răspuns la timp." : e?.message === "fetch failed" ? "Nu pot ajunge la site. Verifică adresa." : e?.message || "Nu am putut verifica site-ul." });
  }
}
