# AP AGENT — Conversation Intelligence Engine (30 Subsisteme)

Motor conversațional cognitiv modular, local-first, independent de furnizorul AI și compatibil cu cost 0 EUR suplimentar. Reutilizează componentele existente din AP Agent fără duplicare arhitecturală.

## Fluxul unificat (10 etape)

`Percepție → Înțelegere → Contextualizare → Recuperare memorie → Identificare intenție → Raționament → Decizie → Răspuns sau acțiune → Validare → Actualizare contextuală`

## Reutilizare (fără duplicare)

- `src/sdk/conversation-guidance.ts` — context orar, extragere corecturi de sesiune, stil conversațional și vocal.
- `src/sdk/voice-nlp-engine.ts` — descompunere comenzi complexe și extragere entități în limba română.
- `src/sdk/voice-machine.ts` — automat XState cu stare explicită `interrupted` (barge-in).
- `src/hooks/use-agent-voice.ts` — voce hibridă, `interruptByUser()`, comutare `bargeIn`.
- `src/hooks/use-gemini-live.ts` & `server.ts` `/ws/live` — streaming WebSocket, semnale `interrupted`.
- `src/lib/privacy-filter.ts` — anonimizare PII (`sanitizeForAi`) înainte de apeluri AI.
- `src/lib/offline-queue.ts` — coadă de cereri offline.
- `src/lib/state-sync.ts` & `src/lib/firebase-sync.ts` — sincronizare stări între dispozitive.
- `src/lib/company-search.ts` — parsare comenzi Hunter (`parseCompanySearchCommand`, `wantsDossier`).
- `src/sdk/ap-agent-core.ts` — normalizare ezitări STT, intenție 9D, Cost Guard, mod hibrid, autoverificare.
- `src/sdk/cognitive-kernel.ts` — 10 axe de context, 14 moduri de raționament, ton prudent, ciclu cognitiv.

## Matrice onestă de status (30 subsisteme)

