/**
 * FEATURES #4 & #5: Global Unified Search + Server Backup Export / Safe Merge Restore
 *
 * Strictly zero secrets exposed, bounded payloads, validated inputs, non-destructive merge.
 * Zero eval(), zero shell execution, zero unsafe file traversal (always reads via pkwFile).
 */

import fs from "node:fs";
import * as Y from "yjs";
import { pkwFile } from "../ap-knowledge-workspace/pkw-file.server";
import type { WorkspaceDocument, WorkspaceTask } from "../ap-knowledge-workspace/contracts";
import { apEfacturaVault } from "../ap-efactura-intelligence/efactura-vault.server";
import { apAutomationFlowsEngine } from "../ap-automation-flows/ap-automation-engine.server";
import { setTenderKeywords, tendersStatus } from "../../lib/tenders.server";

export type GlobalSearchCategory =
  | "command"
  | "workspace_doc"
  | "workspace_task"
  | "efactura"
  | "automation_flow"
  | "automation_run"
  | "tender";

export interface GlobalSearchResultItem {
  id: string;
  category: GlobalSearchCategory;
  categoryLabel: string;
  title: string;
  snippet: string;
  meta: string;
  sourceUrl?: string;
  actionType?: "run_command" | "run_flow" | "open_url" | "export_only";
  actionPayload?: string;
}

const QUICK_COMMANDS: Array<{ id: string; title: string; snippet: string; command: string; keywords: string }> = [
  {
    id: "qcmd-briefing",
    title: "Briefing Zilnic România & Curs BNR",
    snippet: "Rulează fluxul live cu cursul BNR, vremea și știrile zilei.",
    command: "Rulează briefing zilnic curs BNR",
    keywords: "briefing bnr curs euro valutar meteo stiri zilnic",
  },
  {
    id: "qcmd-audit",
    title: "Audit Combinat WCAG 2.2 + Core Web Vitals",
    snippet: "Verifică simultan accesibilitatea și viteza unui site HTTPS public.",
    command: "Auditează accesibilitate WCAG și viteză https://example.com",
    keywords: "audit wcag accesibilitate pagespeed viteza web vitals seo site",
  },
  {
    id: "qcmd-tenders",
    title: "Caută Licitații TED Europa (Accesibilitate)",
    snippet: "Extrage anunțuri publice europene recente relevante.",
    command: "Caută licitații TED accesibilitate",
    keywords: "licitatii ted seap sicap europa achizitii publice",
  },
  {
    id: "qcmd-datagov",
    title: "Caută Date Deschise pe data.gov.ro",
    snippet: "Interoghează catalogul național de date publice.",
    command: "Caută seturi de date publice data.gov.ro accesibilitate",
    keywords: "data.gov.ro date publice deschise seturi statistici",
  },
  {
    id: "qcmd-research",
    title: "Cercetare Google: European Accessibility Act",
    snippet: "Sinteză cu surse verificabile despre cerințele de accesibilitate.",
    command: "Care sunt cerințele cheie ale European Accessibility Act în România?",
    keywords: "cercetare google eaa accessibility act lege accesibilitate",
  },
];

function readWorkspaceSnapshot(): {
  revision: number;
  updatedAt: string | null;
  stateBase64: string | null;
  docs: WorkspaceDocument[];
  tasks: WorkspaceTask[];
} {
  try {
    if (!fs.existsSync(pkwFile.path)) {
      return { revision: 0, updatedAt: null, stateBase64: null, docs: [], tasks: [] };
    }
    const raw = JSON.parse(fs.readFileSync(pkwFile.path, "utf8"));
    const stateBase64 = typeof raw?.stateBase64 === "string" ? raw.stateBase64 : null;
    const revision = Number(raw?.revision) || 0;
    const updatedAt = typeof raw?.updatedAt === "string" ? raw.updatedAt : null;
    const docs: WorkspaceDocument[] = [];
    const tasks: WorkspaceTask[] = [];
    if (stateBase64) {
      const ydoc = new Y.Doc();
      try {
        Y.applyUpdate(ydoc, new Uint8Array(Buffer.from(stateBase64, "base64")));
        for (const val of ydoc.getMap<string>("pkw_documents").values()) {
          try {
            const parsed = JSON.parse(val);
            if (parsed?.id && parsed?.title) docs.push(parsed as WorkspaceDocument);
          } catch {}
        }
        for (const val of ydoc.getMap<string>("pkw_tasks").values()) {
          try {
            const parsed = JSON.parse(val);
            if (parsed?.id && parsed?.title) tasks.push(parsed as WorkspaceTask);
          } catch {}
        }
      } finally {
        ydoc.destroy();
      }
    }
    return { revision, updatedAt, stateBase64, docs, tasks };
  } catch {
    return { revision: 0, updatedAt: null, stateBase64: null, docs: [], tasks: [] };
  }
}

