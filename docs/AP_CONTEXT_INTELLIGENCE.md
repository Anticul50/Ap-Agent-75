# AP AGENT — Context Intelligence Engine (40 Subsisteme)

Infrastructură contextuală transversală, local-first, independentă de furnizorul AI și compatibilă cu cost 0 EUR suplimentar. Construiește, menține, validează, comprimă și distribuie controlat contextul pentru toate modulele AP Agent.

## Fluxul operațional contextual (13 etape)

`Colectare autorizată → Identificare → Clasificare → Corelare → Validare → Evaluarea relevanței → Recuperare → Raționament contextual → Distribuire controlată → Execuție → Verificare → Actualizare → Persistență`

## Reutilizare (fără duplicare)

- `src/sdk/cognitive-kernel.ts` — cele 10 axe contextuale, 14 moduri de raționament, ton prudent.
- `src/sdk/ap-agent-core.ts` — intenție 9D, AP Cost Guard, mod hibrid.
- `src/sdk/conversation-intelligence.ts` — corelare între conversații și management multi-thread.
- `src/sdk/security-cost-guard.ts` — izolarea instrucțiunilor malițioase (`guardUntrustedContent`).
- `src/lib/privacy-filter.ts` — anonimizare PII (`sanitizeForAi`).
- `src/lib/aead-crypto.ts` — criptare/decriptare AES-256-GCM pentru export/import securizat.
- `src/lib/device-grants.ts` — verificarea permisiunilor acordate de utilizator (`isGranted`, `loadGrants`).

## AP Universal Context Graph (20 tipuri de entități)

`utilizator`, `persoana`, `organizatie`, `proiect`, `obiectiv`, `conversatie`, `document`, `decizie`, `sarcina`, `eveniment`, `resursa`, `dispozitiv`, `aplicatie`, `agent`, `instrument`, `permisiune`, `risc`, `oportunitate`, `rezultat`, `dependenta`.

Fiecare nod include: `id`, `kind`, `domain` (`personal` | `profesional` | `sistem`), `label`, `value`, `provenance`, `timestamp`, `validTo`, `version`, `state` (`activ` | `inactiv` | `suspendat` | `finalizat` | `arhivat`), `confidence`, `sensitivity` (`public` | `intern` | `confidential` | `critic`), `accessRules`, `tags`.

## AP Context Runtime (10 niveluri dinamice)

`Immediate`, `Active`, `Session`, `Conversation`, `Project`, `Personal`, `Operational`, `Historical`, `Predictive`, `Global`.

Runtime-ul selectează strict nivelurile necesare fiecărei operațiuni și comprimă proiecția în limitele unui buget de tokeni; nu transmite automat întregul graf către modele AI sau servicii externe.

## AP Context Interoperability Protocol (APS)

Operații standardizate: `publish`, `request`, `update`, `validate`, `subscribe`, `transferControlled`, `revokeAccess`, `recoverState`, `audit`. Fiecare schimb include etichetă `standard: "APS-CTX-v1"`, sursă, destinatar, scop și verificarea permisiunii.

## Matrice onestă de status (40 subsisteme)

