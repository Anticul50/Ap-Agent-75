# AP AGENT — DEEP RED TEAM & REALITY AUDIT REPORT

**Date:** 2026-12-13  
**Scope:** Full repository inspection (`server.ts`, `src/sdk/*`, `src/hooks/*`, `src/lib/*`, `src/components/*`, `firestore.rules`, `android/*`, `tests/*`).  
**Honesty Rule:** Every implementation claim is classified against actual installed packages and verified executions. Clean-room TypeScript modules inspired by external Google architectures are explicitly separated from native C++/Java/Android binaries.

---

## 1. Executive Reality Verdict: Native Upstream Libraries vs. Clean-Room TypeScript

| Claimed Technology | Actual Repository Reality | Verdict Grade |
|---|---|---|
| **XState v5 (`xstate@5.33.5`)** | Real upstream npm package installed and actively executing in `src/sdk/voice-machine.ts` & `src/hooks/use-agent-voice.ts`. | **A** |
| **Google GenAI SDK (`@google/genai@3.9.0`)** | Real upstream SDK running in `server.ts` (`/api/chat`, `/api/voice-audio`, `/api/tts`, `/ws/live`). Live streaming audio requires valid `GEMINI_API_KEY` and browser `AudioContext`. | **B** |
| **Tink Cryptography (`src/lib/tink-crypto.ts`)** | Clean-room TypeScript implementation using standard Web Crypto (`AES-256-GCM`, `PBKDF2-HMAC-SHA256` 120k iterations, AEAD context binding). Cryptographically real AEAD, **not** native C++/Java `google/tink`. | **B** |
| **ScaNN Vector Search (`src/lib/scann-index.ts`)** | Clean-room TypeScript implementation (64-dim FNV-1a/djb2 cosine similarity). Fast for personal/team scale (<5k memories), **not** Google Research native C++ `scann`. | **B** |
| **LevelDB Cache (`src/lib/level-cache.ts`)** | Clean-room `Map` + `localStorage` cache (`src/sdk/indexeddb-store.ts` now provides real browser IndexedDB persistence + lossless `localStorage` migration). **Not** native `google/leveldb` SSTable engine. | **B** |
| **RxDB (`rxdb@17.6.0`)** | Installed in `package.json`, **not wired into runtime storage**; persistent client storage uses native browser **IndexedDB** (`src/sdk/indexeddb-store.ts`) + Tink AES-256-GCM encryption + Firebase Firestore optional sync. | **C** |
| **MediaPipe Voice & Vision (`src/lib/mediapipe-*.ts`)** | Clean-room Web Audio RMS/Spectral Centroid VAD + Web Speech API + 64×48 Canvas optical diff. **Not** native WASM `@mediapipe/tasks-vision` or `tasks-audio`. | **B** |
| **Google ATF (`src/lib/a11y-audit.ts`)** | Clean-room HTML/DOM WCAG & APS rule auditor (`server.ts` `/api/audit-url`). **Not** Android Java `com.google.android.apps.common.testing.accessibility.framework`. | **B** |
| **Local Neural LLM (`LOCAL_LLM_URL`)** | Hybrid router supports OpenAI-compatible local servers (Ollama, `llama.cpp`, LiteRT-LM bridge) with 100% zero-cost deterministic fallback (`LocalDeterministicAdapter`). Container has **no GGUF/ONNX weights bundled**; deterministic rules handle offline logic, not neural reasoning. | **B** |
| **Google ADK Kotlin / LiteRT-LM / OpenPhoneUse (`android/`, `src/lib/adk-runtime.ts`)** | Web UI renders Kotlin code templates; `android/app/src/main/kotlin/...` declares upstream Gradle dependencies (`tink-android`, `tasks-vision`, `google-adk-kotlin-*`), **no APK compilation or Android device execution has been performed in this Linux container**. | **D** |
| **Sherpa-ONNX / Silero VAD / Whisper.cpp** | Headless TypeScript adapter interfaces and license registry in `src/sdk/voice-adapters.ts`; native JNI/C++ binaries are **not** bundled in Node container. | **C** |

---

## 2. Classification Matrix (A–F)

