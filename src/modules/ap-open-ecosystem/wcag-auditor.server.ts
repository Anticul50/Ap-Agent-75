/**
 * PILLAR 2: Live Web Accessibility Auditor (WCAG 2.2 AA + EN 301 549 + AccessPower Standard)
 *
 * 100% Zero-Key, clean-room, server-side HTML & contrast analyzer:
 * - Strictly enforces `assertSafePublicHttpsUrl` to prevent SSRF attacks
 * - Caps HTML payload at 1.5 MB and timeout at 10s
 * - Evaluates 11 concrete WCAG 2.2 AA / EN 301 549 / AccessPower criteria
 * - Computes real relative luminance contrast ratios for inline style pairs
 * - Generates exportable Markdown and CSV compliance reports
 */

import { assertSafePublicHttpsUrl } from "../../server/ap-connector-universal";
import type { WcagAuditReport, WcagCheckResult } from "./contracts";

const MAX_HTML_BYTES = 1_500_000;

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getAttr(tag: string, attrName: string): string | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = tag.match(regex);
  if (!m) return null;
  return (m[1] ?? m[2] ?? m[3] ?? "").trim();
}

function parseHexColor(input: string): [number, number, number] | null {
  const hex = input.trim().toLowerCase();
  const short = hex.match(/^#([0-9a-f]{3})$/);
  if (short) {
    const s = short[1]!;
    return [
      Number.parseInt(s[0]! + s[0]!, 16),
      Number.parseInt(s[1]! + s[1]!, 16),
      Number.parseInt(s[2]! + s[2]!, 16),
    ];
  }
  const full = hex.match(/^#([0-9a-f]{6})$/);
  if (full) {
    const s = full[1]!;
    return [
      Number.parseInt(s.slice(0, 2), 16),
      Number.parseInt(s.slice(2, 4), 16),
      Number.parseInt(s.slice(4, 6), 16),
    ];
  }
  const rgb = hex.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  if (rgb) {
    return [
      Math.min(255, Number.parseInt(rgb[1]!, 10)),
      Math.min(255, Number.parseInt(rgb[2]!, 10)),
      Math.min(255, Number.parseInt(rgb[3]!, 10)),
    ];
  }
  const named: Record<string, [number, number, number]> = {
    white: [255, 255, 255],
    black: [0, 0, 0],
    gray: [128, 128, 128],
    grey: [128, 128, 128],
    red: [255, 0, 0],
    blue: [0, 0, 255],
    green: [0, 128, 0],
    yellow: [255, 255, 0],
  };
  return named[hex] || null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function computeContrastRatio(fg: [number, number, number], bg: [number, number, number]): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export async function runLiveWcagAudit(rawUrl: string): Promise<WcagAuditReport> {
  const normalizedInput = rawUrl.trim().startsWith("http") ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  const safeUrl = await assertSafePublicHttpsUrl(normalizedInput);

  const resp = await fetch(safeUrl.toString(), {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "User-Agent": "AURA-AccessPower-WCAG-Auditor/1.0 (+WCAG-2.2-AA)",
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    },
  });

  // Follow at most 1 verified public HTTPS redirect
  let finalResp = resp;
  let finalUrl = safeUrl;
  if (resp.status >= 300 && resp.status < 400) {
    const location = resp.headers.get("location");
    if (!location) {
      throw new Error(`Redirect HTTP ${resp.status} fără destinație.`);
    }
    const nextResolved = new URL(location, safeUrl).toString();
    finalUrl = await assertSafePublicHttpsUrl(nextResolved);
    finalResp = await fetch(finalUrl.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        "User-Agent": "AURA-AccessPower-WCAG-Auditor/1.0 (+WCAG-2.2-AA)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      },
    });
  }

  const contentType = (finalResp.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.includes("html") && !contentType.includes("xml") && !contentType.includes("text")) {
    throw new Error(`Resursa nu este o pagină HTML (Content-Type: ${contentType}).`);
  }

  const rawText = await finalResp.text();
  const html = rawText.length > MAX_HTML_BYTES ? rawText.slice(0, MAX_HTML_BYTES) : rawText;

  return analyzeHtmlForWcag(html, {
    url: finalUrl.toString(),
    finalHost: finalUrl.hostname,
    httpStatus: finalResp.status,
  });
}

export function analyzeHtmlForWcag(
  html: string,
  meta: { url: string; finalHost: string; httpStatus: number }
): WcagAuditReport {
  const checks: WcagCheckResult[] = [];

  // 1. <html lang="..."> (WCAG 3.1.1)
  const htmlTagMatch = html.match(/<html\b[^>]*>/i);
  const htmlLang = htmlTagMatch ? getAttr(htmlTagMatch[0], "lang") : null;
  const validLang = Boolean(htmlLang && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(htmlLang));
  checks.push({
    id: "html_lang",
    criterion: "WCAG 3.1.1 (A)",
    standard: "WCAG 2.2 AA",
    title: "Limba principală a paginii (<html lang>)",
    severity: validLang ? "pass" : "serious",
    passed: validLang,
    count: validLang ? 0 : 1,
    detail: validLang
      ? `Atributul lang="${htmlLang}" este definit corect pe elementul <html>.`
      : "Elementul <html> nu declară un atribut lang valid; cititoarele de ecran (NVDA/JAWS/VoiceOver) pot pronunța textul greșit.",
    recommendation: 'Adaugă atributul lang="ro" (sau codul ISO al limbii paginii) pe eticheta <html>.',
  });

  // 2. <title> descriptive (WCAG 2.4.2)
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? stripTags(titleMatch[1] || "") : "";
  const titleOk = pageTitle.length >= 3;
  checks.push({
    id: "document_title",
    criterion: "WCAG 2.4.2 (A)",
    standard: "WCAG 2.2 AA",
    title: "Titlu descriptiv de pagină (<title>)",
    severity: titleOk ? "pass" : "serious",
    passed: titleOk,
    count: titleOk ? 0 : 1,
    detail: titleOk
      ? `Titlu detectat: „${pageTitle.slice(0, 120)}”.`
      : "Pagina nu are un element <title> descriptiv în <head>.",
    recommendation: "Definește un <title> unic și clar care descrie scopul paginii.",
  });

  // 3. Viewport zoom restriction (WCAG 1.4.4 / 1.4.10)
  const viewportMatch = html.match(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i);
  const viewportContent = viewportMatch ? getAttr(viewportMatch[0], "content") || "" : "";
  const blocksZoom = /user-scalable\s*=\s*(no|0)/i.test(viewportContent) || /maximum-scale\s*=\s*1(\.0+)?\b/i.test(viewportContent);
  checks.push({
    id: "viewport_zoom",
    criterion: "WCAG 1.4.4 (AA)",
    standard: "EN 301 549",
    title: "Permisiune mărire text (Pinch-to-Zoom 200%+)",
    severity: blocksZoom ? "critical" : "pass",
    passed: !blocksZoom,
    count: blocksZoom ? 1 : 0,
    detail: blocksZoom
      ? `Meta viewport blochează zoom-ul utilizatorului (${viewportContent.slice(0, 120)}).`
      : "Meta viewport nu blochează zoom-ul pentru persoanele cu vedere slabă.",
    recommendation: "Elimină user-scalable=no și maximum-scale=1 din <meta name='viewport'>.",
  });

  // 4. Images missing alt attribute (WCAG 1.1.1)
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const imgsMissingAlt: string[] = [];
  for (const tag of imgTags) {
    const hasAlt = /\balt\s*=/i.test(tag);
    const role = (getAttr(tag, "role") || "").toLowerCase();
    const ariaHidden = (getAttr(tag, "aria-hidden") || "").toLowerCase();
    if (!hasAlt && role !== "presentation" && role !== "none" && ariaHidden !== "true") {
      const src = getAttr(tag, "src") || "(fără src)";
      imgsMissingAlt.push(src.slice(0, 90));
    }
  }
  checks.push({
    id: "img_alt",
    criterion: "WCAG 1.1.1 (A)",
    standard: "WCAG 2.2 AA",
    title: "Text alternativ pentru imagini (<img alt>)",
    severity: imgsMissingAlt.length === 0 ? "pass" : "critical",
    passed: imgsMissingAlt.length === 0,
    count: imgsMissingAlt.length,
    detail:
      imgsMissingAlt.length === 0
        ? `Toate cele ${imgTags.length} imagini analizate au atribut alt sau sunt marcate decorativ.`
        : `${imgsMissingAlt.length} din ${imgTags.length} imagini nu au atribut alt.`,
    recommendation: 'Adaugă alt="descriere scurtă" pentru imaginile informative sau alt="" pentru cele pur decorative.',
    samples: imgsMissingAlt.slice(0, 5),
  });

  // 5. Heading hierarchy (WCAG 1.3.1 / 2.4.6)
  const headingMatches = Array.from(html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi));
  const headingLevels = headingMatches.map((m) => Number.parseInt(m[1]!, 10));
  const h1Count = headingLevels.filter((l) => l === 1).length;
  let skippedLevels = 0;
  for (let i = 1; i < headingLevels.length; i++) {
    if (headingLevels[i]! - headingLevels[i - 1]! > 1) {
      skippedLevels++;
    }
  }
  const headingsOk = h1Count === 1 && skippedLevels === 0;
  checks.push({
    id: "heading_hierarchy",
    criterion: "WCAG 1.3.1 / 2.4.6 (AA)",
    standard: "WCAG 2.2 AA",
    title: "Ierarhie semantică a titlurilor (H1–H6)",
    severity: headingsOk ? "pass" : h1Count === 0 ? "serious" : "moderate",
    passed: headingsOk,
    count: (h1Count === 1 ? 0 : 1) + skippedLevels,
    detail: headingsOk
      ? `Structură curată: 1 titlu H1 și ${headingLevels.length} titluri totale fără niveluri sărite.`
      : `Detectate ${h1Count} titluri H1 (recomandat exact 1) și ${skippedLevels} salturi de nivel în ierarhia H1–H6.`,
    recommendation: "Păstrează un singur <h1> principal și ordonează secțiunile logic (h1 → h2 → h3) fără sărituri.",
  });

  // 6. ARIA / HTML5 Landmarks (WCAG 1.3.1 / EN 301 549)
  const hasMain = /<main\b/i.test(html) || /role\s*=\s*["']main["']/i.test(html);
  const hasNav = /<nav\b/i.test(html) || /role\s*=\s*["']navigation["']/i.test(html);
  const landmarksOk = hasMain;
  checks.push({
    id: "landmarks",
    criterion: "WCAG 1.3.1 / EN 301 549",
    standard: "EN 301 549",
    title: "Repere structurale (Landmarks <main>, <nav>)",
    severity: landmarksOk ? "pass" : "moderate",
    passed: landmarksOk,
    count: landmarksOk ? 0 : 1,
    detail: landmarksOk
      ? `Reper <main> prezent${hasNav ? " împreună cu <nav>" : ""}.`
      : "Lipsește reperul principal <main> (sau role='main') necesar navigării rapide cu cititorul de ecran.",
    recommendation: "Încadrează conținutul principal în <main> și meniul în <nav aria-label='...'>.",
  });

  // 7. Skip-to-content link (WCAG 2.4.1)
  const hasSkipLink =
    /<a\b[^>]*href\s*=\s*["']#(main|content|main-content|continut|skip)[^"']*["']/i.test(html) ||
    /skip\s+to\s+(main\s+)?content|sari\s+la\s+con[tț]inut/i.test(html);
  checks.push({
    id: "skip_link",
    criterion: "WCAG 2.4.1 (A)",
    standard: "AccessPower Standard",
    title: "Link rapid „Sari la conținut” (Bypass Blocks)",
    severity: hasSkipLink ? "pass" : "moderate",
    passed: hasSkipLink,
    count: hasSkipLink ? 0 : 1,
    detail: hasSkipLink
      ? "Link de tip Skip-to-Content detectat pentru utilizatorii de tastatură."
      : "Nu a fost detectat un link de tip „Sari la conținutul principal” la începutul paginii.",
    recommendation: 'Adaugă un link <a href="#main-content" class="sr-only focus:not-sr-only">Sari la conținut</a>.',
  });

  // 8. Form inputs accessible labels (WCAG 1.3.1 / 3.3.2)
  const labelForIds = new Set<string>();
  for (const m of html.matchAll(/<label\b[^>]*>/gi)) {
    const forAttr = getAttr(m[0], "for");
    if (forAttr) labelForIds.add(forAttr);
  }
  const inputTags = html.match(/<(?:input|select|textarea)\b[^>]*>/gi) || [];
  const unlabeledInputs: string[] = [];
  for (const tag of inputTags) {
    const type = (getAttr(tag, "type") || "text").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) continue;
    const id = getAttr(tag, "id");
    const ariaLabel = getAttr(tag, "aria-label");
    const ariaLabelledBy = getAttr(tag, "aria-labelledby");
    const title = getAttr(tag, "title");
    const hasLabel = Boolean((id && labelForIds.has(id)) || ariaLabel || ariaLabelledBy || title);
    if (!hasLabel) {
      unlabeledInputs.push(getAttr(tag, "name") || id || type);
    }
  }
  checks.push({
    id: "form_labels",
    criterion: "WCAG 1.3.1 / 3.3.2 (A)",
    standard: "WCAG 2.2 AA",
    title: "Etichete accesibile pentru câmpuri de formular",
    severity: unlabeledInputs.length === 0 ? "pass" : "critical",
    passed: unlabeledInputs.length === 0,
    count: unlabeledInputs.length,
    detail:
      unlabeledInputs.length === 0
        ? `Toate câmpurile de formular analizate (${inputTags.length}) au etichete asociate.`
        : `${unlabeledInputs.length} câmpuri de formular nu au <label for>, aria-label sau aria-labelledby.`,
    recommendation: "Asociază fiecare <input>, <select> și <textarea> cu un <label for='...'> vizibil.",
    samples: unlabeledInputs.slice(0, 5),
  });

  // 9. Empty buttons & links without accessible names (WCAG 2.4.4 / 4.1.2)
  const interactiveMatches = Array.from(html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi));
  const emptyInteractives: string[] = [];
  for (const m of interactiveMatches) {
    const tagName = m[1]!.toLowerCase();
    const attrs = m[2] || "";
    const inner = m[3] || "";
    const text = stripTags(inner);
    const hasAria = /\baria-label\s*=|\baria-labelledby\s*=|\btitle\s*=/i.test(attrs);
    const hasImgAlt = /<img\b[^>]*\balt\s*=\s*["'][^"']+["']/i.test(inner);
    if (!text && !hasAria && !hasImgAlt) {
      const href = tagName === "a" ? getAttr(`<a ${attrs}>`, "href") || "#" : "";
      emptyInteractives.push(`<${tagName}${href ? ` href="${href.slice(0, 40)}"` : ""}>`);
    }
  }
  checks.push({
    id: "interactive_names",
    criterion: "WCAG 2.4.4 / 4.1.2 (A)",
    standard: "WCAG 2.2 AA",
    title: "Nume accesibil pentru butoane și linkuri",
    severity: emptyInteractives.length === 0 ? "pass" : "serious",
    passed: emptyInteractives.length === 0,
    count: emptyInteractives.length,
    detail:
      emptyInteractives.length === 0
        ? `Toate cele ${interactiveMatches.length} butoane și linkuri analizate au nume accesibil.`
        : `${emptyInteractives.length} butoane/linkuri icon-only nu au text vizibil sau aria-label.`,
    recommendation: "Adaugă aria-label descriptiv pe orice buton sau link care conține doar o pictogramă.",
    samples: emptyInteractives.slice(0, 5),
  });

  // 10. Positive tabindex keyboard traps (WCAG 2.4.3)
  const posTabindex = html.match(/\btabindex\s*=\s*["']?[1-9]\d*["']?/gi) || [];
  checks.push({
    id: "positive_tabindex",
    criterion: "WCAG 2.4.3 (A)",
    standard: "AccessPower Standard",
    title: "Ordine naturală de focus la tastatură (fără tabindex > 0)",
    severity: posTabindex.length === 0 ? "pass" : "moderate",
    passed: posTabindex.length === 0,
    count: posTabindex.length,
    detail:
      posTabindex.length === 0
        ? "Nu au fost detectate valori tabindex pozitive care strică ordinea naturală de navigare cu Tab."
        : `${posTabindex.length} elemente folosesc tabindex > 0, perturbând navigarea cu tastatura.`,
    recommendation: "Înlocuiește tabindex > 0 cu tabindex='0' și ordonează elementele natural în DOM.",
  });

  // 11. Inline CSS color contrast check (WCAG 1.4.3 AA >= 4.5:1)
  const inlineStyleMatches = Array.from(html.matchAll(/\bstyle\s*=\s*["']([^"']+)["']/gi));
  const lowContrastSamples: string[] = [];
  let checkedPairs = 0;
  for (const m of inlineStyleMatches) {
    const style = m[1] || "";
    const fgMatch = style.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    const bgMatch = style.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
    if (fgMatch && bgMatch) {
      const fg = parseHexColor(fgMatch[1]!.split(" ")[0]!);
      const bg = parseHexColor(bgMatch[1]!.split(" ")[0]!);
      if (fg && bg) {
        checkedPairs++;
        const ratio = computeContrastRatio(fg, bg);
        if (ratio < 4.5) {
          lowContrastSamples.push(`${fgMatch[1]!.trim()} pe ${bgMatch[1]!.trim()} (${ratio}:1)`);
        }
      }
    }
  }
  checks.push({
    id: "inline_contrast",
    criterion: "WCAG 1.4.3 (AA)",
    standard: "AccessPower Standard",
    title: "Contrast de culoare ≥ 4.5:1 (stiluri inline analizabile)",
    severity: lowContrastSamples.length === 0 ? "pass" : "serious",
    passed: lowContrastSamples.length === 0,
    count: lowContrastSamples.length,
    detail:
      lowContrastSamples.length === 0
        ? checkedPairs > 0
          ? `Toate cele ${checkedPairs} perechi de culori inline verificate respectă raportul minim 4.5:1.`
          : "Nu s-au detectat perechi de culori inline cu contrast scăzut (verifică și foile CSS externe)."
        : `${lowContrastSamples.length} perechi de culori inline au contrast sub pragul WCAG AA 4.5:1.`,
    recommendation: "Crește contrastul dintre text și fundal la minimum 4.5:1 (text normal) sau 3:1 (text mare).",
    samples: lowContrastSamples.slice(0, 5),
  });

  const critical = checks.filter((c) => !c.passed && c.severity === "critical").length;
  const serious = checks.filter((c) => !c.passed && c.severity === "serious").length;
  const moderate = checks.filter((c) => !c.passed && c.severity === "moderate").length;
  const passed = checks.filter((c) => c.passed).length;
  const failed = checks.length - passed;

  const penalty = critical * 20 + serious * 12 + moderate * 6;
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade: WcagAuditReport["grade"] =
    score >= 95 ? "A+" : score >= 85 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";

  return {
    id: `wcag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    url: meta.url,
    finalHost: meta.finalHost,
    auditedAt: new Date().toISOString(),
    httpStatus: meta.httpStatus,
    bytesAnalyzed: Buffer.byteLength(html, "utf8"),
    pageTitle: pageTitle || "(Fără titlu)",
    htmlLang,
    score,
    grade,
    summary: { passed, failed, critical, serious, moderate },
    checks,
  };
}

export function formatWcagReportMarkdown(report: WcagAuditReport): string {
  const lines = [
    `# Raport Audit Accesibilitate — AccessPower Standard (WCAG 2.2 AA & EN 301 549)`,
    ``,
    `- **URL auditat:** ${report.url}`,
    `- **Titlu pagină:** ${report.pageTitle}`,
    `- **Limba HTML:** ${report.htmlLang || "nedefinită"}`,
    `- **Scor conformitate:** ${report.score}/100 (Calificativ **${report.grade}**)`,
    `- **Rezumat:** ${report.summary.passed} trecute · ${report.summary.failed} eșuate (${report.summary.critical} critice, ${report.summary.serious} serioase, ${report.summary.moderate} moderate)`,
    `- **Data auditului:** ${report.auditedAt}`,
    ``,
    `## Detaliu criterii verificate`,
    ``,
  ];
  for (const c of report.checks) {
    lines.push(`### ${c.passed ? "[OK]" : "[NECONFORM]"} ${c.title} (${c.criterion} · ${c.standard})`);
    lines.push(`- **Stare:** ${c.passed ? "Conform" : `Neconform (${c.severity})`} — ${c.detail}`);
    if (!c.passed) {
      lines.push(`- **Recomandare:** ${c.recommendation}`);
    }
    if (c.samples && c.samples.length > 0) {
      lines.push(`- **Exemple detectate:** ${c.samples.join(", ")}`);
    }
    lines.push(``);
  }
  return lines.join("\n");
}
