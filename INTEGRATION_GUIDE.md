# AP INTELLIGENCE SDK — INTEGRATION GUIDE

`AP Intelligence SDK` (`src/sdk/`) is a headless, model-independent, local-first TypeScript library designed to power AP Agent **and** embed cleanly into other Node.js, web, or React/Angular/Vue applications with zero UI coupling.

---

## 1. Quick Standalone Usage (Zero UI / Zero Cloud Keys Required)

```ts
import {
  HybridModelRouter,
  LocalDeterministicAdapter,
  ApKnowledgeEngine,
  ApAgencyOrchestrator,
  CostBudgetGuard,
  createVoiceController,
  evaluateProactiveSignals,
  runDeterministicCritique,
} from "./src/sdk/index";

// 1. Initialize monthly spend guard (10 EUR/month default, max 20 EUR only if user approves)
const budget = new CostBudgetGuard({
  monthlyCeilingEur: 10,
  ledgerFilePath: "./.ap-agent-data/budget-ledger.json",
});

// 2. Configure Hybrid Router (Local Deterministic always present; add Ollama or cloud adapters optionally)
const router = new HybridModelRouter({
  adapters: [new LocalDeterministicAdapter()],
  budget,
});

// 3. Multi-agent orchestration with mandates, checkpoints & deterministic recovery
const agency = new ApAgencyOrchestrator(router);
const result = await agency.run({
  objective: "Audit UPA conform Legii 448/2006 pentru parteneriat B2B",
  offlineOnly: true,
});

// 4. Headless XState voice state controller (works in browser or Node tests)
const voice = createVoiceController({ wakeWordEnabled: true, continuousConversation: true });
voice.send({ type: "ARM_WAKE" });
```

---

## 2. Optional Environment Variables (`.env`)

- **Offline / Deterministic Mode:** Leave all API keys unset (`GEMINI_API_KEY=""`, `OPENAI_API_KEY=""`, `LOCAL_LLM_URL=""`). Routing automatically degrades to local rules + datasets (`LAWS`, `APS`, `Top Companies`, `Large Taxpayers`).
- **Local Neural LLM (Ollama / `llama.cpp` / LiteRT-LM OpenAI-compatible bridge):**
  - `LOCAL_LLM_URL=http://127.0.0.1:11434`
  - `LOCAL_LLM_MODEL=gemma2:9b`
- **External Cloud Providers (Optional):**
  - `GEMINI_API_KEY=...`
  - `OPENAI_API_KEY=...`
  - `OPENAI_MODEL=gpt-4o-mini`
- **Monthly Runtime Spend Governance:**
  - `AP_MONTHLY_BUDGET_EUR=10` (default)
  - `AP_APPROVE_EXTENDED_BUDGET=true` (unlocks user-approved ceiling up to `20 EUR/month`)

---

## 3. HTTP Interoperability Endpoints (`server.ts`)

Any external frontend, mobile client, or automation script can invoke:
- `GET /api/sdk/manifest` — Active modules, adapters, circuits, native interfaces
- `GET /api/sdk/budget` & `POST /api/sdk/budget` — Budget snapshot and explicit monthly ceiling approval (`<= 20 EUR`)
- `POST /api/hunter/research` — 14 structured Hunter research modes (rate-limited duplicate guard)
- `POST /api/agency/run` — Multi-agent execution + cross-verification + checkpoints
- `POST /api/proactive/evaluate` — Deduplicated operational alerts
- `POST /api/documents/analyze` — Single or cross-document contradiction & entity extraction
- `POST /api/workspace/gmail/draft` & `POST /api/workspace/calendar/events` — Authenticated Google Workspace actions (Bearer token required)

---

## 4. Native Android / Desktop Extensions

To replace browser Speech APIs with fully offline native voice or device control:
1. **Voice (`src/sdk/voice-adapters.ts`):** Implement `SttAdapter` / `TtsAdapter` / `VadAdapter` backed by **Sherpa-ONNX** (`Apache-2.0`), **Silero VAD** (`MIT`), or **Whisper.cpp** (`MIT`).
2. **Android OS Bridge (`src/sdk/device-adapters.ts`, `android/`):** Compile the Gradle Kotlin project with Accessibility/Intent hooks (`OpenPhoneUse`) and connect via Android `WebView` JS bridge or local WebSocket.
