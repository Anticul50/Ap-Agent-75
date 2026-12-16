import {
  sherpaEngine
} from "./sherpa-engine";

import {
  asrRegistry
} from "./asr-registry";

import {
  globalStop
} from "../global-stop";

export async function activateSherpaASR(

  signal: AbortSignal

): Promise<void> {

  signal.throwIfAborted();

  if (globalStop.isHalted()) {

    throw new Error("Global STOP active");

  }

  await sherpaEngine.initialize({

    allowDownload: false,

    signal

  });

  signal.throwIfAborted();

  if (

    !asrRegistry.getAll().some(

      engine => engine.id === sherpaEngine.id

    )

  ) {

    asrRegistry.register(sherpaEngine);

  }

  await asrRegistry.select(sherpaEngine.id);

}

export async function transcribeSileroSegment(

  audio: Float32Array,

  sampleRate: number,

  signal: AbortSignal

): Promise<string> {

  signal.throwIfAborted();

  if (globalStop.isHalted()) {

    throw new Error("Global STOP active");

  }

  if (sampleRate !== 16000) {

    throw new Error("Expected mono PCM 16000 Hz");

  }

  const engine = asrRegistry.getActive();

  if (!engine) {

    throw new Error("ASR engine unavailable");

  }

  const result = await engine.transcribe(

    audio,

    {

      language: "ro",

      signal

    }

  );

  signal.throwIfAborted();

  return result.text.trim();

}
