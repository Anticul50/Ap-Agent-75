/**
 * AP e-FACTURA & DOCUMENT INTELLIGENCE — Contracts (RO_CIUS UBL 2.1 + Contracte RO)
 *
 * Clean-room, zero-cost, local-first Romanian e-Factura UBL 2.1 XML / SPV ZIP
 * and contract intelligence module with real VIES/BNR verification and direct
 * bridge to AP Personal Knowledge Workspace (Yjs CRDT).
 */

export type EfacturaDocumentKind = "efactura_ubl_xml" | "efactura_spv_zip" | "pdf_document" | "text_contract";

export interface PartyInfo {
  name: string;
  cui: string;
  vatRegistered: boolean;
  regCom?: string;
  address: string;
  city?: string;
  county?: string;
  countryCode: string;
  iban?: string;
}

export interface InvoiceLineItem {
  lineId: string;
  name: string;
  quantity: number;
  unitCode: string;
  unitPrice: number;
  lineTotal: number;
  vatPercent: number;
}

export interface ComplianceCheckItem {
  code: string;
  severity: "ok" | "warning" | "error";
  message: string;
}

export interface VatVerificationResult {
  cui: string;
  countryCode: string;
  checkedAt: string;
  valid: boolean | null;
  viesName?: string;
  viesAddress?: string;
  error?: string;
}

export interface ParsedEfacturaRecord {
  id: string;
  kind: EfacturaDocumentKind;
  sourceFilename: string;
  invoiceNumber: string;
  invoiceTypeCode: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  supplier: PartyInfo;
  customer: PartyInfo;
  lines: InvoiceLineItem[];
  netTotal: number;
  vatTotal: number;
  grossTotal: number;
  payableAmount: number;
  ronEquivalent?: {
    rate: number;
    rateDate: string;
    payableRon: number;
  } | null;
  complianceChecks: ComplianceCheckItem[];
  contractClauses?: string[];
  supplierVatCheck?: VatVerificationResult | null;
  customerVatCheck?: VatVerificationResult | null;
  savedWorkspaceDocId?: string | null;
  savedWorkspaceTaskId?: string | null;
  createdAt: string;
}

export const AP_EFACTURA_LICENSE_AUDIT = {
  module: "AP e-Factura & Document Intelligence",
  standard: "EN 16931 / RO_CIUS UBL 2.1 (ANAF România)",
  license: "MIT / Clean-Room AURA (reusing jszip MIT & pdf-parse MIT)",
  externalCommercialDependencies: false,
  zeroKeyLiveApis: ["BNR Official Exchange Rates (curs.bnr.ro)", "EU VIES VAT Validation (ec.europa.eu)"],
} as const;
