export const SHERPA_SOURCE_MANIFEST = {

  repository:
    "https://github.com/k2-fsa/sherpa-onnx",

  commit:
    "bac966d783e45b7661235bae406a0a38232cb3c4",

  version: "2.0.4",

  sourceLicense: "Apache-2.0",

  originalFiles: [

    "wasm/asr/sherpa-onnx-asr.js",

    "wasm/web/CMakeLists.txt",

    "wasm/wasm-common.cmake",

    "wasm/nodejs/sherpa-onnx-wasm-nodejs.cc",

    "build-wasm-simd-web.sh",

    "LICENSE"

  ],

  referenceFiles: [

    "wasm/vad-asr/app-vad-asr.js",

    "flutter-examples/vad-non-streaming-asr-from-microphone/web/vad-asr-worker.js"

  ],

  originalInterfaces: [

    "SherpaOnnx",

    "OfflineRecognizer",

    "OfflineStream",

    "createStream",

    "acceptWaveform",

    "decode",

    "getResult",

    "free"

  ],

  integratedCapabilities: {

    offlineRecognition: "validated-in-wasm",

    romanian: "validated-in-wasm",

    streamingRecognition: "not-integrated",

    languageIdentification: "not-integrated",

    speechEnhancement: "not-integrated",

    speakerIdentification: "not-integrated",

    nativeAndroid: "not-integrated"

  },

  duplicatedCapabilities: {

    vad: false,

    tts: false,

    microphoneCapture: false

  },

  existingEngines: {

    vad: "silero",

    tts: "supertonic",

    asr: "sherpa-onnx"

  },

  validation: {

    sourceInspected: true,

    compiledInStudio: true,

    modelWeightsVerified: true,

    offlineTestExecuted: true,

    romanianTestExecuted: true

  }

} as const;
