/**
 * Citirea unei pagini pentru agent, în siguranță: doar http(s), fără adrese interne (localhost, rețele private,
 * metadate cloud), limită de timp și mărime. HTML → text simplu. PDF-urile se întorc ca octeți (le citește modelul).
 */
import dns from "node:dns/promises";
import net from "node:net";

const MAX_BYTES = 8 * 1024 * 1024;

function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168) || (a === 100 && b! >= 64 && b! <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

async function assertPublic(url: URL): Promise<void> {
  if (!/^https?:$/.test(url.protocol)) throw new Error("Doar adrese http(s).");
  if (/^(localhost|metadata\.google\.internal)$/i.test(url.hostname)) throw new Error("Adresă internă refuzată.");
  const addrs = net.isIP(url.hostname) ? [{ address: url.hostname }] : await dns.lookup(url.hostname, { all: true });
  if (addrs.some((a) => privateIp(a.address))) throw new Error("Adresă internă refuzată.");
}

export function htmlToText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim();
  const text = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|title)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return { title, text };
}

export async function safeFetchPage(raw: string, timeoutMs = 20000): Promise<{ title: string; text?: string; pdf?: Buffer; finalUrl: string }> {
  let url = new URL(raw);
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "User-Agent": "Mozilla/5.0 (AP Agent; cititor de pagini)", Accept: "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location")!, url);
        continue; // fiecare redirecționare se verifică din nou
      }
      if (!res.ok) throw new Error(`Pagina a răspuns ${res.status}.`);
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_BYTES) throw new Error("Pagina e prea mare.");
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new Error("Pagina e prea mare.");
      const type = (res.headers.get("content-type") || "").toLowerCase();
      if (type.includes("pdf") || buf.subarray(0, 5).toString() === "%PDF-") return { title: url.pathname.split("/").pop() || url.hostname, pdf: buf, finalUrl: url.href };
      const { title, text } = htmlToText(buf.toString("utf8"));
      return { title: title || url.hostname, text, finalUrl: url.href };
    } finally {
      clearTimeout(t);
    }
  }
  throw new Error("Prea multe redirecționări.");
}
