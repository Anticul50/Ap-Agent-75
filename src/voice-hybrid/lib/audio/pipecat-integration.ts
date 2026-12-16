import { pipecatEngine } from "./pipecat-engine";

import type {
  PipecatVoiceEngines,
  PipecatResult
} from "./pipecat-contract";

export function createPipecatVoiceHandler(
  engines: PipecatVoiceEngines,
  onResult?: (result: PipecatResult) => void
) {

  return async (
    audio: Float32Array,
    sampleRate: number,
    signal: AbortSignal
  ): Promise<void> => {

    const result = await pipecatEngine.process(
      audio,
      sampleRate,
      engines,
      signal
    );

    signal.throwIfAborted();

    onResult?.(result);

  };

}
