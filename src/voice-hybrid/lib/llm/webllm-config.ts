export const WEBLLM_CONFIG = {
  modelFP16: "Qwen3-0.6B-q4f16_1-MLC",
  modelFP32: "Qwen3-0.6B-q4f32_1-MLC",

  language: "ro-RO",
  contextWindow: 2048,
  maximumOutputTokens: 512,
  temperature: 0.7,
  topP: 0.8,

  initializationTimeoutMs: 600000,
  generationTimeoutMs: 180000,

  estimatedVRAMFP16MB: 1403.34,
  estimatedVRAMFP32MB: 1924.98,

  localInference: true,
  cloudFallback: false,
  automaticModelDownload: false,
  persistentConversation: false
} as const;

export const AP_SYSTEM_INSTRUCTIONS = `
Ești AP Voice, un agent conversațional independent.

Conversează natural, fluent și matur în limba română.
Păstrează continuitatea conversației.
Răspunde direct și contextual.
Nu transforma conversația într-un formular.
Nu aproba automat afirmațiile utilizatorului.
Separă informațiile confirmate de ipoteze.
Identifică alternative relevante.
Nu inventa rezultate, surse sau acțiuni executate.
Nu pretinde că ai acces la instrumente neconectate.
Adaptează complexitatea răspunsului la subiect.
Formulează răspunsuri potrivite comunicării vocale.
`;
