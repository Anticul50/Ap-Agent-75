import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export type Google40CategoryId =
  | "ai_autonomy"
  | "text_embeddings"
  | "comm_automation"
  | "memory_voice_media";

export type Google40RuntimeStatus = "active_web" | "active_server";

export type GoogleWorkbenchTab =
  | "vision_audio_ai"
  | "text_embedding"
  | "genai_3d"
  | "adk_apis"
  | "charts"
  | "phone"
  | "voice_media";

export interface Google40Technology {
  nr: string;
  id: string;
  name: string;
  functionality: string;
  category: Google40CategoryId;
  runtimeStatus: Google40RuntimeStatus;
  localExecution: boolean;
  requiresDownload: boolean;
  requiresLocalServer: boolean;
  auraNotes: string;
  workbenchTab?: GoogleWorkbenchTab;
}

export const GOOGLE_40_CATEGORIES: ReadonlyArray<{
  id: Google40CategoryId;
  code: string;
  title: string;
}> = [
  { id: "ai_autonomy", code: "01", title: "AI, agenți oficiali și percepție" },
  { id: "text_embeddings", code: "02", title: "Text și embeddings oficiale Google" },
  { id: "comm_automation", code: "03", title: "Comunicare, telefonie și sunet" },
  { id: "memory_voice_media", code: "04", title: "Voce, scanare, 3D și PWA" },
];

/**
 * Doar cele 16 tehnologii Google integrate real (pachete oficiale instalate în package.json,
 * biblioteci oficiale Google sau API-uri native ale browserului). Zero înlocuitori.
 */
export const GOOGLE_40_TECHNOLOGIES: ReadonlyArray<Google40Technology> = [
  {
    nr: "01",
    id: "google-adk-ts",
    name: "Google ADK (@google/adk)",
    functionality: "Orchestrare oficială agenți AI (TypeScript/Node.js)",
    category: "ai_autonomy",
    runtimeStatus: "active_server",
    localExecution: false,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Integrat real cu @google/adk pe server (LlmAgent, FunctionTool, InMemoryRunner), cu AP Cost Guard.",
    workbenchTab: "adk_apis",
  },
  {
    nr: "02",
    id: "mediapipe-vision",
    name: "MediaPipe Vision",
    functionality: "Gesturi, obiecte, expresii faciale și postură",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu @mediapipe/tasks-vision (WASM/GPU live pe camera web).",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "03",
    id: "mediapipe-genai",
    name: "MediaPipe GenAI (Gemma / LiteRT Web)",
    functionality: "Rulare locală modele .task / .litertlm în browser",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu @mediapipe/tasks-genai (LlmInference). Încarcă un fișier local .task / .litertlm sau URL HTTPS.",
    workbenchTab: "genai_3d",
  },
  {
    nr: "04",
    id: "tensorflow-js",
    name: "TensorFlow.js",
    functionality: "Execuția modelelor și calculelor neurale în browser",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu @tensorflow/tfjs (WebGL/CPU): benchmark matriceal și regresie Adam live.",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "05",
    id: "mediapipe-text",
    name: "MediaPipe Text",
    functionality: "Detecție limbă, clasificare BERT și embeddings USE",
    category: "text_embeddings",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu @mediapipe/tasks-text și modelele oficiale Google .tflite (WASM).",
    workbenchTab: "text_embedding",
  },
  {
    nr: "06",
    id: "embedding-gemma-300m",
    name: "EmbeddingGemma 300M",
    functionality: "Căutare semantică vectorială (768D ONNX q8)",
    category: "text_embeddings",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Încarcă modelul real onnx-community/embeddinggemma-300m-ONNX (dtype q8, prefixe oficiale Google) prin @huggingface/transformers.",
    workbenchTab: "text_embedding",
  },
  {
    nr: "07",
    id: "libphonenumber",
    name: "libphonenumber",
    functionality: "Validarea numerelor telefonice",
    category: "comm_automation",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu metadatele Google libphonenumber (pachetul libphonenumber-js), offline.",
    workbenchTab: "phone",
  },
  {
    nr: "08",
    id: "yamnet",
    name: "YAMNet",
    functionality: "Clasificarea sunetelor ambientale (521 clase)",
    category: "comm_automation",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu @mediapipe/tasks-audio și modelul oficial yamnet.tflite live pe microfon.",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "09",
    id: "google-code-scanner",
    name: "BarcodeDetector (QR & coduri de bare)",
    functionality: "Scanarea codurilor QR și de bare",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Scanare locală QR/coduri de bare prin API-ul nativ Chromium BarcodeDetector pe imagini încărcate.",
    workbenchTab: "voice_media",
  },
  {
    nr: "10",
    id: "acoustic-echo-canceler",
    name: "AcousticEchoCanceler",
    functionality: "Eliminarea ecoului vocal",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ și testabil live prin Web Audio / MediaTrackConstraints (echoCancellation).",
    workbenchTab: "voice_media",
  },
  {
    nr: "11",
    id: "noise-suppressor",
    name: "NoiseSuppressor",
    functionality: "Reducerea zgomotului ambiental",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ și testabil live prin Web Audio / MediaTrackConstraints (noiseSuppression).",
    workbenchTab: "voice_media",
  },
  {
    nr: "12",
    id: "automatic-gain-control",
    name: "AutomaticGainControl",
    functionality: "Reglarea automată a microfonului",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ și testabil live prin Web Audio / MediaTrackConstraints (autoGainControl).",
    workbenchTab: "voice_media",
  },
  {
    nr: "13",
    id: "google-model-viewer",
    name: "Google Model Viewer",
    functionality: "Vizualizare 3D glTF / GLB și AR",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Web Component oficial Google @google/model-viewer (cu three) pentru fișiere .glb/.gltf locale.",
    workbenchTab: "genai_3d",
  },
  {
    nr: "14",
    id: "google-workbox",
    name: "Google Workbox",
    functionality: "Service Worker și cache offline PWA",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ real în build și dev prin vite-plugin-pwa (strategii CacheFirst / StaleWhileRevalidate / NetworkOnly).",
  },
  {
    nr: "15",
    id: "google-maps-platform",
    name: "Google Maps Platform",
    functionality: "Hartă, Places (New), Routes, Weather, Air Quality, Pollen, Time Zone, Address Validation, Solar",
    category: "comm_automation",
    runtimeStatus: "active_web",
    localExecution: false,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu @vis.gl/react-google-maps (AdvancedMarkerElement, AutocompleteSuggestion, Route.computeRoutes) și API-urile REST de mediu, fus orar, validare adrese și potențial solar în Integrări → Google Workspace.",
  },
  {
    nr: "16",
    id: "google-charts",
    name: "Google Charts",
    functionality: "Grafice interactive oficiale (coloane, structură, evoluție)",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Încărcat oficial de pe gstatic.com/charts/loader.js (zero chei API, zero OAuth) pe date reale din AP Agent sau date introduse de utilizator.",
    workbenchTab: "charts",
  },
];

