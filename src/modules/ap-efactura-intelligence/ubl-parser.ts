/**
 * Clean-Room Safe UBL 2.1 (RO_CIUS ANAF) XML & Romanian Contract Parser
 *
 * Security:
 * - Strictly strips <!DOCTYPE ...> and <!ENTITY ...> (zero XXE attack surface)
 * - No eval(), no external schema network fetches
 * - Handles standard UBL 2.1 namespaces (`cbc:`, `cac:`, or unprefixed)
 */

import type {
  ComplianceCheckItem,
  EfacturaDocumentKind,
  InvoiceLineItem,
  ParsedEfacturaRecord,
  PartyInfo,
} from "./contracts";

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Removes XML comments and DOCTYPE/ENTITY declarations to prevent XXE/billion-laughs.
 */
function sanitizeXml(rawXml: string): string {
  return String(rawXml || "")
    .replace(/<!DOCTYPE[\s\S]*?(?:\]>|>)/gi, "")
    .replace(/<!ENTITY[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

function getTagBlock(xml: string, localName: string): string {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localName}>`, "i");
  const m = re.exec(xml);
  return m?.[1] ? m[1] : "";
}

function getAllTagBlocks(xml: string, localName: string): string[] {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localName}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    if (m[1]) out.push(m[1]);
  }
  return out;
}

function getTagText(xml: string, localName: string): string {
  const block = getTagBlock(xml, localName);
  if (!block) return "";
  return decodeXmlEntities(block.replace(/<[^>]+>/g, " "));
}

function getTagWithAttr(xml: string, localName: string, attrName: string): { text: string; attr: string } {
  const re = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${localName}([^>]*)>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localName}>`,
    "i"
  );
  const m = re.exec(xml);
  if (!m) return { text: "", attr: "" };
  const attrs = m[1] || "";
  const attrRe = new RegExp(`${attrName}\\s*=\\s*["']([^"']+)["']`, "i");
  const am = attrRe.exec(attrs);
  return {
    text: decodeXmlEntities((m[2] || "").replace(/<[^>]+>/g, " ")),
    attr: am?.[1] || "",
  };
}

function toNumber(raw: string): number {
  const cleaned = String(raw || "")
    .replace(/\s+/g, "")
    .replace(",", ".");
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? Number(n.toFixed(4)) : 0;
}

function normalizeCui(raw: string): { cui: string; vatRegistered: boolean; countryCode: string } {
  const upper = String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
  const countryMatch = upper.match(/^([A-Z]{2})(\d{2,14})$/);
  if (countryMatch) {
    return {
      countryCode: countryMatch[1]!,
      cui: countryMatch[2]!,
      vatRegistered: true,
    };
  }
  const digits = upper.replace(/\D/g, "").slice(0, 14);
  return {
    countryCode: "RO",
    cui: digits,
    vatRegistered: upper.startsWith("RO"),
  };
}

function parseParty(partySectionXml: string, paymentMeansXml = ""): PartyInfo {
  const partyXml = getTagBlock(partySectionXml, "Party") || partySectionXml;
  const legalEntity = getTagBlock(partyXml, "PartyLegalEntity");
  const taxScheme = getTagBlock(partyXml, "PartyTaxScheme");
  const postal = getTagBlock(partyXml, "PostalAddress");

  const name =
    getTagText(legalEntity, "RegistrationName") ||
    getTagText(getTagBlock(partyXml, "PartyName"), "Name") ||
    getTagText(partyXml, "Name") ||
    "Necunoscut";

  const rawCompanyId =
    getTagText(taxScheme, "CompanyID") ||
    getTagText(legalEntity, "CompanyID") ||
    getTagText(getTagBlock(partyXml, "PartyIdentification"), "ID") ||
    "";
  const cuiInfo = normalizeCui(rawCompanyId);

  const regCom = getTagText(legalEntity, "CompanyLegalForm") || undefined;
  const street = getTagText(postal, "StreetName");
  const city = getTagText(postal, "CityName");
  const county = getTagText(postal, "CountrySubentity");
  const countryCode =
    getTagText(getTagBlock(postal, "Country"), "IdentificationCode") || cuiInfo.countryCode || "RO";

  const address = [street, city, county, countryCode].filter(Boolean).join(", ");
  const ibanBlock = getTagBlock(paymentMeansXml, "PayeeFinancialAccount");
  const iban = getTagText(ibanBlock, "ID") || undefined;

  return {
    name,
    cui: cuiInfo.cui,
    vatRegistered: cuiInfo.vatRegistered,
    regCom,
    address: address || "Adresă nespecificată",
    city: city || undefined,
    county: county || undefined,
    countryCode: countryCode.toUpperCase().slice(0, 2) || "RO",
    iban,
  };
}

