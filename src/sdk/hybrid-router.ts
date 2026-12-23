import type {
  LlmFile,
  LlmGenerateRequest,
  LlmGenerateResult,
  LlmProviderAdapter,
  ProviderId,
} from "./types";
import { readLines } from "./reply-stream";
import {
  CircuitRegistry,
  defaultCircuitRegistry,
  withRecovery,
} from "./recovery";
import {
  CostBudgetGuard,
  defaultBudgetGuard,
  estimateTokens,
} from "./security-cost-guard";

/**
 * Verifică pe Node.js dacă un director de model local conține efectiv fișiere de greutăți (.onnx / .gguf / .bin / .safetensors).
 * Dacă există doar fișiere de tokenizer/config fără greutăți, întoarce false.
 */
export function hasLocalModelWeights(dirPath: string): boolean {
  const cleanDir = String(dirPath || "").trim();
  if (!cleanDir) return false;
  try {
    if (typeof process === "undefined" || !process.versions?.node) return false;
    const getBuiltin = (process as any).getBuiltinModule;
    if (typeof getBuiltin !== "function") return false;
    const fs = getBuiltin("node:fs");
    const path = getBuiltin("node:path");
    if (!fs || !path || !fs.existsSync(cleanDir)) return false;

    const weightExt = /\.(onnx|gguf|bin|safetensors)$/i;
    const stack: string[] = [cleanDir];
    let visited = 0;
    while (stack.length > 0 && visited < 200) {
      const current = stack.pop()!;
      visited++;
      const entries = fs.readdirSync(current, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile() && weightExt.test(entry.name)) {
          const stat = fs.statSync(full);
          if (stat && stat.size > 0) {
            return true;
          }
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Adapter pentru servere locale compatibile OpenAI (Ollama, llama.cpp server, LiteRT-LM local bridge, vLLM).
 * Nu depinde de niciun SDK extern — folosește exclusiv fetch standard.
 */
export class OpenAiCompatibleAdapter implements LlmProviderAdapter {
  public readonly id: ProviderId;
  public readonly label: string;
  public readonly isLocal: boolean;
  public readonly costPer1MTokensEur: number;

  private readonly getBaseUrl: () => string;
  private readonly getApiKey: () => string;
  private readonly getModel: () => string;
  private readonly getWeightsDir: () => string;
  private readonly getPriced: () => boolean;
  private readonly reasoningEffort?: string;
  private readonly fileTypes?: RegExp;
  private readonly extraBody?: Record<string, unknown>;

  constructor(opts: {
    id: ProviderId;
    label: string;
    isLocal: boolean;
    costPer1MTokensEur: number;
    baseUrl: string | (() => string);
    apiKey?: string | (() => string);
    model: string | (() => string);
    modelWeightsDir?: string | (() => string);
    /** Costul real se ia din pricing.config, după numele modelului. */
    pricedByModel?: boolean | (() => boolean);
    /** Modelele care gândesc (GPT-6) refuză `max_tokens` și `temperature`. */
    reasoningEffort?: "low" | "medium";
    fileTypes?: RegExp;
    /** Câmpuri în plus, specifice furnizorului (gazde permise, gândire oprită). */
    extraBody?: Record<string, unknown>;
  }) {
    this.extraBody = opts.extraBody;
    this.getPriced = typeof opts.pricedByModel === "function" ? opts.pricedByModel : () => Boolean(opts.pricedByModel);
    this.reasoningEffort = opts.reasoningEffort;
    this.fileTypes = opts.fileTypes;
    this.id = opts.id;
    this.label = opts.label;
    this.isLocal = opts.isLocal;
    this.costPer1MTokensEur = opts.costPer1MTokensEur;
    this.getBaseUrl = typeof opts.baseUrl === "function" ? opts.baseUrl : () => opts.baseUrl as string;
    this.getApiKey =
      typeof opts.apiKey === "function"
        ? opts.apiKey
        : () => (opts.apiKey as string | undefined) || "";
    this.getModel = typeof opts.model === "function" ? opts.model : () => opts.model as string;
    this.getWeightsDir =
      typeof opts.modelWeightsDir === "function"
        ? opts.modelWeightsDir
        : () => (opts.modelWeightsDir as string | undefined) || "";
  }

  public get pricedByModel(): boolean {
    return this.getPriced();
  }

  public acceptsFile(mimeType: string): boolean {
    return Boolean(this.fileTypes?.test(mimeType));
  }

  public isConfigured(): boolean {
    const base = this.getBaseUrl().trim();
    if (!base) return false;
    if (!this.isLocal && !this.getApiKey().trim()) return false;
    if (this.isLocal) {
      const weightsDir = this.getWeightsDir().trim();
      if (weightsDir && !hasLocalModelWeights(weightsDir)) {
        return false;
      }
    }
    return true;
  }

  public async generate(req: LlmGenerateRequest): Promise<{
    text: string;
    model: string;
    tokensIn?: number;
    tokensOut?: number;
  }> {
    const baseUrl = this.getBaseUrl().replace(/\/+$/, "");
    const endpoint = baseUrl.endsWith("/chat/completions")
      ? baseUrl
      : `${baseUrl}/v1/chat/completions`;
    const model = this.getModel();

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const key = this.getApiKey().trim();
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    }

    const lastUser = req.messages.map((m) => m.role).lastIndexOf("user");
    const payloadMessages = [
      ...(req.systemInstruction
        ? [{ role: "system" as const, content: req.systemInstruction }]
        : []),
      ...req.messages.map((m, i) =>
        i === lastUser && req.files?.length
          ? { role: m.role, content: [...req.files.map(openAiFilePart), { type: "text", text: m.content }] }
          : m
      ),
    ];

    const body: Record<string, unknown> = {
      model,
      messages: payloadMessages,
      ...(this.reasoningEffort
        ? // Gândirea intră și ea în limită, de aceea rezerva în plus.
          { reasoning_effort: this.reasoningEffort, max_completion_tokens: (req.maxTokens ?? 1400) + 2000 }
        : { temperature: req.temperature ?? 0.35, max_tokens: req.maxTokens ?? 1400 }),
      ...this.extraBody,
    };

    if (req.onText) {
      // Documentația Groq nu garantează fluxul împreună cu response_format; formatul JSON e cerut și în instrucțiuni.
      body.stream = true;
      body.stream_options = { include_usage: true };
    } else if (req.responseFormat === "json") {
      body.response_format = { type: "json_object" };
    }
    const maxMs = req.timeoutMs ?? (this.isLocal ? 20_000 : 18_000);
    // În flux, primul semn trebuie să vină repede, altfel trecem la următorul model.
    const silent = new AbortController();
    const silentTimer = setTimeout(() => silent.abort(new Error(`Provider ${this.label} nu a început să răspundă.`)), Math.min(maxMs, 18_000));

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.any([AbortSignal.timeout(maxMs), silent.signal]),
    }).finally(() => clearTimeout(silentTimer));

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err: any = new Error(
        `Provider ${this.label} HTTP ${res.status}: ${errText.slice(0, 200)}`
      );
      err.status = res.status;
      throw err;
    }

    const json = req.onText && res.body ? await readOpenAiStream(res.body, req.onText) : ((await res.json()) as any);
    const text = String(json?.choices?.[0]?.message?.content || "").trim();
    if (!text) {
      throw new Error(`Provider ${this.label} a returnat un răspuns gol.`);
    }
    if (req.refuseTruncated && json?.choices?.[0]?.finish_reason === "length") {
      throw new Error(`Provider ${this.label} a tăiat răspunsul la limita de lungime.`);
    }

    return {
      text,
      model: String(json?.model || model),
      tokensIn: typeof json?.usage?.prompt_tokens === "number" ? json.usage.prompt_tokens : undefined,
      tokensOut:
        typeof json?.usage?.completion_tokens === "number"
          ? json.usage.completion_tokens
          : undefined,
    };
  }
}

