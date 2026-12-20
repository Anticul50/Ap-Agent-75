# AP CREATIVE INTEGRATION MAP (`01`–`07`, Voice, Sync, Runtime Hibrid)

| Sistem integrat | Direcție & Mecanism | Fișiere implicate | Statut |
|---|---|---|---|
| **01. AP Cognitive Kernel** | Reutilizează `selectReasoningModes` (14 moduri) și `evaluateDecisionAlternatives` (10 criterii) | `src/sdk/creative-intelligence.ts` → `cognitive-kernel.ts` | `REUSED` / `INTEGRATED` |
| **02. AP Conversation Intelligence** | Contract de livrare narativă și rezumat explicativ conversațional fără duplicarea firelor | `src/App.tsx`, `src/sdk/creative-intelligence.ts` | `INTEGRATED` |
| **03. AP Context Intelligence** | `detectDeviceContext` pentru limite adaptive și proiecție nod `"rezultat"` etichetat `creative_concept` în `UniversalContextGraph` | `src/sdk/context-intelligence.ts` | `INTEGRATED` |
| **04. AP Memory Intelligence** | Consultare referințe via `loadUniversalMemories()` + 9 partiții izolate în `ap_creative_memory_v2` | `src/sdk/memory-intelligence.ts` | `INTEGRATED` |
| **05. AP Knowledge Intelligence** | Comparare originalitate (`H06`) cu cunoștințele existente și promovare strict controlată (`H09`) către `acquireKnowledge` | `src/sdk/knowledge-intelligence.ts` | `INTEGRATED` |
| **06. AP Research Intelligence** | Reutilizează `computeDeterministicHash`, `redactSecretsInLog`, `loadAllResearchObjects`; flux discovery fără duplicare | `src/sdk/research-intelligence.ts`, `src/lib/creative-runtime.server.ts` | `REUSED` / `INTEGRATED` |
| **07. AP Strategic / Cost & Device** | Reutilizează `defaultBudgetGuard`, `ResearchRateLimiter`, `auditCodeSnippet`, `sanitizeForAi` | `src/sdk/security-cost-guard.ts`, `src/lib/privacy-filter.ts` | `REUSED` / `INTEGRATED` |
| **AP Voice (Limba Română)** | Intenție dedicată `CREATIVE_CONTROL` (`exploreaza idei`, `combina conceptele`, `pauza`, `reia`, `anuleaza`, `autorizeaza executia creativa`) | `src/sdk/voice-nlp-engine.ts`, `src/App.tsx` | `INTEGRATED` |
| **UI Control Center & State Sync** | Consolă interactivă `APS-CRE-v2.0` + sincronizare `creativeOutcomes` & `creativeMemory` cu AES-256-GCM + tombstones | `src/components/ApAgentControlView.tsx`, `src/lib/state-sync.ts` | `INTEGRATED` |
| **Runtime Server Hibrid** | Endpoint-uri protejate de `accessGuard`: `GET /api/creative/status`, `POST /api/creative/run`, `POST /api/creative/authorize` | `src/lib/creative-runtime.server.ts`, `server.ts`, `src/sdk/manifest.ts` | `INTEGRATED` |
| **AP Orchestrator & AP Hunter** | Neabsorbite — interoperabilitate prin `CreativeOutcome` JSON-LD și manifestul SDK | `src/sdk/manifest.ts` | `EXISTING` / `REUSED` |
