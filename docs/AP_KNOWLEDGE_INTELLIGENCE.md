# AP AGENT — Knowledge Intelligence Engine (60 Subsisteme)

Infrastructură universală de cunoaștere, persistentă, extensibilă, independentă de furnizorii AI și compatibilă cu cost 0 EUR suplimentar.

## Distincție conceptuală și integrare (progres arhitectură: 5 / 20 — 25%)

- **AP Memory** gestionează experiența și informațiile persistente.
- **AP Context** determină relevanța situațională.
- **AP Knowledge** structurează, verifică și sintetizează cunoașterea.
- **AP Cognitive** utilizează cunoașterea pentru raționament.
- **AP Research / Learning / Strategic / Creative / Critical** au contracte pregătite pentru extindere ulterioară.

## Reutilizare (fără duplicare)

- `src/sdk/document-intelligence.ts` — extragere documente, screening prompt-injection, cross-check contradicții.
- `src/lib/library-search.ts` — biblioteca normativă **AccessPower Standard (APS)**.
- `src/lib/laws.ts` — catalog legislație română (`Legea 448/2006` etc.) și căutare articole.
- `src/lib/company-search.ts` — cunoaștere de business publică (ANAF v9, Bilanțuri, GLEIF, Wikipedia).
- `src/lib/agent-memory.ts` — adapter local de embeddings (`computeLocalEmbedding`, `cosineSimilarity`).
- `src/lib/aead-crypto.ts` — criptare AES-256-GCM pentru seiful de cunoaștere.
- `src/sdk/security-cost-guard.ts` & `src/lib/privacy-filter.ts` — protecție împotriva prompt injection, contaminării și PII.
- `src/lib/scientific-knowledge.server.ts` — conectori zero-cost pentru arXiv, OpenAlex și Crossref (`/api/knowledge/scientific`).
- `src/lib/repository-knowledge.server.ts` — analizor AST TypeScript/JavaScript cu confinare în director (`/api/knowledge/repository`).
- `src/sdk/maintenance-scheduler.ts` — buclă continuă de consolidare și verificare la inactivitate/blur/interval.
- `src/sdk/memory-intelligence.ts` & `src/sdk/context-intelligence.ts` — punți cu `APS-MEM-v1` și `APS-CTX-v1`.

## AP Knowledge Verification Protocol (9 stări)

`VERIFIED` · `PARTIALLY_VERIFIED` · `UNVERIFIED` · `INFERRED` · `HYPOTHETICAL` · `DISPUTED` · `CONTRADICTED` · `OUTDATED` · `UNKNOWN`.

Reguli stricte:
- Repetarea aceleiași afirmații din aceeași sursă **nu** promovează afirmația la `VERIFIED`.
- Scorul numeric de încredere **nu** înlocuiește dovezile independente.
- Actualizarea bazei de cunoaștere **nu** echivalează cu antrenarea / fine-tuning-ul modelului AI (`trainedModel: false`).

## AP Knowledge Library (20 categorii extensibile)

Personal, Professional, Business, Scientific, Technical, Software Engineering, Artificial Intelligence, Legal, Financial, Economic, Accessibility, Assistive Technology, Strategic, Educational, Organizational, Operational, Historical, Linguistic, Cultural, Experimental (+ suport pentru domenii custom dinamice).

## Tehnologii open-source evaluate

- **Folosite activ (web/local)**: `localStorage`/JSON portabil compatibil JSON-LD, `IndexedDB`, embeddings locale 64-dim (`computeLocalEmbedding`), `AES-256-GCM` Web Crypto API, TypeScript Compiler AST API.
- **Neintroduse redundant**: `SQLite`, `Room`, `FTS5`, `LevelDB`, `ScaNN`, `HNSW`, `Apache Jena`, `Apache Tika`, `ONNX Runtime`, `LiteRT`, `Google Tink` nativ — opțiuni de evaluat strict pentru build-uri native Android/desktop.

## Matrice onestă de status (60 subsisteme)

- **Testate (49)**: acoperite de `tests/knowledge-intelligence.test.ts` (inclusiv `05` Repository AST & graful de importuri via `repository-knowledge.server.ts`).
- **Integrate (11)**: `02` Multimodal (`/api/media/ingest` → `ingestMultimodalAttachmentKnowledge`), `04` Web, `06` Scientific (arXiv + OpenAlex + Crossref), `08` Business/ANAF, `21` Knowledge Understanding, `22/23/24` raționament deductiv/inductiv/abductiv prin LLM + `cognitive-kernel.ts`, `44` Applied Knowledge, `48` Innovation, `50` Knowledge-to-Action, `60` Continuous Knowledge Intelligence Loop (`maintenance-scheduler.ts` în tab-ul activ).
- **Parțiale (0)** · **Neimplementate (0)**.

## Limitări reale declarate

- Căutarea științifică folosește API-urile publice gratuite arXiv, OpenAlex și Crossref, iar decodarea video binară brută fără Gemini/FFmpeg nativ și execuția de daemon OS când toate tab-urile sunt închise rămân în afara runtime-ului web.
- Sincronizarea multi-device Android↔desktop (`knowledgeStore` și `knowledgeDomains`) este integrată în `state-sync.ts` (AES-256-GCM opțional); validarea live pe 2 dispozitive necesită autentificare Google activă.
- Modulele **06–20** din arhitectura țintă (Research, Strategic, Creative, Critical, Learning, Planning, Execution etc.) sunt conectate prin contracte/interfețe, nu sunt declarate implementate.
