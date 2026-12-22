import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export type Google40CategoryId =
  | "ai_autonomy"
  | "comm_automation"
  | "memory_voice_media"
  | "android_dev_infra";

export type Google40RuntimeStatus =
  | "active_web"
  | "web_equivalent"
  | "local_server"
  | "android_native"
  | "android_toolchain";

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
  workbenchTab?:
    | "phone_address"
    | "extract_vector"
    | "optimize_forecast"
    | "vision_audio_ai"
    | "voice_media";
  navigateView?: string;
}

export const GOOGLE_40_CATEGORIES: ReadonlyArray<{
  id: Google40CategoryId;
  code: string;
  title: string;
}> = [
  { id: "ai_autonomy", code: "01", title: "Inteligență artificială și autonomie" },
  { id: "comm_automation", code: "02", title: "Comunicare, automatizare și procesare" },
  { id: "memory_voice_media", code: "03", title: "Memorie, voce și multimedia" },
  { id: "android_dev_infra", code: "04", title: "Dezvoltare software și infrastructură Android" },
];

export const GOOGLE_40_TECHNOLOGIES: ReadonlyArray<Google40Technology> = [
  // 01. Inteligență artificială și autonomie
  {
    nr: "01",
    id: "google-adk",
    name: "Google ADK",
    functionality: "Coordonarea agenților AI",
    category: "ai_autonomy",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Modulul dedicat Google ADK este prezent în meniul lateral; orchestrarea multi-agent locală rulează pe server local / Android.",
    navigateView: "adk",
  },
  {
    nr: "02",
    id: "embedding-gemma",
    name: "EmbeddingGemma",
    functionality: "Memorie semantică",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Căutare semantică vectorială activă acum în browser atât instant (0 MB), cât și cu embeddings neuronale ONNX reale (Xenova/all-MiniLM-L6-v2, descărcate la cerere).",
    workbenchTab: "extract_vector",
  },
  {
    nr: "03",
    id: "gemini-nano",
    name: "Gemini Nano",
    functionality: "Inteligență locală Android",
    category: "ai_autonomy",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Consolă live integrată pentru Chrome Built-in AI (LanguageModel / Gemini Nano pe PC); pe Android folosește AICore nativ.",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "04",
    id: "litert-lm",
    name: "LiteRT-LM",
    functionality: "Execuția modelelor lingvistice",
    category: "ai_autonomy",
    runtimeStatus: "android_native",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Runtime Google LiteRT (fost TFLite) pentru modele LLM pe Android; în browser AURA rulează ONNX Runtime Web, TensorFlow.js și WebLLM.",
  },
  {
    nr: "05",
    id: "mediapipe",
    name: "MediaPipe",
    functionality: "Percepție vizuală și gesturi",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu Google @mediapipe/tasks-vision (GestureRecognizer WASM/GPU live pe camera web).",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "06",
    id: "scann",
    name: "ScaNN",
    functionality: "Căutare vectorială",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Căutare vectorială cosinus locală activă în browser (instant + ONNX neural); ScaNN C++/Python nativ rulează pe server local pentru milioane de vectori.",
    workbenchTab: "extract_vector",
  },
  {
    nr: "07",
    id: "gemma-4",
    name: "Gemma 4",
    functionality: "Inteligență multimodală",
    category: "ai_autonomy",
    runtimeStatus: "local_server",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Modelele deschise Gemma rulează local pe calculator/server (Ollama/LiteRT/WebGPU) după descărcarea greutăților modelului.",
  },
  {
    nr: "08",
    id: "google-or-tools",
    name: "Google OR-Tools",
    functionality: "Planificare și optimizare",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Optimizator local de program și alocare intervale activ live în browser; solverul complet CP-SAT/OR-Tools rulează pe server local.",
    workbenchTab: "optimize_forecast",
  },
  {
    nr: "09",
    id: "timesfm",
    name: "TimesFM",
    functionality: "Prognoze și predicții",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Prognoză rapidă locală pe serii de timp activă în browser (+ regresie TensorFlow.js); modelul fundațional TimesFM necesită server local.",
    workbenchTab: "optimize_forecast",
  },
  {
    nr: "10",
    id: "langextract",
    name: "LangExtract",
    functionality: "Extragerea informațiilor",
    category: "ai_autonomy",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Extractor structurat activ local în browser (telefoane, e-mailuri, CUI/CIF, IBAN, sume, date, linkuri) conectat și la OCR local.",
    workbenchTab: "extract_vector",
  },

  // 02. Comunicare, automatizare și procesare
  {
    nr: "11",
    id: "libphonenumber",
    name: "libphonenumber",
    functionality: "Validarea numerelor telefonice",
    category: "comm_automation",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu metadatele Google libphonenumber (libphonenumber-js): validare, formatare E.164/internațională și detecție țară offline.",
    workbenchTab: "phone_address",
  },
  {
    nr: "12",
    id: "nearby-connections",
    name: "Nearby Connections",
    functionality: "Comunicare fără internet",
    category: "comm_automation",
    runtimeStatus: "android_native",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "API nativ Android (Bluetooth / Wi-Fi Direct / BLE peer-to-peer fără internet); nu este expus browserelor web standard.",
  },
  {
    nr: "13",
    id: "yamnet",
    name: "YAMNet",
    functionality: "Recunoașterea sunetelor ambientale",
    category: "comm_automation",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu Google @mediapipe/tasks-audio și modelul oficial yamnet.tflite rulat live în browser pe microfon.",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "14",
    id: "function-gemma",
    name: "FunctionGemma",
    functionality: "Transformarea comenzilor în apeluri de funcții",
    category: "comm_automation",
    runtimeStatus: "local_server",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Model specializat de function-calling local (LiteRT/Ollama); în web AURA folosește motorul local de intenții și comenzi vocale din Setări.",
  },
  {
    nr: "15",
    id: "android-appsearch",
    name: "Android AppSearch",
    functionality: "Indexarea și căutarea informațiilor",
    category: "comm_automation",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Stocare și căutare locală persistentă IndexedDB activă acum în atelier; echivalentul nativ Android este Jetpack AppSearch.",
    workbenchTab: "extract_vector",
  },
  {
    nr: "16",
    id: "workmanager",
    name: "WorkManager",
    functionality: "Automatizarea sarcinilor în fundal",
    category: "comm_automation",
    runtimeStatus: "android_native",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Planificator nativ Android Jetpack pentru execuție garantată în fundal; pe web echivalentul parțial sunt Rutinele AURA + Service Worker PWA.",
  },
  {
    nr: "17",
    id: "mlkit-doc-scanner",
    name: "ML Kit Document Scanner",
    functionality: "Scanarea documentelor",
    category: "comm_automation",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Scanare documente și OCR offline Română/Engleză activă acum în browser (Tesseract.js -> LangExtract); scannerul de margini ML Kit e Android nativ.",
    workbenchTab: "extract_vector",
  },
  {
    nr: "18",
    id: "google-oboe",
    name: "Google Oboe",
    functionality: "Procesare audio cu latență redusă",
    category: "comm_automation",
    runtimeStatus: "android_native",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Bibliotecă C++ Android NDK (AAudio/OpenSL ES) pentru audio ultra-rapid; pe web AURA folosește AudioWorklet + Web Audio API.",
  },
  {
    nr: "19",
    id: "accessibility-test-framework",
    name: "Accessibility Test Framework",
    functionality: "Testarea accesibilității Android",
    category: "comm_automation",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Bibliotecă de testare automată pentru interfețele Android (Espresso / Robolectric).",
  },
  {
    nr: "20",
    id: "mlkit-translation",
    name: "ML Kit Translation",
    functionality: "Traducere offline",
    category: "comm_automation",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Traducere offline integrată prin Chrome Built-in Translator API (când e suportat de Chrome); pe Android folosește pachetele ML Kit.",
    workbenchTab: "vision_audio_ai",
  },

  // 03. Memorie, voce și multimedia
  {
    nr: "21",
    id: "android-room",
    name: "Android Room",
    functionality: "Bază de date locală persistentă",
    category: "memory_voice_media",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Bază de date locală persistentă IndexedDB activă acum în atelier (+ RxDB în aplicație); pe Android se mapează pe Jetpack Room.",
    workbenchTab: "extract_vector",
  },
  {
    nr: "22",
    id: "android-datastore",
    name: "Android DataStore",
    functionality: "Memorarea preferințelor și configurațiilor",
    category: "memory_voice_media",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Preferințele locale sunt persistate în browser (localStorage / IndexedDB); pe Android se mapează pe Jetpack DataStore.",
  },
  {
    nr: "23",
    id: "digital-ink-recognition",
    name: "Digital Ink Recognition",
    functionality: "Recunoașterea scrisului de mână",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Tablă interactivă de captură cerneală digitală (trasee X/Y/T + export JSON compatibil) activă acum; recunoașterea offline ML Kit rulează nativ pe Android.",
    workbenchTab: "voice_media",
  },
  {
    nr: "24",
    id: "google-code-scanner",
    name: "Google Code Scanner",
    functionality: "Scanarea codurilor QR și de bare",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Scanare locală QR/coduri de bare activă în browser (via BarcodeDetector nativ Chromium pe imagini încărcate) + ML Kit nativ pe Android.",
    workbenchTab: "voice_media",
  },
  {
    nr: "25",
    id: "acoustic-echo-canceler",
    name: "AcousticEchoCanceler",
    functionality: "Eliminarea ecoului vocal",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ și testabil live prin Web Audio / MediaTrackConstraints (echoCancellation) în browser și nativ prin Android AudioEffect.",
    workbenchTab: "voice_media",
  },
  {
    nr: "26",
    id: "noise-suppressor",
    name: "NoiseSuppressor",
    functionality: "Reducerea zgomotului ambiental",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ și testabil live prin Web Audio / MediaTrackConstraints (noiseSuppression) în browser și nativ pe Android.",
    workbenchTab: "voice_media",
  },
  {
    nr: "27",
    id: "automatic-gain-control",
    name: "AutomaticGainControl",
    functionality: "Reglarea automată a microfonului",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Activ și testabil live prin Web Audio / MediaTrackConstraints (autoGainControl) în browser și nativ pe Android.",
    workbenchTab: "voice_media",
  },
  {
    nr: "28",
    id: "tensorflow-js",
    name: "TensorFlow.js",
    functionality: "Execuția modelelor AI în browser",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Integrat real cu Google @tensorflow/tfjs (WebGL/CPU): benchmark matriceal GPU și antrenare regresie liniară live în browser.",
    workbenchTab: "vision_audio_ai",
  },
  {
    nr: "29",
    id: "google-filament",
    name: "Google Filament",
    functionality: "Randare 3D și avataruri virtuale",
    category: "memory_voice_media",
    runtimeStatus: "web_equivalent",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: false,
    auraNotes: "Avatar 3D WebGL2 în timp real + diagnostic GPU activ în atelier; motorul PBR Google Filament complet rulează nativ pe Android / WASM.",
    workbenchTab: "voice_media",
  },
  {
    nr: "30",
    id: "libaddressinput",
    name: "libaddressinput",
    functionality: "Administrarea și validarea adreselor poștale",
    category: "memory_voice_media",
    runtimeStatus: "active_web",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: false,
    auraNotes: "Validare și formatare locală de adrese poștale după regulile Google libaddressinput (RO, DE, FR, IT, ES, GB, US) activă acum în browser.",
    workbenchTab: "phone_address",
  },

  // 04. Dezvoltare software și infrastructură Android
  {
    nr: "31",
    id: "android-studio",
    name: "Android Studio",
    functionality: "Mediu integrat de dezvoltare software",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "IDE oficial Google pe calculator (Windows/macOS/Linux) pentru dezvoltarea versiunii Android native AURA.",
  },
  {
    nr: "32",
    id: "android-sdk",
    name: "Android SDK",
    functionality: "Dezvoltarea aplicațiilor Android",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Pachetul de biblioteci și API-uri platformă Android pentru compilarea APK/AAB pe stația de lucru.",
  },
  {
    nr: "33",
    id: "android-ndk",
    name: "Android NDK",
    functionality: "Integrarea codului C/C++",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Necesar pentru compilarea modulelor native C/C++ (Google Oboe, LiteRT, ScaNN, Piper local) pe Android.",
  },
  {
    nr: "34",
    id: "adb",
    name: "ADB",
    functionality: "Comunicarea și depanarea dispozitivelor",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Android Debug Bridge (CLI) pentru instalare, transfer fișiere și depanare pe telefon conectat USB/Wi-Fi.",
  },
  {
    nr: "35",
    id: "gradle",
    name: "Gradle",
    functionality: "Compilarea și automatizarea proiectelor",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Sistem de build pentru proiectul Android (dependințe, variante release/debug, semnare).",
  },
  {
    nr: "36",
    id: "android-emulator",
    name: "Android Emulator",
    functionality: "Dispozitive virtuale pentru testare",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: true,
    requiresLocalServer: true,
    auraNotes: "Rulează imagini Android virtuale (AVD) pe PC pentru testare fără telefon fizic.",
  },
  {
    nr: "37",
    id: "android-lint",
    name: "Android Lint",
    functionality: "Analiza statică a codului",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Verifică automat performanța, securitatea, accesibilitatea și compatibilitatea API în proiectele Android.",
  },
  {
    nr: "38",
    id: "android-profiler",
    name: "Android Profiler",
    functionality: "Monitorizarea consumului de resurse",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Măsoară CPU, memorie RAM, baterie și rețea în timp real din Android Studio.",
  },
  {
    nr: "39",
    id: "logcat",
    name: "Logcat",
    functionality: "Diagnosticarea erorilor",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Flux live de jurnale sistem și aplicație Android pentru diagnosticarea erorilor la rulare.",
  },
  {
    nr: "40",
    id: "apk-analyzer",
    name: "APK Analyzer",
    functionality: "Analiza aplicațiilor compilate",
    category: "android_dev_infra",
    runtimeStatus: "android_toolchain",
    localExecution: true,
    requiresDownload: false,
    requiresLocalServer: true,
    auraNotes: "Inspectează dimensiunea fișierelor DEX, resurselor și bibliotecilor native (.so) din pachetul APK/AAB.",
  },
];