function runRoCiusComplianceChecks(rec: Omit<ParsedEfacturaRecord, "complianceChecks">): ComplianceCheckItem[] {
  const checks: ComplianceCheckItem[] = [];

  if (!rec.invoiceNumber) {
    checks.push({ code: "RO-CIUS-ID", severity: "error", message: "Lipsește numărul facturii (cbc:ID)." });
  } else {
    checks.push({ code: "RO-CIUS-ID", severity: "ok", message: `Număr factură valid: ${rec.invoiceNumber}.` });
  }

  if (!rec.supplier.cui) {
    checks.push({ code: "RO-CIUS-SUPPLIER-CUI", severity: "error", message: "Lipsește CUI/CIF furnizor." });
  } else {
    checks.push({
      code: "RO-CIUS-SUPPLIER-CUI",
      severity: "ok",
      message: `Furnizor identificat: ${rec.supplier.name} (CUI ${rec.supplier.cui}).`,
    });
  }

  if (!rec.customer.cui) {
    checks.push({ code: "RO-CIUS-CUSTOMER-CUI", severity: "warning", message: "CUI/CIF client nu a fost detectat." });
  }

  // Arithmetic verification: netTotal + vatTotal ≈ grossTotal
  if (rec.grossTotal > 0) {
    const diff = Math.abs(rec.netTotal + rec.vatTotal - rec.grossTotal);
    if (diff > 0.05) {
      checks.push({
        code: "ARITHMETIC-TOTALS",
        severity: "warning",
        message: `Diferență aritmetică de ${diff.toFixed(2)} ${rec.currency} între Bază (${rec.netTotal}) + TVA (${rec.vatTotal}) și Total (${rec.grossTotal}).`,
      });
    } else {
      checks.push({
        code: "ARITHMETIC-TOTALS",
        severity: "ok",
        message: `Totaluri verificate matematic: ${rec.netTotal.toFixed(2)} + ${rec.vatTotal.toFixed(2)} TVA = ${rec.grossTotal.toFixed(2)} ${rec.currency}.`,
      });
    }
  }

  // Due date check
  if (rec.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(rec.dueDate)) {
    const today = new Date().toISOString().slice(0, 10);
    if (rec.dueDate < today) {
      checks.push({
        code: "DUE-DATE-OVERDUE",
        severity: "warning",
        message: `Factură cu scadență depășită (${rec.dueDate}).`,
      });
    } else {
      checks.push({
        code: "DUE-DATE-ACTIVE",
        severity: "ok",
        message: `Termen scadent activ: ${rec.dueDate}.`,
      });
    }
  }

  if (!rec.supplier.iban && rec.kind !== "text_contract") {
    checks.push({
      code: "PAYMENT-IBAN",
      severity: "warning",
      message: "Contul IBAN al furnizorului nu este prezent în XML/document.",
    });
  }

  return checks;
}

/**
 * Parses an ANAF RO_CIUS UBL 2.1 XML invoice or credit note.
 */
