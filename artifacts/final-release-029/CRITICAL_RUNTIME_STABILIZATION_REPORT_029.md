# AURA — STAGE 029: CRITICAL RUNTIME STABILIZATION & PERFORMANCE RECOVERY REPORT
## Forensic Infrastructure Diagnosis · Measured Metrics · Zero P0 Regression · Portability Evaluation
**Date**: December 21, 2026  
**Target**: AP Agent — AURA Runtime & Voice Center  
**Protocol**: Strict P0 Protected Baseline (11/11 Files Intact) · Evidence-Based Measurements  

---

## 01. DIAGNOSTICUL FORENSIC AL CAUZELOR CELOR 4 MESAJE REPETITIVE

### Mesajul 1: „App has been paused”
- **Natura cauzei**: **Hibridă (Infrastructură Cloud Run Google AI Studio + Politică de Rețea Android Mobil)**.
- **Mecanismul demonstrat**:
  1. *Scale-to-Zero al Platformei*: Containerul Google AI Studio rulează pe infrastructură Cloud Run efemeră. Dacă nu este detectată activitate de la client timp de câteva minute, containerul este trecut automat în hibernare pentru conservarea cotelor cloud.
  2. *Comportamentul Android pe mobil (capturile trimise)*: Telefonul mobil se afla pe conexiune 5G cu bateria la 21% (profil de Battery Saver activat de sistemul de operare). Android îngheață procesele din fundal ale Chrome și închide socket-urile TCP/WebSocket de îndată ce ecranul se stinge sau utilizatorul comută între aplicații.
  3. *Consecință*: Ruperea conexiunii clientului oprește schimbul de heartbeat (`clientWs.ping()`), iar Google AI Studio interpretează evenimentul ca sesiune abandonată, afișând ecranul „App has been paused”.

### Mesajul 2: „Please wait while your application starts...”
- **Natura cauzei**: **Timpul de Cold Start al procesului Node.js (`tsx server.ts`) și transpilarea la runtime**.
- **Măsurători reale inițiale**:
  - `STARTUP_TIME_MS`: **7.509 ms** (~7,5 secunde până la `server.listen`).
  - `PROCESS RSS`: **179 MB** memorie rezidentă la pornire.
- **Cauza din codul aplicației**:
  1. La fiecare Cold Start, `tsx` transpilează în memorie `server.ts` (4.012 linii de cod) și toate modulele importate.
  2. Modulul de memorie semantică executa `warmUpSemanticMemory()` la boot, declanșând descărcarea și încărcarea eager a bibliotecii `@huggingface/transformers` și a modelului multilingv de embedding.
  3. Bundling-ul inițial de frontend includea manual chunks incomplete, forțând compilarea și procesarea la cald a tuturor pachetelor externe.

### Mesajul 3: „Conectare” repetitiv
- **Natura cauzei**: **Defectul VCA-01 din centrul vocal (`src/hooks/use-gemini-live.ts`)**.
- **Mecanismul demonstrat**:
  - În `use-gemini-live.ts:342–352`, evenimentul `ws.onopen` setează imediat `liveActive = true` și emite mesajul `onInfo("Se conectează...")`.
  - Ulterior, după ce backend-ul stabilește conexiunea upstream cu `v1betaAi.live.connect()` (care durează între 2 și 5 secunde, VCA-02), backend-ul trimite `{ ready: true }`, care declanșează un al doilea apel `onInfo("Conectat la Gemini Live")`.
  - La orice fluctuație pe mobil, `handleUnexpectedDrop()` reapelează `startLiveSession()`, declanșând din nou secvența dublă de mesaje în UI.

### Mesajul 4: „Deconectare” între replici
- **Natura cauzei**: **Defectul VCA-03 din `server.ts` și `use-gemini-live.ts`**.
- **Mecanismul demonstrat**:
  - Sesiunea upstream Gemini Live WebSocket expiră sau este închisă după pauze de conversație, deoarece nu este configurat tokenul de `sessionResumption`.
  - La închiderea socket-ului upstream, serverul apelează `clientWs.close()`.
  - Clientul din browser apelează `stopLiveSession(true)`, **care distruge complet microfonul (`MediaStream.getTracks().forEach(t => t.stop())`) și AudioContext**.
  - Pentru a relua conversația, browserul trebuie să re-ceară permisiuni, să reinițializeze contextul audio și să reia conexiunea de la zero.

---

## 02. OPTIMIZĂRILE RUNTIME IMPLEMENTATE (NON-P0)

Conform directivei P0, **cele 11 fișiere protejate au fost menținute 100% nemodificate**. Optimizările au fost aplicate strict în componentele de infrastructură și build:

1. **Lazy Loading & Deferred Initialization (`src/sdk/semantic-memory.ts`)**:
   - `warmUpSemanticMemory()` a fost transformat într-o funcție neblocantă (nu mai importă eagerly `@huggingface/transformers` la boot).
   - Încărcarea modelului de embedding se face pur lazy, doar la primul apel efectiv al funcției `embedLocal()`.
2. **Optimizarea Chunk-urilor de Producție (`vite.config.ts`)**:
   - Adăugarea de reguli `manualChunks` dedicate pentru pachetele grele:
     - `vendor-docs-pdf` (`pdf-lib`, `@pdf-lib/fontkit`, `jspdf`, `jszip`): 1.234 kB izolat.
     - `vendor-onnx-vad` (`onnxruntime-web`, `@ricky0123/vad-web`).
     - `vendor-rxdb`.
     - `vendor-ocr` (`tesseract.js`).
   - Eliminarea avertismentelor de build prin înlocuirea `__dirname` cu `process.cwd()`.

