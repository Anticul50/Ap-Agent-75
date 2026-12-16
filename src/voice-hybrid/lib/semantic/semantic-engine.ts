import { globalStop } from "../global-stop";

interface SemanticResponse {
  id: string;
  type: string;
  error?: string;
  vectors?: Float32Array;
}

export class SemanticEngine {
  private worker: Worker | null = null;
  private ready = false;
  private busy = false;
  private cancel: (() => void) | null = null;

  private unsubscribe = globalStop.subscribe(() => {
    if (globalStop.isHalted()) this.stop();
  });

  private request(
    payload: object,
    signal: AbortSignal,
    timeoutMs: number
  ): Promise<SemanticResponse> {
    signal.throwIfAborted();

    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    const worker = this.worker ??= new Worker(
      new URL("../../workers/semantic.worker.js", import.meta.url),
      { type: "module" }
    );

    const id = crypto.randomUUID();

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        this.cancel = null;
      };

      const fail = (error: Error) => {
        cleanup();
        worker.terminate();
        this.worker = null;
        this.ready = false;
        reject(error);
      };

      const abort = () => fail(
        new DOMException("Stopped", "AbortError")
      );

      const timer = setTimeout(
        () => fail(new Error("Semantic timeout")),
        timeoutMs
      );

      this.cancel = abort;

      worker.onmessage = event => {
        const response = event.data as SemanticResponse;
        if (response.id !== id) return;

        if (response.type === "ERROR") {
          fail(new Error(response.error));
          return;
        }

        cleanup();
        resolve(response);
      };

      worker.onerror = event =>
        fail(new Error(event.message));

      worker.onmessageerror = () =>
        fail(new Error("Invalid worker response"));

      signal.addEventListener("abort", abort, { once: true });

      if (signal.aborted) {
        abort();
        return;
      }

      try {
        worker.postMessage({ ...payload, id });
      } catch (error) {
        fail(new Error(String(error)));
      }
    });
  }

  private async initialize(signal: AbortSignal) {
    if (this.ready) return;

    const response = await this.request({
      type: "INIT",
      baseURL: new URL(
        import.meta.env.BASE_URL,
        window.location.origin
      ).href
    }, signal, 180000);

    signal.throwIfAborted();

    if (response.type !== "READY") {
      throw new Error("Initialization failed");
    }

    this.ready = true;
  }

  async embed(
    texts: string[],
    signal: AbortSignal
  ): Promise<Float32Array[]> {
    signal.throwIfAborted();

    if (globalStop.isHalted() || this.busy) {
      throw new Error("Semantic engine unavailable");
    }

    this.busy = true;

    try {
      await this.initialize(signal);

      const response = await this.request(
        { type: "EMBED", texts },
        signal,
        60000
      );

      signal.throwIfAborted();

      if (
        response.type !== "RESULT" ||
        !response.vectors ||
        response.vectors.length !== texts.length * 384
      ) {
        throw new Error("Invalid embeddings");
      }

      const vectors = response.vectors;

      return texts.map((_, i) =>
        vectors.slice(i * 384, (i + 1) * 384)
      );
    } finally {
      this.busy = false;
    }
  }

  getStatus() {
    return {
      ready: this.ready,
      processing: this.busy,
      localInference: true,
      dimensions: 384
    };
  }

  stop() {
    this.cancel?.();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
  }

  dispose() {
    this.stop();
    this.unsubscribe();
  }
}

export const semanticEngine = new SemanticEngine();
