# DEPENDENCY LICENSES & SECURITY AUDIT

**Verified against:** `package.json`, `bun audit` (v1.4.5), and `android/app/build.gradle.kts`.

---

## 1. Web & Server Runtime Dependencies (`package.json`)

| Package | Version Range | License | Commercial Use Safe? | Actual Usage Status |
|---|---|---|---|---|
| `react`, `react-dom` | `^19.0.1` | **MIT** | Yes | Core web UI |
| `express` | `^4.21.2` | **MIT** | Yes | HTTP API server (`server.ts`) |
| `@google/genai` | `^3.9.0` | **Apache-2.0** | Yes | Optional Gemini text/audio/Live provider |
| `ws` | `^8.23.2` | **MIT** | Yes | WebSocket relay `/ws/live` |
| `xstate` | `^5.33.5` | **MIT** | Yes | Voice lifecycle machine (`src/sdk/voice-machine.ts`) |
| `firebase` | `^13.5.0` | **Apache-2.0** | Yes | Optional cloud sync & auth |
| `tesseract.js` | `^7.0.0` | **Apache-2.0** | Yes | Client-side image OCR (`src/lib/local-ocr.ts`) |
| `jspdf` | `^4.2.1` | **MIT** | Yes | UPA PDF report export |
| `lucide-react` | `^0.546.0` | **ISC** | Yes | UI icons |
| `motion` | `^12.23.24` | **MIT** | Yes | Orb & drawer animations |
| `dotenv` | `^17.2.3` | **BSD-2-Clause** | Yes | Server env loading |
| `rxdb` | `^17.6.0` | **Apache-2.0** (OSS core; premium storage plugins commercial) | OSS Core Yes | Installed; active client persistence currently uses native Web IndexedDB (`src/sdk/indexeddb-store.ts`) |
| `@firebase/eslint-plugin-security-rules` | `^0.0.2` | **Apache-2.0** | Dev/Security Tool | Firestore rule audit plugin |
| `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tsx`, `typescript`, `vite-plugin-pwa` | Dev / Build | **MIT** / **Apache-2.0** | Yes | Build & dev toolchain |

---

- `ppu-paddle-ocr` — **MIT** (© PT Perkasa Pilar Utama; citirea textului din poze, pe dispozitiv)
- PaddleOCR PP-OCRv6 small — **Apache-2.0** (© PaddlePaddle Authors; modele descărcate la prima folosire, nu sunt în acest proiect)

## 2. Optional Native / Android Dependencies (`android/app/build.gradle.kts` & SDK Specs)

- `com.google.crypto.tink:tink-android` — **Apache-2.0** (Android build only; not compiled in container)
- `com.google.mediapipe:tasks-vision` — **Apache-2.0** (Android build only)
- `com.google.adk:google-adk-kotlin-*` — **Apache-2.0** (Android build only)
- `sherpa-onnx` — **Apache-2.0** (Optional native offline Romanian STT/TTS interface in `src/sdk/voice-adapters.ts`)
- `silero-vad` — **MIT** (Optional native neural VAD interface)
- `whisper.cpp` — **MIT** (Optional local Whisper server interface)

**Copyleft / GPL Check:** No GPL, AGPL, or proprietary viral dependencies exist in runtime or native specs.

---

## 3. Dependency Vulnerability Audit (`bun audit`)

Ran `bun audit` on 2026-12-13 (`5` advisories reported across dependency graph):
1. **`ws` (`@google/genai > ws`, `rxdb > graphql-ws > ws`, direct `ws@8.23.2`) — High (`GHSA-37g9-w4hg-h9qr`):** Advisory applies to `ws >=8.0.0 <8.23.0` for unbounded automatic pong memory exhaustion; direct `ws` in root `package.json` resolves `^8.23.2` (patched upstream), while transitive sub-resolutions in `bun.lock` flagged `8.22.0`. Server `/ws/live` enforces payload cap (`2 MB`) and budget gating.
2. **`glob@11.1.0` (`vite-plugin-pwa > workbox-build > glob`) — 2 Moderate build-time advisories:** Build tooling only, never exposed on runtime HTTP server.
3. **`minimatch` (`@firebase/eslint-plugin-security-rules`, `vite-plugin-pwa`) — 2 Moderate dev/build-time advisories:** Dev/build tooling only, not imported into runtime server or frontend bundle.
