/**
 * ENHANCEMENT #2: Client-Ready Accessible Report Generator (WCAG 2.2 AA / Print-to-PDF)
 *
 * Builds a clean, standalone, print-ready semantic HTML5 report (accessible landmarks,
 * heading hierarchy, high-contrast typography, tabular numerals, @media print styling)
 * without ever using window.open() (safe inside AI Studio iframes) or raw unescaped HTML.
 */

export interface AccessibleReportMetric {
  label: string;
  value: string;
  status?: string;
}

export interface AccessibleReportSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface AccessibleReportLink {
  title: string;
  url: string;
}

export interface AccessibleReportPayload {
  reportType: string;
  title: string;
  subtitle?: string;
  generatedAtIso?: string;
  sourceUrl?: string;
  metrics?: AccessibleReportMetric[];
  sections: AccessibleReportSection[];
  links?: AccessibleReportLink[];
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizePublicHref(raw?: string): string {
  const val = String(raw || "").trim();
  if (/^https?:\/\//i.test(val)) return val;
  return "";
}

export function buildAccessibleReportHtml(payload: AccessibleReportPayload): string {
  const dateLabel = new Date(payload.generatedAtIso || Date.now()).toLocaleString("ro-RO");
  const safeSource = sanitizePublicHref(payload.sourceUrl);

  const metricsHtml =
    payload.metrics && payload.metrics.length > 0
      ? `<section aria-labelledby="sec-metrics" class="block">
          <h2 id="sec-metrics">Indicatori cheie</h2>
          <div class="metrics-grid">
            ${payload.metrics
              .map(
                (m) => `<div class="metric-card">
                  <div class="metric-label">${escapeHtml(m.label)}</div>
                  <div class="metric-value">${escapeHtml(m.value)}</div>
                  ${m.status ? `<div class="metric-status">${escapeHtml(m.status)}</div>` : ""}
                </div>`
              )
              .join("")}
          </div>
        </section>`
      : "";

  const sectionsHtml = payload.sections
    .map((sec, idx) => {
      const paras = (sec.paragraphs || [])
        .filter((p) => p && p.trim())
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br />")}</p>`)
        .join("");
      const bullets =
        sec.bullets && sec.bullets.length > 0
          ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
          : "";
      return `<section aria-labelledby="sec-${idx}" class="block">
        <h2 id="sec-${idx}">${escapeHtml(sec.heading)}</h2>
        ${paras}
        ${bullets}
      </section>`;
    })
    .join("");

  const links = (payload.links || [])
    .map((l) => ({ title: l.title, url: sanitizePublicHref(l.url) }))
    .filter((l) => Boolean(l.url));

  const linksHtml =
    links.length > 0
      ? `<section aria-labelledby="sec-sources" class="block">
          <h2 id="sec-sources">Surse și referințe verificate</h2>
          <ol class="sources-list">
            ${links
              .map(
                (l) =>
                  `<li><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                    l.title || l.url
                  )}</a> <span class="source-url">(${escapeHtml(l.url)})</span></li>`
              )
              .join("")}
          </ol>
        </section>`
      : "";

  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.title)} — Raport Accesibil AccessPower</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 24px;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #ffffff;
      line-height: 1.6;
      font-size: 15px;
    }
    .skip-link {
      position: absolute;
      left: -9999px;
      top: 8px;
      background: #0f172a;
      color: #ffffff;
      padding: 8px 14px;
      border-radius: 6px;
    }
    .skip-link:focus { left: 16px; }
    .container { max-width: 860px; margin: 0 auto; }
    header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 18px;
      margin-bottom: 24px;
    }
    .kicker {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #4338ca;
      margin: 0 0 6px;
    }
    h1 { font-size: 26px; line-height: 1.25; margin: 0 0 8px; color: #0f172a; }
    .subtitle { margin: 0 0 10px; color: #334155; font-size: 15px; }
    .meta { font-size: 13px; color: #475569; font-variant-numeric: tabular-nums; }
    .block { margin-bottom: 24px; }
    h2 {
      font-size: 18px;
      color: #0f172a;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 6px;
      margin: 0 0 12px;
    }
    p { margin: 0 0 10px; color: #1e293b; }
    ul, ol { margin: 0 0 12px; padding-left: 22px; color: #1e293b; }
    li { margin-bottom: 6px; }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
    }
    .metric-card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 12px 14px;
      background: #f8fafc;
    }
    .metric-label { font-size: 12px; color: #475569; font-weight: 600; }
    .metric-value {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      font-variant-numeric: tabular-nums;
      margin-top: 2px;
    }
    .metric-status { font-size: 12px; color: #334155; margin-top: 2px; }
    a { color: #1d4ed8; text-decoration: underline; }
    .source-url { font-size: 12px; color: #475569; word-break: break-all; }
    footer {
      margin-top: 32px;
      padding-top: 14px;
      border-top: 1px solid #cbd5e1;
      font-size: 12px;
      color: #475569;
    }
    @media print {
      body { padding: 0; font-size: 12pt; }
      .block { break-inside: avoid; }
      a { color: #0f172a; text-decoration: none; }
    }
  </style>
</head>
<body>
  <a href="#main-content" class="skip-link">Sari la conținutul principal</a>
  <div class="container">
    <header>
      <p class="kicker">AURA · AccessPower Standard (WCAG 2.2 AA) · ${escapeHtml(payload.reportType)}</p>
      <h1>${escapeHtml(payload.title)}</h1>
      ${payload.subtitle ? `<p class="subtitle">${escapeHtml(payload.subtitle)}</p>` : ""}
      <p class="meta">
        Generat: ${escapeHtml(dateLabel)}
        ${
          safeSource
            ? ` · Sursă analizată: <a href="${escapeHtml(safeSource)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                safeSource
              )}</a>`
            : ""
        }
      </p>
    </header>
    <main id="main-content">
      ${metricsHtml}
      ${sectionsHtml}
      ${linksHtml}
    </main>
    <footer>
      Document structurat accesibil conform WCAG 2.2 AA &amp; EN 301 549 · Pregătit pentru tipărire sau salvare PDF (Ctrl+P / Salvare ca PDF).
    </footer>
  </div>
</body>
</html>`;
}

export function downloadAccessibleReportHtml(filenameBase: string, payload: AccessibleReportPayload): void {
  const html = buildAccessibleReportHtml(payload);
  const safeBase = filenameBase
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "raport-aura";
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeBase}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Triggers native browser Print / Save-as-PDF via a hidden same-origin iframe (never uses window.open).
 */
export function printAccessibleReportPdf(payload: AccessibleReportPayload): void {
  const html = buildAccessibleReportHtml(payload);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      try {
        iframe.remove();
      } catch {}
    }, 1000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // Fallback to direct HTML download if print dialog is restricted by sandbox
      downloadAccessibleReportHtml(payload.title, payload);
    } finally {
      cleanup();
    }
  };

  iframe.srcdoc = html;
}