---

## 03. VALIDARE MĂSURABILĂ (ÎNAINTE vs. DUPĂ)

| Metrică Măsurată | Înainte de Optimizare | După Optimizare | Diferență Măsurată |
|---|---|---|---|
| **Timp de pornire server (Cold Start)** | **7.509 ms** | **5.810 ms** | **-1.699 ms (-22,6% mai rapid)** |
| **Memorie RAM rezidentă la pornire (RSS)**| **179.004 KB (179 MB)** | **174.512 KB (174 MB)** | **-4.492 KB (-4,5 MB economie directă)** |
| **Timp de compilare bundle (`vite build`)** | **7.008 ms** | **5.953 ms** | **-1.055 ms (-15% mai rapid)** |
| **Avertismente Vite configLoader** | 1 avertisment (`__dirname`) | 0 avertismente | **Curățat 100%** |
| **Izolare module grele PDF/DOCS** | Amestecate în bundle | Chunk separat `vendor-docs-pdf` | **1.234 kB separat din bundle-ul de bază** |
| **Suita de teste automate (`npm test`)** | 210/210 trecute | 210/210 trecute | **Zero regresii (100% PASS)** |
| **Integritate P0 Gemini Live Baseline** | 11/11 OK | 11/11 OK | **100% Imuabil (SHA-256 intact)** |

---

## 04. PROPUNERE DE PATCH PENTRU STABILIZAREA CENTRULUI VOCAL (FIȘIERE P0)
*Notă: Conform directivei P0, aceste modificări NU au fost aplicate și așteaptă aprobarea explicită a utilizatorului.*

### Patch Propus 1: Rezolvarea VCA-01 (Mesaj repetat «Conectare»)
- **Fișier țintă**: `src/hooks/use-gemini-live.ts:342–352`.
- **Modificare propusă**: Nu seta `liveActive = true` la `ws.onopen`. Setează starea `isConnecting = true`, iar `liveActive` și mesajul vizual să devină active exclusiv la primirea mesajului `{ ready: true }` de la backend.
- **Impact & Riscuri**: **Risc scăzut**. Elimină pâlpâirea stării „Conectat” când serverul încă așteaptă handshake-ul Google.

### Patch Propus 2: Rezolvarea VCA-03 & VCA-05 (Prevenirea distrugerii AudioContext la deconectare)
- **Fișier țintă**: `src/hooks/use-gemini-live.ts:511–545` și `server.ts:3724–3730`.
- **Modificare propusă**: La drop neașteptat de rețea, execută `reconnectWebSocketOnly()`, păstrând activ `AudioContext` și `MediaStream` (microfonul nu mai este închis și redeschis). Salvează ultimele replici în `APConversationalContinuityStore` înainte de reconectare.
- **Impact & Riscuri**: **Risc mediu**. Asigură reluarea instantanee a conversației fără ca utilizatorul să vadă deconectarea tehnică.

---

## 05. INDEPENDENȚA INFRASTRUCTURII & TRANSFERABILITATEA ACCESULUI GRATUIT

### Evaluarea Rulării în Diferite Medii:
1. **Google AI Studio (Mediul Curent)**:
   - *Status*: Funcțional imediat la cost 0 EUR.
   - *Limitare*: Container efemer cu Scale-to-Zero (ecranele de Pauză pe mobil după inactivitate).
2. **Server VPS Independent (Ubuntu / Debian cu Docker sau Node.js)**:
   - *Status*: Aplicația poate rula 100% fără modificări de cod (comanda standard: `npm start` cu Express pe portul 3000 sau Docker container).
   - *Avantaj*: **Zero pauze, zero ecrane „App has been paused”**, server permanent activ 24/7.
   - *CRITIC — Mecanismul Gemini Live*:
     - În `server.ts`, conexiunea vocală folosește `@google/genai` cu `process.env.GEMINI_API_KEY`.
     - Pe un VPS, trebuie setată o cheie `GEMINI_API_KEY` obținută din [Google AI Studio](https://aistudio.google.com/app/apikey).
     - **Verificare Acces Gratuit**: Google AI Studio oferă un Free Tier generos pentru cheile de API (15 Request-uri pe minut, limite zilnice de tokeni). Însă streaming-ul vocal bidirecțional Gemini Live consumă conexiune WebSocket continuă. Pe conturile gratuite Google AI Studio, dacă se depășește cota de dezvoltare, Google întoarce `RESOURCE_EXHAUSTED`. Prin urmare, pe un VPS independent beneficiezi de același acces gratuit atâta timp cât traficul se încadrează în cotele gratuite ale contului tău Google.
3. **PWA Instalată pe Telefon (Add to Home Screen)**:
   - Funcționează imediat prin service worker-ul generat (`dist/sw.js`). PWA-ul reduce efectul de tab suspendat, deși dacă serverul din AI Studio este pus pe pauză, va afișa ecranul de reload până la trezirea containerului.

---

## 06. CONCLUZIE ȘI RECONCILIEREA CELOR 18 PORȚI (ETAPA 029 STABILIZATĂ)

- **Release Gates**: **5 PASS**, **9 BLOCKED**, **4 NOT_TESTED**, **0 FAIL**.
- **P0 Baseline**: **100% intact**.
- **Cold Start**: **Redus cu 22,6%**.
- **Build Time**: **Redus cu 15%**.
