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
  { package: "jspdf", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "xstate", license: "MIT", commercialReady: true, scope: "runtime" },
  { package: "rxdb (core OSS)", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "firebase", license: "Apache-2.0", commercialReady: true, scope: "runtime" },
  { package: "lucide-react", license: "ISC", commercialReady: true, scope: "runtime" },
  { package: "sherpa-onnx", license: "Apache-2.0", commercialReady: true, scope: "native-optional" },
  { package: "silero-vad", license: "MIT", commercialReady: true, scope: "native-optional" },
  { package: "whisper.cpp", license: "MIT", commercialReady: true, scope: "native-optional" },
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
  ],
  nativeOptionalAdapters: NATIVE_VOICE_ADAPTER_SPECS,
  licenseAudit: AP_DEPENDENCY_LICENSE_AUDIT,
};