- **A — Fully Real & Verified:** Tested in automated runs & live HTTP requests with zero simulation.
  - `src/sdk/recovery.ts`, `src/sdk/security-cost-guard.ts`, `src/sdk/hybrid-router.ts`, `src/sdk/document-intelligence.ts`, `src/sdk/proactive-engine.ts`, `src/sdk/cognitive-engine.ts`, `src/sdk/voice-machine.ts`, `/api/audit-url` SSRF filter, `src/lib/laws.server.ts`, `src/lib/library.server.ts`, `src/lib/company-search.server.ts`.
- **B — Implemented & Functional, Environment-Dependent:** Real code relying on browser APIs, external public sites, or live API keys/OAuth tokens.
  - `src/hooks/use-agent-voice.ts` (needs physical browser mic/speaker test), `src/hooks/use-gemini-live.ts` (needs live Gemini quota + WS mic), `src/sdk/indexeddb-store.ts` (real browser IndexedDB, falls back in headless Node), `src/sdk/hunter-intelligence.server.ts` (live Bing/News RSS + ANAF), `src/sdk/workspace-execution.ts` (real Gmail/Calendar API requiring live OAuth token), `src/lib/firebase-sync.ts` & `firestore.rules`.
- **C — Interface / Contract Only:** Ready for mounting external runtimes.
  - Native STT/TTS (`sherpa-onnx`, `silero-vad`, `whisper.cpp`) adapters, `rxdb` package presence without active schema wiring.
- **D — Uncompiled Native Target / Bridge:**
  - `android/` Kotlin sources (`APAgentAdkService.kt`, `APAgentNativeBridge.kt`, `PersistentMemoryEntity.kt`, `APAgentGlanceWidget.kt`) — unbuilt in this environment.
- **E / F — Non-Functional or Broken Claims:**
  - Prior `10 EUR/day` volatile RAM budget -> **Fixed** to persistent `10 EUR/month` default (`20 EUR/month` max user-approved) in `.ap-agent-data/budget-ledger.json`.
  - Prior `/api/audit-url` unvalidated fetch (SSRF risk) -> **Fixed** with `isSafePublicHttpUrl` + redirect-safe `safeFetchPublicUrl`.

---

## 3. Critical Fixes Applied During This Audit

1. **SSRF Elimination (`/api/audit-url`):** Blocked loopback (`127.0.0.1`, `[::1]`), private CIDRs (`10.x`, `172.16-31.x`, `192.168.x`, `100.64-127.x`), and cloud metadata (`169.254.169.254`, `metadata.google.internal`) across both initial requests and HTTP redirects (`HTTP 400`).
2. **Voice State Machine (`src/sdk/voice-machine.ts`):** Centralized all microphone, speaking, wake-word, barge-in interruption, and Live WS reconnect states into headless **XState v5**, adding a `650ms` post-speech anti-echo cooldown and `startingMicRef` concurrency lock in `useAgentVoice` plus exponential backoff reconnect & `sampleRate` fallback in `useGeminiLive`.
3. **ESM Filesystem Budget Persistence (`src/sdk/security-cost-guard.ts`):** Fixed Node ESM ledger persistence via `process.getBuiltinModule("node:fs")`, enforced `10 EUR/month` runtime default (`20 EUR/month` only with explicit user approval via `/api/sdk/budget`), added per-agent daily caps and `ResearchRateLimiter` (blocking duplicate Hunter queries within 12s with HTTP `429`).
4. **IndexedDB Migration (`src/sdk/indexeddb-store.ts`):** Added real browser `ap_agent_db` IndexedDB object stores (`memories`, `edges`, `conversations`, `documents`, `checkpoints`) with lossless one-time migration from `localStorage`.
5. **Cognitive Gate, 14 Hunter Modes, & Agency Recovery:** Added `evaluateResponseQuality`, `detectLogicalContradictions`, `adaptDepthToComplexity`, distinct scoring/query profiles for all 14 Hunter modes + canonical deduplication, per-role `PermissionMandate` enforcement, and `RECOVER` fallback loops in `ApAgencyOrchestrator`.
