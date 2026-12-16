import { supertonicEngine } from "./supertonic-engine";
import { ttsRegistry } from "./tts-registry";
import { globalStop } from "../global-stop";

export async function activateSupertonicTTS(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (globalStop.isHalted()) {
    throw new Error("Global STOP active");
  }

  await supertonicEngine.initialize({ signal });

  if (!ttsRegistry.getAll().some(e => e.id === supertonicEngine.id)) {
    ttsRegistry.register(supertonicEngine);
  }

  await ttsRegistry.select(supertonicEngine.id);
}

export async function speakWithSupertonic(
  text: string,
  signal?: AbortSignal
): Promise<void> {
  signal?.throwIfAborted();
  if (globalStop.isHalted()) {
    throw new Error("Global STOP active");
  }

  const engine = ttsRegistry.getActive() || supertonicEngine;
  await engine.speak(text, { signal });
}

export function stopSupertonicTTS(): void {
  supertonicEngine.stop();
}
