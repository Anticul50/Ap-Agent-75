/**
 * The company dossier as a PDF, made on the device (pdf-lib, DejaVu font for Romanian letters),
 * then saved: in the phone app through the native bridge when supported, in Chrome as a normal download.
 */
import { formatMoney, type CompanyResult, type CompanySearchResponse } from "./company-search";

export function dossierFileName(company: CompanyResult): string {
  const base = company.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, " ").trim().replace(/\s+/g, "-").slice(0, 60);
  return `Dosar-${base || "firma"}${company.cui ? `-${company.cui}` : ""}.pdf`;
}

export function dossierSections(company: CompanyResult, search: Pick<CompanySearchResponse, "checkedAt" | "query">): { title: string; lines: string[] }[] {
  const id: string[] = [];
  const add = (label: string, value?: string) => { if (value) id.push(`${label}: ${value}`); };
  add("Denumire", company.name);
  add("CUI", company.cui);
  add("Nr. Registrul Comerțului", company.regCom);
  add("Adresă", company.address);
  add("Cod CAEN", company.caen ? `${company.caen}${company.caenLabel ? ` – ${company.caenLabel}` : ""}` : undefined);
  add("Telefon", company.phone);
  add("Stare", company.status);
  add("TVA", company.vat);
  add("Tip", company.kind);
  const sections = [{ title: "Date de identificare", lines: id }];
  if (company.financials?.length) {
    const lines = company.financials.map((f) => {
      const parts: string[] = [];
      if (f.turnover !== undefined) parts.push(`cifră de afaceri ${formatMoney(f.turnover)}`);
      if (f.netProfit) parts.push(`profit net ${formatMoney(f.netProfit)}`);
      if (f.netLoss) parts.push(`pierdere netă ${formatMoney(f.netLoss)}`);
      if (f.employees !== undefined) parts.push(`${f.employees} angajați (medie)`);
      return `${f.year}: ${parts.join(", ") || "fără date"}`;
    });
    sections.push({ title: "Date financiare (bilanț ANAF)", lines });
  } else if (company.cui) {
    sections.push({ title: "Date financiare (bilanț ANAF)", lines: ["ANAF nu a dat bilanțuri pentru ultimii doi ani."] });
  }
  if (company.summary) sections.push({ title: "Alte informații", lines: [company.summary] });
  sections.push({
    title: "Sursă și verificare",
    lines: [
      `${company.sourceName}: ${company.sourceUrl}`,
      `Căutare: „${search.query}”, verificată pe ${new Date(search.checkedAt).toLocaleString("ro-RO")}.`,
      "Date publice, preluate automat. Verifică-le la sursă înainte de o decizie importantă.",
    ],
  });
  return sections;
}

async function buildPdf(company: CompanyResult, search: Pick<CompanySearchResponse, "checkedAt" | "query">): Promise<Uint8Array> {
  const [{ PDFDocument, rgb }, fontkit, regularUrl, boldUrl] = await Promise.all([
    import("pdf-lib"),
    import("@pdf-lib/fontkit").then((m) => m.default),
    import("dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url").then((m) => m.default),
    import("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url").then((m) => m.default),
  ]);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regBytes, boldBytes] = await Promise.all([fetch(regularUrl).then((r) => r.arrayBuffer()), fetch(boldUrl).then((r) => r.arrayBuffer())]);
  const font = await doc.embedFont(regBytes, { subset: true });
  const bold = await doc.embedFont(boldBytes, { subset: true });
  doc.setTitle(`Dosar firmă – ${company.name}`);
  doc.setAuthor("AP Agent – modulul Hunter");

  const W = 595, H = 842, M = 50, maxW = W - 2 * M;
  let page = doc.addPage([W, H]);
  let y = H - M;
  const wrap = (text: string, f = font, size = 11): string[] => {
    const out: string[] = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(next, size) <= maxW) line = next;
        else { if (line) out.push(line); line = word; }
      }
      out.push(line);
    }
    return out;
  };
  const write = (text: string, opts: { f?: typeof font; size?: number; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const size = opts.size ?? 11;
    for (const line of wrap(text, opts.f ?? font, size)) {
      if (y < M + size) { page = doc.addPage([W, H]); y = H - M; }
      page.drawText(line, { x: M, y: y - size, size, font: opts.f ?? font, color: opts.color ?? rgb(0.1, 0.1, 0.12) });
      y -= size * 1.45;
    }
    y -= opts.gap ?? 0;
  };

  write("Dosar firmă", { f: bold, size: 11, color: rgb(0.45, 0.25, 0.75) });
  write(company.name, { f: bold, size: 20, gap: 4 });
  write(`Generat de AP Agent (modulul Hunter) pe ${new Date().toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric" })}`, { size: 9, color: rgb(0.4, 0.4, 0.45), gap: 14 });
  for (const section of dossierSections(company, search)) {
    write(section.title, { f: bold, size: 13, gap: 2 });
    for (const line of section.lines) write(line, { gap: 2 });
    y -= 10;
  }
  return doc.save();
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function downloadCompanyDossier(company: CompanyResult, search: Pick<CompanySearchResponse, "checkedAt" | "query">): Promise<"app" | "browser"> {
  const bytes = await buildPdf(company, search);
  const name = dossierFileName(company);
  const nativeSave = typeof window !== "undefined" ? (window.APNative as { saveFile?: (name: string, mime: string, base64: string) => boolean } | undefined)?.saveFile : undefined;
  if (typeof nativeSave === "function") {
    try {
      if (nativeSave(name, "application/pdf", toBase64(bytes))) return "app";
    } catch {}
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "browser";
}
