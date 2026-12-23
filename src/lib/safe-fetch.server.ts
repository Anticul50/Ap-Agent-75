/**
 * Citirea unei pagini pentru agent, în siguranță: doar http(s), fără adrese interne (localhost, rețele private,
 * metadate cloud), limită de timp și mărime. HTML → text simplu. PDF-urile se întorc ca octeți (le citește modelul).
 */
import dns from "node:dns/promises";
import net from "node:net";

const MAX_BYTES = 8 * 1024 * 1024;

const internal = new net.BlockList(); // regulile IPv4 prind și forma IPv6 „::ffff:127.0.0.1”
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const)
  internal.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) internal.addSubnet(ip, bits, "ipv6");

/** Adresă internă, rezervată sau care nu e deloc o adresă IP. */
export function isInternalIp(ip: string): boolean {
  const kind = net.isIP(ip);
  return !kind || internal.check(ip, kind === 6 ? "ipv6" : "ipv4");
}

/** Verificarea fără DNS: protocolul, numele interne și adresele IP scrise direct. */
export function isSafePublicHttpUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(url.protocol)) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || /(^|\.)(localhost|local|internal|arpa)$/.test(host)) return false;
  return !net.isIP(host) || !isInternalIp(host);
}

/** Verificarea completă: și adresa la care duce numele. */
async function assertPublic(url: string): Promise<void> {
  const refused = new Error("Adresă internă sau nepermisă (protecție anti-SSRF).");
  if (!isSafePublicHttpUrl(url)) throw refused;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  // shortcut: între verificare și cerere numele se rezolvă din nou; un DNS care se schimbă exact atunci ar trece.
  const found = await dns.lookup(host, { all: true }).catch(() => {
    throw new Error(`Nu găsesc site-ul ${host}.`);
  });
  if (!found.length || found.some((a) => isInternalIp(a.address))) throw refused;
}

/** fetch către internet: fiecare redirecționare se verifică din nou. `res.url` e adresa finală. */
export async function safeFetch(rawUrl: string, init: RequestInit = {}, maxRedirects = 3): Promise<Response> {
  let url = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertPublic(url);
    const res = await fetch(url, { ...init, redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    void res.body?.cancel();
    url = new URL(next, url).href;
  }
  throw new Error("Prea multe redirecționări.");
}

/** Citește răspunsul cel mult până la limită, ca o pagină uriașă să nu umple memoria. */
export async function readLimited(res: Response, maxBytes = MAX_BYTES): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of (res.body || []) as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > maxBytes) throw new Error("Pagina e prea mare."); // ieșirea din buclă închide conexiunea
    parts.push(part);
  }
  return Buffer.concat(parts);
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
  const res = await safeFetch(raw, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "User-Agent": "Mozilla/5.0 (AP Agent; cititor de pagini)", Accept: "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5" },
  });
  if (!res.ok) throw new Error(`Pagina a răspuns ${res.status}.`);
  const url = new URL(res.url || raw);
  const buf = await readLimited(res);
  const type = (res.headers.get("content-type") || "").toLowerCase();
  if (type.includes("pdf") || buf.subarray(0, 5).toString() === "%PDF-") return { title: url.pathname.split("/").pop() || url.hostname, pdf: buf, finalUrl: url.href };
  const { title, text } = htmlToText(buf.toString("utf8"));
  return { title: title || url.hostname, text, finalUrl: url.href };
}