function openAiFilePart(f: LlmFile) {
  const url = `data:${f.mimeType};base64,${f.data}`;
  return f.mimeType.startsWith("image/")
    ? { type: "image_url", image_url: { url } }
    : { type: "file", file: { filename: f.name, file_data: url } };
}

/** Adună un flux compatibil OpenAI în aceeași formă ca răspunsul obișnuit. */
async function readOpenAiStream(body: ReadableStream<Uint8Array>, onText: NonNullable<LlmGenerateRequest["onText"]>) {
  let content = "";
  let finish_reason: string | undefined;
  let model: string | undefined;
  let usage: any;
  for await (const line of readLines(body)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (data === "[DONE]") break;
    const chunk = JSON.parse(data);
    if (chunk.error) throw new Error(String(chunk.error.message || "Fluxul s-a întrerupt."));
    model ??= chunk.model;
    usage = chunk.usage || chunk.x_groq?.usage || usage;
    const choice = chunk.choices?.[0];
    finish_reason = choice?.finish_reason || finish_reason;
    if (!choice?.delta?.content) continue;
    content += choice.delta.content;
    if (onText(content) === false) break;
  }
  return { model, usage, choices: [{ finish_reason, message: { content } }] };
}

export const DEGRADED_FALLBACK_TEXT =
  "Niciun model AI nu este disponibil acum (fără internet, buget atins sau model local lipsă). Pot doar: căuta în memorie, în APS și în Legea 448, și lista task-urile. Cererea ta nu a fost procesată de un model AI.";

