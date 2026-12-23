/**
 * PILLAR 4: Independent & Local LLMs (Ollama / LM Studio / OpenRouter / Mistral / DeepSeek / Kimi)
 *
 * Strictly governed by AP Cost Guard, 100% optional server-side credentials,
 * with persisted local-first routing preferences and real live completion execution.
 */

import fs from "node:fs";
import { assertAiBudget, trackAi } from "../../lib/ai.server";
import { durableFile } from "../../lib/durable-data.server";
import { DEEPSEEK_MODEL, KIMI_MODEL, OPENROUTER_CHAT_URL, SAFE_HOSTS, openRouterKey } from "../../lib/openrouter.server";
import {
  apConnectorUniversal,
  assertSafeServerConfiguredUrl,
  safeConnectorFetch,
} from "../../server/ap-connector-universal";
import type {
  IndependentLlmProviderId,
  IndependentLlmProviderStatus,
  IndependentLlmRoutingPrefs,
} from "./contracts";

const prefsFile = durableFile("independent-llm-prefs.json", {});

const DEFAULT_PREFS: IndependentLlmRoutingPrefs = {
  preferredProvider: "auto_local_first",
  maxTokens: 512,
  temperature: 0.3,
  enforceZeroCostLocalFirst: true,
  updatedAt: new Date().toISOString(),
};

const PROVIDER_META: Record<
  IndependentLlmProviderId,
  { name: string; locality: IndependentLlmProviderStatus["locality"]; defaultModelEnv?: string; fallbackModel: string }
> = {
  ollama: {
    name: "Ollama (Local Self-Hosted)",
    locality: "local_0_eur",
    defaultModelEnv: "OLLAMA_MODEL",
    fallbackModel: "llama3.1:8b",
  },
  lmstudio: {
    name: "LM Studio (Local OpenAI-Compatible)",
    locality: "local_0_eur",
    defaultModelEnv: "LMSTUDIO_MODEL",
    fallbackModel: "local-model",
  },
  mistral: {
    name: "Mistral AI (UE / GDPR)",
    locality: "eu_gdpr",
    defaultModelEnv: "MISTRAL_MODEL",
    fallbackModel: "mistral-small-latest",
  },
  openrouter: {
    name: "OpenRouter (Multi-Model)",
    locality: "global_api",
    defaultModelEnv: "OPENROUTER_MODEL",
    fallbackModel: "meta-llama/llama-3.1-8b-instruct:free",
  },
  deepseek: {
    name: "DeepSeek V4.1 Flash (gazde din SUA)",
    locality: "global_api",
    fallbackModel: DEEPSEEK_MODEL,
  },
  kimi: {
    name: "Kimi K3.1 Pro (gazde din SUA)",
    locality: "global_api",
    fallbackModel: KIMI_MODEL,
  },
};

