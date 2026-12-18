# Raportul auditului tehnic AP Agent — 18.12.2026

Ramura: `audit` (din `main` @ f6e8cbb). **Nu e integrată în `main`**: așteaptă aprobarea.
CI pe ramura `audit`: **verde** — tipuri, construire web, 73 de teste, accesibilitate (axe), APK Android.

## Rezumat
- Nicio funcție eliminată: 0 fișiere șterse, 0 funcții exportate scoase, aceleași 50 de rute API (verificat cu `git diff`).
- Testele: **58 → 73**, toate trec. Accesibilitate: **11 critice + 58 grave → 0 + 0**.
- AP Cost Guard: **7 tipuri de apeluri plătite** nu verificau limita înainte → reparate și păzite de un test.
- Infrastructură: CI complet (`.github/workflows/ci.yml`), `package-lock.json` (construire reproductibilă), APK cu interfața inclusă,
  semnare stabilă pregătită (cere cheia ta), documentație în `docs/`.

## Linia de bază vs după audit

| Măsură | Înainte | După |
|---|---|---|
| Erori de tipuri | 0 | 0 |
| Teste | 58 trec | 73 trec |
| Accesibilitate (axe, 22 ecrane) | 11 critice, 58 grave, 21 medii | 0 critice, 0 grave, 2 medii |
| Apeluri AI plătite fără Cost Guard | 7 | 0 (test de arhitectură) |
| Construire reproductibilă | nu (fără lock npm) | da |
| Limba paginii | `en` (greșit) | `ro` |
| Vulnerabilități npm | — (nu se putea verifica) | 0 critice, 2 grave, 9 medii (vezi D1) |
| CI | doar APK | tipuri + web + teste + accesibilitate + APK |

## Probleme

| ID | Domeniu | Problemă | Unde | Gravitate | Stare | Dovadă |
|---|---|---|---|---|---|---|
| A1 | Cost Guard | 7 apeluri plătite (PDF, Drive, OCR, transcriere, TTS, embedding, decizii) doar contorizau, fără verificare înainte | `server.ts` | gravă | **reparat** (`assertAiBudget`; la limită: voce/transcriere locale) | `tests/server-guards.test.ts` |
| A2 | Accesibilitate | contrast insuficient la textul secundar (37 elemente, 11 ecrane) | toată interfața | gravă | **reparat** | axe: 0 |
| A3 | Accesibilitate | ~30 de liste/câmpuri fără etichetă; buton „Trimite” fără nume | Task-uri, Mementouri, Hunter, Memorie, Bibliotecă, Chat… | critică | **reparat** | axe: 0 |
| A4 | Accesibilitate | numele butonului Workspace nu conținea textul vizibil (20 ecrane) | antet | gravă | **reparat** | axe: 0 |
| A5 | Accesibilitate | textul Constituției nu se derula din tastatură | Constituția | gravă | **reparat** | axe: 0 |
| A6 | Accesibilitate | pagina declarată în engleză (`lang="en"`) → cititorul de ecran pronunță greșit | `index.html` | gravă | **reparat** | revizuire |
| A7 | Accesibilitate | lipsă titlu de nivel 1 pe ecranele interne | layout | medie | **reparat** | axe |
| A8 | Accesibilitate | ordinea titlurilor (h3 după h1) pe 2 ecrane | Echipa / setări | medie | rămas | axe |
| A9 | Construire | lipsă `package-lock.json`: versiuni nefixate | rădăcină | medie | **reparat** | CI `npm ci` |
| A10 | Fiabilitate | Firebase deschidea conexiune la rețea la simplul import (și fără internet) | `firebase-client.ts` | medie | **reparat** (doar în dezvoltare, cu internet) | teste fără erori de rețea |
| A11 | Android | WebView-ul ascuns al echipei avea acces implicit la fișiere (Android 10) | `TeamJobService.java` | medie | **reparat** | revizuire |
| A12 | GDPR | nu exista ștergerea tuturor datelor | Setări | medie | **reparat** (Confidențialitate → Șterge toate datele) | revizuire |
| D1 | Dependențe | `exceljs` → `unzipper` (Zip Slip, gravă), `archiver`, `uuid`; `vite-plugin-pwa` → `glob`/`minimatch` (medii, doar la construire) | `package.json` | gravă | **decizie** | `npm audit` |
| D2 | Firestore | `cost_ledger` citibil de oricine | `firestore.rules` | medie | **decizie** (cere republicarea regulilor) | revizuire |
| D3 | Cheie publică | cheia Firebase din `firebase-applet-config.json` nerestricționată | Google Cloud | mică | **decizie** (o setezi în consolă) | scanare secrete |
| D4 | Android | fără cheie de semnare stabilă: fiecare APK cere dezinstalarea celui vechi | CI | medie | **pregătit**, cere cheia ta | `docs/RELEASE.md` |
| D5 | Performanță | fișierul JS principal are 2,7 MB (790 KB comprimat) | `dist/` | medie | rămas (împărțire propusă) | `vite build` |
| D6 | Cod | `App.tsx` (4.150 rânduri) și `server.ts` (3.850) prea mari | rădăcină | mică | rămas (plan propus, neaplicat) | — |

## Ce NU s-a putut verifica de aici
- Telefonul real: Gemma pe S26 FE (viteză, memorie, calitatea limbii române), TalkBack, notificările, echipa cu aplicația închisă.
- Modelele reale (Gemini, Groq): evaluarea comportamentului (`eval/`) cere cheie — rulează sub Cost Guard când o pui.
- Regulile Firestore cu emulatorul și construirea aplicației desktop (Electron) — nu sunt încă în CI.

## Decizii pentru tine
1. **D1 — `exceljs`**: îl înlocuiesc cu o bibliotecă fără vulnerabilități (recomandat) sau rămâne (risc mic: fișierele se citesc în memorie)?
2. **D2 — `cost_ledger`**: restrâng citirea la utilizatorul autentificat? Apoi republici regulile (același mesaj pentru agentul din AI Studio).
3. **D3**: restricționezi cheia publică Firebase în Google Cloud → Credentials (te ghidez pas cu pas).
4. **D4**: creezi cheia de semnare (o singură dată, pe calculator sau Android Studio) și o pui în GitHub Secrets — instrucțiuni în `docs/RELEASE.md`.
5. **Integrare**: aprobi integrarea ramurii `audit` în `main` (și actualizarea AP-VOICE)?

## Etapa următoare propusă (prioritizat)
1. Probă pe telefon (Gemma, notificări, echipa) + reparații din folosire.
2. D1–D4 de mai sus.
3. Evaluarea agentului pe modelul real (după cheia Gemini), sub Cost Guard.
4. Împărțirea fișierului JS principal (încărcare mai rapidă pe telefon) și a `App.tsx` / `server.ts` pe module, cu teste înainte.
5. Regulile Firestore testate cu emulatorul în CI; construirea desktop în CI.
