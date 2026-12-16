import { globalStop } from "../global-stop";

import type {
  PipecatVoiceEngines,
  PipecatStage,
  PipecatResult,
  PipecatMetrics
} from "./pipecat-contract";

export class PipecatEngine {

  readonly id = "ap-pipecat";

  readonly endpoint =
    "ws://127.0.0.1:8765";

  private controller: AbortController | null = null;

  private socket: WebSocket | null = null;

  private unsubscribe = globalStop.subscribe(() => {

    if (globalStop.isHalted()) {
      this.stop();
    }

  });

  async process(
    audio: Float32Array,
    sampleRate: number,
    engines: PipecatVoiceEngines,
    parentSignal: AbortSignal
  ): Promise<PipecatResult> {

    parentSignal.throwIfAborted();

    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    if (sampleRate !== 16000) {
      throw new Error("Expected PCM 16000 Hz");
    }

    if (!audio.length || audio.length > 480000) {
      throw new Error("Invalid audio duration");
    }

    this.stop();

    const controller = new AbortController();
    const signal = controller.signal;

    this.controller = controller;

    const turnId = crypto.randomUUID();

    const pcm = new Float32Array(audio);

    const started = performance.now();

    let transcription = "";
    let response = "";

    let stageIndex = 0;
    let processing = false;

    const stages: PipecatStage[] = [
      "ASR", "LLM", "TTS"
    ];

    const metrics: PipecatMetrics = {
      asrMs: 0,
      llmMs: 0,
      ttsMs: 0,
      totalMs: 0
    };

    const abort = () => controller.abort();

    parentSignal.addEventListener(
      "abort", abort, { once: true }
    );

    try {

      if (parentSignal.aborted) abort();

      signal.throwIfAborted();

      return await new Promise<PipecatResult>(
        (resolve, reject) => {

          const socket = new WebSocket(this.endpoint);

          this.socket = socket;

          let finished = false;

          const cleanup = () => {

            clearTimeout(connectionTimeout);
            clearTimeout(executionTimeout);

            signal.removeEventListener(
              "abort", onAbort
            );

            socket.onopen = null;
            socket.onmessage = null;
            socket.onerror = null;
            socket.onclose = null;

            socket.close();

            if (this.socket === socket) {
              this.socket = null;
            }

          };

          const fail = (error: Error) => {

            if (finished) return;

            finished = true;

            cleanup();

            controller.abort();

            reject(error);

          };

          const onAbort = () => fail(
            new DOMException(
              "Conversation stopped",
              "AbortError"
            )
          );

          const connectionTimeout = setTimeout(
            () => fail(
              new Error("Pipecat local unavailable")
            ),
            5000
          );

          const executionTimeout = setTimeout(
            () => fail(
              new Error("Pipeline timeout")
            ),
            600000
          );

          signal.addEventListener(
            "abort", onAbort, { once: true }
          );

          if (signal.aborted) {

            onAbort();
            return;

          }

          socket.onopen = () => {

            clearTimeout(connectionTimeout);

            socket.send(JSON.stringify({
              type: "START",
              turnId
            }));

          };

          socket.onerror = () => fail(
            new Error("Pipecat connection failed")
          );

          socket.onclose = () => fail(
            new Error("Pipecat disconnected")
          );

          socket.onmessage = async event => {

            try {

              signal.throwIfAborted();

              const message = JSON.parse(event.data);

              if (message.turnId !== turnId) {
                throw new Error("Invalid turn identifier");
              }

              if (message.type === "COMPLETE") {

                const empty =
                  stageIndex === 1 &&
                  !transcription.trim() &&
                  message.empty === true;

                if (
                  processing ||
                  !message.ok ||
                  (!empty && stageIndex !== 3)
                ) {
                  throw new Error("Incomplete pipeline");
                }

                finished = true;

                metrics.totalMs =
                  performance.now() - started;

                cleanup();

                resolve({
                  transcription,
                  response,
                  metrics
                });

                return;

              }

              if (
                message.type !== "STAGE" ||
                processing ||
                message.stage !== stages[stageIndex]
              ) {
                throw new Error("Invalid pipeline stage");
              }

              processing = true;

              const stage = message.stage as PipecatStage;

              const start = performance.now();

              switch (stage) {

                case "ASR":

                  transcription = await engines.transcribe(
                    pcm, sampleRate, signal
                  );

                  metrics.asrMs =
                    performance.now() - start;

                  break;

                case "LLM":

                  response = await engines.generate(
                    transcription, signal
                  );

                  metrics.llmMs =
                    performance.now() - start;

                  break;

                case "TTS":

                  await engines.speak(
                    response, signal
                  );

                  metrics.ttsMs =
                    performance.now() - start;

                  break;

              }

              signal.throwIfAborted();

              if (globalStop.isHalted()) {
                throw new Error("Global STOP active");
              }

              stageIndex++;
              processing = false;

              socket.send(JSON.stringify({
                type: "RESULT",
                turnId,
                stage,
                ok: true,
                empty:
                  stage === "ASR" &&
                  !transcription.trim()
              }));

            } catch (error) {

              fail(
                error instanceof Error
                  ? error
                  : new Error(String(error))
              );

            }

          };

        }
      );

    } finally {

      pcm.fill(0);

      parentSignal.removeEventListener(
        "abort", abort
      );

      if (this.controller === controller) {
        this.controller = null;
      }

    }

  }

  stop(): void {

    this.controller?.abort();
    this.controller = null;

    this.socket?.close();
    this.socket = null;

  }

  dispose(): void {

    this.stop();
    this.unsubscribe();

  }

}

export const pipecatEngine = new PipecatEngine();
