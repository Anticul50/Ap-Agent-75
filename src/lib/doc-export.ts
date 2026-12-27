/**
 * Documente din răspunsurile agentului: Word (.docx), text Markdown (.md) și PDF (prin tipărire).
 * .docx se construiește direct (jszip), cu diacritice românești corecte; titluri (#), liste (- / 1.) și paragrafe.
 */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function runs(text: string): string {
  // **îngroșat** și restul text simplu
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts
    .map((p) =>
      p.startsWith("**") && p.endsWith("**")
        ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${esc(p.slice(2, -2))}</w:t></w:r>`
        : `<w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r>`
    )
    .join("");
}

function paragraphs(md: string): string {
  const out: string[] = [];
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      out.push(`<w:p><w:pPr><w:pStyle w:val="Heading${h[1]!.length}"/></w:pPr>${runs(h[2]!)}</w:p>`);
      continue;
    }
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (li) {
      out.push(`<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:ind w:left="360" w:hanging="360"/></w:pPr><w:r><w:t xml:space="preserve">• </w:t></w:r>${runs(li[1]!)}</w:p>`);
      continue;
    }
    out.push(`<w:p>${runs(line)}</w:p>`);
  }
  return out.join("");
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="24"/><w:lang w:val="ro-RO"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/></w:style>
</w:styles>`;

export async function markdownToDocx(title: string, markdown: string): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
  );
  zip.file("word/styles.xml", STYLES);
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>AP Agent</dc:creator><dc:language>ro-RO</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created></cp:coreProperties>`
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${runs(title)}</w:p>${paragraphs(markdown)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
  );
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

export function safeFileName(title: string): string {
  const base = title
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return base || "AP Agent";
}

/** Salvează fișierul. În aplicația Android ajunge în Descărcări/AP Agent; dacă nu se poate, aruncă motivul. */
export async function downloadBlob(blob: Blob, fileName: string): Promise<void> {
  if (window.APNative?.saveFile) return saveToPhone(blob, fileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

async function saveToPhone(blob: Blob, fileName: string): Promise<void> {
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(new Error("Nu am putut citi fișierul."));
    r.readAsDataURL(blob);
  });
  const why = window.APNative!.saveFile!(fileName, blob.type.split(";")[0] || "application/octet-stream", url.slice(url.indexOf(",") + 1));
  if (why) throw new Error(why);
}

/** În aplicația Android, linkurile de descărcare făcute în pagină nu merg singure: le salvăm noi, din orice ecran ar veni. */
export function fixDownloadsOnAndroid(): void {
  if (!window.APNative?.saveFile) return;
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download || !/^(?:blob|data):/.test(this.href)) return click.call(this);
    const name = this.download;
    void fetch(this.href)
      .then((r) => r.blob())
      .then((b) => saveToPhone(b, name))
      .catch((e) => console.warn("Descărcare:", e?.message || e));
  };
}

/** PDF prin tipărirea browserului („Salvează ca PDF”), cu diacritice corecte. */
export function printAsPdf(title: string, markdown: string): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  const html = markdown
    .split("\n")
    .map((l) => {
      const h = l.match(/^(#{1,3})\s+(.*)$/);
      if (h) return `<h${h[1]!.length + 1}>${esc(h[2]!)}</h${h[1]!.length + 1}>`;
      const li = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
      if (li) return `<li>${esc(li[1]!)}</li>`;
      return l.trim() ? `<p>${esc(l)}</p>` : "";
    })
    .join("\n")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  w.document.write(
    `<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12pt/1.5 Calibri,Arial,sans-serif;margin:2cm;color:#111}h1{font-size:20pt}h2{font-size:16pt}h3{font-size:14pt}li{margin:.2em 0}</style></head><body><h1>${esc(title)}</h1>${html}<script>window.onload=()=>{window.print()}</script></body></html>`
  );
  w.document.close();
  return true;
}