| # | Subsistem | Status | Observație tehnică |
|---|-----------|--------|-------------------|
| 01 | Natural Conversation Engine | integrat | Stil firesc în `conversation-guidance.ts` + hint dinamic `server.ts`. |
| 02 | Semantic Understanding Engine | integrat | Analiză lexical-semantică locală + înțelegere LLM pe server. |
| 03 | Intent Recognition Engine | testat | Reutilizează `analyzeIntent9D`, `voice-nlp-engine.ts` și detectare acțiuni. |
| 04 | Conversational Context Engine | testat | 10 axe din `cognitive-kernel.ts` + fereastră activă pe fir de conversație. |
| 05 | Persistent Conversation Memory | integrat | Persistă fire multiple local + sincronizare Firestore (`conversationThreads`, `conversationFeedback`, `conversationMeta`) via `state-sync.ts` cu tombstones; validare pe 2 dispozitive necesită cont Google activ. |
| 06 | Cross-Conversation Intelligence | testat | Indexare și corelare lexical-contextuală între fire diferite. |
| 07 | Conversation Recovery Engine | testat | Checkpoint explicit conectat automat în `App.tsx` (chat + Live error) și `saveRecoveryCheckpoint`. |
| 08 | Conversational Continuity Engine | testat | Reia ultimele decizii, corecturi și puncte deschise per fir. |
| 09 | Dynamic Dialogue Management | testat | Ajustează adâncimea (`brief`/`balanced`/`deep`) și clarificarea pe tură. |
| 10 | Multilingual Intelligence | testat | Detecție română prioritară + en/fr/de/es/it de bază; răspuns prioritar în română. |
| 11 | Voice Conversation Intelligence | integrat | Conectat cu AP Voice (`use-agent-voice.ts`, `voice-machine.ts`, `use-gemini-live.ts`). |
| 12 | Real-Time Streaming Conversation | integrat | Streaming SSE / WebSocket `/ws/live` cu indicii cognitive active per tură și procesare locală sub-milisecundă. |
| 13 | Full-Duplex Communication | integrat | `duplex-audio-gate.ts` + barge-in Live/Web cu atenuare adaptivă anti-ecou peste WebRTC AEC; anularea acustică fizică pe difuzor depinde de dispozitiv/OS. |
| 14 | Intelligent Interruption Management | testat | `interruptByUser()` + `voice-machine.ts` + detecție schimbare subiect + checkpoint barge-in. |
| 15 | Conversational Error Correction | testat | `normalizeSpokenInput` (ezitări STT) + `extractSessionCorrections`. |
| 16 | Implicit Meaning Engine | testat | Rezolvă referințe scurte (`ea`, `el`, `asta`, `continuă`) din contextul recent. |
| 17 | Disambiguation Engine | testat | Cere clarificare punctuală doar când referința sau ținta lipsește. |
| 18 | Conversational Reasoning Engine | testat | Delegare către `selectReasoningModes` (14 moduri) din `cognitive-kernel.ts`. |
| 19 | Multi-Thread Conversation Management | testat | Fire independente (`create`/`switch`/`delete`/`export`) în `conversation-intelligence.ts` și persistare automată în `App.tsx`. |
| 20 | Topic Management Engine | testat | Detector schimbare subiect (`detectTopicShift`) cu păstrarea firului anterior. |
| 21 | Conversational Personalization | testat | Profil dinamic din memorie, stil ales (`responseStyle`) și preferințe. |
| 22 | Conversational Consistency Validator | testat | Detectează contradicții față de corecturile de sesiune și CUI/valori memorate. |
| 23 | Conversation-to-Knowledge Engine | testat | Extrage candidați de cunoștințe (decizii, preferințe, fapte, termene) cu proveniență. |
| 24 | Conversation-to-Task Engine | testat | Extrage sarcini și mementouri potențiale cu etichetă de confirmare. |
| 25 | Conversation-to-Action Engine | testat | Conectat cu `parseCompanySearchCommand`, `wantsDossier` și domenii operaționale. |
| 26 | Conversational Self-Evaluation | testat | Scor determinist: relevanță, grounding, consistență, adecvare vocală. |
| 27 | Conversational Learning Engine | testat | Jurnal de feedback (`pozitiv`/`negativ`/`corectie`), fără mutarea greutăților LLM. |
| 28 | Conversational Privacy Engine | testat | Reutilizează `sanitizeForAi` (CNP, IBAN, card, token), export JSON și ștergere per fir. |
| 29 | Conversational Observability Engine | testat | Trasabilitate pe 10 etape + durată (`durationMs`) afișată în Centru AP AGENT. |
| 30 | Conversational Optimization Engine | testat | Hint per-tură compact (`< 400` caractere), prioritate locală/0 EUR via Cost Guard. |

## Matrice rezumat (30 subsisteme)

- **Testate (24)** · **Integrate (6)** · **Parțiale (0)** · **Neimplementate (0)**

## Limitări reale declarate

- **Full-duplex acustic hardware**: aplicația aplică poarta software adaptivă anti-ecou (`duplex-audio-gate.ts`) și semnale `interrupted`/barge-in peste WebRTC AEC, dar anularea acustică fizică pe difuzor depinde de hardware/OS și de browser.
- **Sync cross-device live**: firele multiple (`ap_conv_threads_v1`), feedback-ul și metadatele de recuperare sunt integrate în `state-sync.ts` (criptabil AES-256-GCM cu tombstones); sincronizarea live între dispozitive necesită autentificare Google.
- **Control extern OS**: acțiunile conversaționale acționează în interiorul AP Agent și al surselor autorizate (ex. Hunter/ANAF); nu controlează arbitrar alte aplicații native Android/desktop.
- **Mediul container curent**: `bzip2` nu este instalat (Piper TTS face fallback curat către Gemini TTS) și `GROQ_API_KEY` nu este setat (routerul folosește Gemini/local).
