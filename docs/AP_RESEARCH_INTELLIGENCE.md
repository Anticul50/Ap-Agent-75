# AP AGENT — RESEARCH INTELLIGENCE ENGINE V2.0 (`APS-RES-v2.0`)
**Clasificare arhitecturală:** Cognitive Research Infrastructure · **Securitate:** Red Team Hardened · **Cost implicit:** `0 EUR`

## 1. Rezumat Executiv (Fazele 0–8)
AP Research Intelligence Engine V2.0 este integrat în arhitectura AP Agent ca infrastructură autonomă, controlată, auditabilă și interoperabilă de cercetare. Sistemul depășește modelul RAG sau căutarea web simplă printr-un contract imuabil de obiectiv, mașină deterministă cu 19 stări, carantină obligatorie pentru toate sursele externe, verificare încrucișată pe origini independente, control multi-agent fără autoaprobare și transfer securizat către `AP Knowledge Intelligence`.

## 2. Faza 0 — Audit Arhitectural & Delimitare Responsabilități
- **Reutilizate direct (`EXISTING_VALIDATED`):**
  - `CostBudgetGuard`, `guardUntrustedContent`, `verifyPermissionMandate`, `ResearchRateLimiter` (`src/sdk/security-cost-guard.ts`)
  - `analyzeDocumentContent`, `crossCheckDocuments` (`src/sdk/document-intelligence.ts`)
  - `acquireKnowledge`, `loadKnowledgeStore` (`src/sdk/knowledge-intelligence.ts`)
  - `detectDeviceContext`, `loadContextGraph`, `upsertContextNode` (`src/sdk/context-intelligence.ts`)
  - `selectReasoningModes` (`src/sdk/cognitive-kernel.ts`)
  - `searchWebLive`, `readWebPage`, `isSafePublicHttpUrl` (`src/lib/web-search.server.ts`)
  - `searchScientificSources` (`src/lib/scientific-knowledge.server.ts`)
  - `readLaw`, `LAWS` (`src/lib/laws.server.ts`, `src/lib/laws.ts`)
  - `apsSearch` (`src/lib/library.server.ts`)
  - `inspectWorkspaceRepository` (`src/lib/repository-knowledge.server.ts`)
  - `sanitizeForAi` (`src/lib/privacy-filter.ts`)
  - `state-sync.ts` (extins cu cheile `researchObjects` și `researchSources` fără a crea o bază de date paralelă).
- **Separare strictă respectată:** Nu au fost absorbite și nici duplicate modulele **AP Orchestrator**, **AP Voice** sau **AP Hunter** (interoperare exclusiv prin contracte tipizate și intenții vocale).

## 3. Arhitectura Implementată (Fazele 1–6)
- **Nucleu SDK (`src/sdk/research-intelligence.ts`):**
  - Matrice completă **70 capabilități** (`RESEARCH_CAPABILITIES_70` — grupele A–G) și **20 mecanisme Red Team** (`RESEARCH_RED_TEAM_20`).
  - **Immutable Goal Contract (`RT-04`):** `integrity_hash` determinist, politici `deny-by-default`, versiune incrementată strict cu aprobare umană (`amendResearchGoalContract`).
  - **Mașină deterministă cu 19 stări (`RT-01`):** tranziții validate (`ALLOWED_STATE_TRANSITIONS`) cu jurnal de audit și checkpoint după fiecare pas.
  - **4 profiluri de execuție:** `Instant`, `Standard`, `Deep`, `Extended` — toate cu buget implicit `0 EUR`.
  - **14 condiții deterministe de oprire (`RT-02`, `RT-20`):** buget, timp, iterații, cereri surse, adâncime recursivă, bucle detectate, lipsă progres, stare critică dispozitiv, incident securitate, revocare permisiuni, oprire manuală.
  - **Carantină & Validare Dovezi (`RT-05`, `RT-06`, `RT-07`, `RT-09`):** izolarea datelor externe (`RAW → QUARANTINED → ... → VERIFIED / DISPUTED / REJECTED`), detecție oglinzi (`mirrors_source_id`), validare integrală citări, detecție contradicții (CUI/polaritate), statistici numerice deterministe și separare strictă între afirmații verificate și ipoteze (`HYPOTHETICAL`).
  - **10 Roluri Multi-Agent (`RT-08`):** separare colectare / verificare / aprobare; interdicție deterministă pentru autoaprobare, modificare unilaterală a contractului și escaladare privilegii.
  - **Runtime standardizat (20 operațiuni `research.*`) + Tranzacții idempotente (`RT-11`) + Rollback verificat prin hash (`RT-12`) + Acceptance Gate (6 verdicte, `RT-19`).**
- **Runtime Hibrid Server (`src/lib/research-runtime.server.ts` + `server.ts`):**
  - Rute securizate prin `accessGuard`: `GET /api/research/status`, `POST /api/research/discover`, `POST /api/research/run`.
  - Căutare federată la `0 EUR`: Biblioteca APS, Legislație RO oficială, AST Repository (cu confinare strictă în workspace), arXiv/OpenAlex/Crossref și Web public protejat anti-SSRF, cu multi-hop controlat prin `recursion_depth`.
- **Integrare Voce & UI (`src/sdk/voice-nlp-engine.ts`, `src/App.tsx`, `src/components/ApAgentControlView.tsx`):**
  - Intenția vocală `RESEARCH_CONTROL` pentru comenzi naturale în limba română (inițiere pe profil, progres, surse, pauză, reluare, anulare, cerere de confirmare pentru extinderea resurselor).
  - Consolă dedicată **AP Research Intelligence V2.0** în `ApAgentControlView.tsx` cu intervenție umană (Pauză, Reia, Anulează, Acceptă → AP Knowledge, Respinge, Export JSON-LD), rulare Benchmark și inspector audit 70 + 20.

## 4. Protecții de Securitate Aplicabile (limbaj simplu)
- Datele preluate de pe internet sau din documente nu pot da comenzi agentului: sunt izolate și curățate înainte de analiză, iar orice tentativă de manipulare este blocată și etichetată automat ca nesigură.
- Nicio informație suspectă sau provenită dintr-o singură oglindă nu poate fi promovată ca adevăr confirmat în baza de cunoaștere a agentului.
- Contractul cercetării este sigilat cu semnătură de integritate; agentul AI nu își poate extinde singur bugetul, sursele sau privilegiile fără acordul tău explicit.
- Cheile API, token-urile și datele personale (ex. CNP) sunt redactate automat din jurnale și rapoarte, iar URL-urile către adrese interne sau private sunt blocate.

## 5. Limitări Tehnice Reale & Riscuri Reziduale
- **Acces rețea/surse externe:** Dacă mediul de rulare este complet offline sau portalurile externe (`legislatie.just.ro`, arXiv, web) sunt temporar inaccesibile, cercetarea degradează transparent la sursele locale (Biblioteca APS, catalogul legislativ local, documentele și AST-ul proiectului) și marchează explicit lacunele, fără a fabrica rezultate.
- **Execuție nativă Android / Desktop:** Runtime-ul curent este implementat în TypeScript (React + Express/Node) pregătit pentru modul local/hibrid; integrarea cu un motor nativ Android background worker dedicat rămâne la nivel de contract API (`/api/research/*`) și sincronizare cross-device (`state-sync.ts`).
- **Acuratețe semantică fără LLM plătit:** În modul strict gratuit (`0 EUR`) local, sinteza folosește extragere deterministă de fragmente, potrivire lexicală/embedding local și verificări numerice exacte; interpretările complexe pot rămâne `PARTIALLY_VERIFIED` până la confirmarea din mai multe surse independente.
