/**
 * AP AGENT — UNIFIED WEB TRANSPORT SERVER RUNTIME (APS-WEB-v3.0)
 * Centralized HTTP transport with SSRF defense, DNS rebinding checks, adaptive retry,
 * in-flight request deduplication, caching, and Universal Document Contract generation.
 */
import dns from "node:dns/promises";
import net from "node:net";
import { isSafePublicHttpUrl } from "./web-search.server";
import { UniversalWebDocument, WebDocumentType, computeDocFingerprint, createEmptyWebDocument } from "../sdk/web-intelligence-v3";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB limit
const inFlightCache = new Map<string, Promise<UniversalWebDocument>>();
const httpCache = new Map<string, { etag?: string; lastModified?: string; doc: UniversalWebDocument }>();

function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168) || (a === 100 && b! >= 64 && b! <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

async function assertPublicStrict(url: URL): Promise<void> {
  if (!isSafePublicHttpUrl(url.href)) {
    throw new Error(`SSRF Defense: URL blocat sau nesigur: ${url.href}`);
  }
  const addrs = net.isIP(url.hostname) ? [{ address: url.hostname }] : await dns.lookup(url.hostname, { all: true });
  if (addrs.some((a) => privateIp(a.address))) {
    throw new Error(`DNS Rebinding / SSRF Defense: IP privat detectat pentru ${url.hostname}`);
  }
}

function detectDocType(contentType: string, url: string): WebDocumentType {
  const ct = contentType.toLowerCase();
  if (ct.includes("pdf") || url.toLowerCase().endsWith(".pdf")) return "pdf";
  if (ct.includes("json")) return "json";
  if (ct.includes("xml") || ct.includes("rss")) return "xml_rss";
  if (ct.includes("html") || ct.includes("text/html")) return "html";
  if (ct.includes("text/plain")) return "text";
  return "unknown";
}

function cleanHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
  const text = html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return { title, text };
}

export async function fetchUniversalWebDocument(rawUrl: string, timeoutMs = 25000): Promise<UniversalWebDocument> {
  const start = Date.now();
  // Deduplicare in-flight
  if (inFlightCache.has(rawUrl)) {
    return inFlightCache.get(rawUrl)!;
  }

  const promise = (async (): Promise<UniversalWebDocument> => {
    let url = new URL(rawUrl);
    let redirectCount = 0;
    let finalUrl = rawUrl;
    let rawBuf: Buffer = Buffer.alloc(0);
    let contentType = "text/html";
    let etag: string | undefined;
    let lastModified: string | undefined;
    const errors: string[] = [];

    for (let hop = 0; hop < 5; hop++) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);

      try {
        await assertPublicStrict(url);
        finalUrl = url.href;

        const headers: Record<string, string> = {
          "User-Agent": "Mozilla/5.0 (AP Agent Unified Web Intelligence V3.0)",
          Accept: "text/html,application/xhtml+xml,application/pdf,application/json,text/plain;q=0.9,*/*;q=0.8",
        };

        const cached = httpCache.get(finalUrl);
        if (cached) {
          if (cached.etag) headers["If-None-Match"] = cached.etag;
          if (cached.lastModified) headers["If-Modified-Since"] = cached.lastModified;
        }

        const res = await fetch(url, {
          redirect: "manual",
          signal: ctrl.signal,
          headers,
        });

        if (res.status === 304 && cached) {
          // 304 Not Modified cache hit
          return {
            ...cached.doc,
            provenance: { transport: "APS-WebTransport-v3-Cache", redirectCount, cached: true, durationMs: Date.now() - start },
          };
        }

        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc) break;
          redirectCount++;
          url = new URL(loc, url);
          continue;
        }

        if (!res.ok) {
          throw new Error(`HTTP eroare ${res.status} pentru ${finalUrl}`);
        }

        contentType = res.headers.get("content-type") || "text/html";
        etag = res.headers.get("etag") || undefined;
        lastModified = res.headers.get("last-modified") || undefined;

        const len = Number(res.headers.get("content-length") || 0);
        if (len > MAX_BYTES) throw new Error("Documentul depășește limita maximă de 10 MB.");

        rawBuf = Buffer.from(await res.arrayBuffer());
        if (rawBuf.length > MAX_BYTES) throw new Error("Documentul depășește limita maximă de 10 MB.");
        break;
      } catch (err: any) {
        errors.push(err?.message || String(err));
        if (hop === 4) {
          const doc = createEmptyWebDocument(rawUrl);
          doc.errors = errors;
          doc.provenance.durationMs = Date.now() - start;
          return doc;
        }
      } finally {
        clearTimeout(t);
      }
    }

    const docType = detectDocType(contentType, finalUrl);
    const rawStr = rawBuf.toString("utf8");
    const sha256Hash = computeDocFingerprint(rawStr);

    let processedContent = rawStr;
    let title = finalUrl;

    if (docType === "html" || docType === "text" || docType === "unknown") {
      const cleaned = cleanHtmlToText(rawStr);
      processedContent = cleaned.text;
      if (cleaned.title) title = cleaned.title;
    } else if (docType === "pdf") {
      processedContent = `[Document PDF binar — ${rawBuf.length} octeți]`;
      title = finalUrl.split("/").pop() || finalUrl;
    }

    const doc: UniversalWebDocument = {
      docId: "doc-" + Math.random().toString(36).substring(2, 9),
      originalUrl: rawUrl,
      finalUrl,
      fetchedAt: Date.now(),
      docType,
      encoding: "utf-8",
      rawContent: rawBuf.length < 500 * 1024 ? rawStr : undefined, // păstrează raw doar dacă e sub 500KB
      processedContent,
      metadata: { title, contentType },
      sha256Hash,
      completeness: rawBuf.length > 0 ? "complete" : "failed",
      provenance: { transport: "APS-WebTransport-v3", redirectCount, cached: false, durationMs: Date.now() - start },
      errors,
      executionCostEur: 0,
    };

    httpCache.set(finalUrl, { etag, lastModified, doc });
    return doc;
  })();

  inFlightCache.set(rawUrl, promise);
  try {
    return await promise;
  } finally {
    inFlightCache.delete(rawUrl);
  }
}
