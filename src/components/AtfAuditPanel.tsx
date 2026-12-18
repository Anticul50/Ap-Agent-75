import React, { useState } from "react";
import {
  ShieldCheck,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Sliders,
  Copy,
  Check,
  RotateCcw,
  Volume2,
  FileCode,
  Sparkles,
  Info,
  ExternalLink,
  Globe,
  Loader2,
  FileDown,
} from "lucide-react";
import { runA11yAudit, type A11yAuditReport, type A11yAuditIssue } from "../lib/a11y-audit";
import { auditColorContrast, calculateContrastRatio, parseHexColor } from "../lib/material-contrast";

const SAMPLE_INACCESSIBLE_HTML = `<!-- Exemplu de interfață web de firmă cu defecte comune de accesibilitate -->
<header style="background: #e2e8f0; padding: 12px;">
  <img src="/logo.png">
  <nav>
    <a href="/home" style="color: #94a3b8; background: #f8fafc; font-size: 13px;">Acasă</a>
    <a href="/despre" style="color: #cbd5e1; background: #ffffff;">Despre noi</a>
    <a href="/contact">Contact</a>
  </nav>
</header>

<main style="padding: 20px;">
  <h3>Oferte Servicii Speciale 2026</h3>
  <p>Compania noastră oferă consultanță pentru respectarea Legii 448/2006.</p>

  <section>
    <h5>Formular de contact rapid</h5>
    <form>
      <input type="text" placeholder="Numele companiei">
      <input type="email" placeholder="Adresă email">
      <!-- Buton sub dimensiunea minimă 48x48dp / 44x44px -->
      <button style="width: 32px; height: 28px; background: #818cf8; color: #c7d2fe;">
        Trimite
      </button>
    </form>
  </section>

  <!-- Buton icon fără text accesibil sau aria-label -->
  <button style="width: 36px; height: 36px;">
    <svg><circle cx="10" cy="10" r="5"></circle></svg>
  </button>
</main>`;

const SAMPLE_ACCESSIBLE_HTML = `<!-- Exemplu de interfață web conformă AccessPower Standard (APS) & Google ATF -->
<header style="background: #120f24; padding: 16px;">
  <img src="/logo.png" alt="Sigla Access Power Solutions" width="160" height="48">
  <nav aria-label="Navigare principală">
    <a href="/home" style="color: #ffffff; background: #581c87; min-height: 48px; min-width: 48px; display: inline-flex; align-items: center; padding: 8px 16px;">
      Acasă
    </a>
    <a href="/despre" style="color: #ffffff; background: #581c87; min-height: 48px; min-width: 48px; display: inline-flex; align-items: center; padding: 8px 16px;">
      Despre noi
    </a>
  </nav>
</header>

<main style="padding: 24px; background: #0c0a17; color: #f8fafc;">
  <h1>Audit Accesibilitate & Conformitate Legea 448/2006</h1>
  <p>Toate elementele interactive respectă cerința minimă de 48x48dp și contrast WCAG 2.1 AAA.</p>

  <section aria-labelledby="form-heading">
    <h2 id="form-heading">Formular de solicitare audit</h2>
    <form>
      <label for="company-input" style="color: #e2e8f0; display: block; margin-bottom: 4px;">
        Numele Companiei sau CUI:
      </label>
      <input id="company-input" name="company" type="text" style="min-height: 48px; width: 100%; padding: 8px 12px; background: #1c1836; color: #ffffff; border: 1px solid #7e22ce;">

      <label for="email-input" style="color: #e2e8f0; display: block; margin-top: 12px; margin-bottom: 4px;">
        Adresă de e-mail autorizată:
      </label>
      <input id="email-input" name="email" type="email" style="min-height: 48px; width: 100%; padding: 8px 12px; background: #1c1836; color: #ffffff; border: 1px solid #7e22ce;">

      <button type="submit" style="width: 140px; height: 48px; background: #7e22ce; color: #ffffff; font-weight: bold; margin-top: 16px; border-radius: 8px;">
        Trimite solicitarea
      </button>
    </form>
  </section>
</main>`;

