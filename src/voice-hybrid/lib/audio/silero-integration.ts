import {
  sileroRuntime
} from "./silero-runtime";

import {
  audioMetrics
} from "./audio-metrics";

import type {
  VADStatus
} from "./vad-contract";

import {
  globalStop
} from "../global-stop";

export interface VoiceAudioIntegration {

  onAudioLevel?: (
    level: number
  ) => void;

  onSpeechProbability?: (
    probability: number
  ) => void;

  onStatusChange?: (
    status: VADStatus
  ) => void;

  onUserSpeech: (
    audio: Float32Array,
    sampleRate: number,
    signal: AbortSignal
  ) => Promise<void>;

  onError?: (
    error: Error
  ) => void;

}

export async function initializeSileroAudio(

  integration: VoiceAudioIntegration

): Promise<void> {

  audioMetrics.reset();

  await sileroRuntime.initialize({

    onStatusChange:
      integration.onStatusChange,

    onError:
      integration.onError,

    onFrame: frame => {

      audioMetrics.recordFrame(frame);

      integration.onAudioLevel?.(
        frame.rms
      );

      integration.onSpeechProbability?.(
        frame.speechProbability
      );

    },

    onMisfire: () => {

      audioMetrics.recordMisfire();

    },

    onSpeechEnd: async (segment, signal) => {

      if (
        signal.aborted ||
        globalStop.isHalted()
      ) return;

      audioMetrics.recordSegment(segment);

      await integration.onUserSpeech(

        segment.audio,

        segment.sampleRate,

        signal

      );

    }

  });

}

export async function startSileroAudio():
  Promise<void> {

  if (globalStop.isHalted()) {

    throw new Error(
      "Explicit resume required"
    );

  }

  await sileroRuntime.start();

}

export async function pauseSileroAudio(): Promise<void> {
  await sileroRuntime.pause();
}

export async function resumeSileroAudio(): Promise<void> {
  if (globalStop.isHalted()) {
    throw new Error("Global STOP active");
  }
  await sileroRuntime.resume();
}

export function getSileroStatus(): VADStatus {
  return sileroRuntime.getStatus();
}

export async function stopSileroAudio():
  Promise<void> {

  await sileroRuntime.stop();

}

export async function disposeSileroAudio():
  Promise<void> {

  await sileroRuntime.dispose();

}
