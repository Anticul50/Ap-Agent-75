/**
 * AP e-FACTURA & DOCUMENT INTELLIGENCE — Express Backend Router
 *
 * Mounted at `/api/integrations/efactura` (non-invasive to P0 server.ts).
 */

import { Router } from "express";
import multer from "multer";
import { AP_EFACTURA_LICENSE_AUDIT } from "./contracts";
import { apEfacturaVault, verifyVatLiveVies } from "./efactura-vault.server";
import { SAMPLE_RO_CIUS_UBL_XML } from "./ubl-parser";

export const apEfacturaRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB cap
});

apEfacturaRouter.get("/status", (_req, res) => {
  return res.json({
    ok: true,
    licenseAudit: AP_EFACTURA_LICENSE_AUDIT,
    costGuard: apEfacturaVault.getCostGuardSummary(),
    records: apEfacturaVault.listRecords(),
  });
});

apEfacturaRouter.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const file = req.file;
    if (!file || !file.buffer || file.buffer.byteLength === 0) {
      return res.status(400).json({ error: "Selectează un fișier XML e-Factura, ZIP SPV, PDF sau TXT." });
    }

    const originalName = String(file.originalname || "document").slice(0, 160);
    const lower = originalName.toLowerCase();
    const verifyVies = req.body?.verifyVies !== "false";
    const convertBnr = req.body?.convertBnr !== "false";

    let record;
    if (lower.endsWith(".zip")) {
      record = await apEfacturaVault.ingestSpvZip(file.buffer, originalName, { verifyVies, convertBnr });
    } else if (lower.endsWith(".xml")) {
      record = await apEfacturaVault.ingestXml(file.buffer.toString("utf-8"), originalName, {
        verifyVies,
        convertBnr,
      });
    } else if (lower.endsWith(".pdf")) {
      record = await apEfacturaVault.ingestPdf(file.buffer, originalName, { verifyVies, convertBnr });
    } else {
      record = await apEfacturaVault.ingestText(file.buffer.toString("utf-8"), originalName, {
        verifyVies,
        convertBnr,
      });
    }

    return res.status(201).json({ ok: true, record });
  } catch (err: any) {
    return res.status(400).json({
      error: err?.message || "Fișierul nu a putut fi procesat.",
    });
  }
});

apEfacturaRouter.post("/parse-text", async (req, res) => {
  try {
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    const filename =
      typeof req.body?.filename === "string" && req.body.filename.trim()
        ? req.body.filename.trim().slice(0, 140)
        : "document-analizat.txt";
    const verifyVies = req.body?.verifyVies !== false;
    const convertBnr = req.body?.convertBnr !== false;

    if (!content) {
      return res.status(400).json({ error: "Introdu conținutul XML e-Factura sau textul contractului." });
    }
    if (content.length > 2 * 1024 * 1024) {
      return res.status(400).json({ error: "Textul depășește limita maximă de 2 MB." });
    }

    const looksXml = /<(?:[a-zA-Z0-9_-]+:)?(?:Invoice|CreditNote)\b/i.test(content);
    const record = looksXml
      ? await apEfacturaVault.ingestXml(content, filename.endsWith(".xml") ? filename : `${filename}.xml`, {
          verifyVies,
          convertBnr,
        })
      : await apEfacturaVault.ingestText(content, filename, { verifyVies, convertBnr });

    return res.status(201).json({ ok: true, record });
  } catch (err: any) {
    return res.status(400).json({
      error: err?.message || "Analiza documentului a eșuat.",
    });
  }
});

apEfacturaRouter.post("/parse-sample", async (_req, res) => {
  try {
    const record = await apEfacturaVault.ingestXml(
      SAMPLE_RO_CIUS_UBL_XML,
      "esantion-ro-cius-ubl21.xml",
      { verifyVies: true, convertBnr: true }
    );
    return res.status(201).json({ ok: true, record });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Eroare la procesarea eșantionului." });
  }
});

apEfacturaRouter.post("/records/:id/save-workspace", (req, res) => {
  const saved = apEfacturaVault.saveRecordToKnowledgeWorkspace(String(req.params.id || ""));
  if (!saved) {
    return res.status(404).json({ error: "Înregistrarea e-Factura nu a fost găsită." });
  }
  return res.json({ ok: true, ...saved });
});

apEfacturaRouter.delete("/records/:id", (req, res) => {
  const deleted = apEfacturaVault.deleteRecord(String(req.params.id || ""));
  if (!deleted) {
    return res.status(404).json({ error: "Înregistrarea nu a fost găsită." });
  }
  return res.json({ ok: true });
});

apEfacturaRouter.get("/export/csv", (_req, res) => {
  const csv = apEfacturaVault.exportAccountingCsv();
  const dateTag = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="ap-efactura-registru-${dateTag}.csv"`);
  return res.send(csv);
});

// ───────────────────────── MCP JSON-RPC 2.0 Bridge ─────────────────────────

const MCP_TOOLS = [
  {
    name: "ap_efactura_list",
    description: "Listează facturile e-Factura UBL 2.1 și contractele analizate local în AURA.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ap_efactura_parse_xml",
    description: "Analizează un XML RO_CIUS UBL 2.1, verifică totalurile și opțional cursul BNR / VIES.",
    inputSchema: {
      type: "object",
      properties: { xml: { type: "string" }, filename: { type: "string" } },
      required: ["xml"],
    },
  },
  {
    name: "ap_efactura_verify_vat",
    description: "Verifică live un CUI/cod TVA prin serviciul oficial VIES al Comisiei Europene.",
    inputSchema: {
      type: "object",
      properties: { countryCode: { type: "string" }, cui: { type: "string" } },
      required: ["cui"],
    },
  },
];

apEfacturaRouter.post("/mcp", async (req, res) => {
  const { id = null, method, params } = req.body || {};

  if (method === "initialize") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: { name: "ap-efactura-intelligence", version: "1.0.0" },
        capabilities: { tools: {} },
      },
    });
  }

  if (method === "tools/list") {
    return res.json({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS },
    });
  }

  if (method === "tools/call") {
    const toolName = String(params?.name || "");
    const args = (params?.arguments || {}) as Record<string, any>;

    if (toolName === "ap_efactura_list") {
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ records: apEfacturaVault.listRecords() }) }],
        },
      });
    }

    if (toolName === "ap_efactura_parse_xml") {
      try {
        const record = await apEfacturaVault.ingestXml(
          String(args.xml || ""),
          String(args.filename || "mcp-efactura.xml"),
          { verifyVies: true, convertBnr: true }
        );
        return res.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(record) }] },
        });
      } catch (err: any) {
        return res.status(400).json({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: err?.message || "XML invalid." },
        });
      }
    }

    if (toolName === "ap_efactura_verify_vat") {
      const check = await verifyVatLiveVies(String(args.countryCode || "RO"), String(args.cui || ""));
      return res.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(check) }] },
      });
    }

    return res.status(404).json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unealtă MCP necunoscută: ${toolName}` },
    });
  }

  return res.status(400).json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Metodă MCP nesuportată: ${String(method || "")}` },
  });
});
