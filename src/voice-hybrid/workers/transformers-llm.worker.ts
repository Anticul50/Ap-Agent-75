import {
  InterruptableStoppingCriteria,
  TextStreamer,
  env,
  pipeline,
  type TextGenerationPipeline,
} from "@huggingface/transformers";

type WorkerInitMessage = {
  id: string;
  type: "INIT";
  baseURL: string;
  modelId: string;
  dtype: "q4" | "q8";
  numThreads: number;
  allowDownload: boolean;
};

type WorkerGenerateMessage = {
  id: string;
  type: "GENERATE";
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxNewTokens: number;
  temperature: number;
  topP: number;
};

type WorkerAbortMessage = {
  id: string;
  type: "ABORT";
};

type WorkerMessage =
  | WorkerInitMessage
  | WorkerGenerateMessage
  | WorkerAbortMessage;

let generator: TextGenerationPipeline | null = null;
let loadedModelId: string | null = null;
let activeStoppingCriteria: InterruptableStoppingCriteria | null = null;

self.onmessage = async ({ data }: MessageEvent<WorkerMessage>) => {
  const { id, type } = data;

  if (type === "ABORT") {
    activeStoppingCriteria?.interrupt();
    return;
  }

  try {
    if (type === "INIT") {
      if (generator && loadedModelId === data.modelId) {
        self.postMessage({ id, type: "READY", modelId: loadedModelId });
        return;
      }

      if (generator && loadedModelId !== data.modelId) {
        await generator.dispose?.();
        generator = null;
        loadedModelId = null;
      }

      env.allowLocalModels = true;
      env.allowRemoteModels = Boolean(data.allowDownload);
      env.localModelPath = new URL("models/", data.baseURL).href;
      env.useBrowserCache = true;
      if (env.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.proxy = false;
        env.backends.onnx.wasm.numThreads = Math.max(
          1,
          Number(data.numThreads) || 1
        );
        env.backends.onnx.wasm.wasmPaths = new URL(
          "models/transformers-runtime/",
          data.baseURL
        ).href;
      }

      const instance = await pipeline("text-generation", data.modelId, {
        device: "wasm",
        dtype: data.dtype,
        local_files_only: !data.allowDownload,
        progress_callback: (info: {
          status?: string;
          progress?: number;
          file?: string;
        }) => {
          const progress =
            typeof info.progress === "number"
              ? Math.max(0, Math.min(1, info.progress / 100))
              : 0;
          const label = info.file
            ? `${info.status ?? "Se încarcă"}: ${info.file}`
            : info.status ?? "Se inițializează modelul CPU/WASM...";
          self.postMessage({ id, type: "PROGRESS", progress, text: label });
        },
      });

      generator = instance;
      loadedModelId = data.modelId;
      self.postMessage({ id, type: "READY", modelId: loadedModelId });
      return;
    }

    if (type === "GENERATE") {
      if (!generator || !loadedModelId) {
        throw new Error("Motorul CPU/WASM nu este inițializat.");
      }

      const startedAt = performance.now();
      let firstTokenMs: number | null = null;
      let streamedText = "";

      const stoppingCriteria = new InterruptableStoppingCriteria();
      activeStoppingCriteria = stoppingCriteria;

      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (chunk: string) => {
          if (!chunk) return;
          if (firstTokenMs === null) {
            firstTokenMs = Math.round(performance.now() - startedAt);
          }
          streamedText += chunk;
          self.postMessage({
            id,
            type: "PARTIAL",
            text: streamedText,
          });
        },
      });

      try {
        const output = await generator(data.messages, {
          max_new_tokens: data.maxNewTokens,
          do_sample: data.temperature > 0,
          temperature: data.temperature,
          top_p: data.topP,
          streamer,
          stopping_criteria: [stoppingCriteria],
          return_full_text: false,
        });

        const firstItem = Array.isArray(output) ? output[0] : undefined;
        let finalText = streamedText;
        if (firstItem && "generated_text" in firstItem) {
          const gen = firstItem.generated_text;
          if (typeof gen === "string") {
            finalText = gen;
          } else if (Array.isArray(gen) && gen.length > 0) {
            const lastMsg = gen[gen.length - 1];
            if (lastMsg && typeof lastMsg.content === "string") {
              finalText = lastMsg.content;
            }
          }
        }

        self.postMessage({
          id,
          type: "RESULT",
          text: finalText,
          modelId: loadedModelId,
          durationMs: Math.round(performance.now() - startedAt),
          firstTokenMs,
        });
      } finally {
        if (activeStoppingCriteria === stoppingCriteria) {
          activeStoppingCriteria = null;
        }
      }
    }
  } catch (error) {
    self.postMessage({
      id,
      type: "ERROR",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