/**
 * Nu este un model AI. Rulează doar când niciun model nu e disponibil.
 * Execută doar acțiuni locale deterministe (memorie, biblioteci, task-uri).
 */
export class LocalDeterministicAdapter implements LlmProviderAdapter {
  public readonly id: ProviderId = "local-deterministic";
  public readonly label = "Mod degradat (fără model AI)";
  public readonly isLocal = true;
  public readonly costPer1MTokensEur = 0;

  public isConfigured(): boolean {
    return true;
  }

  public async generate(req: LlmGenerateRequest): Promise<{
    text: string;
    model: string;
    tokensIn?: number;
    tokensOut?: number;
  }> {
    if (req.deterministicHint) {
      const hinted = await req.deterministicHint();
      return {
        text: hinted,
        model: "ap-local-rules-v1",
      };
    }

    if (req.responseFormat === "json") {
      return {
        text: JSON.stringify({
          reply: DEGRADED_FALLBACK_TEXT,
          actions: [],
        }),
        model: "ap-local-rules-v1",
      };
    }

    return {
      text: DEGRADED_FALLBACK_TEXT,
      model: "ap-local-rules-v1",
    };
  }
}

export type SelfContextProvider = (
  question: string,
  providers: Array<{
    id: ProviderId;
    label: string;
    isLocal: boolean;
    configured: boolean;
    circuitState: string;
  }>
) => string | null;

let globalSelfContextProvider: SelfContextProvider | null = null;

export function setGlobalSelfContextProvider(fn: SelfContextProvider | null): void {
  globalSelfContextProvider = fn;
}

export class HybridModelRouter {
  private readonly adapters: LlmProviderAdapter[];
  private readonly circuits: CircuitRegistry;
  private readonly budget: CostBudgetGuard;
  private readonly onSpend?: () => void;

  constructor(options?: {
    adapters?: LlmProviderAdapter[];
    circuits?: CircuitRegistry;
    budget?: CostBudgetGuard;
    /** După fiecare cost înregistrat (de ex. salvarea evidenței). */
    onSpend?: () => void;
  }) {
    this.onSpend = options?.onSpend;
    this.circuits = options?.circuits ?? defaultCircuitRegistry;
    this.budget = options?.budget ?? defaultBudgetGuard;
    this.adapters = options?.adapters ?? [new LocalDeterministicAdapter()];
  }