function normalizeQuery(q: string): string {
  return String(q || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matches(queryNorm: string, ...fields: Array<string | undefined | null>): boolean {
  if (!queryNorm) return true;
  const hay = normalizeQuery(fields.filter(Boolean).join(" "));
  const tokens = queryNorm.split(/\s+/).filter(Boolean).slice(0, 8);
  return tokens.every((t) => hay.includes(t));
}

function safePublicHref(raw?: string | null): string | undefined {
  const val = String(raw || "").trim();
  return /^https?:\/\//i.test(val) ? val : undefined;
}

export function runGlobalServerSearch(rawQuery: string, limitPerGroup = 6): {
  query: string;
  results: GlobalSearchResultItem[];
  counts: Record<GlobalSearchCategory, number>;
} {
  const query = String(rawQuery || "").trim().slice(0, 140);
  const qNorm = normalizeQuery(query);
  const cap = Math.max(1, Math.min(20, Math.floor(limitPerGroup)));
  const results: GlobalSearchResultItem[] = [];
  const counts: Record<GlobalSearchCategory, number> = {
    command: 0,
    workspace_doc: 0,
    workspace_task: 0,
    efactura: 0,
    automation_flow: 0,
    automation_run: 0,
    tender: 0,
  };

  // 1. Quick commands
  for (const cmd of QUICK_COMMANDS) {
    if (counts.command >= cap) break;
    if (matches(qNorm, cmd.title, cmd.snippet, cmd.command, cmd.keywords)) {
      results.push({
        id: cmd.id,
        category: "command",
        categoryLabel: "Comandă Rapidă",
        title: cmd.title,
        snippet: cmd.snippet,
        meta: "Execuție 1-Click",
        actionType: "run_command",
        actionPayload: cmd.command,
      });
      counts.command++;
    }
  }

  // 2. Knowledge Workspace docs & tasks
  const ws = readWorkspaceSnapshot();
  for (const doc of ws.docs) {
    if (counts.workspace_doc >= cap) break;
    const textPreview = (doc.blocks || []).map((b: any) => b?.content || "").join(" ").slice(0, 260);
    if (matches(qNorm, doc.title, textPreview, (doc.tags || []).join(" "))) {
      results.push({
        id: `ws-doc-${doc.id}`,
        category: "workspace_doc",
        categoryLabel: "Knowledge Workspace",
        title: doc.title,
        snippet: textPreview || "Document fără conținut text previzualizat.",
        meta: `${doc.space || "profesional"} · ${(doc.tags || []).slice(0, 3).join(", ") || "notă"}`,
        actionType: "export_only",
      });
      counts.workspace_doc++;
    }
  }

  for (const task of ws.tasks) {
    if (counts.workspace_task >= cap) break;
    if (matches(qNorm, task.title, (task as any).notes, task.status, task.priority)) {
      results.push({
        id: `ws-task-${task.id}`,
        category: "workspace_task",
        categoryLabel: "Sarcină Workspace",
        title: task.title,
        snippet: `Prioritate: ${task.priority || "medie"} · Stare: ${task.status || "activă"}`,
        meta: task.dueDate ? `Termen: ${task.dueDate}` : "Fără termen setat",
        actionType: "export_only",
      });
      counts.workspace_task++;
    }
  }

  // 3. e-Factura Vault
  for (const rec of apEfacturaVault.listRecords()) {
    if (counts.efactura >= cap) break;
    const supplierName = rec.supplier?.name || "";
    const customerName = rec.customer?.name || "";
    if (
      matches(
        qNorm,
        rec.invoiceNumber,
        rec.sourceFilename,
        supplierName,
        rec.supplier?.cui,
        customerName,
        rec.customer?.cui
      )
    ) {
      results.push({
        id: `efact-${rec.id}`,
        category: "efactura",
        categoryLabel: "e-Factura",
        title: `Factură ${rec.invoiceNumber || rec.sourceFilename}`,
        snippet: `${supplierName || "Furnizor"} → ${customerName || "Client"} · ${rec.payableAmount ?? rec.grossTotal} ${rec.currency || "RON"}`,
        meta: `Emisă: ${rec.issueDate || "—"} · Scadentă: ${rec.dueDate || "—"}`,
        actionType: "export_only",
      });
      counts.efactura++;
    }
  }

  // 4. AP Automation Flows & recent runs
  for (const flow of apAutomationFlowsEngine.listFlows()) {
    if (counts.automation_flow >= cap) break;
    if (matches(qNorm, flow.name, flow.description, flow.trigger?.voiceKeyword)) {
      results.push({
        id: `flow-${flow.id}`,
        category: "automation_flow",
        categoryLabel: "Flux Automat",
        title: flow.name,
        snippet: flow.description,
        meta: `${flow.steps?.length || 0} pași · ${flow.enabled ? "Activ" : "Oprit"}`,
        actionType: "run_flow",
        actionPayload: flow.id,
      });
      counts.automation_flow++;
    }
  }

  for (const run of apAutomationFlowsEngine.listRuns(20)) {
    if (counts.automation_run >= cap) break;
    const stepSummary = (run.steps || []).map((s) => `${s.stepName}: ${s.summary}`).join(" | ").slice(0, 240);
    if (matches(qNorm, run.flowName, run.status, stepSummary)) {
      results.push({
        id: `run-${run.runId}`,
        category: "automation_run",
        categoryLabel: "Istoric Execuție",
        title: `${run.flowName} (${run.status})`,
        snippet: stepSummary || "Execuție finalizată.",
        meta: `${run.durationMs} ms · ${new Date(run.finishedAt || run.startedAt).toLocaleString("ro-RO")}`,
        actionType: "export_only",
      });
      counts.automation_run++;
    }
  }

  // 5. Tenders (TED / SEAP)
  const tenderState = tendersStatus();
  const tenderItems = Array.isArray((tenderState as any)?.items) ? (tenderState as any).items : [];
  for (const t of tenderItems) {
    if (counts.tender >= cap) break;
    const kwList = Array.isArray(t?.keywords) ? t.keywords.join(" ") : "";
    if (matches(qNorm, t?.title, t?.buyer || t?.authority, kwList)) {
      results.push({
        id: `tender-${t.id || results.length}`,
        category: "tender",
        categoryLabel: "Licitație Publică",
        title: String(t.title || "Licitație"),
        snippet: `${String(t.buyer || t.authority || "Autoritate contractantă")}${kwList ? ` · ${kwList}` : ""}`,
        meta: t.deadline ? `Termen: ${t.deadline}` : t.source || "Monitor licitații",
        sourceUrl: safePublicHref(t.url),
        actionType: safePublicHref(t.url) ? "open_url" : "export_only",
        actionPayload: safePublicHref(t.url),
      });
      counts.tender++;
    }
  }

  return { query, results, counts };
}

// ───────────────────── Server Backup Export / Safe Merge Restore ─────────────────────

export interface ServerBackupSnapshot {
  exportedAt: string;
  workspace: {
    revision: number;
    updatedAt: string | null;
    stateBase64: string | null;
    docCount: number;
    taskCount: number;
  };
  automationFlows: Array<{
    id: string;
    name: string;
    description: string;
    enabled: boolean;
    trigger: any;
    steps: any[];
  }>;
  tenderKeywords: string[];
  efacturaSummaryCount: number;
  efacturaRecords: Array<Record<string, any>>;
}

export function exportServerBackupSnapshot(): ServerBackupSnapshot {
  const ws = readWorkspaceSnapshot();
  const flows = apAutomationFlowsEngine.listFlows().map((f) => ({
    id: f.id,
    name: f.name,
    description: f.description,
    enabled: Boolean(f.enabled),
    trigger: f.trigger,
    steps: Array.isArray(f.steps) ? f.steps : [],
  }));
  const tStatus = tendersStatus();
  const tenderKeywords = Array.isArray((tStatus as any)?.keywords)
    ? (tStatus as any).keywords.filter((k: any) => typeof k === "string").slice(0, 50)
    : [];
  const efacturaRecords = apEfacturaVault.listRecords().slice(0, 300);

  return {
    exportedAt: new Date().toISOString(),
    workspace: {
      revision: ws.revision,
      updatedAt: ws.updatedAt,
      stateBase64: ws.stateBase64,
      docCount: ws.docs.length,
      taskCount: ws.tasks.length,
    },
    automationFlows: flows,
    tenderKeywords,
    efacturaSummaryCount: efacturaRecords.length,
    efacturaRecords: efacturaRecords.map((r) => ({
      id: r.id,
      invoiceNumber: r.invoiceNumber,
      issueDate: r.issueDate,
      dueDate: r.dueDate,
      currency: r.currency,
      grossTotal: r.grossTotal,
      payableAmount: r.payableAmount,
      supplier: r.supplier?.name,
      customer: r.customer?.name,
    })),
  };
}

export interface RestoreServerResult {
  workspaceMerged: boolean;
  flowsCreated: number;
  flowsSkipped: number;
  keywordsUpdated: number;
  notes: string[];
}

export function restoreServerBackupSnapshot(input: unknown): RestoreServerResult {
  if (!input || typeof input !== "object") {
    throw new Error("Secțiunea de date server din backup lipsește sau este invalidă.");
  }
  const snap = input as Partial<ServerBackupSnapshot>;
  const result: RestoreServerResult = {
    workspaceMerged: false,
    flowsCreated: 0,
    flowsSkipped: 0,
    keywordsUpdated: 0,
    notes: [],
  };

  // 1. Safely merge Knowledge Workspace Yjs CRDT state (zero data loss)
  const incomingB64 = typeof snap.workspace?.stateBase64 === "string" ? snap.workspace.stateBase64.trim() : "";
  if (incomingB64) {
    if (incomingB64.length > 2_800_000) {
      throw new Error("Arhiva Knowledge Workspace depășește limita de siguranță de 2 MB.");
    }
    const existing = readWorkspaceSnapshot();
    const incomingBytes = new Uint8Array(Buffer.from(incomingB64, "base64"));
    const mergedDoc = new Y.Doc();
    try {
      if (existing.stateBase64) {
        const curBytes = new Uint8Array(Buffer.from(existing.stateBase64, "base64"));
        if (curBytes.byteLength > 0) Y.applyUpdate(mergedDoc, curBytes);
      }
      if (incomingBytes.byteLength > 0) {
        Y.applyUpdate(mergedDoc, incomingBytes);
      }
      const nextB64 = Buffer.from(Y.encodeStateAsUpdate(mergedDoc)).toString("base64");
      pkwFile.write(
        JSON.stringify({
          revision: existing.revision + 1,
          updatedAt: new Date().toISOString(),
          stateBase64: nextB64,
        })
      );
      result.workspaceMerged = true;
    } catch {
      throw new Error("Snapshot-ul Knowledge Workspace din backup este corupt și nu a putut fi aplicat.");
    } finally {
      mergedDoc.destroy();
    }
  }

  // 2. Non-destructively merge missing automation flows (capped at 100)
  if (Array.isArray(snap.automationFlows)) {
    const existingNames = new Set(apAutomationFlowsEngine.listFlows().map((f) => f.name.toLowerCase()));
    const existingIds = new Set(apAutomationFlowsEngine.listFlows().map((f) => f.id));
    for (const rawFlow of snap.automationFlows.slice(0, 100)) {
      if (!rawFlow || typeof rawFlow !== "object") continue;
      const id = String((rawFlow as any).id || "");
      const name = String((rawFlow as any).name || "").trim().slice(0, 140);
      if (!name || existingIds.has(id) || existingNames.has(name.toLowerCase())) {
        result.flowsSkipped++;
        continue;
      }
      if (!Array.isArray((rawFlow as any).steps) || (rawFlow as any).steps.length === 0) {
        result.flowsSkipped++;
        continue;
      }
      try {
        apAutomationFlowsEngine.createFlow({
          name,
          description: String((rawFlow as any).description || "").slice(0, 400),
          trigger: (rawFlow as any).trigger || { mode: "manual" },
          steps: (rawFlow as any).steps.slice(0, 15),
          enabled: Boolean((rawFlow as any).enabled ?? true),
        });
        existingNames.add(name.toLowerCase());
        result.flowsCreated++;
      } catch {
        result.flowsSkipped++;
      }
    }
  }

  // 3. Merge tender tracking keywords (capped at 50)
  if (Array.isArray(snap.tenderKeywords) && snap.tenderKeywords.length > 0) {
    const current = Array.isArray((tendersStatus() as any)?.keywords)
      ? ((tendersStatus() as any).keywords as string[])
      : [];
    const merged = Array.from(
      new Set([
        ...current,
        ...snap.tenderKeywords
          .filter((k): k is string => typeof k === "string")
          .map((k) => k.trim().slice(0, 60))
          .filter(Boolean),
      ])
    ).slice(0, 50);
    setTenderKeywords(merged);
    result.keywordsUpdated = merged.length;
  }

  if (Array.isArray(snap.efacturaRecords) && snap.efacturaRecords.length > 0) {
    result.notes.push(
      `Arhiva backup conține ${snap.efacturaRecords.length} sumaruri e-Factura (pentru arhiva fiscală completă XML/PDF păstrează și fișierele originale).`
    );
  }

  return result;
}