// ============================================================================
// #07 libphonenumber — Real validation & formatting via libphonenumber-js
// ============================================================================

export interface PhoneValidationResult {
  valid: boolean;
  possible: boolean;
  country?: string;
  e164?: string;
  international?: string;
  national?: string;
  uri?: string;
  error?: string;
}

export function validatePhoneLibphonenumber(
  rawInput: string,
  defaultCountry: CountryCode = "RO"
): PhoneValidationResult {
  const cleaned = rawInput.trim();
  if (!cleaned) {
    return { valid: false, possible: false, error: "Introdu un număr de telefon." };
  }
  const parsed = parsePhoneNumberFromString(cleaned, defaultCountry);
  if (!parsed) {
    return { valid: false, possible: false, error: "Formatul nu a putut fi recunoscut ca număr telefonic." };
  }
  return {
    valid: parsed.isValid(),
    possible: parsed.isPossible(),
    country: parsed.country,
    e164: parsed.number,
    international: parsed.formatInternational(),
    national: parsed.formatNational(),
    uri: parsed.getURI(),
    error: parsed.isValid() ? undefined : "Numărul nu respectă lungimea sau prefixul valid pentru țara detectată.",
  };
}

// ============================================================================
// Live Device / Browser Capability Probe for the Real Google Technologies
// ============================================================================

export interface Google40BrowserCapabilities {
  webAudioDsp: boolean;
  barcodeDetector: boolean;
  webGpu: boolean;
  webAssembly: boolean;
  serviceWorker: boolean;
}

export async function probeGoogle40BrowserCapabilities(): Promise<Google40BrowserCapabilities> {
  const hasWindow = typeof window !== "undefined";
  const hasNav = typeof navigator !== "undefined";

  return {
    webAudioDsp: Boolean(hasNav && navigator.mediaDevices?.getUserMedia),
    barcodeDetector: Boolean(hasWindow && "BarcodeDetector" in window),
    webGpu: Boolean(hasNav && "gpu" in navigator),
    webAssembly: typeof WebAssembly === "object",
    serviceWorker: Boolean(hasNav && "serviceWorker" in navigator),
  };
}
