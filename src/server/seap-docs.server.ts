/**
 * Documentele unui anunț: SEAP (secțiunile anunțului și fișierele atașate) și TED (anunțul întreg).
 * SEAP refuză la întâmplare (403), deci reîncercăm; linkul unui fișier merge doar cu cookie-ul listei care l-a dat;
 * fișierele vin semnate (.p7s), așa că scoatem documentul din semnătură.
 */
import JSZip from "jszip";
import mammoth from "mammoth";
import { readPdfText } from "../lib/pdf-text.server";
import { htmlToText, readLimited, safeFetch } from "../lib/safe-fetch.server";
import type { DocText } from "../lib/tender-dossier";

const API = "https://www.e-licitatie.ro/api-pub";
const HEAD = { Accept: "application/json", "User-Agent": "Mozilla/5.0 (AP Agent; urmarire licitatii)", Referer: "https://www.e-licitatie.ro/pub" };
const MAX_FILES = 14;
const MAX_FILE = 15 * 1024 * 1024;
const MAX_TEXT = 220_000;
export type Get = (url: string, headers?: Record<string, string>) => Promise<Response>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const defaultGet: Get = async (url, headers) => {
  for (let i = 0; ; i++) {
    const r = await safeFetch(url, { headers: { ...HEAD, ...headers }, signal: AbortSignal.timeout(25_000) });
    if (r.ok || i >= 3 || !(r.status === 403 || r.status === 429 || r.status >= 500)) return r;
    void r.body?.cancel();
    await wait(700 * (i + 1));
  }
};

/** Documentul dintr-o semnătură CMS (.p7s/.p7m). Conținutul poate fi fragmentat, deci lipim bucățile. Null când nu e acolo. */
export function unwrapSigned(buf: Buffer): Buffer | null {
  if (buf[0] === 0x2d || /^[A-Za-z0-9+/\r\n=]{64,}$/.test(buf.subarray(0, 200).toString("latin1"))) {
    buf = Buffer.from(buf.toString("latin1").replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64"); // varianta text (PEM)
  }
  const oid = Buffer.from("06092a864886f70d010701", "hex"); // id-data
  const at = buf.indexOf(oid);
  if (at < 0) return null;
  const parts: Buffer[] = [];
  /** Citește un element ASN.1 și întoarce unde se termină. */
  const read = (p: number, collect: boolean, depth: number): number => {
    if (p + 2 > buf.length || depth > 60) throw new Error("semnătură stricată");
    const tag = buf[p]!;
    let len = buf[p + 1]!;
    let body = p + 2;
    const open = len === 0x80; // lungime nedefinită: până la 00 00
    if (!open && len & 0x80) {
      const n = len & 0x7f;
      if (n > 4) throw new Error("semnătură stricată");
      len = buf.readUIntBE(body, n);
      body += n;
    }
    const end = open ? buf.length : body + len;
    if (end > buf.length) throw new Error("semnătură stricată");
    if (!(tag & 0x20)) {
      if (collect && tag === 0x04) parts.push(buf.subarray(body, end));
      return end;
    }
    let q = body;
    while (q < end) {
      if (open && buf[q] === 0 && buf[q + 1] === 0) return q + 2;
      q = read(q, collect, depth + 1);
    }
    return end;
  };
  const start = at + oid.length;
  // Semnătură detașată: secvența are doar OID-ul (30 0b), iar documentul e separat. Ce urmează atunci e certificatul.
  if (buf[start] !== 0xa0 || (buf[at - 2] === 0x30 && buf[at - 1] === 0x0b)) return null;
  try {
    read(start, true, 0);
  } catch {
    return null;
  }
  return parts.length ? Buffer.concat(parts) : null;
}

const rank = (name: string) => (/fi[sș]a.{0,8}date|instruc/i.test(name) ? 0 : /caiet/i.test(name) ? 1 : /anun[tț]|strategi/i.test(name) ? 2 : /formular|model/i.test(name) ? 3 : /contract/i.test(name) ? 4 : 5);

/** Textul unui fișier, după conținutul lui real, nu după nume. */
export async function fileText(name: string, data: Buffer, taskId: string, depth = 0): Promise<DocText[]> {
  let clean = name.replace(/\.p7[sm]$/i, "");
  if (/\.p7[sm]$/i.test(name)) {
    const inner = unwrapSigned(data);
    if (!inner) throw new Error("semnat într-un fel pe care nu îl pot deschide");
    data = inner;
  }
  if (data.subarray(0, 5).toString() === "%PDF-") return [{ name: clean, text: (await readPdfText(data, taskId, clean)).text }];
  if (data[0] === 0x50 && data[1] === 0x4b) {
    const zip = await JSZip.loadAsync(data);
    if (zip.file("word/document.xml")) return [{ name: clean, text: (await mammoth.extractRawText({ buffer: data })).value }];
    if (zip.file("xl/workbook.xml")) throw new Error("tabel Excel, nu îl citesc aici");
    if (depth > 0) return [];
    const inside = Object.values(zip.files).filter((f) => !f.dir && /\.(?:pdf|docx)(?:\.p7[sm])?$/i.test(f.name)).sort((a, b) => rank(a.name) - rank(b.name)).slice(0, 8);
    const out: DocText[] = [];
    for (const f of inside) {
      if (Number((f as any)._data?.uncompressedSize || 0) > MAX_FILE) continue;
      out.push(...(await fileText(f.name.split("/").pop() || f.name, await f.async("nodebuffer"), taskId, depth + 1).catch(() => [])));
    }
    if (!out.length) throw new Error("arhivă fără documente pe care să le pot citi");
    return out;
  }
  if (/\.(?:txt|csv|html?|xml)$/i.test(clean)) return [{ name: clean, text: /html?|xml/i.test(clean) ? htmlToText(data.toString("utf8")).text : data.toString("utf8") }];
  throw new Error(/\.doc$/i.test(clean) ? "Word vechi (.doc); salvează-l ca .docx sau PDF" : "tip de fișier pe care nu îl citesc");
}

/** Textele dintr-un răspuns SEAP, fără coduri și identificatori. Numele câmpurilor se pot schimba, deci nu ne bazăm pe ele. */
export function jsonTexts(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") {
    const t = htmlToText(v).text.trim();
    if (t.length > 2 && /\p{L}{3}/u.test(t) && !/^[\w/+=-]{24,}$/.test(t) && !out.includes(t)) out.push(t);
  } else if (Array.isArray(v)) v.forEach((x) => jsonTexts(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => jsonTexts(x, out));
  return out;
}

const cookies = (r: Response) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]!.trim()).filter((c) => c.includes("=")).join("; ");