// ============================================================================
// #11 libphonenumber — Real validation & formatting via libphonenumber-js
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
// #30 libaddressinput — Real country postal rules & formatting
// ============================================================================

export type SupportedAddressCountry = "RO" | "DE" | "FR" | "IT" | "ES" | "GB" | "US";

interface AddressRule {
  countryName: string;
  zipRegex: RegExp;
  zipExample: string;
  requireAdminArea: boolean;
  adminAreaLabel: string;
  format: (a: PostalAddressInput) => string;
}

export interface PostalAddressInput {
  country: SupportedAddressCountry;
  recipient?: string;
  street: string;
  city: string;
  adminArea?: string;
  postalCode: string;
}

export interface PostalAddressResult {
  valid: boolean;
  errors: string[];
  formatted: string;
  zipExample: string;
}

const ADDRESS_RULES: Record<SupportedAddressCountry, AddressRule> = {
  RO: {
    countryName: "România",
    zipRegex: /^\d{6}$/,
    zipExample: "010011",
    requireAdminArea: false,
    adminAreaLabel: "Județ / Sector",
    format: (a) =>
      [a.recipient, a.street, `${a.postalCode} ${a.city}${a.adminArea ? `, ${a.adminArea}` : ""}`, "ROMÂNIA"]
        .filter(Boolean)
        .join("\n"),
  },
  DE: {
    countryName: "Germania",
    zipRegex: /^\d{5}$/,
    zipExample: "10115",
    requireAdminArea: false,
    adminAreaLabel: "Land",
    format: (a) => [a.recipient, a.street, `${a.postalCode} ${a.city}`, "GERMANY"].filter(Boolean).join("\n"),
  },
  FR: {
    countryName: "Franța",
    zipRegex: /^\d{5}$/,
    zipExample: "75001",
    requireAdminArea: false,
    adminAreaLabel: "Regiune",
    format: (a) => [a.recipient, a.street, `${a.postalCode} ${a.city.toUpperCase()}`, "FRANCE"].filter(Boolean).join("\n"),
  },
  IT: {
    countryName: "Italia",
    zipRegex: /^\d{5}$/,
    zipExample: "00184",
    requireAdminArea: true,
    adminAreaLabel: "Provincie (ex: RM)",
    format: (a) =>
      [a.recipient, a.street, `${a.postalCode} ${a.city.toUpperCase()} ${a.adminArea || ""}`.trim(), "ITALY"]
        .filter(Boolean)
        .join("\n"),
  },
  ES: {
    countryName: "Spania",
    zipRegex: /^(?:0[1-9]|[1-4]\d|5[0-2])\d{3}$/,
    zipExample: "28001",
    requireAdminArea: true,
    adminAreaLabel: "Provincie",
    format: (a) =>
      [a.recipient, a.street, `${a.postalCode} ${a.city}`, a.adminArea, "SPAIN"].filter(Boolean).join("\n"),
  },
  GB: {
    countryName: "Marea Britanie",
    zipRegex: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i,
    zipExample: "SW1A 1AA",
    requireAdminArea: false,
    adminAreaLabel: "County",
    format: (a) =>
      [a.recipient, a.street, a.city.toUpperCase(), a.postalCode.toUpperCase(), "UNITED KINGDOM"]
        .filter(Boolean)
        .join("\n"),
  },
  US: {
    countryName: "Statele Unite",
    zipRegex: /^\d{5}(?:-\d{4})?$/,
    zipExample: "94043",
    requireAdminArea: true,
    adminAreaLabel: "Stat (ex: CA)",
    format: (a) =>
      [a.recipient, a.street, `${a.city}, ${(a.adminArea || "").toUpperCase()} ${a.postalCode}`.trim(), "UNITED STATES"]
        .filter(Boolean)
        .join("\n"),
  },
};

