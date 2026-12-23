/**
 * AP AUTOMATION FLOWS — Real Local-First DAG Workflow Engine
 *
 * Connects existing AURA capabilities with zero mock data and zero eval():
 * - Real live BNR, Open-Meteo, portal.just.ro, VIES VAT, and RSS news steps
 * - Real Yjs CRDT writes directly into AP Personal Knowledge Workspace server sync doc
 * - Real optional delivery via AP Connection Manager (Telegram/Slack/Discord/Webhook)
 * - Real AP Nango Adapter health inspection
 * - Enforces AP Cost Guard, prompt-injection screening, and safe template interpolation
 */

import fs from "node:fs";
import * as Y from "yjs";
import { apConnectorUniversal, safeConnectorFetch, type ConnectorId } from "../../server/ap-connector-universal";
import { apNangoAdapter } from "../ap-nango-adapter/ap-nango-adapter.server";
import { defaultBudgetGuard, guardUntrustedContent } from "../../sdk/security-cost-guard";
import { runLiveWcagAudit } from "../ap-open-ecosystem/wcag-auditor.server";
import { searchTedEuTenders } from "../ap-open-ecosystem/eu-ro-monitor.server";
import { runLivePageSpeedInsights } from "../ap-google-expansion/web-vitals-analytics.server";
import { runGroundedWebResearch } from "../ap-google-expansion/google-research.server";
import type {
  AutomationFlow,
  AutomationFlowRunLog,
  FlowActionType,
  FlowSchedulePreset,
  FlowStepConfig,
  FlowStepExecutionLog,
  FlowTriggerType,
} from "./contracts";
import type { WorkspaceDocument, WorkspaceTask } from "../ap-knowledge-workspace/contracts";
import { durableFile } from "../../lib/durable-data.server";
import { pkwFile } from "../ap-knowledge-workspace/pkw-file.server";

const MAX_STEPS_PER_FLOW = 10;
const MAX_RUN_LOGS = 50;

interface PersistedFlowsState {
  schemaVersion: "APS-FLOWS-v1";
  flows: AutomationFlow[];
  offeredStarters?: string[];
  runs: AutomationFlowRunLog[];
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getScheduleIntervalMs(preset?: FlowSchedulePreset): number {
  switch (preset) {
    case "every_15m":
      return 15 * 60_000;
    case "hourly":
      return 60 * 60_000;
    case "daily_0900":
      return 24 * 60 * 60_000;
    case "weekly_monday":
      return 7 * 24 * 60 * 60_000;
    default:
      return 24 * 60 * 60_000;
  }
}

/**
 * Safe regex template interpolation (`{{trigger.text}}`, `{{last.summary}}`, `{{steps.s1.summary}}`, `{{now.date}}`).
 * Zero eval(), zero Function().
 */
function interpolateTemplate(
  template: string,
  context: {
    flowName: string;
    triggerText: string;
    lastSummary: string;
    stepsById: Record<string, { summary: string; data?: Record<string, unknown> }>;
  }
): string {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 5);

  return String(template || "").replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (_match, expr: string) => {
    if (expr === "now.date") return dateStr;
    if (expr === "now.time") return timeStr;
    if (expr === "now.iso") return now.toISOString();
    if (expr === "flow.name") return context.flowName;
    if (expr === "trigger.text") return context.triggerText;
    if (expr === "last.summary") return context.lastSummary;

    const parts = expr.split(".");
    if (parts[0] === "steps" && parts[1]) {
      const stepEntry = context.stepsById[parts[1]];
      if (!stepEntry) return "";
      if (parts[2] === "summary") return stepEntry.summary;
      if (parts[2] && stepEntry.data && parts[2] in stepEntry.data) {
        return String(stepEntry.data[parts[2]] ?? "");
      }
    }
    return "";
  });
}

