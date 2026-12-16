import type {
  LlmGenerateRequest,
  LlmGenerateResult,
  LlmProviderAdapter,
  ProviderId,
} from "./types";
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

  constructor(opts: {
    id: ProviderId;
    label: string;
    isLocal: boolean;
    costPer1MTokensEur: number;
    baseUrl: string | (() => string);
    apiKey?: string | (() => string);
    model: string | (() => string);
  }) {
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
  }

  public isConfigured(): boolean {
    const base = this.getBaseUrl().trim();
    if (!base) return false;
    if (!this.isLocal && !this.getApiKey().trim()) return false;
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

    const payloadMessages = [
      ...(req.systemInstruction
        ? [{ role: "system" as const, content: req.systemInstruction }]
        : []),
      ...req.messages,
    ];

    const body: Record<string, unknown> = {
      model,
      messages: payloadMessages,
      temperature: req.temperature ?? 0.35,
      max_tokens: req.maxTokens ?? 1400,
    };

    if (req.responseFormat === "json") {
      body.response_format = { type: "json_object" };
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.isLocal ? 20_000 : 18_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err: any = new Error(
        `Provider ${this.label} HTTP ${res.status}: ${errText.slice(0, 200)}`
      );
      err.status = res.status;
      throw err;
    }

    const json = (await res.json()) as any;
    const text = String(json?.choices?.[0]?.message?.content || "").trim();
    if (!text) {
      throw new Error(`Provider ${this.label} a returnat un răspuns gol.`);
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

/**
 * Fallback 100% offline / zero-cost determinist pentru continuitate operațională
 * atunci când modelele externe sau locale LLM sunt indisponibile ori bugetul este epuizat.
 */
export class LocalDeterministicAdapter implements LlmProviderAdapter {
  public readonly id: ProviderId = "local-deterministic";
  public readonly label = "AP Local Deterministic Engine";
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

    const lastUser = [...req.messages].reverse().find((m) => m.role === "user")?.content || "";
    const normalized = lastUser.slice(0, 420);

    if (req.responseFormat === "json") {
      return {
        text: JSON.stringify({
          reply: `Mod autonom local activ (fără LLM extern): am înregistrat solicitarea „${normalized}”. Pot executa local căutare în biblioteci (Legea 448, APS), memorie persistentă, evaluare task-uri și pregătire drafturi.`,
          actions: [],
        }),
        model: "ap-local-rules-v1",
      };
    }

    return {
      text: `Mod autonom local activ: nu există un furnizor AI extern disponibil în acest moment, însă nucleul local poate verifica task-uri, legislație, standardul APS, memorii și documente. Solicitare preluată: ${normalized}`,
      model: "ap-local-rules-v1",
    };
  }
}

export class HybridModelRouter {
  private readonly adapters: LlmProviderAdapter[];
  private readonly circuits: CircuitRegistry;
  private readonly budget: CostBudgetGuard;

  constructor(options?: {
    adapters?: LlmProviderAdapter[];
    circuits?: CircuitRegistry;
    budget?: CostBudgetGuard;
  }) {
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
    const configured = this.adapters.filter((a) => a.isConfigured());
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
    return [...cloudLlms, ...localLlms, ...deterministic];
  }

  public async generate(req: LlmGenerateRequest): Promise<LlmGenerateResult> {
    const candidates = this.orderCandidates(req);
    const warnings: string[] = [];
    const promptChars =
      (req.systemInstruction?.length || 0) +
      req.messages.reduce((sum, m) => sum + m.content.length, 0);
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
      const outcome = await withRecovery(
        async () => adapter.generate(req),
        {
          circuitName: `provider:${adapter.id}`,
          maxRetries: adapter.id === "local-deterministic" ? 0 : 1,
          timeoutMs: adapter.isLocal ? 20_000 : 18_000,
        },
        this.circuits
      );

      if (outcome.ok) {
        const tokensIn = outcome.value.tokensIn ?? estIn;
        const tokensOut = outcome.value.tokensOut ?? estimateTokens(outcome.value.text);
        const spent = this.budget.recordUsage({
          tokensIn,
          tokensOut,
          costPer1MTokensEur: adapter.costPer1MTokensEur,
          taskId: req.taskId,
          agentId: req.agentId,
        });

        return {
          text: outcome.value.text,
          provider: adapter.id,
          model: outcome.value.model,
          latencyMs: Date.now() - t0,
          estimatedCostEur: spent,
          tokensIn,
          tokensOut,
          fallbackUsed: idx > 0 || warnings.length > 0,
          warnings,
        };
      }

      if ("report" in outcome) {
        warnings.push(`${adapter.label}: ${outcome.report.cause}`);
      }
    }

    // Guaranteed local deterministic net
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
      warnings,
    };
  }
}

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
      })
    );
  }

  if (typeof process !== "undefined" && process.env?.OPENAI_API_KEY) {
    list.push(
      new OpenAiCompatibleAdapter({
        id: "openai-compatible",
        label: "OpenAI-Compatible API",
        isLocal: false,
        costPer1MTokensEur: 2.0,
        baseUrl: () => process.env.OPENAI_BASE_URL || "https://api.openai.com",
        apiKey: () => process.env.OPENAI_API_KEY || "",
        model: () => process.env.OPENAI_MODEL || "gpt-4o-mini",
      })
    );
  }

  list.push(new LocalDeterministicAdapter());
  return list;
}
