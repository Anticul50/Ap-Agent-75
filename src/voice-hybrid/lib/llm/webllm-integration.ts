import { adaptiveRuntime, type AdaptiveLLMRuntime } from "../runtime/adaptive-runtime";
import { globalStop } from "../global-stop";
import {
  MemoryContextBridge,
  memoryContextBridge,
  type PreparedMemoryContext,
  type TurnMemorizationResult,
} from "../memory/memory-context-bridge";
import {
  MemoryMobileOptimizer,
  memoryMobileOptimizer,
} from "../memory/memory-mobile";

import type {
  LLMGenerationOptions,
  LLMMessage,
  LLMResult,
} from "./llm-contract";

export type LocalGenerateFn = (
  message: string,
  history: LLMMessage[],
  options: LLMGenerationOptions
) => Promise<LLMResult>;

export interface LocalConversationTrace {
  prepared: PreparedMemoryContext;
  memorization: TurnMemorizationResult;
}

export class LocalConversation {
  private history: LLMMessage[] = [];
  private lastTrace: LocalConversationTrace | null = null;
  private readonly generateFn: LocalGenerateFn;
  private readonly memoryBridge: MemoryContextBridge;
  private readonly mobileOptimizer: MemoryMobileOptimizer;
  private readonly runtime: Pick<
    AdaptiveLLMRuntime,
    "initialize" | "generate" | "stop"
  >;

  constructor(deps: {
    generate?: LocalGenerateFn;
    memoryBridge?: MemoryContextBridge;
    mobileOptimizer?: MemoryMobileOptimizer;
    runtime?: Pick<AdaptiveLLMRuntime, "initialize" | "generate" | "stop">;
  } = {}) {
    this.runtime = deps.runtime ?? adaptiveRuntime;
    this.generateFn =
      deps.generate ??
      ((message, history, options) =>
        this.runtime.generate(message, history, options));
    this.memoryBridge = deps.memoryBridge ?? memoryContextBridge;
    this.mobileOptimizer = deps.mobileOptimizer ?? memoryMobileOptimizer;
  }

  async initialize(
    signal: AbortSignal,
    allowDownload = false,
    onProgress?: (
      progress: number,
      message: string
    ) => void
  ): Promise<void> {
    await this.runtime.initialize({
      signal,
      allowDownload,
      onProgress,
    });
  }

  async respond(
    message: string,
    signal: AbortSignal,
    onPartial?: (text: string) => void,
    options: { authorizeMemorization?: boolean } = {}
  ): Promise<string> {
    signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    // 1. Analiză semantică + Recuperare memorie + Construire context Qwen3
    const prepared = await this.memoryBridge.prepareContext(
      message,
      this.history.length,
      signal
    );

    signal.throwIfAborted();
    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    // 2. Generare locală adaptivă (WebGPU sau fallback CPU/WASM) cu context recuperat
    const result = await this.generateFn(message, this.history, {
      signal,
      onPartial,
      memoryContext: prepared.memoryContextBlock,
    });

    signal.throwIfAborted();

    if (globalStop.isHalted()) {
      throw new Error("Global STOP activ");
    }

    this.history.push(
      { role: "user", content: message },
      { role: "assistant", content: result.text }
    );

    const maxHistory = this.mobileOptimizer.getBudget().maxHistoryMessages;
    this.history = this.history.slice(-maxHistory);
    this.mobileOptimizer.markActivity();

    // 3. Working Memory (RAM) + Memorare persistentă doar dacă este autorizată
    const memorization = await this.memoryBridge.recordTurnAfterResponse(
      message,
      result.text,
      signal,
      { explicitAuthorize: options.authorizeMemorization }
    );

    this.lastTrace = { prepared, memorization };

    return result.text;
  }

  getLastTrace(): LocalConversationTrace | null {
    return this.lastTrace;
  }

  async setAutoMemorizeAuthorized(
    authorized: boolean,
    signal?: AbortSignal
  ): Promise<boolean> {
    return this.memoryBridge.setAutoMemorizeAuthorized(authorized, signal);
  }

  async isAutoMemorizeAuthorized(signal?: AbortSignal): Promise<boolean> {
    return this.memoryBridge.isAutoMemorizeAuthorized(signal);
  }

  getHistory(): LLMMessage[] {
    return this.history.map(message => ({ ...message }));
  }

  clearHistory(): void {
    this.runtime.stop();
    this.history = [];
    this.lastTrace = null;
  }

  stop(): void {
    this.runtime.stop();
  }
}

export const localConversation = new LocalConversation();

export function createLocalVoicePipeline(
  engines: {
    transcribe: (
      audio: Float32Array,
      sampleRate: number,
      signal: AbortSignal
    ) => Promise<string>;

    speak: (
      text: string,
      signal: AbortSignal
    ) => Promise<void>;

    onTranscript?: (
      transcript: string
    ) => void;

    interceptTranscript?: (
      transcript: string,
      signal: AbortSignal
    ) => Promise<string | null>;
  }
) {
  return async (
    audio: Float32Array,
    sampleRate: number,
    signal: AbortSignal
  ) => {
    signal.throwIfAborted();

    if (globalStop.isHalted()) {
      throw new Error("Global STOP active");
    }

    const startEpoch = globalStop.getEpoch();
    globalStop.setState("PROCESSING");

    try {
      const transcript = await engines.transcribe(
        audio,
        sampleRate,
        signal
      );

      signal.throwIfAborted();
      if (globalStop.isHalted() || startEpoch !== globalStop.getEpoch()) {
        throw new Error("Global STOP active");
      }

      if (!transcript.trim()) {
        if (!globalStop.isHalted() && startEpoch === globalStop.getEpoch()) {
          globalStop.setState("IDLE");
        }
        return null;
      }

      engines.onTranscript?.(transcript);

      const intercepted = engines.interceptTranscript
        ? await engines.interceptTranscript(transcript, signal)
        : null;

      signal.throwIfAborted();
      if (globalStop.isHalted() || startEpoch !== globalStop.getEpoch()) {
        throw new Error("Global STOP active");
      }

      const response =
        intercepted !== null
          ? intercepted
          : await localConversation.respond(transcript, signal);

      signal.throwIfAborted();

      if (globalStop.isHalted() || startEpoch !== globalStop.getEpoch()) {
        throw new Error("Global STOP active");
      }

      globalStop.setState("SPEAKING");
      await engines.speak(response, signal);

      signal.throwIfAborted();

      if (!globalStop.isHalted() && startEpoch === globalStop.getEpoch()) {
        globalStop.setState("IDLE");
      }

      return {
        transcript,
        response,
        localInference: true,
      };
    } catch (error) {
      if (!globalStop.isHalted() && startEpoch === globalStop.getEpoch()) {
        globalStop.setState("IDLE");
      }
      throw error;
    }
  };
}
