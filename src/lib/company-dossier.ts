import { jsPDF } from "jspdf";
import {
  calculateLaw448Obligation,
  formatRon,
  type CompanyProfile,
} from "./company-search";

function asciiRo(text: string): string {
  return text
    .replace(/ă/g, "a")
    .replace(/Ă/g, "A")
    .replace(/â/g, "a")
    .replace(/Â/g, "A")
    .replace(/î/g, "i")
    .replace(/Î/g, "I")
    .replace(/[șş]/g, "s")
    .replace(/[ȘŞ]/g, "S")
    .replace(/[țţ]/g, "t")
    .replace(/[ȚŢ]/g, "T")
    .replace(/[„”«»]/g, '"')
    .replace(/[–—]/g, "-");
}

export function downloadCompanyDossierPdf(
  company: CompanyProfile,
  grossMinWage = 4050
): string {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (needed = 14) => {
    if (y + needed > 278) {
      doc.addPage();
      y = 18;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(79, 70, 229);
    doc.text(asciiRo(title), margin, y);
    y += 2;
    doc.setDrawColor(216, 214, 232);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;
    doc.setTextColor(25, 25, 35);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
  };

  const addKeyValue = (label: string, value: string) => {
    ensureSpace(8);
    doc.setFont("helvetica", "bold");
    doc.text(asciiRo(`${label}:`), margin, y);
    doc.setFont("helvetica", "normal");
    const wrapped = doc.splitTextToSize(asciiRo(value || "N/A"), maxWidth - 46);
    doc.text(wrapped, margin + 46, y);
    y += Math.max(5.5, wrapped.length * 4.8);
  };

  // Document Header
  doc.setFillColor(18, 15, 36);
  doc.rect(0, 0, pageWidth, 32, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(asciiRo("ACCESS POWER HUNTER - DOSAR ANALIZA COMPANIE"), margin, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    asciiRo(
      `${company.name}${company.cui ? ` (CUI ${company.cui})` : ""} | Generat: ${new Date(
        company.fetchedAt
      ).toLocaleString("ro-RO")}`
    ),
    margin,
    22
  );
  y = 42;

  // Section 1: Identification & Fiscal Status
  addSectionTitle("1. Date de Identificare & Statut Fiscal (ANAF)");
  addKeyValue("Denumire oficiala", company.name);
  addKeyValue("CUI", company.cui || "Nespecificat");
  addKeyValue("Nr. Reg. Comertului", company.regCom || "N/A");
  addKeyValue(
    "Cod CAEN",
    company.caenCode
      ? `${company.caenCode}${company.caenDescription ? ` - ${company.caenDescription}` : ""}`
      : "N/A"
  );
  addKeyValue("Forma juridica", company.legalForm || "N/A");
  addKeyValue("Adresa sediu social", company.address || "N/A");
  addKeyValue("Telefon", company.phone || "N/A");
  addKeyValue("Organ fiscal", company.fiscalAuthority || "N/A");
  addKeyValue("Stare inregistrare", company.registrationStatus || "N/A");
  addKeyValue(
    "Inactivitate fiscala",
    company.isInactive
      ? `INACTIV${company.inactivationDate ? ` din ${company.inactivationDate}` : ""}`
      : "Activ (nu figureaza inactiv)"
  );
  addKeyValue(
    "Platitor TVA",
    company.isVatPayer
      ? `DA${company.vatSince ? ` (din ${company.vatSince})` : ""}`
      : "NU"
  );
  addKeyValue("TVA la incasare / Split", `${company.isVatOnCollection ? "Da" : "Nu"} / ${company.isSplitVat ? "Da" : "Nu"}`);
  addKeyValue("RO e-Factura", company.isEFactura ? "Activ" : "Neactiv / neconfirmat");
  y += 3;

  // Section 2: Financial Statements (ANAF Bilant)
  addSectionTitle("2. Situatii Financiare Publice (Ultimii 2 ani disponibili)");
  if (company.balances.length === 0) {
    doc.text(
      asciiRo("Nu au fost identificate bilanturi publice recente pentru aceasta cautare."),
      margin,
      y
    );
    y += 7;
  } else {
    for (const b of company.balances) {
      ensureSpace(34);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(asciiRo(`Exercitiul financiar ${b.year}`), margin, y);
      y += 5.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      addKeyValue("Cifra de afaceri neta", formatRon(b.turnover));
      addKeyValue("Venituri totale", formatRon(b.totalIncome));
      addKeyValue("Cheltuieli totale", formatRon(b.totalExpenses));
      addKeyValue(
        b.netLoss && b.netLoss > 0 ? "Pierdere neta" : "Profit net",
        b.netLoss && b.netLoss > 0 ? formatRon(b.netLoss) : formatRon(b.netProfit)
      );
      addKeyValue("Active imobilizate", formatRon(b.fixedAssets));
      addKeyValue("Active circulante", formatRon(b.currentAssets));
      addKeyValue("Datorii totale", formatRon(b.debts));
      addKeyValue("Capitaluri proprii", formatRon(b.equity));
      addKeyValue(
        "Numar mediu salariati",
        b.employees !== null ? `${b.employees} angajati` : "N/A"
      );
      y += 3;
    }
  }

  // Section 3: Law 448/2006 Obligation Estimate
  const latestEmployees = company.balances[0]?.employees ?? null;
  if (latestEmployees !== null) {
    const calc = calculateLaw448Obligation(latestEmployees, 0, grossMinWage);
    addSectionTitle("3. Analiza Obligatie Legea 448/2006 & Oportunitate UPA");
    addKeyValue("Salariati raportati", `${calc.employees} angajati`);
    if (!calc.applicable) {
      addKeyValue(
        "Incadrare cota 4%",
        "Sub pragul de 50 angajati (nu intra sub obligatia art. 78)."
      );
    } else {
      addKeyValue("Cota minima 4%", `${calc.requiredQuota} pozitii`);
      addKeyValue(
        "Contributie estimata (0 pers. cu dizabilitati)",
        `${formatRon(calc.monthlyBudgetContribution)} / luna (${formatRon(
          calc.annualBudgetContribution
        )} / an)`
      );
      addKeyValue(
        "Buget eligibil achizitii UPA (50%)",
        `${formatRon(calc.maxUpaMonthlySpend)} / luna (${formatRon(
          calc.maxUpaAnnualSpend
        )} / an)`
      );
    }
    y += 3;
  }

  // Section 4: GLEIF & Wikipedia
  if (company.gleif.length > 0 || company.wikipedia) {
    addSectionTitle("4. Registre Globale (GLEIF) & Profil Public");
    for (const g of company.gleif.slice(0, 3)) {
      addKeyValue(
        "GLEIF LEI",
        `${g.lei} - ${g.legalName} (${[g.city, g.country, g.status].filter(Boolean).join(", ")})`
      );
    }
    if (company.wikipedia) {
      ensureSpace(16);
      doc.setFont("helvetica", "bold");
      doc.text(asciiRo(`Wikipedia (${company.wikipedia.title}):`), margin, y);
      y += 5;
      doc.setFont("helvetica", "normal");
      const lines = doc.splitTextToSize(asciiRo(company.wikipedia.extract), maxWidth);
      doc.text(lines.slice(0, 10), margin, y);
      y += Math.min(lines.length, 10) * 4.5 + 3;
    }
  }

  // Footer
  ensureSpace(12);
  doc.setFontSize(8);
  doc.setTextColor(110, 110, 125);
  doc.text(
    asciiRo(`Surse consultate: ${company.sourcesChecked.join(" | ")}`),
    margin,
    286
  );

  const safeSlug = (company.cui || company.name)
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const fileName = `Dosar_Companie_${safeSlug || "Hunter"}.pdf`;
  doc.save(fileName);
  return fileName;
}

export function exportCompaniesCsv(companies: CompanyProfile[]): string {
  const headers = [
    "CUI",
    "Denumire",
    "Judet",
    "Localitate",
    "CAEN",
    "Platitor TVA",
    "Inactiv",
    "An Bilant",
    "Cifra de afaceri (RON)",
    "Profit net (RON)",
    "Numar salariati",
    "Buget eligibil UPA anual (RON)",
  ];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? "");
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = companies.map((c) => {
    const b = c.balances[0];
    const calc = b?.employees ? calculateLaw448Obligation(b.employees) : null;
    return [
      c.cui || "",
      c.name,
      c.county,
      c.city,
      c.caenCode,
      c.isVatPayer ? "DA" : "NU",
      c.isInactive ? "DA" : "NU",
      b?.year ?? "",
      b?.turnover ?? "",
      b?.netProfit ?? "",
      b?.employees ?? "",
      calc?.applicable ? calc.maxUpaAnnualSpend : 0,
    ]
      .map(escapeCsv)
      .join(",");
  });

  const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `AccessPower_Hunter_Export_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return a.download;
}
