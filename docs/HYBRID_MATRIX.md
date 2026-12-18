# Matricea hibridă local-cloud

| Funcție | Fără internet | Fără server (APK) | Fără chei | Cu tot |
|---|---|---|---|---|
| Conversație | modelul de pe telefon | modelul de pe telefon | răspuns local onest / telefon | Gemini (+ rezerve) |
| Memorie, permisiuni | da (local) | da | da | + sincronizare în cloud (cont Google) |
| Task-uri, mementouri | da; mementourile sună cu aplicația închisă (Android) | da | da | da |
| Financiar PFA | da | da | da | + sincronizare |
| Echipa de agenți (locali) | da | da | da | da |
| Raportul de vineri, idei revistă | nu (cer model cloud) | nu | nu | da |
| Notificările telefonului | da (Android) | da | da | da |
| Gmail, Calendar, Drive | nu | nu (cer server pentru PDF; restul din aplicație cu cont Google) | da (cont Google) | da |
| Licitații SEAP/TED | nu | nu | da (server) | da |
| WhatsApp Business | nu | nu | nu (chei Meta) | da |
| Voce citită | vocea telefonului | vocea telefonului | Piper „Mihai” (server) | Gemini TTS / Piper |
| Gemini Live | nu | nu | nu | da |

Testele pentru coloana „fără server și fără chei”: `tests/ap-core.test.ts` (model local, financiar, echipă, permisiuni,
server opțional), `tests/server-guards.test.ts` (chat fără chei = răspuns onest).

## Independență față de furnizori

| Dependență | Dacă dispare | Alternativă |
|---|---|---|
| Gemini (Google) | conversația merge pe Groq/OpenRouter sau pe telefon | modele deschise (Groq, OpenRouter, local) |
| Firebase (Auth, Firestore) | doar sincronizarea între dispozitive se oprește | datele rămân pe dispozitiv; export manual |
| Hugging Face (descărcarea modelului) | modelul nu se poate descărca prima dată | a doua sursă (Qwen3) / oglindă proprie |
| WhatsApp Cloud API (Meta) | doar WhatsApp Business se oprește | deschiderea WhatsApp cu textul pus (fără API) |
| SEAP / TED | panoul arată sursa căzută | celelalte surse continuă |
| Google AI Studio (găzduire, editor) | serverul nu mai e publicat | aplicația Android merge fără server; serverul e Express standard (orice găzduire Node) |
