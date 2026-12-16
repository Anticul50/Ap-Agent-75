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

export const MODEL_PRICING: Record<string, ModelPricing> = {
  "gemini-4-hydrogen": {
    inputTextUsdPer1M: 1.50,
    outputTextUsdPer1M: 7.50,
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "gemini-3.5-flash-lite": {
    inputTextUsdPer1M: null, // DE COMPLETAT (prețul nu a fost verificat la sursă)
    outputTextUsdPer1M: null, // DE COMPLETAT
    inputAudioUsdPer1M: null, // DE COMPLETAT
    outputAudioUsdPer1M: null, // DE COMPLETAT
  },
  "gemini-4-live": {
    inputTextUsdPer1M: 0.75,
    outputTextUsdPer1M: 4.50,
    inputAudioUsdPer1M: 3.00,
    outputAudioUsdPer1M: 12.00,
  },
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
  const pricing = MODEL_PRICING[model] || MODEL_PRICING["groq"] || {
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
