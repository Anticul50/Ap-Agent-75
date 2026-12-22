/**
 * AP e-FACTURA & DOCUMENT INTELLIGENCE — Local Vault, Live VIES/BNR Verification & Workspace Yjs Bridge
 */

import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import * as Y from "yjs";
import { safeConnectorFetch } from "../../server/ap-connector-universal";
import { defaultBudgetGuard } from "../../sdk/security-cost-guard";
import type { WorkspaceDocument, WorkspaceTask } from "../ap-knowledge-workspace/contracts";
import type { ParsedEfacturaRecord, VatVerificationResult } from "./contracts";
import { parseRomanianFinancialText, parseUbl21Xml } from "./ubl-parser";

const DATA_DIR = path.resolve(process.cwd(), ".ap-agent-data");
const VAULT_FILE = path.join(DATA_DIR, "ap-efactura-vault.json");
const PKW_YJS_FILE = path.join(DATA_DIR, "ap-knowledge-workspace.yjs.json");
const MAX_VAULT_RECORDS = 100;

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function verifyVatLiveVies(
  countryCode: string,
  cui: string
): Promise<VatVerificationResult> {
  const cleanCountry = (countryCode || "RO").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || "RO";
  const cleanCui = String(cui || "").replace(/\D/g, "").slice(0, 14);
  const checkedAt = new Date().toISOString();

  if (cleanCui.length < 2) {
    return {
      cui: cleanCui,
      countryCode: cleanCountry,
      checkedAt,
      valid: null,
      error: "Cod CUI/TVA lipsă sau prea scurt.",
    };
  }

  try {
    const resp = await safeConnectorFetch(
      "https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countryCode: cleanCountry, vatNumber: cleanCui }),
      }
    );
    if (!resp.ok) {
      return {
        cui: cleanCui,
        countryCode: cleanCountry,
        checkedAt,
        valid: null,
        error: `Serviciul VIES a returnat HTTP ${resp.status}.`,
      };
    }
    const data = (await resp.json()) as any;
    return {
      cui: cleanCui,
      countryCode: cleanCountry,
      checkedAt,
      valid: Boolean(data.valid),
      viesName: data.name && data.name !== "---" ? String(data.name) : undefined,
      viesAddress: data.address && data.address !== "---" ? String(data.address) : undefined,
    };
  } catch (err: any) {
    return {
      cui: cleanCui,
      countryCode: cleanCountry,
      checkedAt,
      valid: null,
      error: err?.message || "Serviciul VIES nu a putut fi contactat.",
    };
  }
}

export async function fetchBnrRateForCurrency(
  currency: string
): Promise<{ rate: number; rateDate: string } | null> {
  const cur = currency.toUpperCase().trim();
  if (!cur || cur === "RON") return null;

  try {
    const resp = await safeConnectorFetch("https://curs.bnr.ro/nbrfxrates.xml", { method: "GET" });
    if (!resp.ok) return null;
    const xml = await resp.text();
    const dateMatch = xml.match(/<Cube\s+date="([^"]+)"/i);
    const rateRegex = new RegExp(
      `<Rate\\s+currency="${cur}"(?:\\s+multiplier="(\\d+)")?>([0-9.]+)<\\/Rate>`,
      "i"
    );
    const m = rateRegex.exec(xml);
    if (!m?.[2]) return null;
    const mult = m[1] ? Number.parseInt(m[1], 10) : 1;
    const val = Number.parseFloat(m[2]);
    if (!Number.isFinite(val) || mult <= 0) return null;
    return {
      rate: Number((val / mult).toFixed(6)),
      rateDate: dateMatch?.[1] || new Date().toISOString().slice(0, 10),
    };
  } catch {
    return null;
  }
}

