# TEST RESULTS — VERIFIED MEASUREMENTS

**Execution Timestamp:** 2026-12-13T10:02:00Z  
**Environment:** Linux container, Node.js `v22.23.5`, `tsx 4.21.0`, `vite 8.3.0`, `typescript 7.0.2`.

---

## 1. Automated Test Suite (`npm test` -> `tsx --test tests/*.test.ts`)

**Summary:** `15 / 15 passed`, `0 failed` (`duration_ms: 2991.5ms`).

| Test Group | Scenario(s) | Measured Outcome |
|---|---|---|
| `Scenarios 1 & 2` (`operational-scenarios.test.ts`) | XState Voice Controller: 22 sequential turns, `650ms` anti-echo cooldown, mid-speech barge-in interruption | **PASS** (verified wake-word blocked within 200ms post-speech, allowed after 700ms; `turnCount = 22`) |
| `Scenarios 3, 4 & 11` (`operational-scenarios.test.ts`) | Knowledge export/import + AES-256-GCM Tink AEAD + tampered AAD rejection + cross-document CUI/date extraction | **PASS** (182ms) |
| `Scenario 5` (`operational-scenarios.test.ts`) | Cognitive quality gate (`evaluateResponseQuality`), Law 448 <50 employee & 100% guarantee contradiction check, Red/Blue critique | **PASS** (`evalBad.score < 0.7`, `evalGood.score >= 0.8`) |
| `Scenario 6` (`operational-scenarios.test.ts`) | Distinct query/scoring profiles across all 14 Hunter modes + Proactive signal deduplication | **PASS** (14/14 unique mode query profiles verified) |
| `Scenarios 7 & 9` (`operational-scenarios.test.ts`) | AP Agency mandates, checkpoint store & automatic failure recovery loop when flaky adapter throws | **PASS** (`percentComplete: 100`, all sub-tasks mandate-checked) |
| `Scenarios 8 & 10` (`operational-scenarios.test.ts`) | Google Workspace OAuth rejection without token + Offline deterministic execution with Gemini/OpenAI unset | **PASS** (`provider: local-deterministic`, `estimatedCostEur: 0`) |
| `Scenario 12 & Security` (`operational-scenarios.test.ts`) | SSRF filter (`127.0.0.1`, `169.254.169.254`, `10.0.0.5`, `[::1]`), injection quarantine, persistent monthly 10/20 EUR budget ledger reload, rate limiter, SDK manifest | **PASS** (persisted ledger across `CostBudgetGuard` instances confirmed `monthlySpentEur = 2`) |
| Core SDK Unit Suite (`tests/sdk.test.ts`) | 8 baseline tests: CircuitBreaker, `withRecovery`, checkpoints, injection guard, HybridRouter, Knowledge RAG, Proactive dedupe, Agency, Workspace OAuth | **PASS** (8/8) |

---

## 2. Build, Type Check & Standalone Embedding Verification

| Check Command | Result |
|---|---|
| `npm run lint` (`tsc --noEmit`) | **PASS** (0 errors) |
| `npm run build` (`vite build`) | **PASS** (production bundle compiled cleanly) |
| `npx tsx -e 'import { ... } from "./src/sdk/index"'` (Scenario 12 headless import without UI/React) | **PASS** (`{"sdk":"ap-intelligence-sdk","modulesCount":14,"voiceInitial":"idle","monthlyCapEur":10}`) |

---

## 3. Live HTTP Server & Security Checks (Port 3000)

| Endpoint / Payload | Expected Behavior | Measured HTTP / Output |
|---|---|---|
| `POST /api/audit-url` (`http://127.0.0.1:3000/api/sdk/manifest`) | Block loopback SSRF | **HTTP 400** `{"ok":false,"error":"URL respins de politica anti-SSRF..."}` |
| `POST /api/audit-url` (`http://169.254.169.254/latest/meta-data/`) | Block cloud metadata SSRF | **HTTP 400** `{"ok":false,"error":"URL respins de politica anti-SSRF..."}` |
| `GET /api/sdk/budget` | Default `10 EUR/month` cap, `20 EUR` approved max, `300 EUR` cloud dev reference | **HTTP 200** (`monthlyCeilingEur: 10`, `maxApprovedMonthlyCeilingEur: 20`, `devCloudBudgetEur: 300`) |
| `POST /api/sdk/budget` (`monthlyCeilingEur: 18, userApproved: false`) | Reject without explicit approval | **HTTP 400** (`Depășirea plafonului implicit de 10 EUR/lună necesită aprobare explicită`) |
| `POST /api/sdk/budget` (`monthlyCeilingEur: 18, userApproved: true`) | Accept within 20 EUR ceiling | **HTTP 200** (`ceilingEur: 18`, reset back to `10` after verification) |
| `POST /api/hunter/research` (`mode: "funding", query: "digitalizare IMM"`) | Live Bing/News RSS search + rate limit duplicate call | Call 1: **HTTP 200** (returned live PNRR grants article). Call 2 within 12s: **HTTP 429** (`rateLimited: true`) |
| `POST /api/agency/run` (`offlineOnly: true`) | Multi-agent offline run | **HTTP 200** (`status: DEGRADED`, deterministic local synthesis) |
| `POST /api/workspace/gmail/draft` (no Bearer token) | Reject unauthenticated write | **HTTP 401** (`Lipsește tokenul OAuth Google Workspace.`) |

---

## 4. What Could NOT Be Verified Headlessly in Container (Honest Disclosure)

- **Physical Mobile Microphone / Continuous 20-minute Real-Audio Call:** Requires a real browser + hardware microphone/speaker loop to test acoustic echo cancellation and Safari/Android WebView audio focus directly.
- **Live Google Workspace Gmail/Calendar Mutations:** Requires an interactive user OAuth 2.0 Bearer token in Chrome; only unauthenticated rejection (`401`) and input validation were verified here.
- **Android APK Compilation & Accessibility Service (`OpenPhoneUse`):** Container lacks Android SDK/Gradle toolchains; Kotlin sources under `android/` remain uncompiled.
- **Neural Local LLM (`LOCAL_LLM_URL`):** Ollama / `llama.cpp` server was not started in container; router behavior was verified with deterministic local fallback (`LocalDeterministicAdapter`) and mocked adapters.
