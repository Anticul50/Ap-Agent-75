# Testare

| Ce | Comandă | Unde rulează |
|---|---|---|
| Tipuri | `npx tsc --noEmit` | CI (`ci.yml`) |
| Construire web | `npx vite build` | CI |
| Teste (73: unitare, integrare, arhitectură) | `npm test` | CI |
| Accesibilitate APS (axe, 22 de ecrane) | vezi `docs/ACCESS_POWER_STANDARD.md` | CI |
| APK Android | `gradle -p apps/android assembleDebug` (după copierea `dist/` în `apps/android/app/src/main/assets/`) | CI (`android-apk.yml`) |

Fișiere de test: `tests/*.test.ts` (Node test runner prin `tsx`). Cele noi din audit:
- `tests/ap-core.test.ts` — financiar PFA, echipa de agenți, permisiuni, politica de „da”, modelul de pe telefon, serverul opțional,
  sincronizare, notificări, licitații, WhatsApp Business (totul simulat, fără rețea și fără chei);
- `tests/server-guards.test.ts` — Cost Guard pe fiecare apel plătit (test de arhitectură) și pornirea reală a serverului
  (cheia de acces, CORS, chat fără chei).

Evaluarea comportamentului agentului: `eval/cases.jsonl` + `scripts/eval-run.ts` (cere cheie Gemini; rulează sub Cost Guard).