export async function extractUblXmlFromSpvZip(zipBuffer: Buffer): Promise<{ filename: string; xml: string }> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const xmlFiles = Object.values(zip.files).filter(
    (f) => !f.dir && f.name.toLowerCase().endsWith(".xml")
  );
  if (xmlFiles.length === 0) {
    throw new Error("Arhiva ZIP nu conține niciun fișier XML e-Factura.");
  }

  // Prefer the invoice XML over ANAF `semnatura_*.xml` signature file
  const invoiceEntry =
    xmlFiles.find((f) => !path.basename(f.name).toLowerCase().startsWith("semnatura")) || xmlFiles[0]!;
  const xml = await invoiceEntry.async("string");
  return { filename: path.basename(invoiceEntry.name), xml };
}

export async function extractTextFromPdfBuffer(pdfBuffer: Buffer): Promise<string> {
  const pdfParseMod = (await import("pdf-parse")) as any;
  if (typeof pdfParseMod.default === "function") {
    const out = await pdfParseMod.default(pdfBuffer);
    return String(out?.text || "");
  }
  if (typeof pdfParseMod.PDFParse === "function") {
    const parser = new pdfParseMod.PDFParse({ data: pdfBuffer });
    const out = await parser.getText();
    return String(out?.text || "");
  }
  throw new Error("Parserul PDF local nu este disponibil în acest runtime.");
}

