import type {
  DocumentAnalysisResult,
  DocumentCrossCheckResult,
  DocumentFormat,
  DocumentInput,
} from "./types";
import { guardUntrustedContent } from "./security-cost-guard";

function detectFormat(name: string, content: string, explicit?: DocumentFormat): DocumentFormat {
  if (explicit) return explicit;
  const lower = name.toLowerCase();
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "md";

  const trimmed = content.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      JSON.parse(trimmed);
      return "json";
    } catch {}
  }
  if (/<html|<body|<div|<p\b|<h1\b/i.test(trimmed)) return "html";
  return "txt";
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(h[1-6]|p|li|tr|div|br)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseCsvPreview(raw: string): { headers: string[]; rowCount: number; markdownTable: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rowCount: 0, markdownTable: "" };

  const delimiter = lines[0]!.includes(";") && !lines[0]!.includes(",") ? ";" : ",";
  const splitRow = (line: string) =>
    line
      .split(delimiter)
      .map((c) => c.replace(/^"(.*)"$/, "$1").trim());

  const headers = splitRow(lines[0]!);
  const rows = lines.slice(1, 21).map(splitRow);

  const mdRows = [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${headers.map((_, idx) => r[idx] || "").join(" | ")} |`),
  ];

  return {
    headers,
    rowCount: Math.max(0, lines.length - 1),
    markdownTable: mdRows.join("\n"),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function extractRegexUnique(text: string, regex: RegExp, transform?: (m: RegExpExecArray) => string): string[] {
  const set = new Set<string>();
  let match: RegExpExecArray | null;
  const copy = new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : `${regex.flags}g`);
  while ((match = copy.exec(text)) !== null) {
    const val = (transform ? transform(match) : match[0]).trim();
    if (val) set.add(val);
    if (set.size >= 25) break;
  }
  return Array.from(set);
}

/**
 * Parses and converts documents (txt, md, csv, json, html), runs security/prompt-injection inspection,
 * extracts structured entities (CUI, IBAN, amounts, dates, laws), and generates clean Markdown + accessible HTML exports.
 */
export function analyzeDocumentContent(input: DocumentInput): DocumentAnalysisResult {
  const format = detectFormat(input.name || "document.txt", input.content || "", input.format);
  const securityCheck = guardUntrustedContent(input.content || "", input.name || "document", 50_000);

  let normalizedText = securityCheck.safeText;
  const headings: string[] = [];
  let markdownExport = "";

  if (format === "html") {
    const hMatches = [...(input.content || "").matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi)];
    for (const h of hMatches) {
      const cleanH = stripHtmlTags(h[1] || "");
      if (cleanH) headings.push(cleanH);
    }
    normalizedText = stripHtmlTags(normalizedText);
    markdownExport = `# ${input.name}\n\n${normalizedText}`;
  } else if (format === "csv") {
    const csv = parseCsvPreview(normalizedText);
    headings.push(...csv.headers);
    markdownExport = `# ${input.name} (${csv.rowCount} rânduri CSV)\n\n${csv.markdownTable}`;
  } else if (format === "json") {
    try {
      const parsed = JSON.parse(input.content || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        headings.push(...Object.keys(parsed).slice(0, 20));
      }
      markdownExport = `# ${input.name}\n\n\`\`\`json\n${JSON.stringify(parsed, null, 2).slice(0, 8000)}\n\`\`\``;
      normalizedText = JSON.stringify(parsed, null, 2);
    } catch {
      markdownExport = `# ${input.name}\n\n${normalizedText}`;
    }
  } else if (format === "md") {
    const mdH = [...normalizedText.matchAll(/^#{1,4}\s+(.+)$/gm)];
    for (const h of mdH) headings.push(h[1]!.trim());
    markdownExport = normalizedText;
  } else {
    const lines = normalizedText.split(/\r?\n/).filter((l) => l.trim().length > 0 && l.trim().length < 70);
    headings.push(...lines.slice(0, 6));
    markdownExport = `# ${input.name}\n\n${normalizedText}`;
  }

  const extractedCuis = extractRegexUnique(
    normalizedText,
    /\b(?:CUI|CIF)\s*[:#]?\s*(?:RO)?\s*(\d{4,10})\b/gi,
    (m) => m[1] || ""
  );
  const extractedIbans = extractRegexUnique(
    normalizedText,
    /\bRO\d{2}[A-Z0-9]{4}[A-Z0-9]{16}\b/gi,
    (m) => m[0].toUpperCase()
  );
  const extractedAmounts = extractRegexUnique(
    normalizedText,
    /\b\d[\d.,\s]{0,14}(?:RON|LEI|EUR|USD|€)\b/gi
  );
  const extractedDates = extractRegexUnique(
    normalizedText,
    /\b(?:\d{4}-\d{2}-\d{2}|\d{2}[./]\d{2}[./]\d{4})\b/g
  );
  const extractedLaws = extractRegexUnique(
    normalizedText,
    /\b(?:Legea|OUG|OG|HG|OPANAF)\s*(?:nr\.?\s*)?\d+(?:\/\d{4})?/gi
  );

  const words = normalizedText.split(/\s+/).filter(Boolean);
  const summaryParts = [
    `Document „${input.name}” (${format.toUpperCase()}, ${words.length} cuvinte).`,
  ];
  if (extractedCuis.length) summaryParts.push(`CUI-uri detectate: ${extractedCuis.join(", ")}.`);
  if (extractedAmounts.length) summaryParts.push(`Sume identificate: ${extractedAmounts.slice(0, 5).join(", ")}.`);
  if (extractedLaws.length) summaryParts.push(`Referințe legale: ${extractedLaws.slice(0, 5).join(", ")}.`);
  if (securityCheck.suspicious) {
    summaryParts.push(`Avertisment securitate: conținut suspect neutralizat (${securityCheck.detectedPatterns.join(", ")}).`);
  }

  const accessibleHtmlExport = `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(input.name)}</title>
</head>
<body>
  <main>
    <h1>${escapeHtml(input.name)}</h1>
    <p>${escapeHtml(summaryParts.join(" "))}</p>
    <article>${normalizedText
      .split(/\n\n+/)
      .slice(0, 40)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("\n")}</article>
  </main>
</body>
</html>`;

  return {
    name: input.name,
    detectedFormat: format,
    charCount: normalizedText.length,
    wordCount: words.length,
    headings: headings.slice(0, 15),
    extractedCuis,
    extractedIbans,
    extractedAmounts,
    extractedDates,
    extractedLaws,
    securityCheck,
    summary: summaryParts.join(" "),
    markdownExport: markdownExport.slice(0, 20_000),
    accessibleHtmlExport,
  };
}

/**
 * Compares multiple parsed documents to highlight shared entities and numerical/CUI contradictions.
 */
export function crossCheckDocuments(inputs: DocumentInput[]): DocumentCrossCheckResult {
  const analyzed = inputs.map(analyzeDocumentContent);
  const contradictions: string[] = [];

  const allCuis = new Set<string>();
  const allIbans = new Set<string>();
  const sharedEntities: string[] = [];

  for (const doc of analyzed) {
    for (const c of doc.extractedCuis) allCuis.add(c);
    for (const i of doc.extractedIbans) allIbans.add(i);
  }

  if (allCuis.size > 1) {
    contradictions.push(
      `Documentele conțin CUI-uri diferite (${Array.from(allCuis).join(" vs. ")}); verifică dacă este același partener sau entități distincte.`
    );
  }
  if (allIbans.size > 1) {
    contradictions.push(
      `Documentele conțin conturi IBAN multiple (${Array.from(allIbans).join(" vs. ")}); verifică IBAN-ul corect înainte de plată.`
    );
  }

  if (analyzed.length >= 2) {
    const firstLaws = new Set(analyzed[0]!.extractedLaws.map((l) => l.toLowerCase()));
    for (const doc of analyzed.slice(1)) {
      for (const l of doc.extractedLaws) {
        if (firstLaws.has(l.toLowerCase())) sharedEntities.push(l);
      }
    }
  }

  for (const c of allCuis) sharedEntities.push(`CUI ${c}`);

  return {
    documents: analyzed,
    contradictions,
    sharedEntities: Array.from(new Set(sharedEntities)),
  };
}
