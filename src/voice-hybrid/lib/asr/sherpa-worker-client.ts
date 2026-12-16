import { SHERPA_CONFIG } from "./sherpa-config";

export interface SherpaResult {

  text: string;

  language?: string;

  inferenceMs: number;

  audioDurationMs: number;

  realTimeFactor: number | null;

}

type WorkerMessage = {

  type: "INITIALIZE" | "TRANSCRIBE" | "DISPOSE";

  language?: string;

  audio?: Float32Array;

  sampleRate?: number;

};

type WorkerResponse = {

  id: string;

  type: string;

  result?: SherpaResult;

  error?: string;

};

type Pending = {

  resolve: (value: WorkerResponse) => void;

  reject: (error: Error) => void;

};

function getBase(): URL {

  return new URL(

    "models/sherpa/",

    new URL(
      import.meta.env.BASE_URL,
      window.location.origin
    )

  );

}

export class SherpaWorkerClient {

  private worker: Worker | null = null;

  private pending = new Map<string, Pending>();

  private ready = false;

  private language: string | null = null;

  private getWorker(): Worker {

    if (this.worker) return this.worker;

    const worker = new Worker(

      new URL(
        "sherpa.worker.js",
        getBase()
      ),

      {
        type: "classic",
        name: "ap-sherpa-asr"
      }

    );

    worker.onmessage = event => {

      const response =
        event.data as WorkerResponse;

      const operation =
        this.pending.get(response.id);

      if (!operation) return;

      if (response.type === "ERROR") {

        operation.reject(

          new Error(
            response.error || "ASR error"
          )

        );

      } else {

        operation.resolve(response);

      }

    };

    worker.onerror = event => {

      this.stop(
        new Error(event.message || "Worker error")
      );

    };

    worker.onmessageerror = () => {

      this.stop(
        new Error("Worker message error")
      );

    };

    this.worker = worker;

    return worker;

  }

  private request(

    message: WorkerMessage,

    signal: AbortSignal,

    timeoutMs: number,

    transfer: Transferable[] = []

  ): Promise<WorkerResponse> {

    signal.throwIfAborted();

    if (this.pending.size) {

      return Promise.reject(
        new Error("ASR operation already active")
      );

    }

    const worker = this.getWorker();

    const id = crypto.randomUUID();

    return new Promise((resolve, reject) => {

      const cleanup = () => {

        clearTimeout(timeout);

        signal.removeEventListener(
          "abort",
          abort
        );

        this.pending.delete(id);

      };

      const abort = () => {

        this.stop(

          new DOMException(
            "ASR cancelled",
            "AbortError"
          )

        );

      };

      const timeout = setTimeout(() => {

        this.stop(
          new Error("ASR timeout")
        );

      }, timeoutMs);

      this.pending.set(id, {

        resolve: value => {

          cleanup();

          resolve(value);

        },

        reject: error => {

          cleanup();

          reject(error);

        }

      });

      signal.addEventListener(
        "abort",
        abort,
        { once: true }
      );

      if (signal.aborted) {

        abort();

        return;

      }

      try {

        worker.postMessage(

          {
            ...message,
            id
          },

          transfer

        );

      } catch (error) {

        cleanup();

        reject(error);

      }

    });

  }

  async initialize(

    language: string,

    signal: AbortSignal

  ): Promise<void> {

    signal.throwIfAborted();

    const normalized = language

      .toLowerCase()

      .split("-")[0];

    if (

      this.ready &&

      this.language === normalized

    ) return;

    this.ready = false;

    const response = await this.request(

      {

        type: "INITIALIZE",

        language: normalized

      },

      signal,

      SHERPA_CONFIG.initializationTimeoutMs

    );

    signal.throwIfAborted();

    if (response.type !== "READY") {

      throw new Error(
        "Sherpa initialization failed"
      );

    }

    this.language = normalized;

    this.ready = true;

  }

  async transcribe(

    audio: Float32Array,

    sampleRate: number,

    signal: AbortSignal

  ): Promise<SherpaResult> {

    signal.throwIfAborted();

    if (!this.ready) {
      throw new Error("ASR not ready");
    }

    if (sampleRate !== 16000) {
      throw new Error("Invalid sample rate");
    }

    const copy = new Float32Array(audio);

    const response = await this.request(

      {

        type: "TRANSCRIBE",

        audio: copy,

        sampleRate

      },

      signal,

      SHERPA_CONFIG.inferenceTimeoutMs,

      [copy.buffer]

    );

    signal.throwIfAborted();

    if (

      response.type !== "RESULT" ||

      !response.result

    ) {

      throw new Error(
        "Invalid ASR response"
      );

    }

    return response.result;

  }

  stop(

    reason: Error = new DOMException(

      "ASR stopped",

      "AbortError"

    )

  ): void {

    this.ready = false;

    this.language = null;

    this.worker?.terminate();

    this.worker = null;

    for (const operation of this.pending.values()) {

      operation.reject(reason);

    }

    this.pending.clear();

  }

  dispose(): void {

    this.stop();

  }

}