export function getAddressRuleMeta(country: SupportedAddressCountry) {
  const r = ADDRESS_RULES[country];
  return { countryName: r.countryName, zipExample: r.zipExample, adminAreaLabel: r.adminAreaLabel, requireAdminArea: r.requireAdminArea };
}

export function validatePostalAddress(input: PostalAddressInput): PostalAddressResult {
  const rule = ADDRESS_RULES[input.country];
  const errors: string[] = [];
  if (!input.street.trim()) errors.push("Lipsește strada / numărul.");
  if (!input.city.trim()) errors.push("Lipsește localitatea.");
  if (rule.requireAdminArea && !input.adminArea?.trim()) {
    errors.push(`Câmpul „${rule.adminAreaLabel}” este obligatoriu pentru ${rule.countryName}.`);
  }
  if (!rule.zipRegex.test(input.postalCode.trim())) {
    errors.push(`Codul poștal nu respectă formatul pentru ${rule.countryName} (ex: ${rule.zipExample}).`);
  }
  return {
    valid: errors.length === 0,
    errors,
    formatted: rule.format({
      ...input,
      street: input.street.trim(),
      city: input.city.trim(),
      adminArea: input.adminArea?.trim(),
      postalCode: input.postalCode.trim(),
      recipient: input.recipient?.trim(),
    }),
    zipExample: rule.zipExample,
  };
}

