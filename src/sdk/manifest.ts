import { NATIVE_VOICE_ADAPTER_SPECS } from "./voice-adapters";

export interface SdkDependencyLicenseAudit {
  package: string;
  license: string;
  commercialReady: boolean;
  scope: "runtime" | "dev" | "native-optional";
}

export const AP_DEPENDENCY_LICENSE_AUDIT: SdkDependencyLicenseAudit[] = [
  { package: "@google/genai", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "express", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "react / react-dom", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "ws", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "tesseract.js", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "ppu-paddle-ocr", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "PaddleOCR PP-OCRv6 (modele)", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "jspdf", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "xstate", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "rxdb (core OSS)", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "firebase", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "lucide-react", license: "ISC", commercialReady: true, scope: "runtime" },
  { package: "sherpa-onnx", license: "Apache-2.0", commercialReady: true, scope: "native-optional" },
  { package: "silero-vad", license: "MIT", commercialReady: true, scope: "native-optional" },
  { package: "whisper.cpp", license: "MIT", commercialReady: true, scope: "native-optional" },
  { package: "@nangohq/node", license: "Elastic-2.0 (self-hosted/internal OK; no managed iPaaS resale)", commercialReady: false, scope: "runtime" },
  { package: "@nangohq/frontend", license: "Elastic-2.0 (self-hosted/internal OK; no managed iPaaS resale)", commercialReady: false, scope: "runtime" },
  { package: "yjs", license: "MIT (AFFiNE/BlockSuite CRDT core)", commercialReady: true, scope: "runtime" },
  { package: "y-indexeddb", license: "MIT (Local-first browser CRDT persistence)", commercialReady: true, scope: "runtime" },
];

export interface CodeAuditFinding {
  ruleId: string;
  severity: "warning" | "critical";
  message: string;
}

/**
 * Lightweight static code & security hygiene checker (Coding Intelligence helper).
 */