  public registerAdapter(adapter: LlmProviderAdapter, prepend = false): void {
    const filtered = this.adapters.filter((a) => a.id !== adapter.id);
    this.adapters.length = 0;
    if (prepend) {
      this.adapters.push(adapter, ...filtered);
    } else {
      this.adapters.push(...filtered, adapter);
    }
  }

  public listProviders(): Array<{
    id: ProviderId;
    label: string;
    isLocal: boolean;
    configured: boolean;
    circuitState: string;
  }> {
    return this.adapters.map((a) => ({
      id: a.id,
      label: a.label,
      isLocal: a.isLocal,
      configured: a.isConfigured(),
      circuitState: this.circuits.get(`provider:${a.id}`).getSnapshot().state,
    }));
  }

  private orderCandidates(req: LlmGenerateRequest): LlmProviderAdapter[] {
    const configured = this.adapters.filter(
      (a) => a.isConfigured() && (a.id === "local-deterministic" || (req.files ?? []).every((f) => a.acceptsFile?.(f.mimeType)))
    );
    if (req.offlineOnly) {
      return configured.filter((a) => a.isLocal);
    }

    const preferLocalFirst = Boolean(req.preferLocal || req.privacySensitive);
    const localLlms = configured.filter((a) => a.isLocal && a.id !== "local-deterministic");
    const cloudLlms = configured.filter((a) => !a.isLocal);
    const deterministic = configured.filter((a) => a.id === "local-deterministic");

    if (preferLocalFirst) {
      return [...localLlms, ...cloudLlms, ...deterministic];
    }
    const first = cloudLlms.filter((a) => a.id === req.prefer);
    return [...first, ...cloudLlms.filter((a) => a.id !== req.prefer), ...localLlms, ...deterministic];
  }

  public async generate(req: LlmGenerateRequest): Promise<LlmGenerateResult> {
    let effectiveReq = req;
    if (globalSelfContextProvider && req.messages.length > 0) {
      const lastUser = [...req.messages].reverse().find((m) => m.role === "user");
      if (lastUser?.content) {
        try {
          const selfCtx = globalSelfContextProvider(lastUser.content, this.listProviders());
          if (selfCtx) {
            effectiveReq = {
              ...req,
              systemInstruction: `${req.systemInstruction || ""}\n${selfCtx}`.trim(),
            };
          }
        } catch {}
      }
    }

    const candidates = this.orderCandidates(effectiveReq);
    const warnings: string[] = [];
    const promptChars =
      (effectiveReq.systemInstruction?.length || 0) +
      effectiveReq.messages.reduce((sum, m) => sum + m.content.length, 0);
    const estIn = estimateTokens(String("x").repeat(promptChars));

    for (let idx = 0; idx < candidates.length; idx++) {
      const adapter = candidates[idx]!;
      const estOut = Math.min(req.maxTokens ?? 1000, 1200);
      const estEur = ((estIn + estOut) / 1_000_000) * adapter.costPer1MTokensEur;

      if (!adapter.isLocal) {
        const budgetCheck = this.budget.canSpend(estEur, req.taskId, req.maxCostEur, req.agentId);
        if (!budgetCheck.allowed) {
          warnings.push(`${adapter.label}: ${budgetCheck.reason}`);
          continue;
        }
      }

      const t0 = Date.now();
      // O încercare expirată nu mai are voie să scrie peste cea nouă.
      let current = 0;
      const outcome = await withRecovery(
        async () => {
          const mine = ++current;
          return adapter.generate(
            effectiveReq.onText
              ? { ...effectiveReq, onText: (s) => (mine === current ? effectiveReq.onText!(s) : false) }
              : effectiveReq
          );
        },
        {
          circuitName: `provider:${adapter.id}`,
          maxRetries: adapter.id === "local-deterministic" ? 0 : 1,
          timeoutMs: req.timeoutMs ?? (adapter.isLocal ? 20_000 : 18_000),
        },
        this.circuits
      );
      current++;

      if (outcome.ok) {
        const tokensIn = outcome.value.tokensIn ?? estIn;
        const tokensOut = outcome.value.tokensOut ?? estimateTokens(outcome.value.text);
        const spent = this.budget.recordUsage({
          tokensIn,
          tokensOut,
          ...(adapter.pricedByModel ? { model: outcome.value.model } : { costPer1MTokensEur: adapter.costPer1MTokensEur }),
          taskId: req.taskId,
          agentId: req.agentId,
        });
        if (spent > 0) this.onSpend?.();

        return {
          text: outcome.value.text,
          provider: adapter.id,
          model: outcome.value.model,
          latencyMs: Date.now() - t0,
          estimatedCostEur: spent,
          tokensIn,
          tokensOut,
          fallbackUsed: idx > 0 || warnings.length > 0,
          degraded: adapter.id === "local-deterministic",
          warnings,
        };
      }

      if ("report" in outcome) {
        warnings.push(`${adapter.label}: ${outcome.report.cause}`);
      }
    }

    // Fallback determinist fără model AI (mod degradat)
    const fallback = new LocalDeterministicAdapter();
    const t0 = Date.now();
    const out = await fallback.generate(req);
    return {
      text: out.text,
      provider: fallback.id,
      model: out.model,
      latencyMs: Date.now() - t0,
      estimatedCostEur: 0,
      tokensIn: estIn,
      tokensOut: estimateTokens(out.text),
      fallbackUsed: true,
      degraded: true,
      warnings,
    };
  }
}