export class APEfacturaVault {
  private records: ParsedEfacturaRecord[] = [];

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(VAULT_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(VAULT_FILE, "utf-8"));
        if (Array.isArray(parsed?.records)) {
          this.records = parsed.records.slice(0, MAX_VAULT_RECORDS);
        }
      }
    } catch {
      this.records = [];
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(
        VAULT_FILE,
        JSON.stringify(
          {
            schemaVersion: "APS-EFACTURA-v1",
            updatedAt: new Date().toISOString(),
            records: this.records.slice(0, MAX_VAULT_RECORDS),
          },
          null,
          2
        ),
        "utf-8"
      );
    } catch {
      // Non-blocking
    }
  }

  public listRecords(): ParsedEfacturaRecord[] {
    return this.records;
  }

  public getRecord(id: string): ParsedEfacturaRecord | undefined {
    return this.records.find((r) => r.id === id);
  }

  public deleteRecord(id: string): boolean {
    const before = this.records.length;
    this.records = this.records.filter((r) => r.id !== id);
    if (this.records.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  public getCostGuardSummary() {
    const snap = defaultBudgetGuard.getSnapshot();
    return {
      active: true,
      dailySpentEur: Number(snap.dailySpentEur.toFixed(4)),
      remainingDailyEur: Number(snap.remainingDailyEur.toFixed(4)),
      remainingMonthlyEur: Number(snap.remainingMonthlyEur.toFixed(4)),
    };
  }

  public async ingestXml(
    rawXml: string,
    filename: string,
    options?: { verifyVies?: boolean; convertBnr?: boolean; kind?: "efactura_ubl_xml" | "efactura_spv_zip" }
  ): Promise<ParsedEfacturaRecord> {
    const parsed = parseUbl21Xml(rawXml, filename, options?.kind || "efactura_ubl_xml");
    return this.enrichAndStore(parsed, options);
  }

  public async ingestSpvZip(
    zipBuffer: Buffer,
    filename: string,
    options?: { verifyVies?: boolean; convertBnr?: boolean }
  ): Promise<ParsedEfacturaRecord> {
    const extracted = await extractUblXmlFromSpvZip(zipBuffer);
    return this.ingestXml(extracted.xml, `${filename} (${extracted.filename})`, {
      ...options,
      kind: "efactura_spv_zip",
    });
  }

  public async ingestPdf(
    pdfBuffer: Buffer,
    filename: string,
    options?: { verifyVies?: boolean; convertBnr?: boolean }
  ): Promise<ParsedEfacturaRecord> {
    const text = await extractTextFromPdfBuffer(pdfBuffer);
    const parsed = parseRomanianFinancialText(text, filename, "pdf_document");
    return this.enrichAndStore(parsed, options);
  }

  public async ingestText(
    rawText: string,
    filename = "contract-ro.txt",
    options?: { verifyVies?: boolean; convertBnr?: boolean }
  ): Promise<ParsedEfacturaRecord> {
    const parsed = parseRomanianFinancialText(rawText, filename, "text_contract");
    return this.enrichAndStore(parsed, options);
  }

  private async enrichAndStore(
    record: ParsedEfacturaRecord,
    options?: { verifyVies?: boolean; convertBnr?: boolean }
  ): Promise<ParsedEfacturaRecord> {
    const doBnr = options?.convertBnr ?? true;
    const doVies = options?.verifyVies ?? true;

    if (doBnr && record.currency !== "RON" && record.payableAmount > 0) {
      const rateInfo = await fetchBnrRateForCurrency(record.currency);
      if (rateInfo) {
        record.ronEquivalent = {
          rate: rateInfo.rate,
          rateDate: rateInfo.rateDate,
          payableRon: Number((record.payableAmount * rateInfo.rate).toFixed(2)),
        };
      }
    }

    if (doVies && record.supplier.cui) {
      record.supplierVatCheck = await verifyVatLiveVies(record.supplier.countryCode, record.supplier.cui);
    }

    this.records = [record, ...this.records].slice(0, MAX_VAULT_RECORDS);
    this.save();
    return record;
  }

  public saveRecordToKnowledgeWorkspace(recordId: string): {
    docId: string;
    taskId: string;
  } | null {
    const record = this.getRecord(recordId);
    if (!record) return null;

    const ydoc = new Y.Doc();
    let prevRevision = 0;
    try {
      if (fs.existsSync(PKW_YJS_FILE)) {
        const existing = JSON.parse(fs.readFileSync(PKW_YJS_FILE, "utf-8"));
        prevRevision = Number(existing?.revision || 0);
        if (typeof existing?.stateBase64 === "string" && existing.stateBase64.length > 0) {
          Y.applyUpdate(ydoc, new Uint8Array(Buffer.from(existing.stateBase64, "base64")));
        }
      }
    } catch {
      // Fresh Y.Doc
    }

    const docsMap = ydoc.getMap<string>("pkw_documents");
    const tasksMap = ydoc.getMap<string>("pkw_tasks");
    const nodesMap = ydoc.getMap<string>("pkw_concept_nodes");

    const now = new Date().toISOString();
    const docId = createId("doc");
    const taskId = createId("task");

    const linesSummary =
      record.lines.length > 0
        ? record.lines
            .map(
              (l) =>
                `- ${l.name}: ${l.quantity} ${l.unitCode} × ${l.unitPrice} = ${l.lineTotal} ${record.currency} (TVA ${l.vatPercent}%)`
            )
            .join("\n")
        : "Nu au fost detectate linii detaliate.";

    const ronNote = record.ronEquivalent
      ? `Echivalent BNR (${record.ronEquivalent.rateDate}, 1 ${record.currency} = ${record.ronEquivalent.rate} RON): ${record.ronEquivalent.payableRon} RON.`
      : "";

    const viesNote = record.supplierVatCheck
      ? `Verificare VIES furnizor (${record.supplierVatCheck.countryCode}${record.supplierVatCheck.cui}): ${
          record.supplierVatCheck.valid === true
            ? `VALID (${record.supplierVatCheck.viesName || "confirmat"})`
            : record.supplierVatCheck.valid === false
            ? "NEVALID TVA UE"
            : record.supplierVatCheck.error || "neverificat"
        }.`
      : "";

    const doc: WorkspaceDocument = {
      id: docId,
      title: `Factură ${record.invoiceNumber} — ${record.supplier.name}`,
      space: "profesional",
      projectId: null,
      tags: ["efactura", "financiar", record.currency.toLowerCase()],
      linkedDocIds: [],
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: createId("blk"),
          type: "heading",
          text: `${record.supplier.name} (CUI ${record.supplier.cui || "n/a"}) → ${record.customer.name}`,
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "paragraph",
          text: `Emisă: ${record.issueDate} | Scadență: ${record.dueDate} | Bază: ${record.netTotal} ${record.currency} | TVA: ${record.vatTotal} ${record.currency} | Total de plată: ${record.payableAmount} ${record.currency}. ${ronNote} ${viesNote}`.trim(),
          createdAt: now,
          source: "manual",
        },
        {
          id: createId("blk"),
          type: "callout",
          text: `Linii factură:\n${linesSummary}`,
          createdAt: now,
          source: "manual",
        },
      ],
    };

    const task: WorkspaceTask = {
      id: taskId,
      title: `Plată / verificare factură ${record.invoiceNumber} (${record.supplier.name} — ${record.payableAmount} ${record.currency})`,
      projectId: null,
      documentId: docId,
      space: "profesional",
      priority: "ridicată",
      status: "de_facut",
      dueDate: record.dueDate || now.slice(0, 10),
      source: "manual",
      createdAt: now,
      updatedAt: now,
    };

    ydoc.transact(() => {
      docsMap.set(docId, JSON.stringify(doc));
      tasksMap.set(taskId, JSON.stringify(task));
      nodesMap.set(
        `node-${docId}`,
        JSON.stringify({
          id: `node-${docId}`,
          label: doc.title,
          kind: "document",
          refId: docId,
          space: "profesional",
          x: 150 + (nodesMap.size % 4) * 195,
          y: 110 + Math.floor(nodesMap.size / 4) * 135,
          summary: `${record.payableAmount} ${record.currency}, scadență ${record.dueDate}`,
        })
      );
    });

    const mergedBytes = Y.encodeStateAsUpdate(ydoc);
    const stateBase64 = Buffer.from(mergedBytes).toString("base64");
    ydoc.destroy();

    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      PKW_YJS_FILE,
      JSON.stringify(
        {
          schemaVersion: "APS-PKW-YJS-v1",
          updatedAt: now,
          revision: prevRevision + 1,
          stateBase64,
        },
        null,
        2
      ),
      "utf-8"
    );

    record.savedWorkspaceDocId = docId;
    record.savedWorkspaceTaskId = taskId;
    this.save();

    return { docId, taskId };
  }

  public exportAccountingCsv(): string {
    const header = [
      "Număr",
      "Tip",
      "Data Emiterii",
      "Scadență",
      "Furnizor",
      "CUI Furnizor",
      "Client",
      "CUI Client",
      "Monedă",
      "Bază",
      "TVA",
      "Total de Plată",
      "Echivalent RON (BNR)",
      "Status VIES Furnizor",
      "IBAN",
    ].join(",");

    const rows = this.records.map((r) =>
      [
        r.invoiceNumber,
        r.invoiceTypeCode,
        r.issueDate,
        r.dueDate,
        r.supplier.name,
        r.supplier.cui,
        r.customer.name,
        r.customer.cui,
        r.currency,
        r.netTotal.toFixed(2),
        r.vatTotal.toFixed(2),
        r.payableAmount.toFixed(2),
        r.ronEquivalent ? r.ronEquivalent.payableRon.toFixed(2) : r.currency === "RON" ? r.payableAmount.toFixed(2) : "",
        r.supplierVatCheck?.valid === true
          ? "VALID"
          : r.supplierVatCheck?.valid === false
          ? "NEVALID"
          : "Neverificat",
        r.supplier.iban || "",
      ]
        .map(escapeCsv)
        .join(",")
    );

    // UTF-8 BOM for Romanian diacritics compatibility in Excel/LibreOffice
    return "\uFEFF" + [header, ...rows].join("\n") + "\n";
  }
}

export const apEfacturaVault = new APEfacturaVault();