// ============================================================================
// #10 LangExtract — Local structured entity extraction (0 EUR)
// ============================================================================

export interface ExtractedEntities {
  emails: string[];
  phones: string[];
  cuis: string[];
  ibans: string[];
  amounts: string[];
  dates: string[];
  urls: string[];
}

export function extractStructuredInfo(text: string): ExtractedEntities {
  const emails = Array.from(new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []));
  const rawPhones = text.match(/(?:\+?\d[\d\s\-().]{7,18}\d)/g) || [];
  const phones = Array.from(
    new Set(
      rawPhones
        .map((candidate) => parsePhoneNumberFromString(candidate, "RO"))
        .filter((p): p is NonNullable<typeof p> => Boolean(p && p.isValid()))
        .map((p) => p.formatInternational())
    )
  );
  const cuis = Array.from(
    new Set(
      (text.match(/\b(?:CUI|CIF|RO)\s*[:.]?\s*(?:RO)?\s*\d{6,10}\b/gi) || []).map((s) =>
        s.replace(/\s+/g, " ").trim()
      )
    )
  );
  const ibans = Array.from(
    new Set(
      (text.match(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b/g) || []).map((s) =>
        s.replace(/\s+/g, "")
      )
    )
  );
  const amounts = Array.from(
    new Set(
      text.match(/\b\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?\s?(?:EUR|RON|LEI|USD|€|\$)\b/gi) || []
    )
  );
  const dates = Array.from(
    new Set(text.match(/\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g) || [])
  );
  const urls = Array.from(new Set(text.match(/https?:\/\/[^\s<>()]+/g) || []));

  return { emails, phones, cuis, ibans, amounts, dates, urls };
}

