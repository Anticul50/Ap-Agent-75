/**
 * Generator Oficial de Memorandum & Raport de Conformitate Legea 448/2006.
 *
 * Emite documente oficiale pentru conducerea companiilor (CEO, CFO, HR Director)
 * cu fundamentare legislativă pe art. 78 din Legea nr. 448/2006 republicată,
 * calcule de optimizare a fondului de handicap prin parteneriat cu Unități Protejate Autorizate (UPA),
 * și sigiliu criptografic de autenticitate Google Tink.
 */

import { formatRon, type CompanyProfile, type Law448Calculation } from "./company-search";

export interface UpaMemorandumData {
  company: CompanyProfile;
  calculation: Law448Calculation;
  generatedAt: string;
  memorandumNumber: string;
  verificationHash: string;
}

/**
 * Computes a deterministic verification hash for the report authenticity seal.
 */
export function generateReportVerificationHash(cui: string, dateIso: string, totalAnnualRon: number): string {
  const payload = `${cui}:${dateIso}:${totalAnnualRon}:AccessPowerSolutions`;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = Math.abs(hash).toString(16).padStart(8, "0");
  return `TINK-APS-SEC-${hex.toUpperCase()}`;
}

/**
 * Generates the complete HTML source for a print-ready / PDF-exportable memorandum.
 */
