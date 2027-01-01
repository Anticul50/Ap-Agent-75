/**
 * Configurare centralizată prețuri AI (USD per 1M tokeni) și curs valutar USD->EUR.
 */

export interface ModelPricing {
  inputTextUsdPer1M: number | null;
  outputTextUsdPer1M: number | null;
  inputAudioUsdPer1M: number | null;
  outputAudioUsdPer1M: number | null;
}

export const USD_TO_EUR_RATE = 0.92;

const textPrice = (input: number, output: number): ModelPricing => ({
  inputTextUsdPer1M: input,
  outputTextUsdPer1M: output,
  inputAudioUsdPer1M: null,
  outputAudioUsdPer1M: null,
});

export const MODEL_PRICING: Record<string, ModelPricing> = {
  // Verificat pe 23.12.2026 (intrarea: pagina modelului, deepmind.google; ieșirea: artificialanalysis.ai, după API-ul Google).
  "gemini-3.5-flash-lite": {
    inputTextUsdPer1M: 0.30,
    outputTextUsdPer1M: 2.50,
    inputAudioUsdPer1M: 0.30,
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  // Verificat pe 23.12.2026: developers.openai.com/api/docs/pricing și console.groq.com/docs/models.
  "gpt-6-luna": textPrice(0.10, 0.50),
  "openai/gpt-oss-120b": textPrice(0.33, 0.71),
  "openai/gpt-oss-20b": textPrice(0.17, 0.36),
  "qwen/qwen3.8-27b": textPrice(0.80, 4.00),
  // OpenRouter, cel mai scump dintre gazdele permise. Verificat pe 23.12.2026.
  "deepseek/deepseek-v4.1-flash": textPrice(0.375, 1.50),
  "moonshotai/kimi-k3.1-pro": textPrice(2.50, 12.50),
  "baai/bge-m3": textPrice(0.01, 0),
  // Folosit doar la YouTube; videoul intră la prețul de intrare. Verificat pe 23.12.2026 (artificialanalysis.ai).
  "gemini-helium": textPrice(1.50, 7.50),
  // Vocea: tarifele valabile de la 1 ianuarie 2027 (până atunci sunt la jumătate). aistudio.google.com/docs/models
  "gemini-3.8-flash-lite-tts": { ...textPrice(1.00, 0), outputAudioUsdPer1M: 12.00 },
  "gemini-3.8-flash-tts": { ...textPrice(1.00, 0), outputAudioUsdPer1M: 18.00 },
  "gemini-3.5-transcribe": { ...textPrice(0, 12.00), inputAudioUsdPer1M: 2.00 },
  "gemini-4-live": {
    inputTextUsdPer1M: 0.75,
    outputTextUsdPer1M: 4.50,
    inputAudioUsdPer1M: 3.00,
    outputAudioUsdPer1M: 12.00,
  },
  // Groq cere 0,111 și 0,04 USD pe ora de sunet (console.groq.com/docs/speech-to-text, 1.01.2027); aici, la 25 de tokeni pe secundă.
  "whisper-large-v3": { ...textPrice(0, 0), inputAudioUsdPer1M: 1.2334 },
  "whisper-large-v3-turbo": { ...textPrice(0, 0), inputAudioUsdPer1M: 0.4445 },
  "groq": {
    inputTextUsdPer1M: null, // DE COMPLETAT
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "gemini-4-live-translate": {
    inputTextUsdPer1M: null, // DE COMPLETAT
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "gemini-decision-1": {
    inputTextUsdPer1M: null, // DE COMPLETAT
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "gemini-4-neon": textPrice(3.00, 15.00),
  "gemini-decision-2": textPrice(0.10, 0),
  "gemini-embedding-2": {
    inputTextUsdPer1M: null, // DE COMPLETAT
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "transcribe": {
    inputTextUsdPer1M: null, // DE COMPLETAT
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "tts": {
    inputTextUsdPer1M: null, // DE COMPLETAT
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
};

export function calculateCostEur(
  model: string,
  tokensIn = 0,
  tokensOut = 0,
  audioInTokens = 0,
  audioOutTokens = 0
): { costEur: number | null; isUnknown: boolean } {
  // Furnizorii pot răspunde cu versiunea datată a modelului (ex. „gpt-6-luna-2026-09-22”).
  const pricing = MODEL_PRICING[model] || MODEL_PRICING[model.replace(/-\d{4}-\d{2}-\d{2}$/, "")] || MODEL_PRICING["groq"] || {
    inputTextUsdPer1M: null,
    outputTextUsdPer1M: null,
    inputAudioUsdPer1M: null,
    outputAudioUsdPer1M: null,
  };

  const hasAnyPricing =
    pricing.inputTextUsdPer1M !== null ||
    pricing.outputTextUsdPer1M !== null ||
    pricing.inputAudioUsdPer1M !== null ||
    pricing.outputAudioUsdPer1M !== null;

  if (!hasAnyPricing) {
    return { costEur: null, isUnknown: true };
  }

  let totalUsd = 0;
  let hasUnknownPart = false;

  if (tokensIn > 0) {
    if (pricing.inputTextUsdPer1M !== null) {
      totalUsd += (tokensIn / 1_000_000) * pricing.inputTextUsdPer1M;
    } else {
      hasUnknownPart = true;
    }
  }

  if (tokensOut > 0) {
    if (pricing.outputTextUsdPer1M !== null) {
      totalUsd += (tokensOut / 1_000_000) * pricing.outputTextUsdPer1M;
    } else {
      hasUnknownPart = true;
    }
  }

  if (audioInTokens > 0) {
    if (pricing.inputAudioUsdPer1M !== null) {
      totalUsd += (audioInTokens / 1_000_000) * pricing.inputAudioUsdPer1M;
    } else {
      hasUnknownPart = true;
    }
  }

  if (audioOutTokens > 0) {
    if (pricing.outputAudioUsdPer1M !== null) {
      totalUsd += (audioOutTokens / 1_000_000) * pricing.outputAudioUsdPer1M;
    } else {
      hasUnknownPart = true;
    }
  }

  const costEur = Number((totalUsd * USD_TO_EUR_RATE).toFixed(6));
  return { costEur, isUnknown: hasUnknownPart && totalUsd === 0 };
}
