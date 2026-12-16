# voice-hybrid — motorul vocal local al AP Agent

Copiat din AP Voice (repo Anticul50/AP-VOICE, commit din 16.12.2026, 21:54).
AP Voice rămâne sursa motorului: îmbunătățirile se fac acolo și se recopiază aici.

## Ce conține

| Folder | Ce face |
|---|---|
| `lib/audio/` | Detectarea vorbirii (Silero VAD) și puntea opțională Pipecat |
| `lib/asr/` | Ascultare: voce → text cu Sherpa-ONNX (Whisper), într-un worker |
| `lib/tts/` | Vorbire: text → voce cu Supertonic (ONNX) |
| `lib/llm/` | „Creier” local în browser: WebLLM (WebGPU) |
| `lib/runtime/` | Detectarea hardware-ului și varianta CPU/WASM când lipsește WebGPU |
| `lib/memory/`, `lib/semantic/`, `lib/cognitive/` | Dependențe interne ale motorului (memoria AP Voice). NU înlocuiesc memoria Aura. |
| `lib/global-stop.ts` | Oprirea globală a motorului |
| `runtime/` | Manifestul modelelor (adrese Hugging Face fixate + SHA-256) |
| `workers/` | Workerii pentru WebLLM, Transformers.js și căutarea semantică |

## Stare

- Codul compilează în Aura (`npx tsc --noEmit`: 0 erori în acest folder).
- NU este încă legat de interfața Aura și nici de routerul hibrid. Nimic din aplicație nu-l folosește încă.
- Modelele NU sunt în repo: se descarcă la prima folosire, pe baza manifestului din `runtime/`.
- Testele AP Voice (vitest) nu au fost copiate; Aura folosește `tsx --test`.

## Ce nu s-a copiat, intenționat

- `lib/` dublat din rădăcina AP Voice (copie veche, diferită de `src/lib/`).
- `.cache/sherpa` (23 MB) și `backend/pipecat_bridge.py` (Python).
- Interfața AP Voice (`components/VoiceHome.tsx`).

## Pasul următor

Un adaptor `index.ts` care expune motorul prin contractul comun (ascultă, gândește, vorbește, STOP)
și îl înregistrează ca nivel „local” în routerul hibrid din `src/sdk/hybrid-router.ts`.
