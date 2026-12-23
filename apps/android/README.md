# AP Agent pentru Android

Același AP Agent (aceeași interfață, același server), într-o aplicație Android care poate asculta „Agent, …” și când ecranul e închis.

## Ce face
- Deschide aplicația AP Agent publicată într-un WebView, cu `window.APNative` (contractul din `src/platform/native-bridge.ts`).
- **Ascultare în fundal:** serviciu în prim-plan cu notificare permanentă („Vorbește” / „Oprește”).
  - pe telefon se detectează doar dacă cineva vorbește (după energie); cât e liniște nu pleacă nimic;
  - frazele scurte (0,4–4,5 s) merg la `/api/voice/wake` (Groq Whisper); dacă încep cu „Agent”, restul devine comandă;
  - „Agent” singur: ascultă următoarea frază (max. 8 s) și o transcrie prin `/api/voice/stt`;
  - maximum 20 de fraze pe minut, pauză cât vorbește agentul, ore de liniște;
  - audio merge doar la serverul aplicației (aceeași adresă https), nu altundeva.
- Fișiere: butonul de atașare deschide alegătorul de fișiere Android (orice tip, mai multe deodată).

## Ce trebuie
- Pe server: `GROQ_API_KEY` în AI Studio → Settings → Secrets (fără ea, ascultarea în fundal se oprește cu un mesaj clar; restul aplicației merge).
- Pe telefon: permisiunile pentru microfon și notificări; ascultarea se pornește din Setări → Voce → „Ascultare în fundal”.
- Samsung: pentru ascultare stabilă, Setări → Aplicații → AP Agent → Baterie → „Nerestricționat”.

## Construire (doar când ceri)
GitHub → Actions → „Android APK” → Run workflow (opțional cu adresa aplicației). APK-ul apare la final ca artefact de descărcat. Nu pornește singur.

## Stare
La fiecare construire, aplicația e instalată pe un Android virtual și trebuie să pornească și să arate ecranul principal; altfel APK-ul nu se publică. Microfonul, vocea și ascultarea în fundal se verifică doar pe telefonul real.