| # | Subsistem | Grup | Status | Observație |
|---|-----------|------|--------|------------|
| 01 | Universal Context Engine | A | testat | Graf unificat + runtime + interop în `context-intelligence.ts`. |
| 02 | Multidimensional Context Recognition | A | testat | Reutilizează `buildContextSnapshot` (10 axe) + domenii personal/profesional. |
| 03 | Semantic Context Intelligence | A | integrat | Corelare semantică/lexicală pe noduri și muchii + LLM pe server. |
| 04 | Situational Awareness Engine | A | testat | Agregează actori, resurse, constrângeri și stări active. |
| 05 | Environmental Context Intelligence | A | integrat | Citește semnale browser autorizate (fus orar, moment zi, rețea, baterie, temă) prin `collectAuthorizedEnvironmentalAndSpatialContext`; senzori fizici nativi OS indisponibili din web. |
| 06 | Implicit Context Recognition | A | testat | Detectează proiectul din indicii incomplete și diferențiază inferența de fapt. |
| 07 | Multimodal Context Fusion | A | testat | Normalizează intrări text/voce/document/senzor în noduri unificate. |
| 08 | Contextual Intent Intelligence | A | testat | Combină `analyzeIntent9D` cu proiectul și domeniul activ. |
| 09 | Persistent Context Engine | B | integrat | Graf persistent în `localStorage` + export criptat AES-256-GCM + sync Firestore `contextGraph` (`state-sync.ts`). |
| 10 | Cross-Session Context Recovery | B | testat | Reîncarcă graful și instantaneele la repornirea aplicației. |
| 11 | Cross-Conversation Context Intelligence | B | testat | Reutilizează `searchAcrossThreads` din `conversation-intelligence.ts`. |
| 12 | Context State Management | B | testat | Stări: `activ`, `inactiv`, `suspendat`, `finalizat`, `arhivat`. |
| 13 | Context Snapshot Engine | B | testat | Instantanee versionate + restaurare deterministă. |
| 14 | Context Continuity Protocol | B | testat | Recuperează starea validă după eroare/repornire prin snapshot + self-healing. |
| 15 | Context Synchronization Engine | B | integrat | Export criptat AES-256-GCM + sincronizare Firestore Android↔desktop (`contextGraph`, `state-sync.ts`); validare live pe 2 dispozitive necesită cont Google activ. |
| 16 | Context Reconstruction Engine | B | testat | Reconstruiește contextul incomplet cu listă explicită de lipsuri și certitudine. |
| 17 | Personal Context Intelligence | C | testat | Domeniu `personal` separat strict de cel `profesional`. |
| 18 | Professional Context Intelligence | C | testat | Domeniu `profesional` izolat și verificat la distribuire. |
| 19 | Project Context Intelligence | C | testat | Noduri `proiect` separate cu decizii, progres, resurse și dependențe. |
| 20 | Task Context Intelligence | C | testat | Corelează sarcini cu obiective, priorități și termene. |
| 21 | Temporal Context Intelligence | C | testat | Valabilitate (`validTo`), cronologie și expirare automată. |
| 22 | Spatial Context Intelligence | C | integrat | Conectat la `navigator.geolocation` strict cu acord `location` (`device-grants.ts`); GPS cu ecran stins cere aplicație nativă. |
| 23 | Device Context Intelligence | C | testat | Citește sigur online/offline, tip ecran, `deviceMemory`, `hardwareConcurrency`. |
| 24 | Accessibility Context Intelligence | C | testat | Detectează `prefers-reduced-motion`, mod vocal și reguli APS. |
| 25 | Contextual Reasoning Engine | D | testat | Conectat cu `selectReasoningModes` din `cognitive-kernel.ts`. |
| 26 | Predictive Context Intelligence | D | testat | Semnalează evoluții probabile etichetate explicit ca estimări (nu certitudini). |
| 27 | Contextual Dependency Mapping | D | testat | Interogare dependențe pe muchii `depinde_de`, `blocheaza`, `apartine`. |
| 28 | Contextual Priority Engine | D | testat | Recalculează priorități la schimbarea obiectivelor sau urgenței. |
| 29 | Contextual Risk Intelligence | D | testat | Detectează blocaje, expirări, contradicții și dependențe nesatisfăcute. |
| 30 | Contextual Opportunity Intelligence | D | testat | Semnalează oportunități corelate cu obiectivele active. |
| 31 | Contextual Decision Support | D | testat | Oferă suport contextual pentru `evaluateDecisionAlternatives`. |
| 32 | Contextual Scenario Simulation | D | testat | Simulează impactul schimbării unui parametru asupra nodurilor dependente. |
| 33 | Context Relevance Engine | E | testat | Selectează strict nodurile și nivelurile relevante cererii curente. |
| 34 | Context Conflict Resolution | E | testat | Identifică contradicții și le reconciliază după încredere, dată și proveniență. |
| 35 | Context Confidence Scoring | E | testat | Fiecare nod și reconstrucție poartă scor `[0..1]` și nivel de certitudine. |
| 36 | Context Provenance Engine | E | testat | Păstrează `provenance`, `timestamp`, `version` și jurnal de audit. |
| 37 | Context Compression and Optimization | E | testat | Comprimă proiecția în buget fix de caractere/tokeni fără pierderea criticelor. |
| 38 | Context Privacy and Permission Engine | E | testat | Reutilizează `sanitizeForAi`, `guardUntrustedContent` și `device-grants.ts`. |
| 39 | Context Self-Healing Engine | E | testat | Repară stări corupte, elimină muchii rupte și raportează lipsurile fără a inventa date. |
| 40 | Continuous Context Intelligence Loop | E | testat | Flux 13 etape testat determinist și rulat live în `server.ts` (`/api/chat` + `/ws/live`), `maintenance-scheduler.ts` și `ApAgentControlView.tsx`. |

## Matrice rezumat (40 subsisteme)

- **Testate (35)** · **Integrate (5)** · **Parțiale (0)** · **Neimplementate (0)**

## Limitări reale declarate

- **Sincronizare Firestore Android↔desktop**: cheia `contextGraph` este conectată în `state-sync.ts` (AES-256-GCM opțional); sincronizarea live între două dispozitive fizice necesită autentificare Google activă.
- **Senzori fizici și locație GPS**: disponibile exclusiv când sistemul de operare/browserul oferă API-ul și utilizatorul acordă explicit permisiunea (`device-grants.ts`).
- **Control extern asupra altor aplicații**: nu este executat din browser.
