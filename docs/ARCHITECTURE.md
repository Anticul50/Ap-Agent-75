# Arhitectura AP Agent (Aura) — decembrie 2026

```
Telefon (Android, apps/android)                         Server opțional (server.ts, Express + WebSocket)
┌──────────────────────────────────────────┐            ┌──────────────────────────────────────────────┐
│ WebView cu interfața inclusă (React/Vite)│  /api, /ws │ Router hibrid (src/sdk/hybrid-router.ts)     │
│  - agent, chat, voce, echipa, financiar  │ ─────────► │  Gemini · Groq · OpenRouter · local          │
│  - memorie, permisiuni (localStorage)    │            │ AP Cost Guard (înainte de fiecare apel)      │
│ APNative (punte Java/Kotlin):            │            │ Constituția, competențe (skills/), memorie   │
│  - LocalLlm: Gemma 4 / Qwen3 (LiteRT-LM) │            │ Lucru în fundal (deep-work), documente       │
│  - ascultare în fundal (WakeListener)    │            │ Licitații SEAP/TED, WhatsApp Cloud API       │
│  - mementouri (AlarmManager)             │            │ Voce: Piper „Mihai” (sherpa-onnx), Gemini TTS│
│  - echipa cu aplicația închisă (JobSched)│            │ Gemini Live (WebSocket /ws/live)             │
│  - notificările telefonului (Listener)   │            └──────────────────────────────────────────────┘
└──────────────────────────────────────────┘                         │
            │ cont Google (opțional)                                  │
            ▼                                                         ▼
   Firebase Auth + Firestore (sincronizare)          Gmail / Calendar / Drive (din aplicație, cu cheia sesiunii)
```

- **Interfața**: `src/App.tsx` (ecranele), `src/components/*`, `src/lib/*` (client), `src/sdk/*` (logica agentului, comună).
- **Platforme**: `src/platform/native-bridge.ts` (Android/desktop/web), `apps/android`, `apps/desktop` (Electron).
- **Date**: pe dispozitiv implicit; sincronizare opțională `src/lib/state-sync.ts` (Firestore `users/{uid}/appState/{cheie}`).
- **Server opțional**: în aplicația Android, `/api` merge la serverul ales (`src/lib/server-base.ts`); fără server răspunde modelul local.