export function parseUbl21Xml(
  rawXml: string,
  sourceFilename = "factura.xml",
  kind: EfacturaDocumentKind = "efactura_ubl_xml"
): ParsedEfacturaRecord {
  const xml = sanitizeXml(rawXml);
  if (!/<(?:[a-zA-Z0-9_-]+:)?(?:Invoice|CreditNote)\b/i.test(xml)) {
    throw new Error("Fișierul XML nu pare a fi o factură validă UBL 2.1 (<Invoice> sau <CreditNote>).");
  }

  // Extract top-level fields before party/line blocks to avoid grabbing nested IDs
  const headerSlice = xml.split(/<(?:[a-zA-Z0-9_-]+:)?AccountingSupplierParty\b/i)[0] || xml.slice(0, 2500);
  const invoiceNumber = getTagText(headerSlice, "ID") || "Fără număr";
  const issueDate = getTagText(headerSlice, "IssueDate") || new Date().toISOString().slice(0, 10);
  const dueDate = getTagText(headerSlice, "DueDate") || issueDate;
  const invoiceTypeCode =
    getTagText(headerSlice, "InvoiceTypeCode") || getTagText(headerSlice, "CreditNoteTypeCode") || "380";
  const currency = (getTagText(headerSlice, "DocumentCurrencyCode") || "RON").toUpperCase().slice(0, 3);

  const supplierSection = getTagBlock(xml, "AccountingSupplierParty");
  const customerSection = getTagBlock(xml, "AccountingCustomerParty");
  const paymentMeans = getTagBlock(xml, "PaymentMeans");

  const supplier = parseParty(supplierSection, paymentMeans);
  const customer = parseParty(customerSection);

  const rawLineBlocks = [
    ...getAllTagBlocks(xml, "InvoiceLine"),
    ...getAllTagBlocks(xml, "CreditNoteLine"),
  ];

  const lines: InvoiceLineItem[] = rawLineBlocks.map((lineXml, idx) => {
    const lineId = getTagText(lineXml, "ID") || String(idx + 1);
    const qtyInfo =
      getTagWithAttr(lineXml, "InvoicedQuantity", "unitCode").text
        ? getTagWithAttr(lineXml, "InvoicedQuantity", "unitCode")
        : getTagWithAttr(lineXml, "CreditedQuantity", "unitCode");
    const quantity = toNumber(qtyInfo.text) || 1;
    const unitCode = qtyInfo.attr || "H87";
    const lineTotal = toNumber(getTagText(lineXml, "LineExtensionAmount"));
    const itemBlock = getTagBlock(lineXml, "Item");
    const name = getTagText(itemBlock, "Name") || getTagText(itemBlock, "Description") || `Poziția ${idx + 1}`;
    const taxCat = getTagBlock(itemBlock, "ClassifiedTaxCategory");
    const vatPercent = toNumber(getTagText(taxCat, "Percent"));
    const priceBlock = getTagBlock(lineXml, "Price");
    const unitPrice = toNumber(getTagText(priceBlock, "PriceAmount")) || (quantity ? Number((lineTotal / quantity).toFixed(4)) : lineTotal);

    return {
      lineId,
      name,
      quantity,
      unitCode,
      unitPrice,
      lineTotal,
      vatPercent,
    };
  });

  const taxTotalXml = getTagBlock(xml, "TaxTotal");
  const monetaryXml = getTagBlock(xml, "LegalMonetaryTotal");

  const netTotal =
    toNumber(getTagText(monetaryXml, "TaxExclusiveAmount")) ||
    toNumber(getTagText(monetaryXml, "LineExtensionAmount")) ||
    Number(lines.reduce((acc, l) => acc + l.lineTotal, 0).toFixed(2));
  const vatTotal = toNumber(getTagText(taxTotalXml, "TaxAmount"));
  const grossTotal =
    toNumber(getTagText(monetaryXml, "TaxInclusiveAmount")) ||
    Number((netTotal + vatTotal).toFixed(2));
  const payableAmount = toNumber(getTagText(monetaryXml, "PayableAmount")) || grossTotal;

  const baseRecord: Omit<ParsedEfacturaRecord, "complianceChecks"> = {
    id: createId("efac"),
    kind,
    sourceFilename,
    invoiceNumber,
    invoiceTypeCode,
    issueDate,
    dueDate,
    currency,
    supplier,
    customer,
    lines,
    netTotal: Number(netTotal.toFixed(2)),
    vatTotal: Number(vatTotal.toFixed(2)),
    grossTotal: Number(grossTotal.toFixed(2)),
    payableAmount: Number(payableAmount.toFixed(2)),
    ronEquivalent: null,
    supplierVatCheck: null,
    customerVatCheck: null,
    savedWorkspaceDocId: null,
    savedWorkspaceTaskId: null,
    createdAt: new Date().toISOString(),
  };

  return {
    ...baseRecord,
    complianceChecks: runRoCiusComplianceChecks(baseRecord),
  };
}