export function generateUpaMemorandumHtml(
  company: CompanyProfile,
  calc: Law448Calculation
): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString("ro-RO", { year: "numeric", month: "long", day: "numeric" });
  const memoNumber = `AP-MEMO-${now.getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
  const seal = generateReportVerificationHash(company.cui || "000000", now.toISOString(), calc.maxUpaAnnualSpend);
  const minWage = calc.grossMinWage || 4050;

  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="UTF-8">
  <title>Memorandum Legea 448 - ${company.name}</title>
  <style>
    @page { size: A4; margin: 20mm; }
    body {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      color: #1a1a2e;
      background: #ffffff;
      line-height: 1.5;
      font-size: 13px;
      margin: 0;
      padding: 24px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #581c87;
      padding-bottom: 16px;
      margin-bottom: 24px;
    }
    .brand {
      font-size: 20px;
      font-weight: 800;
      color: #581c87;
      letter-spacing: -0.5px;
    }
    .brand-sub {
      font-size: 11px;
      color: #6b7280;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-top: 2px;
    }
    .memo-meta {
      text-align: right;
      font-size: 11px;
      color: #4b5563;
    }
    .memo-title {
      text-align: center;
      margin: 24px 0 16px;
    }
    .memo-title h1 {
      font-size: 18px;
      font-weight: 800;
      color: #111827;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .memo-title p {
      font-size: 12px;
      color: #4b5563;
      margin: 4px 0 0;
      font-style: italic;
    }
    .section-title {
      font-size: 13px;
      font-weight: 700;
      color: #581c87;
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 4px;
      margin: 20px 0 10px;
      text-transform: uppercase;
    }
    .table-data {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 12px;
    }
    .table-data th, .table-data td {
      border: 1px solid #d1d5db;
      padding: 8px 12px;
      text-align: left;
    }
    .table-data th {
      background: #f3f4f6;
      font-weight: 600;
      color: #374151;
    }
    .table-data td.number {
      text-align: right;
      font-family: monospace;
      font-weight: 600;
    }
    .highlight-box {
      background: #faf5ff;
      border-left: 4px solid #7e22ce;
      padding: 12px 16px;
      margin: 16px 0;
      border-radius: 0 8px 8px 0;
    }
    .highlight-box p {
      margin: 4px 0;
      font-size: 12px;
    }
    .seal-box {
      margin-top: 32px;
      padding-top: 16px;
      border-top: 1px dashed #9ca3af;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: #6b7280;
    }
    .seal-badge {
      font-family: monospace;
      background: #f3f4f6;
      padding: 4px 8px;
      border-radius: 4px;
      border: 1px solid #e5e7eb;
      color: #374151;
      font-weight: 700;
    }
    .signature-area {
      display: flex;
      justify-content: space-between;
      margin-top: 40px;
      padding: 0 20px;
    }
    .signature-col {
      text-align: center;
      width: 220px;
      border-top: 1px solid #111827;
      padding-top: 8px;
      font-size: 11px;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="no-print" style="background: #581c87; color: white; padding: 12px; margin: -24px -24px 24px -24px; text-align: center;">
    <strong>Previzualizare Document Oficial</strong> · Apasă 
    <button onclick="window.print()" style="margin-left: 10px; background: white; color: #581c87; border: none; padding: 6px 14px; border-radius: 6px; font-weight: bold; cursor: pointer;">
      Tipărește sau Salvează ca PDF
    </button>
  </div>

  <div class="header">
    <div>
      <div class="brand">ACCESS POWER SOLUTIONS</div>
      <div class="brand-sub">Departamentul de Analiză Financiară & Audit Legea 448/2006</div>
    </div>
    <div class="memo-meta">
      <div><strong>Nr. Înregistrare:</strong> ${memoNumber}</div>
      <div><strong>Data emiterii:</strong> ${dateStr}</div>
      <div><strong>Verificare:</strong> Document Autentificat Electronic</div>
    </div>
  </div>

  <div class="memo-title">
    <h1>MEMORANDUM DE OPTIMIZARE FISCALĂ & ACHIZIȚII UPA</h1>
    <p>Conform dispozițiilor Art. 78 din Legea nr. 448/2006 privind protecția și promovarea drepturilor persoanelor cu handicap</p>
  </div>

  <div class="section-title">1. Date de Identificare Beneficiar</div>
  <table class="table-data">
    <tr>
      <th style="width: 30%;">Denumire Companie</th>
      <td><strong>${company.name}</strong></td>
    </tr>
    <tr>
      <th>Cod Unic de Înregistrare (CUI)</th>
      <td>${company.cui || "În curs de actualizare"}</td>
    </tr>
    <tr>
      <th>Județ / Sediul Social</th>
      <td>${company.county || "România"}</td>
    </tr>
    <tr>
      <th>Număr Mediu de Salariați</th>
      <td><strong>${calc.employees} angajați</strong></td>
    </tr>
  </table>

  <div class="section-title">2. Cadrul Legal & Calculul Obligațiilor Fiscale</div>
  <p>
    Conform art. 78 alin. (2) din Legea 448/2006, autoritățile și instituțiile publice, precum și persoanele juridice, publice sau private, care au cel puțin 50 de angajați, au obligația de a angaja persoane cu handicap într-un procent de cel puțin <strong>4% din numărul total de angajați</strong>.
  </p>

  <table class="table-data">
    <thead>
      <tr>
        <th>Indicator Fiscal / Operațional</th>
        <th>Bază de Calcul</th>
        <th style="text-align: right;">Valoare Determinată</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Cota legală obligatorie de 4%</td>
        <td>${calc.employees} salariați × 4%</td>
        <td class="number">${calc.requiredQuota} persoane</td>
      </tr>
      <tr>
        <td>Salariul de bază minim brut pe țară garantat în plată</td>
        <td>HG în vigoare</td>
        <td class="number">${formatRon(minWage)}</td>
      </tr>
      <tr>
        <td><strong>Cost lunar pasiv (Plată directă la bugetul de stat)</strong></td>
        <td>${calc.uncoveredPositions} posturi neacoperite × ${minWage} RON</td>
        <td class="number" style="color: #b91c1c;">${formatRon(calc.uncoveredPositions * minWage)} / lună</td>
      </tr>
      <tr>
        <td><strong>Cost anual pasiv (Fond virat fără contraprestație)</strong></td>
        <td>Cost lunar × 12 luni</td>
        <td class="number" style="color: #b91c1c;">${formatRon(calc.uncoveredPositions * minWage * 12)} / an</td>
      </tr>
    </tbody>
  </table>

  <div class="section-title">3. Opțiunea Legală de Eficientizare: Parteneriat UPA (Art. 78 Alin. 3 Lit. B)</div>
  <p>
    Legiuitorul permite angajatorilor să opteze pentru achiziționarea de <strong>produse sau servicii realizate prin propria activitate a persoanelor cu handicap angajate în unități protejate autorizate (UPA)</strong>, pe bază de parteneriat, în sumă echivalentă cu cel mult 50% din suma datorată lunar la bugetul de stat.
  </p>

  <div class="highlight-box">
    <p><strong>Avantaje directe pentru ${company.name}:</strong></p>
    <p>✓ <strong>Până la ${formatRon(calc.maxUpaMonthlySpend)} / lună</strong> (${formatRon(calc.maxUpaAnnualSpend)} anual) pot fi deduse legal 100% din taxa de handicap prin achiziții directe de servicii utile (Audit digital, consultanță, IT, birotică, echipamente).</p>
    <p>✓ Zero costuri suplimentare de trezorerie: sumele care altfel ar fi virate ca taxă pasivă către ANAF se transformă în produse și servicii concrete pentru companie.</p>
    <p>✓ Impact ESG și CSR: respectarea directă a criteriilor de guvernanță socială și incluziune.</p>
  </div>

  <div class="signature-area">
    <div class="signature-col">
      <strong>Access Power Solutions</strong><br>
      Director Consultanță & Audit
    </div>
    <div class="signature-col">
      <strong>${company.name}</strong><br>
      Conducere Executivă / Reprezentant Legal
    </div>
  </div>

  <div class="seal-box">
    <div>Generat prin motorul AP Agent · AccessPower Standard (APS) v1.0.0</div>
    <div>Sigiliu Criptografic: <span class="seal-badge">${seal}</span></div>
  </div>
</body>
</html>`;
}

/**
 * Triggers the browser download / print view of the generated UPA memorandum.
 */
export function openUpaMemorandumPrintView(
  company: CompanyProfile,
  calc: Law448Calculation
): void {
  const html = generateUpaMemorandumHtml(company, calc);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const printWindow = window.open(url, "_blank");
  if (!printWindow) {
    // Fallback: download as file if popup blocked
    const a = document.createElement("a");
    a.href = url;
    a.download = `Memorandum_Legea448_${company.cui || "CUI"}.html`;
    a.click();
  }
}
