# AP Cost Guard

Limita lunară de cost pentru apelurile AI plătite (implicit **6 €/lună**, se poate ridica doar cu aprobarea explicită a utilizatorului:
`POST /api/sdk/budget { monthlyCeilingEur, userApproved: true }`). Implementare: `src/sdk/security-cost-guard.ts` (`CostBudgetGuard`).

## Regula
Fiecare apel AI plătit trece **înainte** prin `assertAiBudget()` / `canSpend()` și **după** prin `trackAi()` (consumul real).
Testul `tests/server-guards.test.ts` pică dacă apare un apel nou fără verificare.

## Inventarul apelurilor (server.ts)

| Funcție / rută | Model | Verificare înainte | La limită |
|---|---|---|---|
| Chat / voce (`runAgentTurn`, `generateWithTextFallback`) | Groq → gemini-3.5-flash-lite (direct Flash-Lite pentru internet și atașamente) | da (rută + helper) | Groq/OpenRouter (dacă există) → răspuns local onest / modelul de pe telefon |
| Lucru în fundal (`deepLlm`) | Groq → gemini-3.5-flash-lite; căutarea pe gemini-3.5-flash-lite | da | eroare clară „limita de cost” |
| Citire PDF în lucru (`deepReadUrl`) | gemini-3.5-flash-lite | **da (adăugat în audit)** | pagina e sărită |
| PDF din Drive (`/api/extract-file`) | gemini-3.5-flash-lite | **da (adăugat)** | eroare clară |
| OCR (`/api/scan-document`) | gemini-3.5-flash-lite | **da (adăugat)** | eroare clară |
| Transcriere (`geminiTranscribe`) | gemini-3.5-transcribe | **da (adăugat)** | recunoașterea locală (telefon / Whisper) |
| Voce citită (`synthesizeSpeechWav`) | gemini-3.8-(flash-lite-)tts | **da (adăugat)** | vocea locală Piper „Mihai” / vocea telefonului |
| Embedding (`embedTextCached`, `/api/embeddings/embed`) | gemini-embedding-2 | **da (adăugat)** | memoria după sens locală (MiniLM) |
| Decizii (`/api/decisions/...`) | gemini-decision-1 | **da (adăugat)** | eroare clară |
| Gemini Live (WebSocket) | gemini-4-live | da | sesiunea nu pornește, mesaj „modul local” |

## Ordinea de rutare
1. **Local** (gratuit): reguli deterministe, modelul de pe telefon (Gemma 4 / Qwen3), vocea Piper.
2. **Gratuit / ieftin**: Groq (modele deschise), OpenRouter — doar dacă există cheile.
3. **Plătit**: Gemini — sub limita lunară.

## Cost estimat (utilizare normală, orientativ)
Chat ~0,001–0,01 €/mesaj; lucru în fundal ~0,02–0,05 €/lucrare; Live ~0,5 €/sesiune lungă; echipa locală 0 € (raportul de vineri și ideile pentru revistă ~0,05 € fiecare).