export function auditCodeSnippet(code: string): {
  passed: boolean;
  findings: CodeAuditFinding[];
} {
  const findings: CodeAuditFinding[] = [];
  if (/\beval\s*\(|new\s+Function\s*\(/.test(code)) {
    findings.push({
      ruleId: "NO_DYNAMIC_EVAL",
      severity: "critical",
      message: "Evită eval() / new Function() din motive de securitate.",
    });
  }
  if (/dangerouslySetInnerHTML\s*=/.test(code)) {
    findings.push({
      ruleId: "NO_RAW_HTML_INJECTION",
      severity: "critical",
      message: "Folosește legări sigure de framework în loc de dangerouslySetInnerHTML.",
    });
  }
  if (/AIza[0-9A-Za-z\-_]{30,}/.test(code) || /sk-[0-9A-Za-z]{20,}/.test(code)) {
    findings.push({
      ruleId: "NO_HARDCODED_SECRETS",
      severity: "critical",
      message: "Cheie API detectată în cod; mută secretul în variabile de mediu pe server.",
    });
  }
  if (/<img\b(?![^>]*\balt=)[^>]*>/i.test(code)) {
    findings.push({
      ruleId: "A11Y_IMG_ALT",
      severity: "warning",
      message: "Imagine fără atribut alt (cerință AccessPower Standard / WCAG).",
    });
  }
  return {
    passed: findings.filter((f) => f.severity === "critical").length === 0,
    findings,
  };
}

export const AP_INTELLIGENCE_SDK_MANIFEST = {
  name: "ap-intelligence-sdk",
  version: "1.0.0",
  architecture: "Headless Clean-Room TypeScript SDK (Model-Independent, Local-First)",
  commercialReady: true,
  modules: [
    "recovery (CircuitBreaker, Retry/Backoff, LoopDetector, TaskCheckpointStore)",
    "security-cost-guard (Prompt-Injection Sanitizer, CostBudgetGuard, PermissionMandate)",
    "hybrid-router (LocalDeterministic, LocalLLM Ollama/llama.cpp, OpenAI-Compatible, Gemini)",
    "knowledge-engine (LocalVectorIndex Cosine Top-K RAG, Epistemic Fact/Hypothesis Tagging, Summarizer, JSON Export/Import)",
    "cognitive-engine (Permanent Red Team / Blue Team Critical Reasoning)",
    "proactive-engine (Deduplicated Operational, Deadline, Reminder, Routine, UPA Signal Evaluator)",
    "hunter-intelligence (14 Structured Research Modes + Knowledge Graph Links)",
    "agency-orchestrator (A2A/ADK Multi-Agent Parallel Execution + Mandate/Checkpoints/Recovery)",
    "document-intelligence (TXT/MD/CSV/JSON/HTML Parsing, Extraction, Accessible Exports, Cross-Check)",
    "voice-machine (XState v5 Headless Voice Session Lifecycle & Anti-Echo Cooldown)",
    "voice-adapters (Browser Web Audio VAD/STT/TTS + Native Sherpa-ONNX/Silero/Whisper Interfaces)",
    "indexeddb-store (Browser IndexedDB Persistence + Lossless localStorage Migration)",
    "device-adapters (Browser Contacts/Geo/Clipboard/Files + OpenPhoneUse Android Bridge Contract)",
    "workspace-execution (Real OAuth Gmail Draft & Google Calendar Event Creation)",
    "research-intelligence (70 Capabilities, 20 Red Team Mechanisms, Controlled Research State Machine)",
    "creative-intelligence (35 Capabilities, 20 Red Team Mechanisms H01-H20, 16-Stage Loop, L0-L5 Autonomy)",
    "ap-nango-adapter (Extractable Optional Nango OAuth 2.0, Token Refresh, Proxy, Sync, HMAC Webhooks, Granular Permissions, AP Cost Guard & MCP JSON-RPC Bridge)",
    "ap-personal-knowledge-workspace (Local-First Yjs CRDT Notes/Docs, Projects/Tasks, Wikilinks/Backlinks, Edgeless Concept Map, Hybrid Semantic Search, Voice Commands & Open-Format Exports)",
    "ap-automation-flows (Clean-Room Local-First DAG Workflow Engine uniting Public APIs, Knowledge Workspace, Connection Manager, Nango, Voice Triggers & MCP)",
    "ap-efactura-intelligence (Clean-Room RO_CIUS UBL 2.1 XML / SPV ZIP / PDF Contract Parser, Live VIES VAT & BNR Conversion, Accounting CSV & Workspace Yjs Bridge)",
    "ap-open-ecosystem (6 Non-Google Integrations: EUR-Lex/TED/data.gov.ro Monitor, Live WCAG 2.2 + EN 301 549 Auditor, Open .ics/.vcf/CalDAV/SMTP, Independent LLMs Ollama/LM Studio/Mistral/OpenRouter/DeepSeek, Stripe/Netopia/HubSpot/Pipedrive/DocuSeal, Home Assistant/MQTT IoT & MCP)",
  ],
  interoperabilityEndpoints: [
    "GET /api/sdk/manifest",
    "GET /api/sdk/budget",
    "POST /api/sdk/budget",
    "POST /api/proactive/evaluate",
    "POST /api/hunter/research",
    "POST /api/agency/run",
    "POST /api/documents/analyze",
    "POST /api/workspace/gmail/draft",
    "POST /api/workspace/calendar/events",
    "GET /api/research/status",
    "POST /api/research/run",
    "GET /api/creative/status",
    "POST /api/creative/run",
    "POST /api/creative/authorize",
    "GET /api/integrations/connectors",
    "GET /api/integrations/nango/status",
    "POST /api/integrations/nango/health",
    "POST /api/integrations/nango/connect-session",
    "POST /api/integrations/nango/webhook",
    "POST /api/integrations/nango/mcp",
    "GET /api/integrations/knowledge-workspace/status",
    "POST /api/integrations/knowledge-workspace/voice-command",
    "POST /api/integrations/knowledge-workspace/semantic-search",
    "GET /api/integrations/knowledge-workspace/sync/snapshot",
    "POST /api/integrations/knowledge-workspace/sync/merge",
    "POST /api/integrations/knowledge-workspace/mcp",
    "GET /api/integrations/automation-flows/status",
    "POST /api/integrations/automation-flows/flows",
    "POST /api/integrations/automation-flows/flows/:id/run",
    "POST /api/integrations/automation-flows/voice-trigger",
    "POST /api/integrations/automation-flows/webhook/:id",
    "POST /api/integrations/automation-flows/mcp",
    "GET /api/integrations/efactura/status",
    "POST /api/integrations/efactura/upload",
    "POST /api/integrations/efactura/parse-text",
    "POST /api/integrations/efactura/records/:id/save-workspace",
    "GET /api/integrations/efactura/export/csv",
    "POST /api/integrations/efactura/mcp",
    "GET /api/integrations/open-ecosystem/status",
    "GET /api/integrations/open-ecosystem/eu-ro/datagov",
    "GET /api/integrations/open-ecosystem/eu-ro/ted",
    "GET /api/integrations/open-ecosystem/eu-ro/directives",
    "POST /api/integrations/open-ecosystem/wcag/audit",
    "POST /api/integrations/open-ecosystem/calendar/ics/generate",
    "POST /api/integrations/open-ecosystem/calendar/vcf/generate",
    "POST /api/integrations/open-ecosystem/llm/chat",
    "GET /api/integrations/open-ecosystem/business/status",
    "GET /api/integrations/open-ecosystem/smarthome/status",
    "POST /api/integrations/open-ecosystem/mcp",
  ],
  nativeOptionalAdapters: NATIVE_VOICE_ADAPTER_SPECS,
  licenseAudit: AP_DEPENDENCY_LICENSE_AUDIT,
};