export interface TenderRef {
  id: string;
  cNoticeId?: number;
  sysNoticeTypeId?: number;
}

export async function collectTender(t: TenderRef, get: Get = defaultGet, read = fileText): Promise<{ docs: DocText[]; gaps: string[] }> {
  const docs: DocText[] = [];
  const gaps: string[] = [];
  const taskId = `dosar:${t.id}`.slice(0, 60);
  const page = async (url: string, name: string) => {
    const r = await get(url).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    const text = j ? jsonTexts(j).join("\n") : "";
    if (text.length > 80) docs.push({ name, text: text.slice(0, 60_000) });
    return Boolean(text);
  };

  if (t.id.startsWith("ted-")) {
    const pn = t.id.slice(4);
    if (!/^\d{1,8}-\d{4}$/.test(pn)) throw new Error("Numărul anunțului TED nu e bun.");
    const r = await get(`https://ted.europa.eu/ro/notice/${pn}/html`, { Accept: "text/html" }).catch(() => null);
    if (r?.ok) docs.push({ name: `Anunțul TED ${pn}`, text: htmlToText((await readLimited(r, 5_000_000)).toString("utf8")).text });
    else gaps.push("anunțul de pe TED nu s-a deschis");
    gaps.push("caietul de sarcini nu stă pe TED; adaugă-l din SEAP sau de pe site-ul autorității");
  } else if (t.id.startsWith("seapad-")) {
    const id = t.id.slice(7);
    if (!/^\d+$/.test(id)) throw new Error("Numărul achiziției nu e bun.");
    if (!(await page(`${API}/PublicDirectAcquisition/getView/${id}`, "Achiziția directă din SEAP"))) gaps.push("achiziția directă nu s-a deschis în SEAP");
  } else if (t.id.startsWith("seap-")) {
    if (!t.cNoticeId || !t.sysNoticeTypeId) throw new Error("Anunțul a fost găsit înainte să pot citi documentele. Apasă „Salvează și caută acum”, apoi încearcă din nou.");
    const q = `initNoticeId=${t.cNoticeId}&sysNoticeTypeId=${t.sysNoticeTypeId}`;
    const got = [await page(`${API}/NoticeCommon/GetSection3View/?${q}`, "Anunț: condiții de participare"), await page(`${API}/NoticeCommon/GetSection4View/?${q}`, "Anunț: procedura și termenele")];
    if (got.includes(false)) gaps.push("o parte din textul anunțului nu s-a deschis în SEAP");
    const r = await get(`${API}/NoticeCommon/GetDfNoticeSectionFiles/?${q}`).catch(() => null);
    const j: any = r?.ok ? await r.json().catch(() => null) : null;
    const files = ["dfNoticeDocs", "contractingStrategyDocs"].flatMap((k) => (Array.isArray(j?.[k]) ? j[k] : [])).map((f: any) => ({ name: String(f?.noticeDocumentName || ""), url: String(f?.noticeDocumentUrl || "") })).filter((f) => f.name && f.url);
    if (!j) gaps.push("SEAP nu a dat lista de documente; încearcă din nou peste câteva minute sau adaugă fișierele tu");
    else if (!files.length) gaps.push("anunțul nu are documente atașate");
    const cookie = r ? cookies(r) : "";
    files.sort((a, b) => rank(a.name) - rank(b.name));
    if (files.length > MAX_FILES) gaps.push(`${files.length - MAX_FILES} documente mai puțin importante, pe care nu le-am mai deschis`);
    let total = docs.reduce((s, d) => s + d.text.length, 0);
    for (const f of files.slice(0, MAX_FILES)) {
      if (total > MAX_TEXT) {
        gaps.push(`${f.name}: dosarul era deja foarte lung`);
        continue;
      }
      try {
        const u = new URL(f.url, `${API}/`);
        if (!/(^|\.)e-licitatie\.ro$/.test(u.hostname)) throw new Error("e în afara SEAP");
        const d = await get(u.href, { Accept: "*/*", ...(cookie ? { Cookie: cookie } : {}) });
        if (!d.ok) throw new Error(`SEAP a răspuns ${d.status}`);
        for (const x of await read(f.name, await readLimited(d, MAX_FILE), taskId)) {
          if (x.text.trim().length < 40) gaps.push(`${x.name}: nu are text de citit`);
          else {
            docs.push({ name: x.name, text: x.text.slice(0, 120_000) });
            total += x.text.length;
          }
        }
      } catch (e: any) {
        if (e?.budgetBlocked) throw e;
        gaps.push(`${f.name}: ${e?.name === "TimeoutError" ? "nu s-a descărcat la timp" : e?.message || "nu s-a deschis"}`);
      }
    }
  } else throw new Error("Nu știu de unde să iau documentele acestui anunț.");
  return { docs, gaps };
}
