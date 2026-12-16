export function getSileroConfig() {

  const base = new URL(
    import.meta.env.BASE_URL,
    window.location.origin
  );

  return {

    model: "v5" as const,

    sampleRate: 16000,

    channels: 1,

    positiveSpeechThreshold: 0.5,

    negativeSpeechThreshold: 0.35,

    redemptionMs: 1200,

    preSpeechPadMs: 500,

    minSpeechMs: 256,

    startOnLoad: false,

    submitUserSpeechOnPause: false,

    processorType: "auto" as const,

    baseAssetPath: new URL(
      "models/silero/",
      base
    ).href,

    onnxWASMBasePath: new URL(
      "models/silero/runtime/",
      base
    ).href

  };

}
