import { pipeline, env } from "@huggingface/transformers";

let extractor = null;

self.onmessage = async ({ data }) => {
  const { id, type, baseURL, texts } = data;

  try {
    if (type === "INIT") {
      env.allowLocalModels = true;
      env.allowRemoteModels = false;
      env.localModelPath = new URL("models/", baseURL).href;
      env.useBrowserCache = true;
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.proxy = false;
      env.backends.onnx.wasm.wasmPaths = new URL(
        "models/transformers-runtime/", baseURL
      ).href;

      extractor ??= await pipeline(
        "feature-extraction",
        "Xenova/paraphrase-multilingual-MiniLM-L12-v2",
        {
          device: "wasm",
          dtype: "q8"
        }
      );

      extractor.tokenizer.model_max_length = 128;

      self.postMessage({ id, type: "READY" });
      return;
    }

    if (type !== "EMBED" || !extractor) {
      throw new Error("Semantic engine unavailable");
    }

    if (
      !Array.isArray(texts) ||
      !texts.length ||
      texts.length > 8 ||
      texts.some(text =>
        typeof text !== "string" ||
        !text.trim() ||
        text.length > 4000
      )
    ) {
      throw new Error("Invalid input");
    }

    const output = await extractor(texts, {
      pooling: "mean",
      normalize: true
    });

    try {
      if (
        output.dims.length !== 2 ||
        output.dims[0] !== texts.length ||
        output.dims[1] !== 384
      ) {
        throw new Error("Invalid vector dimensions");
      }

      const vectors = new Float32Array(output.data);

      if (!vectors.every(Number.isFinite)) {
        throw new Error("Invalid vector values");
      }

      self.postMessage(
        { id, type: "RESULT", vectors },
        [vectors.buffer]
      );
    } finally {
      output.dispose?.();
    }
  } catch (error) {
    self.postMessage({
      id,
      type: "ERROR",
      error: String(error.message ?? error)
    });
  }
};
