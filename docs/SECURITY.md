# Securitate și confidențialitate — stare după auditul din 18.12.2026

## Protecții existente (verificate)
- **Cheia de acces** (`AP_ACCESS_KEY`): toate rutele `/api/*` cer antetul `x-ap-key`; excepții: `/api/health`, `/api/access/status`,
  `/api/whatsapp/webhook` (verificat cu token + semnătură HMAC). WebSocket Live cere `?k=`. Comparație în timp constant.
- **CORS**: permis doar originii aplicației Android (`https://appassets.androidplatform.net`).
- **Citirea linkurilor (SSRF)**: doar http(s), fără adrese private / metadate cloud, redirecționări reverificate, limită 8 MB.
- **Conținutul terților** (e-mail, WhatsApp, notificări, pagini, licitații, documente) e marcat ca date, nu instrucțiuni;
  acțiunile ireversibile cer „da” (politica de acțiuni, testată).
- **Android**: puntea `APNative` răspunde doar originii de încredere; WebView fără acces la fișiere; componente exportate:
  doar ecranul principal și serviciul de notificări (protejat de permisiunea sistemului).
- **Secrete**: niciun secret în cod sau în istoricul Git (scanare: chei Google/Groq/OpenAI/HF/GitHub, chei private).

## Probleme găsite (vezi docs/AUDIT_REPORT.md)
- `cost_ledger` citibil de oricine în `firestore.rules` → propunere: citire doar pentru utilizatorul autentificat; cere republicarea regulilor.
- Cheia publică Firebase (`firebase-applet-config.json`) — publică prin natura ei, dar trebuie **restricționată** în Google Cloud
  (Credentials → cheia → restricții de site: domeniile tale; restricții de API: Firebase).
- Dependența `exceljs` aduce `unzipper` cu o vulnerabilitate gravă (Zip Slip) — risc mic (se citește în memorie, nu se extrage pe disc),
  dar trebuie înlocuită (SheetJS sau citire XLSX proprie).

## Date personale (GDPR)
| Date | Unde | Cât timp | Ștergere |
|---|---|---|---|
| Memorie, conversații, task-uri, financiar, permisiuni | dispozitiv (localStorage/IndexedDB); opțional Firestore (cont propriu) | până le ștergi | Setări → Confidențialitate → „Șterge toate datele”; cloud: din cont |
| Notificările telefonului | doar telefon | 48 h, max. 150 | automat / „Șterge toate datele” |
| Mesaje WhatsApp Business | server (`.ap-agent-data/whatsapp.json`) | ultimele 300 | ștergerea fișierului |
| Licitații găsite | server | ultimele 150 | automat |
| Cheia Google (Gmail/Calendar/Drive) | doar sesiunea browserului | ~1 oră | deconectare / expirare |