export function loadLlmRoutingPrefs(): IndependentLlmRoutingPrefs {
  try {
    if (fs.existsSync(prefsFile.path)) {
      const parsed = JSON.parse(fs.readFileSync(prefsFile.path, "utf8")) as Partial<IndependentLlmRoutingPrefs>;
      return {
        preferredProvider: parsed.preferredProvider || DEFAULT_PREFS.preferredProvider,
        maxTokens: Math.min(Math.max(Number(parsed.maxTokens || 512), 64), 4096),
        temperature: Math.min(Math.max(Number(parsed.temperature ?? 0.3), 0), 1.5),
        enforceZeroCostLocalFirst: parsed.enforceZeroCostLocalFirst !== false,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_PREFS };
}

export function saveLlmRoutingPrefs(patch: Partial<IndependentLlmRoutingPrefs>): IndependentLlmRoutingPrefs {
  const current = loadLlmRoutingPrefs();
  const validProviders = new Set<string>(["auto_local_first", "ollama", "lmstudio", "openrouter", "mistral", "deepseek", "kimi"]);
  const next: IndependentLlmRoutingPrefs = {
    preferredProvider:
      patch.preferredProvider && validProviders.has(patch.preferredProvider)
        ? patch.preferredProvider
        : current.preferredProvider,
    maxTokens:
      patch.maxTokens !== undefined
        ? Math.min(Math.max(Number(patch.maxTokens) || 512, 64), 4096)
        : current.maxTokens,
    temperature:
      patch.temperature !== undefined
        ? Math.min(Math.max(Number(patch.temperature), 0), 1.5)
        : current.temperature,
    enforceZeroCostLocalFirst:
      patch.enforceZeroCostLocalFirst !== undefined
        ? Boolean(patch.enforceZeroCostLocalFirst)
        : current.enforceZeroCostLocalFirst,
    updatedAt: new Date().toISOString(),
  };

  try {
    prefsFile.write(JSON.stringify(next, null, 2));
  } catch {
    // Non-fatal
  }
  return next;
}

export function getIndependentLlmStatus(): {
  providers: IndependentLlmProviderStatus[];
  prefs: IndependentLlmRoutingPrefs;
  costGuard: ReturnType<typeof apConnectorUniversal.getCostGuardSummary>;
} {
  const ids: IndependentLlmProviderId[] = ["ollama", "lmstudio", "mistral", "openrouter", "deepseek", "kimi"];
  const providers: IndependentLlmProviderStatus[] = ids.map((id) => {
    const view = apConnectorUniversal.getConnectorView(id)!;
    const meta = PROVIDER_META[id];
    const defaultModel = (meta.defaultModelEnv && process.env[meta.defaultModelEnv]?.trim()) || meta.fallbackModel;
    return {
      id,
      name: meta.name,
      locality: meta.locality,
      configured: view.configured,
      enabled: view.enabled,
      state: view.state,
      defaultModel,
      requiredEnv: view.requiredEnv,
      statusMessage: view.statusMessage,
    };
  });

  return {
    providers,
    prefs: loadLlmRoutingPrefs(),
    costGuard: apConnectorUniversal.getCostGuardSummary(),
  };
}

export async function runIndependentLlmChat(input: {
  provider: IndependentLlmProviderId | "auto_local_first";
  prompt: string;
  model?: string;
  systemPrompt?: string;
}): Promise<{
  provider: IndependentLlmProviderId;
  model: string;
  reply: string;
  latencyMs: number;
}> {
  const prompt = String(input.prompt || "").trim().slice(0, 4000);
  if (!prompt) {
    throw new Error("Promptul nu poate fi gol.");
  }

  const prefs = loadLlmRoutingPrefs();
  let chosen: IndependentLlmProviderId;

  if (input.provider === "auto_local_first") {
    const order: IndependentLlmProviderId[] = ["ollama", "lmstudio", "mistral", "openrouter", "deepseek"];
    const callable = order.find((id) => apConnectorUniversal.assertCallable(id).ok);
    if (!callable) {
      throw new Error(
        "Niciun motor LLM independent nu este configurat și activat pe server. Configurează OLLAMA_URL, LMSTUDIO_URL, MISTRAL_API_KEY sau OPENROUTER_API_KEY în Settings → Secrets."
      );
    }
    chosen = callable;
  } else {
    const gate = apConnectorUniversal.assertCallable(input.provider);
    if (!gate.ok) {
      throw new Error(gate.error);
    }
    chosen = input.provider;
  }

  const meta = PROVIDER_META[chosen];
  const model = (input.model?.trim() || (meta.defaultModelEnv && process.env[meta.defaultModelEnv]?.trim()) || meta.fallbackModel).slice(0, 120);
  const sys =
    input.systemPrompt?.trim().slice(0, 1000) ||
    "Ești AURA, asistent profesional Access Power. Răspunde clar, concis și structurat în limba română.";
  const started = Date.now();

  if (chosen === "ollama") {
    const parsed = assertSafeServerConfiguredUrl(process.env.OLLAMA_URL!.trim(), true);
    const base = parsed.toString().replace(/\/+$/, "");
    const resp = await safeConnectorFetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: prefs.temperature, num_predict: prefs.maxTokens },
        messages: [
          { role: "system", content: sys },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`Ollama chat a răspuns cu HTTP ${resp.status}.`);
    const data = (await resp.json()) as { message?: { content?: string } };
    return {
      provider: chosen,
      model,
      reply: String(data.message?.content || "").trim() || "(Răspuns gol de la Ollama)",
      latencyMs: Date.now() - started,
    };
  }

  // OpenAI-compatible chat completions (LM Studio, OpenRouter, Mistral, DeepSeek)
  let endpoint: string;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (chosen === "lmstudio") {
    const parsed = assertSafeServerConfiguredUrl(process.env.LMSTUDIO_URL!.trim(), true);
    const base = parsed.toString().replace(/\/+$/, "");
    endpoint = base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
  } else if (chosen === "mistral") {
    endpoint = "https://api.mistral.ai/v1/chat/completions";
    headers.Authorization = `Bearer ${process.env.MISTRAL_API_KEY!.trim()}`;
  } else {
    endpoint = OPENROUTER_CHAT_URL;
    headers.Authorization = `Bearer ${openRouterKey()}`;
    headers["X-Title"] = "AURA AP Agent";
  }

  if (chosen !== "lmstudio") assertAiBudget(chosen === "kimi" ? 0.05 : 0.005, "independent-llm");
  // DeepSeek și Kimi: doar la gazdele permise, fără păstrarea datelor. Gândesc înainte să scrie, deci au nevoie de loc și de timp.
  const openWeights = chosen === "deepseek" || chosen === "kimi";
  const send = openWeights ? (url: string, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(90_000) }) : safeConnectorFetch;
  const resp = await send(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      max_tokens: prefs.maxTokens + (openWeights ? 3000 : 0),
      temperature: prefs.temperature,
      ...(openWeights ? { provider: SAFE_HOSTS, reasoning: { effort: "low" } } : {}),
      messages: [
        { role: "system", content: sys },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`${meta.name} a răspuns cu HTTP ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  // Fără tarif cunoscut, apelul apare în evidență ca „cost necunoscut”.
  if (chosen !== "lmstudio") {
    trackAi(model, { tokensIn: data.usage?.prompt_tokens, tokensOut: data.usage?.completion_tokens }, "independent-llm");
  }
  const reply = String(data.choices?.[0]?.message?.content || "").trim();
  return {
    provider: chosen,
    model,
    reply: reply || "(Răspuns gol de la furnizor)",
    latencyMs: Date.now() - started,
  };
}
