# AP AGENT — Memory Intelligence Engine (50 Subsisteme)

Infrastructură cognitivă de memorie persistentă, asociativă, independentă de modelul AI și compatibilă cu cost 0 EUR suplimentar. Reutilizează fără duplicare componentele existente din AP Agent.

## Reutilizare (fără duplicare)

- `src/lib/agent-memory.ts` — 23 tipuri de memorie, `upsertMemory`, `consolidateMemories`, `searchMemories`, `retrieveContextForTurn`, `computeLocalEmbedding`, `cosineSimilarity`, criptare/decriptare AES-256-GCM.
- `src/lib/vector-index.ts` — `LocalVectorIndex` (embeddings locale 64-dim).
- `src/sdk/knowledge-engine.ts` — `ApKnowledgeEngine` și clasificarea epistemică (`fact` / `hypothesis` / `opinion` / `inference`).
- `src/sdk/indexeddb-store.ts` — persistență IndexedDB pentru memorii, muchii, conversații, documente și checkpoint-uri.
- `src/sdk/security-cost-guard.ts` — protecție împotriva prompt injection / contaminării memoriei (`guardUntrustedContent`).
- `src/lib/privacy-filter.ts` — anonimizare PII (`sanitizeForAi`).
- `src/sdk/context-intelligence.ts` — punte către AP Universal Context Graph (`APS-CTX-v1`).
- `src/sdk/cognitive-kernel.ts` & `src/sdk/conversation-intelligence.ts` — integrare cognitivă și conversațională.

## Arhitectura funcțională pe 12 niveluri (L0–L11)

`L0 Sensory Buffer` · `L1 Working Memory` · `L2 Immediate Memory` · `L3 Short-Term Memory` · `L4 Episodic Memory` · `L5 Semantic Memory` · `L6 Procedural Memory` · `L7 Associative Memory` · `L8 Operational Memory` · `L9 Long-Term Memory` · `L10 Strategic Memory` · `L11 Historical Archive`.

Aceasta este o clasificare funcțională peste stocarea unificată (nu 12 baze de date separate).

## Format standardizat `AP Universal Memory Object` (`APS-MEM-v1`)

Include: `id`, `memoryType`, `level` (`L0`–`L11`), `content`, `semanticSummary`, `embedding`, `source`, `createdAt`, `updatedAt`, `lastUsedAt`, `version`, `relations`, `projectId`, `goalId`, `relevance`, `confidence`, `sensitivity`, `validTo`, `retentionPolicy`, `accessRules`, `validationState`, `epistemicStatus`, `changeHistory`.

## Evaluare tehnologii de stocare

- **Browser/Web (activ)**: `localStorage` + `IndexedDB` + `LocalVectorIndex` (64-dim) + `AES-256-GCM` Web Crypto API.
- **SQLite / Room / FTS5 / LevelDB / ScaNN / Google Tink nativ**: neintroduse redundant în bundle-ul web; necesită stratul nativ Android/desktop pentru baze de date SQLite/Room/Tink reale.

## Matrice onestă de status (50 subsisteme)

- **Testate (47)**: acoperite de `tests/memory-intelligence.test.ts` (inclusiv `01 Sensory Memory`: buffer circular RAM L0 cu TTL 30–90s și promovare în L1 Working Memory).
- **Integrate (3)**:
  - `16 Conversation Memory`: persistat local și sincronizat Firestore prin `conversationThreads`/`state-sync.ts`.
  - `48 Memory Synchronization Engine`: export criptat AES-256-GCM + sincronizare Firestore `universalMemories` (`state-sync.ts`) cu tombstones; validarea live pe 2 dispozitive necesită cont Google activ.
  - `50 Continuous Memory Intelligence Loop`: scheduler automat în runtime-ul activ (`maintenance-scheduler.ts` — idle callback, timer 3 min, `visibilitychange` / `pagehide`) + hint live (`/api/chat` și `/ws/live`); daemon OS cu toate tab-urile închise indisponibil din browser.
- **Parțiale (0)** · **Neimplementate (0)**; în afara mediului web, capturile ambientale permanente și daemonii OS necesită punte nativă și permisiune explicită.

## Limitări reale declarate

- Consolidarea memoriei nu modifică automat greutățile modelelor AI (procese strict separate).
- Stocarea audio brută rămâne separată și dezactivată implicit față de transcrieri; nu există înregistrare ambientală permanentă.
- Criptarea folosește Web Crypto AES-256-GCM (`aead-crypto.ts`), nu biblioteca nativă Google Tink.