interface AtfAuditPanelProps {
  onSpeak?: (text: string) => void;
}

export function AtfAuditPanel({ onSpeak }: AtfAuditPanelProps) {
  const [htmlInput, setHtmlInput] = useState(SAMPLE_INACCESSIBLE_HTML);
  const [report, setReport] = useState<A11yAuditReport | null>(() =>
    runA11yAudit(SAMPLE_INACCESSIBLE_HTML, "Exemplu Site Firmă (Neconform)")
  );
  const [filterSeverity, setFilterSeverity] = useState<"ALL" | "ERROR" | "WARNING">("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Material Color Utilities Calculator state
  const [calcFg, setCalcFg] = useState("#94a3b8");
  const [calcBg, setCalcBg] = useState("#f8fafc");
  const contrastResult = auditColorContrast(calcFg, calcBg);

  // Live URL Crawler State
  const [urlInput, setUrlInput] = useState("omvpetrom.com");
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState("");

  const handleRunAudit = (source: string, title: string) => {
    try {
      const rep = runA11yAudit(source, title);
      setReport(rep);
    } catch (err: any) {
      console.error(err);
    }
  };

  const handleCrawlUrl = async () => {
    if (!urlInput.trim()) return;
    setUrlLoading(true);
    setUrlError("");
    try {
      const res = await fetch("/api/audit-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Eroare la scanarea site-ului.");

      setHtmlInput(data.html);
      handleRunAudit(data.html, `Website: ${data.title || data.url}`);
    } catch (err: any) {
      setUrlError(err.message || "Nu s-a putut descărca pagina web.");
    } finally {
      setUrlLoading(false);
    }
  };

  const handleExportCertificate = () => {
    if (!report) return;
    const certHtml = `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="UTF-8">
  <title>Certificat Audit Accesibilitate - ${report.targetUrlOrTitle}</title>
  <style>
    body { font-family: sans-serif; padding: 32px; color: #111827; }
    .card { border: 2px solid #581c87; border-radius: 12px; padding: 24px; max-width: 700px; margin: auto; }
    .badge { background: ${report.complianceScore >= 80 ? "#ecfdf5" : "#fff1f2"}; color: ${report.complianceScore >= 80 ? "#047857" : "#b91c1c"}; padding: 6px 12px; border-radius: 6px; font-weight: bold; }
    h1 { color: #581c87; margin-top: 0; font-size: 20px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { border: 1px solid #e5e7eb; padding: 8px 12px; text-align: left; font-size: 13px; }
  </style>
</head>
<body>
  <div class="card">
    <div style="display:flex; justify-content:space-between; align-items:center;">
      <h1>CERTIFICAT DE AUDIT ACCESIBILITATE DIGITALĂ</h1>
      <span class="badge">Scor: ${report.complianceScore} / 100 (${report.apsLevelMustSatisfied ? "CONFORM" : "NEINREGISTRAT"})</span>
    </div>
    <p><strong>Țintă auditată:</strong> ${report.targetUrlOrTitle}</p>
    <p><strong>Data auditului:</strong> ${new Date(report.testedAt).toLocaleString("ro-RO")}</p>
    <p><strong>Standard de referință:</strong> Google Accessibility Test Framework (ATF) · AccessPower Standard (APS) v1.0.0 · EN 301 549</p>
    <table>
      <tr><th>Verificări totale</th><td>${report.totalChecks}</td></tr>
      <tr><th>Verificări trecute</th><td>${report.passedChecks}</td></tr>
      <tr><th>Defecte critice (Erori)</th><td>${report.errorCount}</td></tr>
      <tr><th>Avertismente</th><td>${report.warningCount}</td></tr>
    </table>
    <div style="margin-top: 32px; text-align: center; font-size: 11px; color: #6b7280;">
      Emis de Access Power Solutions · Motor de conformitate Google ATF
    </div>
  </div>
  <script>window.print();</script>
</body>
</html>`;
    const blob = new Blob([certHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
  };

  const handleAuditCurrentDom = () => {
    try {
      const domHtml = document.documentElement.outerHTML;
      setHtmlInput(domHtml);
      handleRunAudit(domHtml, "Interfața Aplicației Curente (AP Agent)");
    } catch (err: any) {
      console.error(err);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSpeakSummary = () => {
    if (!report || !onSpeak) return;
    const msg = `Raport Google Accessibility Test Framework și Material Contrast. Scor conformitate: ${report.complianceScore} din 100. Au fost detectate ${report.errorCount} erori critice și ${report.warningCount} avertismente. Cerințele obligatorii MUST din AccessPower Standard ${report.apsLevelMustSatisfied ? "sunt îndeplinite" : "nu sunt îndeplinite"}.`;
    onSpeak(msg);
  };

  const filteredIssues = (report?.issues || []).filter((issue) => {
    if (filterSeverity === "ALL") return true;
    return issue.severity === filterSeverity;
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Header Info Banner */}
      <div className="bg-gradient-to-r from-purple-950/70 via-[#181236] to-indigo-950/70 border border-purple-800/50 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center shrink-0 text-purple-300">
            <ShieldCheck className="w-5 h-5 text-purple-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">
                Google Accessibility Test Framework (ATF) + Material Contrast
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-800/60 font-semibold">
                WCAG 2.1 AAA & APS
              </span>
            </div>
            <p className="text-xs text-purple-300/80 mt-1 max-w-2xl leading-relaxed">
              Verifică regulile oficiale Google Android ATF (48x48dp touch targets, speakable names, etichete de formular) și calculează raportul de contrast Material Color Utilities pentru conformitate deplină cu Legea 448/2006 și standardul AccessPower.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-stretch md:self-auto shrink-0">
          {onSpeak && report && (
            <button
              type="button"
              onClick={handleSpeakSummary}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-900/60 hover:bg-purple-800/80 border border-purple-700/60 text-purple-200 text-xs font-semibold transition-colors"
              title="Citește sinteza vocală a raportului"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Sinteză vocală</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleAuditCurrentDom}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Scanează aplicația curentă</span>
          </button>
        </div>
      </div>

      {/* Two Column Layout: Editor & Audit Trigger vs Material Contrast Tool */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Code input & presets (2 cols) */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          {/* Live Web Crawler Card */}
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-purple-200 flex items-center gap-2">
                <Globe className="w-4 h-4 text-indigo-400" />
                <span>Crawler Automat Website (Introdu URL-ul Companiei)</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950/80 text-indigo-300 border border-indigo-800/60 font-semibold">
                Audit la Distanță
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Ex: omvpetrom.com, hidroelectrica.ro, emag.ro..."
                className="flex-1 bg-[#181433] border border-purple-900/60 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-purple-400/40 focus:outline-hidden focus:border-purple-500 font-mono"
              />
              <button
                type="button"
                onClick={handleCrawlUrl}
                disabled={urlLoading}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-sm shrink-0 disabled:opacity-50"
              >
                {urlLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                <span>{urlLoading ? "Se descarcă..." : "Scanează Website"}</span>
              </button>
            </div>

            {urlError && (
              <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/40 px-3 py-1.5 rounded-lg">
                {urlError}
              </p>
            )}
          </div>

          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-semibold text-purple-200 flex items-center gap-2">
                <FileCode className="w-3.5 h-3.5 text-purple-400" />
                Cod HTML / Componentă pentru Audit Google ATF
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setHtmlInput(SAMPLE_INACCESSIBLE_HTML);
                    handleRunAudit(SAMPLE_INACCESSIBLE_HTML, "Exemplu Firmă (Defecte Comune)");
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-950/40 border border-rose-800/40 text-rose-300 text-[11px] font-medium hover:bg-rose-900/50 transition-colors"
                >
                  Exemplu Neconform
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHtmlInput(SAMPLE_ACCESSIBLE_HTML);
                    handleRunAudit(SAMPLE_ACCESSIBLE_HTML, "Exemplu Conform (APS & ATF)");
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-800/40 text-emerald-300 text-[11px] font-medium hover:bg-emerald-900/50 transition-colors"
                >
                  Exemplu Conform
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHtmlInput("");
                    setReport(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-purple-950/30 text-purple-400 text-[11px] hover:text-white transition-colors"
                  title="Golește editorul"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            <textarea
              value={htmlInput}
              onChange={(e) => setHtmlInput(e.target.value)}
              placeholder="Lipește aici codul HTML al site-ului companiei sau al componentei de testat..."
              rows={8}
              className="w-full bg-[#181433] border border-purple-900/60 rounded-xl p-3 text-xs font-mono text-purple-100 placeholder:text-purple-400/40 focus:outline-hidden focus:border-purple-500 leading-relaxed resize-y"
            />

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-purple-300/80">
                Verifică regulile: SpeakableText, TouchTargetSize (48dp), TextContrast, HeadingOrder, FormLabel, ImageAlt.
              </span>
              <button
                type="button"
                onClick={() => handleRunAudit(htmlInput, "Audit Manual Cod")}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Lansează Audit ATF</span>
              </button>
            </div>
          </div>

          {/* Report Results */}
          {report && (
            <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-purple-900/40">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    Rezultate Audit: {report.targetUrlOrTitle}
                  </h3>
                  <p className="text-[11px] text-purple-300/70 mt-0.5">
                    Testat la {new Date(report.testedAt).toLocaleTimeString("ro-RO")} · {report.totalChecks} verificări efectuate
                  </p>
                </div>

                {/* Score badge */}
                <div className="flex items-center gap-3">
                  <div className="flex flex-col items-end">
                    <span className="text-xs text-purple-300/80 font-medium">Scor Conformitate ATF</span>
                    <span
                      className={`text-xl font-bold font-mono ${
                        report.complianceScore >= 85
                          ? "text-emerald-400"
                          : report.complianceScore >= 60
                          ? "text-amber-400"
                          : "text-rose-400"
                      }`}
                    >
                      {report.complianceScore} / 100
                    </span>
                  </div>
                  <div
                    className={`w-12 h-12 rounded-xl border flex items-center justify-center font-bold text-sm ${
                      report.apsLevelMustSatisfied
                        ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-300"
                        : "bg-rose-950/60 border-rose-700/60 text-rose-300"
                    }`}
                  >
                    {report.apsLevelMustSatisfied ? "PASS" : "FAIL"}
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCertificate}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-900/60 hover:bg-purple-800 border border-purple-700/60 text-purple-200 text-xs font-semibold transition-colors shrink-0 shadow-sm"
                    title="Tipărește sau descarcă Certificatul Oficial de Audit"
                  >
                    <FileDown className="w-3.5 h-3.5 text-purple-300" />
                    <span>Certificat Audit</span>
                  </button>
                </div>
              </div>

              {/* Stats Counters & Filters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setFilterSeverity("ALL")}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    filterSeverity === "ALL"
                      ? "bg-purple-900/40 border-purple-600 text-white"
                      : "bg-[#181433] border-purple-900/40 text-purple-300/80 hover:border-purple-700"
                  }`}
                >
                  <div className="text-[11px]">Toate Regulile</div>
                  <div className="text-base font-bold font-mono text-purple-100">{report.issues.length} probleme</div>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterSeverity("ERROR")}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    filterSeverity === "ERROR"
                      ? "bg-rose-950/60 border-rose-600 text-white"
                      : "bg-[#181433] border-purple-900/40 text-rose-300/80 hover:border-rose-700"
                  }`}
                >
                  <div className="text-[11px] flex items-center gap-1">
                    <XCircle className="w-3 h-3 text-rose-400" />
                    Erori Critice
                  </div>
                  <div className="text-base font-bold font-mono text-rose-300">{report.errorCount}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterSeverity("WARNING")}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    filterSeverity === "WARNING"
                      ? "bg-amber-950/60 border-amber-600 text-white"
                      : "bg-[#181433] border-purple-900/40 text-amber-300/80 hover:border-amber-700"
                  }`}
                >
                  <div className="text-[11px] flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-amber-400" />
                    Avertismente
                  </div>
                  <div className="text-base font-bold font-mono text-amber-300">{report.warningCount}</div>
                </button>
                <div className="p-2.5 rounded-xl border border-emerald-900/40 bg-[#181433] text-left">
                  <div className="text-[11px] flex items-center gap-1 text-emerald-300/80">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    Reguli Verificate
                  </div>
                  <div className="text-base font-bold font-mono text-emerald-300">{report.passedChecks} OK</div>
                </div>
              </div>

              {/* Issues List */}
              <div className="flex flex-col gap-2.5 mt-2">
                {filteredIssues.length === 0 ? (
                  <div className="p-6 rounded-xl bg-emerald-950/30 border border-emerald-800/40 flex items-center gap-3 text-emerald-200">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span className="text-xs leading-relaxed font-medium">
                      Nicio problemă detectată conform filtrelor selectate! Codul respectă cerințele Google Accessibility Test Framework și AccessPower Standard.
                    </span>
                  </div>
                ) : (
                  filteredIssues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`p-3.5 rounded-xl border transition-all ${
                        issue.severity === "ERROR"
                          ? "bg-rose-950/20 border-rose-900/50"
                          : "bg-amber-950/20 border-amber-900/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          {issue.severity === "ERROR" ? (
                            <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div className="flex items-center flex-wrap gap-2">
                              <span className="text-xs font-bold text-white">{issue.checkName}</span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/80 text-purple-300 border border-purple-800/60">
                                {issue.ruleCode}
                              </span>
                              {issue.apsRequirementId && (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950/80 text-indigo-300 border border-indigo-800/60">
                                  {issue.apsRequirementId}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-200 mt-1 leading-relaxed">{issue.description}</p>
                            <div className="mt-2 text-[11px] font-mono text-purple-300/80 bg-[#16122c] px-2.5 py-1.5 rounded-lg border border-purple-900/50 break-all">
                              Element: {issue.element}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopy(issue.remediation, issue.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-purple-900/50 hover:bg-purple-800/80 text-purple-200 text-[11px] font-medium flex items-center gap-1 shrink-0 transition-colors"
                          title="Copiază recomandarea de remediere"
                        >
                          {copiedId === issue.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>Copiat!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Remediere</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-2.5 pl-6 text-[11px] text-emerald-300 flex items-start gap-1.5">
                        <span className="font-semibold text-emerald-400">Soluție:</span>
                        <span>{issue.remediation}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Google Material Color Utilities Contrast Tool (1 col) */}
        <div className="flex flex-col gap-4">
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-purple-900/40 pb-3">
              <Sliders className="w-4 h-4 text-purple-400" />
              <div>
                <h3 className="text-xs font-bold text-white">Google Material Color Utilities</h3>
                <p className="text-[11px] text-purple-300/70">Calculator Contrast & Luminanță WCAG 2.1</p>
              </div>
            </div>

            {/* Color Pickers */}
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-[11px] text-purple-300/80 font-medium block mb-1">
                  Culoare Text (Foreground)
                </label>
                <div className="flex items-center gap-2">
                  <input aria-label="Culoarea textului (selector)"
                    type="color"
                    value={calcFg}
                    onChange={(e) => setCalcFg(e.target.value)}
                    className="w-9 h-9 rounded-lg bg-transparent border border-purple-800/60 cursor-pointer p-0.5"
                  />
                  <input aria-label="Culoarea textului (cod)"
                    type="text"
                    value={calcFg}
                    onChange={(e) => setCalcFg(e.target.value)}
                    placeholder="#ffffff"
                    className="flex-1 bg-[#181433] border border-purple-900/60 rounded-xl px-3 py-1.5 text-xs font-mono text-white focus:outline-hidden focus:border-purple-500 uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-purple-300/80 font-medium block mb-1">
                  Culoare Fundal (Background)
                </label>
                <div className="flex items-center gap-2">
                  <input aria-label="Culoarea fundalului (selector)"
                    type="color"
                    value={calcBg}
                    onChange={(e) => setCalcBg(e.target.value)}
                    className="w-9 h-9 rounded-lg bg-transparent border border-purple-800/60 cursor-pointer p-0.5"
                  />
                  <input aria-label="Culoarea fundalului (cod)"
                    type="text"
                    value={calcBg}
                    onChange={(e) => setCalcBg(e.target.value)}
                    placeholder="#000000"
                    className="flex-1 bg-[#181433] border border-purple-900/60 rounded-xl px-3 py-1.5 text-xs font-mono text-white focus:outline-hidden focus:border-purple-500 uppercase"
                  />
                </div>
              </div>
            </div>

            {/* Live Contrast Preview Box */}
            <div
              style={{ backgroundColor: contrastResult.bgHex, color: contrastResult.fgHex }}
              className="p-4 rounded-xl border border-purple-700/50 flex flex-col gap-1 transition-all shadow-inner"
            >
              <span className="text-[10px] font-mono tracking-wider opacity-75">Previzualizare Live</span>
              <p className="text-sm font-bold">Text Normal (14px/16px)</p>
              <p className="text-xs opacity-90">
                Verificare lizibilitate pentru utilizatori cu deficiențe de vedere conform EN 301 549.
              </p>
            </div>

            {/* Contrast Ratio Metric */}
            <div className="p-3.5 rounded-xl bg-[#181433] border border-purple-900/50 flex items-center justify-between">
              <div>
                <div className="text-[10px] text-purple-400 uppercase font-mono tracking-wider">Raport Calculat</div>
                <div className="text-xl font-bold font-mono text-white">{contrastResult.ratio} : 1</div>
              </div>
              <div
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono ${
                  contrastResult.wcagAaNormal
                    ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60"
                    : "bg-rose-950/80 text-rose-300 border border-rose-800/60"
                }`}
              >
                {contrastResult.wcagAaNormal ? "CONFORM" : "NON-CONFORM"}
              </div>
            </div>

            {/* Compliance Matrix */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[#181433] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-[10px] text-purple-300/70 font-mono">WCAG AA Normal (&gt;= 4.5:1)</span>
                <span className={`font-bold font-mono ${contrastResult.wcagAaNormal ? "text-emerald-400" : "text-rose-400"}`}>
                  {contrastResult.wcagAaNormal ? "✓ PASS" : "✗ FAIL"}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#181433] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-[10px] text-purple-300/70 font-mono">WCAG AA Mare (&gt;= 3.0:1)</span>
                <span className={`font-bold font-mono ${contrastResult.wcagAaLarge ? "text-emerald-400" : "text-rose-400"}`}>
                  {contrastResult.wcagAaLarge ? "✓ PASS" : "✗ FAIL"}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#181433] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-[10px] text-purple-300/70 font-mono">WCAG AAA Normal (&gt;= 7.0:1)</span>
                <span className={`font-bold font-mono ${contrastResult.wcagAaaNormal ? "text-emerald-400" : "text-rose-400"}`}>
                  {contrastResult.wcagAaaNormal ? "✓ PASS" : "✗ FAIL"}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#181433] border border-purple-900/40 flex flex-col gap-1">
                <span className="text-[10px] text-purple-300/70 font-mono">WCAG AAA Mare (&gt;= 4.5:1)</span>
                <span className={`font-bold font-mono ${contrastResult.wcagAaaLarge ? "text-emerald-400" : "text-rose-400"}`}>
                  {contrastResult.wcagAaaLarge ? "✓ PASS" : "✗ FAIL"}
                </span>
              </div>
            </div>

            {/* Smart Suggested Compliant Color */}
            {contrastResult.suggestedFgHex && (
              <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-800/50 flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Culoare conformă sugerată automat:</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-white bg-[#1a143b] px-2.5 py-1 rounded border border-indigo-700/60">
                    {contrastResult.suggestedFgHex}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCalcFg(contrastResult.suggestedFgHex!)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                  >
                    Aplică sugestia
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