/** Singurul model OpenAI aprobat: imagini, PDF-uri scanate și rezerva chatului. */
export const OPENAI_MODEL = "gpt-6-luna";
/** Qwen (Alibaba, Apache-2.0), rulat de Groq: al doilea model care vede imagini (cel mult 3) și rezervă pentru chat. */
export const QWEN_MODEL = "qwen/qwen3.8-27b";

export function createDefaultEnvProviders(): LlmProviderAdapter[] {
  const list: LlmProviderAdapter[] = [];

  if (typeof process !== "undefined" && process.env?.LOCAL_LLM_URL) {
    list.push(
      new OpenAiCompatibleAdapter({
        id: "local-llm",
        label: "Local LLM (Ollama / llama.cpp)",
        isLocal: true,
        costPer1MTokensEur: 0,
        baseUrl: () => process.env.LOCAL_LLM_URL || "",
        model: () => process.env.LOCAL_LLM_MODEL || "gemma2:9b",
        modelWeightsDir: () =>
          process.env.LOCAL_LLM_WEIGHTS_DIR || process.env.LOCAL_LLM_MODELS_DIR || "",
      })
    );
  }

  if (typeof process !== "undefined" && process.env?.OPENAI_API_KEY) {
    list.push(
      new OpenAiCompatibleAdapter({
        id: "openai",
        label: "GPT-6 Luna",
        isLocal: false,
        costPer1MTokensEur: 0.2,
        pricedByModel: true,
        reasoningEffort: "low",
        fileTypes: /^(image\/(png|jpe?g|webp|gif)|application\/pdf)$/,
        baseUrl: "https://api.openai.com",
        apiKey: () => process.env.OPENAI_API_KEY || "",
        model: OPENAI_MODEL,
      })
    );
  }

  if (typeof process !== "undefined" && process.env?.GROQ_API_KEY) {
    list.push(
      new OpenAiCompatibleAdapter({
        id: "qwen",
        label: "Qwen 3.8 (prin Groq)",
        isLocal: false,
        costPer1MTokensEur: 1.2,
        pricedByModel: () => process.env.GROQ_FREE_PLAN !== "1",
        fileTypes: /^image\/(png|jpe?g|webp)$/,
        extraBody: { reasoning_effort: "none" },
        baseUrl: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: () => process.env.GROQ_API_KEY || "",
        model: QWEN_MODEL,
      })
    );
  }

  list.push(new LocalDeterministicAdapter());
  return list;
}
