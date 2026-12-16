export const SHERPA_CONFIG = {

  id: "sherpa-onnx-whisper-tiny",

  language: "ro",

  sampleRate: 16000,

  channels: 1,

  featureDim: 80,

  maxUtteranceSeconds: 30,

  initializationTimeoutMs: 180000,

  inferenceTimeoutMs: 120000,

  localInference: true,

  supportsStreaming: false,

  automaticDownload: false,

  cloudFallback: false,

  persistAudio: false,

  requiresAPIKey: false,

  maxTokensPerSecond: 20,

  workerFile: "sherpa.worker.js",

  modelFiles: [

    "encoder.onnx",

    "decoder.onnx",

    "tokens.txt"

  ],

  runtimeFiles: [

    "sherpa-onnx-wasm-web.js",

    "sherpa-onnx-wasm-web.wasm",

    "sherpa-onnx-asr.js"

  ]

} as const;