function createStarterFlows(): AutomationFlow[] {
  const now = new Date().toISOString();
  return [
    {
      id: "flow-daily-ro-briefing",
      name: "Briefing Zilnic România (BNR + Vreme + Știri → Workspace)",
      description:
        "Preia cursul oficial BNR, vremea live Open-Meteo și ultimele știri economice (0 chei API), apoi creează automat un document briefing în AP Personal Knowledge Workspace.",
      enabled: true,
      trigger: { type: "manual" },
      steps: [
        {
          id: "bnr",
          name: "Curs oficial BNR",
          action: "public_api_bnr_rates",
          params: { currencies: "EUR,USD,GBP" },
        },
        {
          id: "meteo",
          name: "Vreme live București",
          action: "public_api_weather",
          params: { city: "București", lat: "44.4268", lon: "26.1025" },
        },
        {
          id: "stiri",
          name: "Titluri Profit.ro",
          action: "public_api_news_ro",
          params: { source: "profit_ro", limit: "3" },
        },
        {
          id: "doc",
          name: "Salvează briefing în Knowledge Workspace",
          action: "workspace_create_note",
          params: {
            title: "Briefing Zilnic România {{now.date}}",
            space: "profesional",
            content:
              "Curs BNR: {{steps.bnr.summary}}\n\nVreme: {{steps.meteo.summary}}\n\nȘtiri economice:\n{{steps.stiri.summary}}",
          },
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunStatus: null,
      runCount: 0,
    },
    {
      id: "flow-voice-urgent-capture",
      name: "Captură Vocală „Urgent” → Document + Sarcină Prioritară",
      description:
        "La detectarea cuvântului „urgent” într-o comandă vocală, salvează nota și creează automat o sarcină cu prioritate ridicată în Knowledge Workspace (și notifică Telegram dacă e configurat).",
      enabled: true,
      trigger: { type: "voice_keyword", voiceKeyword: "urgent" },
      steps: [
        {
          id: "cond",
          name: "Verifică prezența cuvântului urgent",
          action: "condition_filter",
          params: { field: "{{trigger.text}}", operator: "contains", expected: "urgent" },
        },
        {
          id: "note",
          name: "Documentează urgența în Workspace",
          action: "workspace_create_note",
          params: {
            title: "Urgență capturată {{now.date}} {{now.time}}",
            space: "profesional",
            content: "Captură automată din flux vocal: {{trigger.text}}",
          },
        },
        {
          id: "task",
          name: "Creează sarcină prioritară",
          action: "workspace_create_task",
          params: {
            title: "URGENT: {{trigger.text}}",
            space: "profesional",
            priority: "ridicată",
          },
        },
        {
          id: "notify",
          name: "Notifică Telegram (opțional)",
          action: "connector_notify",
          params: {
            connectorId: "telegram",
            message: "AURA Urgență: {{trigger.text}}",
          },
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunStatus: null,
      runCount: 0,
    },
    {
      id: "flow-portal-just-watch",
      name: "Verificare Dosare Instanțe (portal.just.ro → Workspace)",
      description:
        "Interoghează real Portalul Instanțelor din România și salvează rezultatele găsite în Knowledge Workspace.",
      enabled: false,
      trigger: { type: "schedule", schedulePreset: "daily_0900" },
      steps: [
        {
          id: "just",
          name: "Interogare portal.just.ro",
          action: "public_api_portal_just",
          params: { partyName: "PRIMARIA" },
        },
        {
          id: "doc_just",
          name: "Salvează raport dosare în Workspace",
          action: "workspace_create_note",
          params: {
            title: "Raport Portal Instanțe {{now.date}}",
            space: "profesional",
            content: "{{steps.just.summary}}",
          },
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunStatus: null,
      runCount: 0,
    },
    {
      id: "flow-eu-ro-tenders-briefing",
      name: "Monitor Licitații EU/RO + Curs BNR → Knowledge Workspace",
      description:
        "Rețetă 1-Click (0 €): verifică licitațiile europene TED pentru România și cursul BNR, apoi salvează automat rezumatul în Knowledge Workspace.",
      enabled: true,
      trigger: { type: "manual" },
      steps: [
        {
          id: "ted",
          name: "Licitații TED Europa (ROU)",
          action: "ted_eu_tenders",
          params: { keyword: "accessibility", countryCode: "ROU", limit: "5" },
        },
        {
          id: "bnr",
          name: "Curs oficial EUR/RON BNR",
          action: "public_api_bnr_rates",
          params: { currencies: "EUR,USD" },
        },
        {
          id: "doc_ted",
          name: "Salvează raport licitații în Workspace",
          action: "workspace_create_note",
          params: {
            title: "Monitor Licitații EU/RO {{now.date}}",
            space: "profesional",
            content: "Curs BNR: {{steps.bnr.summary}}\n\nLicitații TED:\n{{steps.ted.summary}}",
          },
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunStatus: null,
      runCount: 0,
    },
    {
      id: "flow-site-wcag-vitals-monitor",
      name: "Audit Complet Site Client (WCAG 2.2 + Core Web Vitals → Workspace)",
      description:
        "Rețetă 1-Click (0 €): rulează auditul live WCAG 2.2 AA și auditul Core Web Vitals pe un site public HTTPS, apoi creează raportul și o sarcină de urmărire.",
      enabled: true,
      trigger: { type: "manual" },
      steps: [
        {
          id: "wcag",
          name: "Audit live WCAG 2.2 AA",
          action: "wcag_site_audit",
          params: { url: "https://example.com" },
        },
        {
          id: "vitals",
          name: "Audit Core Web Vitals & SEO",
          action: "web_vitals_audit",
          params: { url: "https://example.com", strategy: "mobile" },
        },
        {
          id: "doc_audit",
          name: "Salvează raport combinat în Workspace",
          action: "workspace_create_note",
          params: {
            title: "Audit Complet Site {{now.date}}",
            space: "profesional",
            content: "WCAG 2.2 AA:\n{{steps.wcag.summary}}\n\nCore Web Vitals:\n{{steps.vitals.summary}}",
          },
        },
        {
          id: "task_audit",
          name: "Creează sarcină revizuire audit",
          action: "workspace_create_task",
          params: {
            title: "Revizuiește raportul WCAG + Web Vitals ({{now.date}})",
            space: "profesional",
            priority: "medie",
          },
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunStatus: null,
      runCount: 0,
    },
  ];
}

/**
 * Writes a real document or task directly into the shared Yjs CRDT server snapshot
 * so AP Personal Knowledge Workspace picks it up conflict-free on sync!
 */
function mutateSharedWorkspaceYjs(
  mutator: (maps: {
    docsMap: Y.Map<string>;
    tasksMap: Y.Map<string>;
    nodesMap: Y.Map<string>;
  }) => string
): string {
  const ydoc = new Y.Doc();
  let prevRevision = 0;

  try {
    if (fs.existsSync(pkwFile.path)) {
      const existing = JSON.parse(fs.readFileSync(pkwFile.path, "utf-8"));
      prevRevision = Number(existing?.revision || 0);
      if (typeof existing?.stateBase64 === "string" && existing.stateBase64.length > 0) {
        Y.applyUpdate(ydoc, new Uint8Array(Buffer.from(existing.stateBase64, "base64")));
      }
    }
  } catch {
    // Start fresh Yjs state if file does not exist yet
  }

  const docsMap = ydoc.getMap<string>("pkw_documents");
  const tasksMap = ydoc.getMap<string>("pkw_tasks");
  const nodesMap = ydoc.getMap<string>("pkw_concept_nodes");

  let createdId = "";
  ydoc.transact(() => {
    createdId = mutator({ docsMap, tasksMap, nodesMap });
  });

  const mergedBytes = Y.encodeStateAsUpdate(ydoc);
  const stateBase64 = Buffer.from(mergedBytes).toString("base64");
  ydoc.destroy();

  pkwFile.write(
    JSON.stringify(
      {
        schemaVersion: "APS-PKW-YJS-v1",
        updatedAt: new Date().toISOString(),
        revision: prevRevision + 1,
        stateBase64,
      },
      null,
      2
    )
  );

  return createdId;
}

export class APAutomationFlowsEngine {
  private flows: AutomationFlow[] = [];
  private runs: AutomationFlowRunLog[] = [];
  private schedulerTimer: NodeJS.Timeout | null = null;

  private readonly file = durableFile("ap-automation-flows.json", { reload: () => this.loadState() });

  constructor() {
    this.loadState();
  }

  private loadState(): void {
    try {
      if (fs.existsSync(this.file.path)) {
        const parsed = JSON.parse(fs.readFileSync(this.file.path, "utf-8")) as Partial<PersistedFlowsState>;
        if (Array.isArray(parsed.flows)) {
          this.flows = parsed.flows;
          // Un flux gata făcut se adaugă o singură dată: dacă l-ai șters, nu mai revine.
          const seen = new Set([...(parsed.offeredStarters || []), ...this.flows.map((f) => f.id)]);
          this.flows.push(...createStarterFlows().filter((s) => !seen.has(s.id)));
          this.runs = Array.isArray(parsed.runs) ? parsed.runs.slice(0, MAX_RUN_LOGS) : [];
          return;
        }
      }
    } catch {
      // Fall through to starter flows
    }
    this.flows = createStarterFlows();
    this.runs = [];
  }

  private saveState(): void {
    try {
      const payload: PersistedFlowsState = {
        schemaVersion: "APS-FLOWS-v1",
        flows: this.flows,
        offeredStarters: createStarterFlows().map((f) => f.id),
        runs: this.runs.slice(0, MAX_RUN_LOGS),
      };
      this.file.write(JSON.stringify(payload, null, 2));
    } catch {
      // Non-blocking persistence failure
    }
  }

  public startScheduler(): void {
    if (this.schedulerTimer) return;
    this.schedulerTimer = setInterval(() => {
      const now = Date.now();
      for (const flow of this.flows) {
        if (!flow.enabled || flow.trigger.type !== "schedule") continue;
        const interval = getScheduleIntervalMs(flow.trigger.schedulePreset);
        const lastMs = flow.lastRunAt ? Date.parse(flow.lastRunAt) : 0;
        if (!lastMs || now - lastMs >= interval) {
          this.runFlow(flow.id, { triggerSource: "schedule", triggerText: "Execuție programată" }).catch(() => {
            // logged inside run history
          });
        }
      }
    }, 60_000);
    if (typeof this.schedulerTimer.unref === "function") {
      this.schedulerTimer.unref();
    }
  }

  public stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  public listFlows(): AutomationFlow[] {
    return this.flows;
  }

  public listRuns(limit = 20): AutomationFlowRunLog[] {
    return this.runs.slice(0, Math.min(MAX_RUN_LOGS, limit));
  }

  public getFlow(id: string): AutomationFlow | undefined {
    return this.flows.find((f) => f.id === id);
  }

  public createFlow(input: {
    name: string;
    description?: string;
    enabled?: boolean;
    trigger: AutomationFlow["trigger"];
    steps: FlowStepConfig[];
  }): AutomationFlow {
    const now = new Date().toISOString();
    const safeSteps = (input.steps || []).slice(0, MAX_STEPS_PER_FLOW).map((s, idx) => ({
      id: (s.id || `s${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32),
      name: String(s.name || `Pas ${idx + 1}`).trim().slice(0, 100),
      action: s.action,
      params: typeof s.params === "object" && s.params ? s.params : {},
    }));

    const flow: AutomationFlow = {
      id: createId("flow"),
      name: String(input.name || "Flux nou").trim().slice(0, 120),
      description: String(input.description || "").trim().slice(0, 300),
      enabled: input.enabled ?? true,
      trigger: input.trigger || { type: "manual" },
      steps: safeSteps,
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunStatus: null,
      runCount: 0,
    };

    this.flows = [flow, ...this.flows];
    this.saveState();
    return flow;
  }

  public updateFlow(
    id: string,
    patch: Partial<Pick<AutomationFlow, "name" | "description" | "enabled" | "trigger" | "steps">>
  ): AutomationFlow | null {
    const idx = this.flows.findIndex((f) => f.id === id);
    if (idx < 0) return null;
    const current = this.flows[idx]!;
    const updated: AutomationFlow = {
      ...current,
      ...(patch.name !== undefined ? { name: String(patch.name).trim().slice(0, 120) } : {}),
      ...(patch.description !== undefined ? { description: String(patch.description).trim().slice(0, 300) } : {}),
      ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
      ...(patch.trigger !== undefined ? { trigger: patch.trigger } : {}),
      ...(patch.steps !== undefined ? { steps: patch.steps.slice(0, MAX_STEPS_PER_FLOW) } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.flows[idx] = updated;
    this.saveState();
    return updated;
  }

  public deleteFlow(id: string): boolean {
    const prevLen = this.flows.length;
    this.flows = this.flows.filter((f) => f.id !== id);
    if (this.flows.length !== prevLen) {
      this.saveState();
      return true;
    }
    return false;
  }

  public getCostGuardSummary() {
    const snap = defaultBudgetGuard.getSnapshot();
    return {
      active: true,
      dailySpentEur: Number(snap.dailySpentEur.toFixed(4)),
      monthlySpentEur: Number(snap.monthlySpentEur.toFixed(4)),
      remainingDailyEur: Number(snap.remainingDailyEur.toFixed(4)),
      remainingMonthlyEur: Number(snap.remainingMonthlyEur.toFixed(4)),
      withinBudget: snap.remainingDailyEur >= 0 && snap.remainingMonthlyEur >= 0,
    };
  }

  public async runVoiceTrigger(spokenText: string): Promise<AutomationFlowRunLog[]> {
    const safeText = guardUntrustedContent(spokenText).safeText.trim();
    const normText = safeText.toLowerCase();
    const matching = this.flows.filter(
      (f) =>
        f.enabled &&
        f.trigger.type === "voice_keyword" &&
        f.trigger.voiceKeyword &&
        normText.includes(f.trigger.voiceKeyword.toLowerCase())
    );

    const results: AutomationFlowRunLog[] = [];
    for (const flow of matching) {
      const log = await this.runFlow(flow.id, {
        triggerSource: "voice_keyword",
        triggerText: safeText,
      });
      if (log) results.push(log);
    }
    return results;
  }

  public async runFlow(
    flowId: string,
    options?: { triggerSource?: FlowTriggerType; triggerText?: string }
  ): Promise<AutomationFlowRunLog | null> {
    const flow = this.getFlow(flowId);
    if (!flow) return null;

    const startedAt = new Date().toISOString();
    const tStart = performance.now();
    const triggerSource = options?.triggerSource || "manual";
    const triggerText = guardUntrustedContent(options?.triggerText || "").safeText.trim();

    const costGuard = this.getCostGuardSummary();
    if (!costGuard.withinBudget) {
      const blockedRun: AutomationFlowRunLog = {
        runId: createId("run"),
        flowId: flow.id,
        flowName: flow.name,
        triggerSource,
        startedAt,
        finishedAt: new Date().toISOString(),
        durationMs: 0,
        status: "skipped",
        steps: [
          {
            stepId: "cost-guard",
            stepName: "AP Cost Guard",
            action: "condition_filter",
            status: "skipped",
            durationMs: 0,
            summary: "Execuția a fost oprită de AP Cost Guard (buget autorizat epuizat).",
          },
        ],
      };
      this.recordRun(flow, blockedRun);
      return blockedRun;
    }

    const stepLogs: FlowStepExecutionLog[] = [];
    const stepsById: Record<string, { summary: string; data?: Record<string, unknown> }> = {};
    let lastSummary = triggerText || `Flux „${flow.name}” inițiat.`;
    let createdWorkspaceDocId: string | null = null;
    let createdWorkspaceTaskId: string | null = null;
    let hadError = false;
    let hadSkipped = false;

    for (const step of flow.steps.slice(0, MAX_STEPS_PER_FLOW)) {
      const stepT0 = performance.now();
      const resolvedParams: Record<string, string> = {};
      for (const [k, v] of Object.entries(step.params || {})) {
        resolvedParams[k] = interpolateTemplate(String(v ?? ""), {
          flowName: flow.name,
          triggerText,
          lastSummary,
          stepsById,
        });
      }

      try {
        const res = await this.executeStep(step.action, resolvedParams);
        const durationMs = Number((performance.now() - stepT0).toFixed(1));
        stepLogs.push({
          stepId: step.id,
          stepName: step.name,
          action: step.action,
          status: res.status,
          durationMs,
          summary: res.summary,
          data: res.data,
        });
        stepsById[step.id] = { summary: res.summary, data: res.data };
        lastSummary = res.summary;

        if (res.createdDocId) createdWorkspaceDocId = res.createdDocId;
        if (res.createdTaskId) createdWorkspaceTaskId = res.createdTaskId;
        if (res.status === "skipped") hadSkipped = true;
        if (res.status === "error") hadError = true;
        if (res.status === "stopped_by_condition") break;
      } catch (err: any) {
        const durationMs = Number((performance.now() - stepT0).toFixed(1));
        hadError = true;
        const msg = err?.message || "Eroare execuție pas.";
        stepLogs.push({
          stepId: step.id,
          stepName: step.name,
          action: step.action,
          status: "error",
          durationMs,
          summary: msg,
        });
        stepsById[step.id] = { summary: msg };
      }
    }

    const totalMs = Number((performance.now() - tStart).toFixed(1));
    const overallStatus: AutomationFlowRunLog["status"] = hadError
      ? stepLogs.some((s) => s.status === "success")
        ? "partial"
        : "error"
      : stepLogs.every((s) => s.status === "skipped" || s.status === "stopped_by_condition")
      ? "skipped"
      : hadSkipped
      ? "partial"
      : "success";

    const runLog: AutomationFlowRunLog = {
      runId: createId("run"),
      flowId: flow.id,
      flowName: flow.name,
      triggerSource,
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: totalMs,
      status: overallStatus,
      steps: stepLogs,
      createdWorkspaceDocId,
      createdWorkspaceTaskId,
    };

    this.recordRun(flow, runLog);
    return runLog;
  }

  private recordRun(flow: AutomationFlow, runLog: AutomationFlowRunLog): void {
    flow.lastRunAt = runLog.finishedAt;
    flow.lastRunStatus = runLog.status;
    flow.runCount = (flow.runCount || 0) + 1;
    flow.updatedAt = runLog.finishedAt;
    this.runs = [runLog, ...this.runs].slice(0, MAX_RUN_LOGS);
    this.saveState();
  }

  private async executeStep(
    action: FlowActionType,
    params: Record<string, string>
  ): Promise<{
    status: FlowStepExecutionLog["status"];
    summary: string;
    data?: Record<string, unknown>;
    createdDocId?: string;
    createdTaskId?: string;
  }> {
    switch (action) {
      case "public_api_bnr_rates": {
        const wanted = (params.currencies || "EUR,USD,GBP")
          .toUpperCase()
          .split(/[,\s]+/)
          .filter(Boolean);
        const resp = await safeConnectorFetch("https://curs.bnr.ro/nbrfxrates.xml", { method: "GET" });
        if (!resp.ok) {
          return { status: "error", summary: `BNR a returnat HTTP ${resp.status}.` };
        }
        const xml = await resp.text();
        const dateMatch = xml.match(/<Cube\s+date="([^"]+)"/i);
        const rates: Record<string, number> = {};
        const regex = /<Rate\s+currency="([A-Z]{3})"(?:\s+multiplier="(\d+)")?>([0-9.]+)<\/Rate>/g;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(xml)) !== null) {
          const cur = m[1]!;
          const mult = m[2] ? Number.parseInt(m[2], 10) : 1;
          const val = Number.parseFloat(m[3]!);
          if (wanted.includes(cur) && Number.isFinite(val)) {
            rates[cur] = Number((val / mult).toFixed(4));
          }
        }
        const summary =
          Object.entries(rates)
            .map(([c, v]) => `1 ${c} = ${v} RON`)
            .join(" · ") || "Nu s-au extras cotații BNR.";
        return {
          status: "success",
          summary: `${summary} (${dateMatch?.[1] || "azi"})`,
          data: { date: dateMatch?.[1] || "", ...rates },
        };
      }

      case "public_api_weather": {
        const city = params.city || "București";
        const lat = Number.parseFloat(params.lat || "44.4268") || 44.4268;
        const lon = Number.parseFloat(params.lon || "26.1025") || 26.1025;
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,relative_humidity_2m&timezone=Europe/Bucharest`;
        const resp = await safeConnectorFetch(url, { method: "GET" });
        if (!resp.ok) {
          return { status: "error", summary: `Open-Meteo a returnat HTTP ${resp.status}.` };
        }
        const json = (await resp.json()) as any;
        const cur = json?.current || {};
        const temp = cur.temperature_2m ?? "?";
        const wind = cur.wind_speed_10m ?? "?";
        const hum = cur.relative_humidity_2m ?? "?";
        return {
          status: "success",
          summary: `${city}: ${temp}°C, vânt ${wind} km/h, umiditate ${hum}%`,
          data: { city, temperature: temp, windSpeed: wind, humidity: hum },
        };
      }

      case "public_api_portal_just": {
        const party = (params.partyName || "").trim();
        if (party.length < 3) {
          return { status: "skipped", summary: "Numele părții pentru portal.just.ro are mai puțin de 3 caractere." };
        }
        const escaped = party
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        const soapBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CautareDosare xmlns="portalquery.just.ro">
      <numeParte>${escaped}</numeParte>
    </CautareDosare>
  </soap:Body>
</soap:Envelope>`;
        const resp = await safeConnectorFetch("http://portalquery.just.ro/query.asmx", {
          method: "POST",
          headers: {
            "Content-Type": "text/xml; charset=utf-8",
            SOAPAction: "portalquery.just.ro/CautareDosare",
          },
          body: soapBody,
        });
        if (!resp.ok) {
          return { status: "error", summary: `portal.just.ro a returnat HTTP ${resp.status}.` };
        }
        const xml = await resp.text();
        const numbers = Array.from(xml.matchAll(/<numar>([^<]+)<\/numar>/g)).map((m) => m[1]!);
        return {
          status: "success",
          summary:
            numbers.length > 0
              ? `Găsite ${numbers.length} dosare pentru „${party}”: ${numbers.slice(0, 5).join(", ")}`
              : `Nu au fost găsite dosare publice pe portal.just.ro pentru „${party}”.`,
          data: { count: numbers.length, sample: numbers.slice(0, 5) },
        };
      }

      case "public_api_vies_vat": {
        const countryCode = (params.countryCode || "RO").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);
        const vatNumber = (params.vatNumber || "").replace(/\D/g, "").slice(0, 15);
        if (!vatNumber) {
          return { status: "skipped", summary: "Lipsește codul TVA/CUI pentru verificarea VIES." };
        }
        const resp = await safeConnectorFetch(
          "https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ countryCode, vatNumber }),
          }
        );
        if (!resp.ok) {
          return { status: "error", summary: `VIES a returnat HTTP ${resp.status}.` };
        }
        const data = (await resp.json()) as any;
        return {
          status: "success",
          summary: `${countryCode}${vatNumber}: ${data.valid ? "VALID TVA UE" : "NEVALID TVA UE"}${data.name ? ` — ${data.name}` : ""}`,
          data: { valid: Boolean(data.valid), name: data.name || "", address: data.address || "" },
        };
      }

      case "public_api_news_ro": {
        const source = params.source || "profit_ro";
        const limit = Math.max(1, Math.min(8, Number.parseInt(params.limit || "5", 10) || 5));
        const feedUrl =
          source === "hacker_news"
            ? "https://hnrss.org/frontpage"
            : "https://www.profit.ro/rss";
        const resp = await safeConnectorFetch(feedUrl, { method: "GET" });
        if (!resp.ok) {
          return { status: "error", summary: `Fluxul RSS (${source}) a returnat HTTP ${resp.status}.` };
        }
        const xml = await resp.text();
        const items = Array.from(xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi))
          .map((m) => m[1]!.trim())
          .filter(Boolean)
          .slice(0, limit);
        return {
          status: "success",
          summary: items.length > 0 ? items.map((t, i) => `${i + 1}. ${t}`).join("\n") : "Niciun titlu găsit.",
          data: { count: items.length, headlines: items },
        };
      }

      case "ted_eu_tenders": {
        const keyword = (params.keyword || "accessibility").trim();
        const countryCode = (params.countryCode || "ROU").trim().toUpperCase();
        const limit = Math.max(1, Math.min(8, Number.parseInt(params.limit || "5", 10) || 5));
        const res = await searchTedEuTenders({ keyword, countryCode, limit });
        const summary =
          res.tenders.length > 0
            ? res.tenders
                .map((t, i) => `${i + 1}. ${t.title} (${t.buyerName || countryCode})`)
                .join("\n")
            : `Nicio licitație TED activă găsită pentru „${keyword}” (${countryCode}).`;
        return {
          status: "success",
          summary,
          data: { count: res.tenders.length, keyword, countryCode },
        };
      }

      case "wcag_site_audit": {
        const target = (params.url || "https://example.com").trim();
        const report = await runLiveWcagAudit(target);
        return {
          status: "success",
          summary: `${report.finalHost}: Scor ${report.score}/100 (${report.grade}) · ${report.summary.passed} trecute, ${report.summary.failed} eșuate (${report.summary.critical} critice).`,
          data: { url: report.url, score: report.score, grade: report.grade },
        };
      }

      case "web_vitals_audit": {
        const target = (params.url || "https://example.com").trim();
        const strategy = params.strategy === "desktop" ? "desktop" : "mobile";
        const report = await runLivePageSpeedInsights({ url: target, strategy, includeWcagCorrelation: false });
        return {
          status: "success",
          summary: `${report.finalUrl} (${strategy}): Performanță ${report.scores.performance ?? "N/A"}/100 · Accesibilitate ${report.scores.accessibility ?? "N/A"}/100 · SEO ${report.scores.seo ?? "N/A"}/100.`,
          data: { url: report.finalUrl, scores: report.scores },
        };
      }

      case "google_grounded_research": {
        const query = (params.query || "").trim();
        if (!query) {
          return { status: "skipped", summary: "Lipsește tema de cercetare." };
        }
        const res = await runGroundedWebResearch({ query, depth: "concis" });
        return {
          status: "success",
          summary: res.answer.slice(0, 700),
          data: { citationsCount: res.citations.length },
        };
      }

      case "condition_filter": {
        const field = String(params.field || "");
        const expected = String(params.expected || "");
        const op = params.operator || "contains";
        let passed = false;
        if (op === "contains") passed = field.toLowerCase().includes(expected.toLowerCase());
        else if (op === "not_contains") passed = !field.toLowerCase().includes(expected.toLowerCase());
        else if (op === "equals") passed = field.trim().toLowerCase() === expected.trim().toLowerCase();
        else if (op === "greater_than") passed = Number(field) > Number(expected);
        else if (op === "less_than") passed = Number(field) < Number(expected);

        if (!passed) {
          return {
            status: "stopped_by_condition",
            summary: `Condiția (${op} „${expected}”) nu a fost îndeplinită — flux oprit controlat.`,
            data: { passed: false },
          };
        }
        return {
          status: "success",
          summary: `Condiția (${op} „${expected}”) a fost validată.`,
          data: { passed: true },
        };
      }

      case "workspace_create_note": {
        const now = new Date().toISOString();
        const title = (params.title || `Raport Automat ${now.slice(0, 10)}`).trim().slice(0, 140);
        const space = params.space === "personal" ? "personal" : "profesional";
        const content = (params.content || "").trim() || "Document creat de AP Automation Flows.";
        const docId = mutateSharedWorkspaceYjs(({ docsMap, nodesMap }) => {
          const id = createId("doc");
          const doc: WorkspaceDocument = {
            id,
            title,
            space,
            projectId: null,
            tags: ["automation-flow"],
            linkedDocIds: [],
            createdAt: now,
            updatedAt: now,
            blocks: [
              {
                id: createId("blk"),
                type: "paragraph",
                text: content,
                createdAt: now,
                source: "manual",
              },
            ],
          };
          docsMap.set(id, JSON.stringify(doc));
          nodesMap.set(
            `node-${id}`,
            JSON.stringify({
              id: `node-${id}`,
              label: title,
              kind: "document",
              refId: id,
              space,
              x: 140 + (nodesMap.size % 4) * 190,
              y: 100 + Math.floor(nodesMap.size / 4) * 130,
              summary: content.slice(0, 110),
            })
          );
          return id;
        });
        return {
          status: "success",
          summary: `Document creat în Knowledge Workspace: „${title}”`,
          data: { documentId: docId, title, space },
          createdDocId: docId,
        };
      }

      case "workspace_create_task": {
        const now = new Date().toISOString();
        const title = (params.title || "Sarcină automată").trim().slice(0, 180);
        const space = params.space === "personal" ? "personal" : "profesional";
        const priority =
          params.priority === "ridicată" || params.priority === "scăzută" ? params.priority : "medie";
        const taskId = mutateSharedWorkspaceYjs(({ tasksMap }) => {
          const id = createId("task");
          const task: WorkspaceTask = {
            id,
            title,
            projectId: null,
            documentId: null,
            space,
            priority,
            status: "de_facut",
            dueDate: now.slice(0, 10),
            source: "manual",
            createdAt: now,
            updatedAt: now,
          };
          tasksMap.set(id, JSON.stringify(task));
          return id;
        });
        return {
          status: "success",
          summary: `Sarcină creată în Knowledge Workspace: „${title}” (prioritate ${priority})`,
          data: { taskId, title, priority },
          createdTaskId: taskId,
        };
      }

      case "connector_notify": {
        const connectorId = (params.connectorId || "telegram") as ConnectorId;
        const message = (params.message || "Notificare AP Automation Flows").slice(0, 1200);
        const view = apConnectorUniversal.getConnectorView(connectorId);
        if (!view || !view.configured) {
          return {
            status: "skipped",
            summary: `Conectorul „${connectorId}” este neconfigurat (opțional) — notificare omisă fără eroare.`,
            data: { connectorId, state: "neconfigurat" },
          };
        }
        if (!view.enabled) {
          return {
            status: "skipped",
            summary: `Conectorul „${connectorId}” este dezactivat de utilizator — notificare omisă.`,
            data: { connectorId, state: "indisponibil" },
          };
        }

        if (connectorId === "telegram") {
          const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
          const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
          if (!token || !chatId) {
            return { status: "skipped", summary: "Telegram neconfigurat pe server." };
          }
          const resp = await safeConnectorFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text: message }),
          });
          if (!resp.ok) {
            return { status: "error", summary: `Telegram API a returnat HTTP ${resp.status}.` };
          }
          return { status: "success", summary: "Notificare trimisă real prin Telegram." };
        }

        if (connectorId === "slack" || connectorId === "discord" || connectorId === "automation_webhook") {
          const webhookUrl =
            connectorId === "slack"
              ? process.env.SLACK_WEBHOOK_URL?.trim()
              : connectorId === "discord"
              ? process.env.DISCORD_WEBHOOK_URL?.trim()
              : process.env.AUTOMATION_WEBHOOK_URL?.trim();
          if (!webhookUrl) {
            return { status: "skipped", summary: `Webhook-ul pentru ${connectorId} nu este configurat.` };
          }
          const payload =
            connectorId === "discord"
              ? { content: message }
              : { text: message, source: "AURA AP Automation Flows" };
          const resp = await safeConnectorFetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (!resp.ok) {
            return { status: "error", summary: `${connectorId} webhook a returnat HTTP ${resp.status}.` };
          }
          return { status: "success", summary: `Notificare trimisă real prin ${connectorId}.` };
        }

        return {
          status: "skipped",
          summary: `Conectorul „${connectorId}” nu suportă expediere directă din acest pas.`,
        };
      }

      case "nango_health_check": {
        const status = apNangoAdapter.getStatusSummary();
        return {
          status: "success",
          summary: `AP Nango Adapter: stare reală „${status.state}” (AURA neblocat).`,
          data: { state: status.state, configured: status.configured },
        };
      }

      default:
        return { status: "error", summary: `Acțiune necunoscută: ${String(action)}` };
    }
  }
}

export const apAutomationFlowsEngine = new APAutomationFlowsEngine();
apAutomationFlowsEngine.startScheduler();