/**
 * Deterministic Romanian PDF / Contract text extractor (CUI, IBAN, Totals, Dates, Key Legal Clauses).
 */
export function parseRomanianFinancialText(
  rawText: string,
  sourceFilename = "document.txt",
  kind: EfacturaDocumentKind = "text_contract"
): ParsedEfacturaRecord {
  const text = String(rawText || "").trim();
  const cuis = Array.from(text.matchAll(/\b(?:CUI|CIF|Cod\s+Fiscal)\s*[:.]?\s*(RO)?\s*(\d{5,12})\b/gi)).map((m) => ({
    vatRegistered: Boolean(m[1]),
    cui: m[2]!,
  }));
  const ibans = Array.from(text.matchAll(/\b(RO\d{2}[A-Z]{4}[A-Z0-9]{16})\b/gi)).map((m) => m[1]!.toUpperCase());
  const nrMatch = text.match(/(?:Factura|Contract(?:ul)?|Seria)\s*(?:nr\.?|num[aă]r)?\s*[:#]?\s*([A-Z0-9\/_-]{2,30})/i);
  const dateMatches = Array.from(text.matchAll(/\b(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})\b/g)).map((m) => {
    const raw = m[1]!;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const parts = raw.split(/[./-]/);
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  });
  const totalMatch = text.match(/(?:Total\s+(?:de\s+plat[aă]|general|valoare|factur[aă])|Valoare\s+total[aă])\s*[:=]?\s*([0-9.,\s]+)\s*(RON|LEI|EUR|USD)?/i);
  const vatMatch = text.match(/(?:TVA(?:\s+total)?)\s*[:=]?\s*([0-9.,\s]+)\s*(RON|LEI|EUR|USD)?/i);

  const grossTotal = totalMatch?.[1] ? toNumber(totalMatch[1].replace(/\.(?=\d{3}\b)/g, "")) : 0;
  const vatTotal = vatMatch?.[1] ? toNumber(vatMatch[1].replace(/\.(?=\d{3}\b)/g, "")) : 0;
  const netTotal = grossTotal > vatTotal ? Number((grossTotal - vatTotal).toFixed(2)) : grossTotal;
  const rawCur = (totalMatch?.[2] || "RON").toUpperCase();
  const currency = rawCur === "LEI" ? "RON" : rawCur;

  // Detect key contract clauses in Romanian
  const clausePatterns: Array<{ label: string; regex: RegExp }> = [
    { label: "Penalități de întârziere", regex: /penalit[aă][tț]i|dob[aâ]nd[aă]\s+penalizatoare/i },
    { label: "Reziliere / Denunțare unilaterală", regex: /reziliere|denun[tț]are\s+unilateral[aă]|încetare/i },
    { label: "Confidențialitate / GDPR", regex: /confiden[tț]ialitate|GDPR|date\s+cu\s+caracter\s+personal/i },
    { label: "Legea 448/2006 / Unitate Protejată (UPA)", regex: /448\s*\/\s*2006|unitat[ei]\s+protejat|UPA/i },
    { label: "Forță majoră / Litigii", regex: /for[tț][aă]\s+major[aă]|litigi|instan[tț][aă]/i },
    { label: "Termen de plată", regex: /termen\s+de\s+plat[aă]|scaden[tț][aă]/i },
  ];
  const contractClauses = clausePatterns.filter((p) => p.regex.test(text)).map((p) => p.label);

  const firstLineTitle =
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length >= 4 && l.length <= 120) || sourceFilename;

  const supplier: PartyInfo = {
    name: firstLineTitle,
    cui: cuis[0]?.cui || "",
    vatRegistered: Boolean(cuis[0]?.vatRegistered),
    address: "Extras din text/PDF",
    countryCode: "RO",
    iban: ibans[0],
  };

  const customer: PartyInfo = {
    name: cuis[1] ? `Partener CUI ${cuis[1].cui}` : "Beneficiar (din document)",
    cui: cuis[1]?.cui || "",
    vatRegistered: Boolean(cuis[1]?.vatRegistered),
    address: "Extras din text/PDF",
    countryCode: "RO",
  };

  const baseRecord: Omit<ParsedEfacturaRecord, "complianceChecks"> = {
    id: createId("docf"),
    kind,
    sourceFilename,
    invoiceNumber: nrMatch?.[1] || sourceFilename.replace(/\.[^.]+$/, ""),
    invoiceTypeCode: kind === "text_contract" ? "CONTRACT" : "PDF",
    issueDate: dateMatches[0] || new Date().toISOString().slice(0, 10),
    dueDate: dateMatches[1] || dateMatches[0] || new Date().toISOString().slice(0, 10),
    currency,
    supplier,
    customer,
    lines: [],
    netTotal,
    vatTotal,
    grossTotal,
    payableAmount: grossTotal,
    ronEquivalent: null,
    contractClauses,
    supplierVatCheck: null,
    customerVatCheck: null,
    savedWorkspaceDocId: null,
    savedWorkspaceTaskId: null,
    createdAt: new Date().toISOString(),
  };

  return {
    ...baseRecord,
    complianceChecks: runRoCiusComplianceChecks(baseRecord),
  };
}