// ============================================================================
// #02 EmbeddingGemma / #06 ScaNN — Local offline vector cosine similarity search
// ============================================================================

function tokenizeNormalized(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");
  const words = normalized.split(/\s+/).filter((w) => w.length >= 2);
  const features: string[] = [];
  for (const w of words) {
    features.push(`w:${w}`);
    if (w.length >= 4) {
      for (let i = 0; i <= w.length - 3; i++) {
        features.push(`g:${w.slice(i, i + 3)}`);
      }
    }
  }
  return features;
}

function hashToBucket(feature: string, dims: number): number {
  let h = 2166136261;
  for (let i = 0; i < feature.length; i++) {
    h ^= feature.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % dims;
}

function embedLocalVector(text: string, dims = 128): Float32Array {
  const vec = new Float32Array(dims);
  for (const feat of tokenizeNormalized(text)) {
    const idx = hashToBucket(feat, dims);
    vec[idx] += feat.startsWith("w:") ? 2.0 : 0.65;
  }
  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  const mag = Math.sqrt(norm) || 1;
  for (let i = 0; i < dims; i++) vec[i] /= mag;
  return vec;
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export interface VectorSearchHit {
  index: number;
  text: string;
  score: number;
}

export function semanticVectorSearch(query: string, documents: string[]): VectorSearchHit[] {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  const qVec = embedLocalVector(cleanQuery);
  return documents
    .map((text, index) => ({
      index,
      text: text.trim(),
      score: Number(cosineSimilarity(qVec, embedLocalVector(text)).toFixed(3)),
    }))
    .filter((hit) => hit.text.length > 0 && hit.score > 0.05)
    .sort((a, b) => b.score - a.score);
}

// ============================================================================
// #08 Google OR-Tools — Local Weighted Interval Scheduling Optimizer (DP)
// ============================================================================

export interface ScheduleCandidate {
  id: string;
  title: string;
  startHour: number;
  endHour: number;
  priority: number;
}

export interface OptimizedScheduleResult {
  selected: ScheduleCandidate[];
  dropped: ScheduleCandidate[];
  totalPriority: number;
  totalHours: number;
}

export function optimizeScheduleAndTasks(items: ScheduleCandidate[]): OptimizedScheduleResult {
  const valid = items
    .filter((it) => it.title.trim() && it.endHour > it.startHour)
    .sort((a, b) => a.endHour - b.endHour || a.startHour - b.startHour);

  const n = valid.length;
  if (n === 0) {
    return { selected: [], dropped: [], totalPriority: 0, totalHours: 0 };
  }

  // Latest non-overlapping predecessor index p[i]
  const prev: number[] = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    for (let j = i - 1; j >= 0; j--) {
      if (valid[j].endHour <= valid[i].startHour) {
        prev[i] = j;
        break;
      }
    }
  }

  const dp: number[] = new Array(n).fill(0);
  const take: boolean[] = new Array(n).fill(false);

  for (let i = 0; i < n; i++) {
    const incl = valid[i].priority + (prev[i] >= 0 ? dp[prev[i]] : 0);
    const excl = i > 0 ? dp[i - 1] : 0;
    if (incl >= excl) {
      dp[i] = incl;
      take[i] = true;
    } else {
      dp[i] = excl;
      take[i] = false;
    }
  }

  const selectedIds = new Set<string>();
  let idx = n - 1;
  while (idx >= 0) {
    if (take[idx]) {
      selectedIds.add(valid[idx].id);
      idx = prev[idx];
    } else {
      idx -= 1;
    }
  }

  const selected = valid.filter((v) => selectedIds.has(v.id)).sort((a, b) => a.startHour - b.startHour);
  const dropped = valid.filter((v) => !selectedIds.has(v.id));
  const totalPriority = selected.reduce((acc, s) => acc + s.priority, 0);
  const totalHours = Number(selected.reduce((acc, s) => acc + (s.endHour - s.startHour), 0).toFixed(2));

  return { selected, dropped, totalPriority, totalHours };
}

// ============================================================================
// #09 TimesFM — Local Holt Double-Exponential Trend Forecast (0 EUR)
// ============================================================================

export interface ForecastPoint {
  step: number;
  predicted: number;
  low: number;
  high: number;
}

export interface TimeSeriesForecastResult {
  points: ForecastPoint[];
  trendDirection: "crescător" | "descrescător" | "stabil";
  slope: number;
  error?: string;
}

export function forecastTimeSeries(values: number[], horizon = 4): TimeSeriesForecastResult {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 3) {
    return {
      points: [],
      trendDirection: "stabil",
      slope: 0,
      error: "Introdu cel puțin 3 valori numerice separate prin virgulă.",
    };
  }

  const alpha = 0.45;
  const beta = 0.25;
  let level = clean[0];
  let trend = clean[1] - clean[0];
  const residuals: number[] = [];

  for (let i = 1; i < clean.length; i++) {
    const fitted = level + trend;
    residuals.push(clean[i] - fitted);
    const nextLevel = alpha * clean[i] + (1 - alpha) * (level + trend);
    const nextTrend = beta * (nextLevel - level) + (1 - beta) * trend;
    level = nextLevel;
    trend = nextTrend;
  }

  const rmse =
    Math.sqrt(residuals.reduce((acc, r) => acc + r * r, 0) / Math.max(1, residuals.length)) ||
    Math.abs(level) * 0.05;

  const steps = Math.max(1, Math.min(horizon, 12));
  const points: ForecastPoint[] = [];
  for (let h = 1; h <= steps; h++) {
    const pred = level + h * trend;
    const margin = 1.645 * rmse * Math.sqrt(h);
    points.push({
      step: clean.length + h,
      predicted: Number(pred.toFixed(2)),
      low: Number((pred - margin).toFixed(2)),
      high: Number((pred + margin).toFixed(2)),
    });
  }

  const trendDirection: "crescător" | "descrescător" | "stabil" =
    trend > Math.abs(level) * 0.01 ? "crescător" : trend < -Math.abs(level) * 0.01 ? "descrescător" : "stabil";

  return {
    points,
    trendDirection,
    slope: Number(trend.toFixed(3)),
  };
}

