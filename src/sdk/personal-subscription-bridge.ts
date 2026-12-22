/**
 * AP AGENT — PERSONAL SUBSCRIPTION BRIDGE (APS-PSB-v1.0)
 * Manages official subscription status, local bridge adapters, MCP integration,
 * and context transfer for OpenAI ChatGPT Plus, Google Gemini, and Anthropic Claude.
 * Cost 0 EUR additional. No unauthorized cookie scraping or API billing.
 */

export type SubscriptionProviderId = "openai" | "gemini" | "claude";

export interface SubscriptionProviderStatus {
  providerId: SubscriptionProviderId;
  name: string;
  authMethod: "oauth" | "local_cli" | "mcp" | "context_transfer";
  isConnected: boolean;
  canDirectInfer: boolean;
  recommendedAction: string;
}

export interface SubscriptionBridgeConfig {
  openaiEnabled: boolean;
  geminiEnabled: boolean;
  claudeEnabled: boolean;
  selectedProvider: SubscriptionProviderId;
}

const STORAGE_KEY = "ap_personal_subscription_bridge_v1";

export function loadSubscriptionConfig(): SubscriptionBridgeConfig {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          openaiEnabled: Boolean(parsed.openaiEnabled),
          geminiEnabled: Boolean(parsed.geminiEnabled),
          claudeEnabled: Boolean(parsed.claudeEnabled),
          selectedProvider: parsed.selectedProvider || "openai",
        };
      }
    }
  } catch {}
  return {
    openaiEnabled: false,
    geminiEnabled: true, // Google AI / Workspace is native
    claudeEnabled: false,
    selectedProvider: "openai",
  };
}

export function saveSubscriptionConfig(config: SubscriptionBridgeConfig): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    }
  } catch {}
}

export function getProviderStatuses(): SubscriptionProviderStatus[] {
  const cfg = loadSubscriptionConfig();
  return [
    {
      providerId: "openai",
      name: "OpenAI ChatGPT Plus",
      authMethod: "local_cli",
      isConnected: cfg.openaiEnabled,
      canDirectInfer: false, // ChatGPT Plus subscription requires official web/CLI or deep link
      recommendedAction: cfg.openaiEnabled
        ? "Conectat prin bridge local / CLI oficial"
        : "Conectează contul ChatGPT Plus prin autentificare oficială locală sau deep-link",
    },
    {
      providerId: "gemini",
      name: "Google Gemini Advanced",
      authMethod: "oauth",
      isConnected: cfg.geminiEnabled,
      canDirectInfer: true, // Native via Gemini SDK & Workspace
      recommendedAction: "Conectat nativ prin Google AI & Workspace",
    },
    {
      providerId: "claude",
      name: "Anthropic Claude Pro",
      authMethod: "local_cli",
      isConnected: cfg.claudeEnabled,
      canDirectInfer: false,
      recommendedAction: cfg.claudeEnabled
        ? "Conectat prin Anthropic Claude Code / CLI"
        : "Conectează Claude Pro prin bridge local sau transfer de context",
    },
  ];
}

export function prepareContextTransferUrl(provider: SubscriptionProviderId, prompt: string): string {
  const cleanPrompt = encodeURIComponent(prompt.trim());
  switch (provider) {
    case "openai":
      return `https://chatgpt.com/?q=${cleanPrompt}`;
    case "claude":
      return `https://claude.ai/new?q=${cleanPrompt}`;
    case "gemini":
    default:
      return `https://gemini.google.com/app`;
  }
}
