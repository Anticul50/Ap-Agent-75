export const PIPECAT_CONFIG = {

  enabledByDefault: false,

  integration: "original-python-pipeline",

  language: "ro-RO",

  transport: "local-websocket",

  preserveExistingUI: true,

  preserveExistingASR: true,

  preserveExistingTTS: true,

  preserveExistingLLM: true,

  useSmartTurn: false,

  automaticCloudFallback: false,

  externalAudioTransmission: false,

  externalTranscriptTransmission: false,

  globalStopEnabled: true,

  persistAudio: false,

  persistTranscriptions: false,

  streamingImplemented: false,

  fullDuplexImplemented: false

} as const;