// ============================================================================
// Live Device / Browser Capability Probe for the 40 Google Technologies
// ============================================================================

export interface Google40BrowserCapabilities {
  webAudioDsp: boolean;
  barcodeDetector: boolean;
  webGl2: boolean;
  gpuRenderer: string;
  webGpu: boolean;
  webAssembly: boolean;
  indexedDb: boolean;
  serviceWorker: boolean;
  chromeBuiltInAi: "available" | "downloadable" | "unavailable";
}

export async function probeGoogle40BrowserCapabilities(): Promise<Google40BrowserCapabilities> {
  const hasWindow = typeof window !== "undefined";
  const hasNav = typeof navigator !== "undefined";

  let webGl2 = false;
  let gpuRenderer = "Indisponibil";
  if (hasWindow) {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      if (gl) {
        webGl2 = true;
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        gpuRenderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "WebGL2 Activ";
      }
    } catch {}
  }

  let chromeBuiltInAi: "available" | "downloadable" | "unavailable" = "unavailable";
  if (hasWindow) {
    try {
      const w = window as any;
      if (w.LanguageModel?.availability) {
        const av = await w.LanguageModel.availability();
        if (av === "available" || av === "readily") chromeBuiltInAi = "available";
        else if (av === "downloadable" || av === "after-download") chromeBuiltInAi = "downloadable";
      } else if (w.ai?.languageModel?.capabilities) {
        const cap = await w.ai.languageModel.capabilities();
        if (cap?.available === "readily") chromeBuiltInAi = "available";
        else if (cap?.available === "after-download") chromeBuiltInAi = "downloadable";
      }
    } catch {}
  }

  return {
    webAudioDsp: Boolean(hasNav && navigator.mediaDevices?.getUserMedia),
    barcodeDetector: Boolean(hasWindow && "BarcodeDetector" in window),
    webGl2,
    gpuRenderer,
    webGpu: Boolean(hasNav && "gpu" in navigator),
    webAssembly: typeof WebAssembly === "object",
    indexedDb: Boolean(hasWindow && "indexedDB" in window),
    serviceWorker: Boolean(hasNav && "serviceWorker" in navigator),
    chromeBuiltInAi,
  };
}
