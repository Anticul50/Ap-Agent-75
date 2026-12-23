/**
 * Cercetare web și analiza paginilor: căutarea și citirea le face serverul, gratuit; modelul din router doar scrie răspunsul.
 * Fiecare adresă trece prin verificarea anti-SSRF.
 */

import { askAi } from "../../lib/ai.server";
import { readPdfText } from "../../lib/pdf-text.server";
import { safeFetchPage } from "../../lib/safe-fetch.server";
import { searchWebLive } from "../../lib/web-search.server";
import { guardUntrustedContent } from "../../sdk/security-cost-guard";
import { assertSafePublicHttpsUrl } from "../../server/ap-connector-universal";
import type { GroundedResearchResult, GroundedSourceCitation } from "./contracts";

const PAGE_CHARS = 5000;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Textul unei pagini sau al unui PDF public. Null când nu se poate citi. */
async function readSource(url: string, taskId: string): Promise<string | null> {
  try {
    const page = await safeFetchPage(url, 10000);
    return (page.pdf ? (await readPdfText(page.pdf, taskId)).text : page.text || "").trim() || null;
  } catch {
    return null;
  }
}

export async function runGroundedWebResearch(input: {
  query: string;
  depth?: "concis" | "detaliat" | "executiv";
}): Promise<GroundedResearchResult> {
  const query = (input.query || "").trim().slice(0, 1200);
  if (!query) {
    throw new Error("Introdu o întrebare sau o temă de cercetare.");
  }

  const depth = input.depth || "detaliat";
  const depthHint =
    depth === "concis"
      ? "Răspunde concis în 4-6 puncte clare, orientate pe fapte verificate."
      : depth === "executiv"
        ? "Structurează raportul executiv cu: Rezumat Executiv, Date Cheie, Riscuri/Oportunități și Recomandări Concrete."
        : "Oferă o analiză bine structurată cu secțiuni clare, date actualizate și concluzii acționabile.";

  const started = Date.now();
  const results = await searchWebLive(query, true);
  if (results.length === 0) {
    throw new Error("Căutarea pe internet nu a găsit surse acum. Reformulează tema sau încearcă din nou peste puțin.");
  }
  // Primele pagini se citesc și ele; din celelalte rămâne fragmentul din căutare.
  const pages = await Promise.all(results.slice(0, depth === "concis" ? 2 : 3).map((r) => readSource(r.url, "research")));
  const sources = results
    .map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${(pages[i] || r.snippet || "").slice(0, PAGE_CHARS)}`)
    .join("\n\n");

  const out = await askAi({
    systemInstruction: `Ești analistul de cercetare AURA. Răspunzi în limba română, numai pe baza surselor primite. ${depthHint} Pune numărul sursei, de exemplu [2], după fiecare fapt. Dacă sursele nu răspund la întrebare sau se contrazic, spune asta clar.`,
    messages: [
      {
        role: "user",
        content: `Tema: ${query}\nData de azi: ${new Date().toISOString().slice(0, 10)}\n\n${guardUntrustedContent(sources, "web_research", 24000).safeText}`,
      },
    ],
    maxTokens: 2500,
    refuseTruncated: true,
    timeoutMs: 60000,
    taskId: "research",
  });

  return {
    id: `res-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    query,
    mode: "google_search",
    model: out.model,
    answer: out.text,
    citations: results.map((r) => ({ title: r.title, url: r.url, domain: hostOf(r.url) })),
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
  };
}

export async function analyzeUrlsWithContext(input: {
  urls: string[];
  question?: string;
}): Promise<GroundedResearchResult> {
  const rawUrls = Array.isArray(input.urls) ? input.urls : [];
  const cleaned = rawUrls
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .slice(0, 4);

  if (cleaned.length === 0) {
    throw new Error("Introdu cel puțin un URL public HTTPS pentru analiză.");
  }

  // Strictly validate every URL against private IPs / localhost / metadata hosts before forwarding
  const validatedUrls: string[] = [];
  for (const candidate of cleaned) {
    const normalized = candidate.startsWith("http") ? candidate : `https://${candidate}`;
    const safeUrl = await assertSafePublicHttpsUrl(normalized);
    validatedUrls.push(safeUrl.toString());
  }

  const question =
    (input.question || "").trim().slice(0, 800) ||
    "Extrage ideile principale, datele concrete și acțiunile recomandate din paginile indicate.";

  const started = Date.now();
  const texts = await Promise.all(validatedUrls.map((u) => readSource(u, "url-context")));
  if (!texts.some(Boolean)) {
    throw new Error("Nu am putut citi nicio adresă URL: pagina nu răspunde, cere cont sau nu are text.");
  }
  const perPage = Math.floor(24000 / validatedUrls.length);
  const pages = validatedUrls
    .map((u, i) => `[${i + 1}] ${u}\n${texts[i]?.slice(0, perPage) || "[pagina nu a putut fi citită]"}`)
    .join("\n\n---\n\n");

  const out = await askAi({
    systemInstruction:
      "Analizezi pagini web în limba română, numai pe baza conținutului primit. Dacă o pagină nu a putut fi citită sau nu răspunde la cerință, spune asta clar.",
    messages: [{ role: "user", content: `Cerință: ${question}\n\n${guardUntrustedContent(pages, "url_context", 25000).safeText}` }],
    maxTokens: 2500,
    refuseTruncated: true,
    timeoutMs: 60000,
    taskId: "url-context",
  });

  return {
    id: `url-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    query: question,
    mode: "url_context",
    model: out.model,
    answer: out.text,
    citations: validatedUrls.map((u): GroundedSourceCitation => ({ title: hostOf(u), url: u, domain: hostOf(u) })),
    analyzedUrls: validatedUrls,
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
  };
}
