import {
  SileroVADEngine
} from "./silero-engine";

import type {
  VADEvents,
  VADStatus
} from "./vad-contract";

import {
  globalStop
} from "../global-stop";

export class SileroRuntime {

  private engine: SileroVADEngine | null = null;

  private unsubscribeStop:
    (() => void) | null = null;

  private generation = 0;

  async initialize(
    events: VADEvents
  ): Promise<void> {

    await this.dispose();

    const generation = ++this.generation;

    this.engine = new SileroVADEngine({

      ...events,

      onSpeechEnd: async (segment, signal) => {

        if (
          globalStop.isHalted() ||
          signal.aborted ||
          generation !== this.generation
        ) return;

        if (!events.onSpeechEnd) {

          throw new Error(
            "ASR engine unavailable"
          );

        }

        await events.onSpeechEnd(
          segment,
          signal
        );

      }

    });

    this.unsubscribeStop =
      globalStop.subscribe(() => {

        if (globalStop.isHalted()) {

          void this.stop().catch(
            error => events.onError?.(
              error instanceof Error
                ? error
                : new Error(String(error))
            )
          );

        }

      });

  }

  getStatus(): VADStatus {

    return this.engine?.getStatus() ?? "idle";

  }

  async start(): Promise<void> {

    if (globalStop.isHalted()) {

      throw new Error(
        "Global STOP active"
      );

    }

    if (!this.engine) {

      throw new Error(
        "Silero engine not initialized"
      );

    }

    await this.engine.start();

  }

  async pause(): Promise<void> {

    await this.engine?.pause();

  }

  async resume(): Promise<void> {

    if (globalStop.isHalted())
      return;

    await this.engine?.resume();

  }

  async stop(): Promise<void> {

    await this.engine?.stop();

  }

  async dispose(): Promise<void> {

    ++this.generation;

    this.unsubscribeStop?.();

    this.unsubscribeStop = null;

    const engine = this.engine;

    this.engine = null;

    await engine?.dispose();

  }

}

export const sileroRuntime =
  new SileroRuntime();