/**
 * Sample valid RO_CIUS UBL 2.1 XML invoice for explicit user testing (never auto-loaded as real data).
 */
export const SAMPLE_RO_CIUS_UBL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1</cbc:CustomizationID>
  <cbc:ID>AP-2026-0042</cbc:ID>
  <cbc:IssueDate>2026-12-21</cbc:IssueDate>
  <cbc:DueDate>2027-01-20</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PostalAddress>
        <cbc:StreetName>Bd. Unirii nr. 14</cbc:StreetName>
        <cbc:CityName>București</cbc:CityName>
        <cbc:CountrySubentity>RO-B</cbc:CountrySubentity>
        <cac:Country><cbc:IdentificationCode>RO</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>RO14399840</cbc:CompanyID>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>EXEMPLU FURNIZOR UPA S.R.L.</cbc:RegistrationName>
        <cbc:CompanyLegalForm>J40/1234/2020</cbc:CompanyLegalForm>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PostalAddress>
        <cbc:StreetName>Str. Victoriei nr. 8</cbc:StreetName>
        <cbc:CityName>Cluj-Napoca</cbc:CityName>
        <cbc:CountrySubentity>RO-CJ</cbc:CountrySubentity>
        <cac:Country><cbc:IdentificationCode>RO</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>RO12345678</cbc:CompanyID>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>CLIENT EXEMPLU S.A.</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>31</cbc:PaymentMeansCode>
    <cac:PayeeFinancialAccount>
      <cbc:ID>RO49AAAA1B31007593840000</cbc:ID>
    </cac:PayeeFinancialAccount>
  </cac:PaymentMeans>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">228.00</cbc:TaxAmount>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">1200.00</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">1200.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">1428.00</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">1428.00</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity unitCode="HUR">12</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">1200.00</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>Audit accesibilitate digitală WCAG 2.2 AA &amp; consultanță UPA</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:Percent>19</cbc:Percent>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="EUR">100.00</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>
</Invoice>`;
