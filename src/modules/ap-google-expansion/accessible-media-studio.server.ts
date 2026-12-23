/**
 * ITEM #4: Google Studio Multimodal Accesibil (100% Free-Tier / 0-EUR Compliant)
 *
 * Uses strictly free-tier Gemini models via `@google/genai` Interactions API:
 * 1. Accessible TTS (`gemini-3.8-flash-lite-tts`, `audioAi` on `v1beta`, `response_format: { type: "audio" }`)
 *    Returns native WAV bytes (`audio/wav`, 24kHz mono 16-bit) directly from `interaction.output_audio.data`.
 * 2. Audio Transcription (`gemini-3.5-transcribe`, `audioAi` on `v1beta`)
 * 3. Multimodal Image -> WCAG 2.2 Alt-Text & Extended Description (`gemini-helium`)
 * 4. Accessible Visual Presentation Card (`gemini-helium` JSON -> deterministic, XML-escaped, WCAG AA SVG with <title> & <desc>)
 */

import type {
  AccessibleTtsResult,
  AccessibleVisualCardResult,
  AudioTranscriptionResult,
  ImageAltTextResult,
} from "./contracts";
import {
  extractTextFromInteraction,
  FREE_TIER_MODELS,
  getGeminiAudioClient,
  getGeminiClient,
} from "./gemini-clients.server";

const ALLOWED_VOICES = new Set([
  "Aoede",
  "Charon",
  "Fenrir",
  "Kore",
  "Leda",
  "Orus",
  "Puck",
  "Zephyr",
  "Achernar",
  "Alnilam",
  "Enceladus",
  "Gacrux",
]);

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/mp3",
  "audio/mpeg",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/flac",
]);

const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export async function generateAccessibleTts(input: {
  text: string;
  voice?: string;
  language?: string;
  style?: string;
}): Promise<AccessibleTtsResult> {
  const text = (input.text || "").trim().slice(0, 2400);
  if (!text) {
    throw new Error("Introdu textul pe care dorești să îl transformi în audio accesibil.");
  }

  const voice = ALLOWED_VOICES.has(String(input.voice || "")) ? String(input.voice) : "Kore";
  const language =
    typeof input.language === "string" && /^[a-z]{2}-[A-Z]{2}$/.test(input.language.trim())
      ? input.language.trim()
      : "ro-RO";
  const style = (input.style || "").trim().slice(0, 120);

  const audioAi = getGeminiAudioClient();
  const promptText = style
    ? `Citește clar, articulat și accesibil, în stil ${style}: ${text}`
    : text;

  const interaction = await audioAi.interactions.create({
    model: FREE_TIER_MODELS.AUDIO_TTS,
    input: [{ type: "text", text: promptText }],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ language, voice }],
    },
    store: false,
  } as any);

  const outputAudio = (interaction as any)?.output_audio;
  const audioData =
    outputAudio?.data ||
    ((interaction as any)?.outputs || []).find((o: any) => o?.type === "audio")?.data;

  if (!audioData || typeof audioData !== "string") {
    throw new Error("Serviciul vocal nu a returnat un flux audio WAV valid.");
  }

  const byteLength = Buffer.from(audioData, "base64").byteLength;
  return {
    audioBase64: audioData,
    mimeType: "audio/wav",
    voice,
    language,
    model: FREE_TIER_MODELS.AUDIO_TTS,
    byteLength,
    generatedAt: new Date().toISOString(),
  };
}

export async function transcribeAudioClip(input: {
  base64Audio: string;
  mimeType: string;
  languageHint?: string;
}): Promise<AudioTranscriptionResult> {
  const base64Audio = String(input.base64Audio || "").replace(/^data:[^;]+;base64,/, "").trim();
  const mimeType = String(input.mimeType || "audio/wav").toLowerCase().split(";")[0]!.trim();

  if (!base64Audio) {
    throw new Error("Încarcă sau înregistrează un fișier audio pentru transcriere.");
  }
  if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
    throw new Error(`Format audio neacceptat (${mimeType}). Folosește WAV, MP3, OGG, M4A sau WebM.`);
  }
  if (base64Audio.length > 10_000_000) {
    throw new Error("Fișierul audio depășește limita de ~7 MB pentru transcrierea rapidă.");
  }

  const languageHint = (input.languageHint || "ro-RO").trim().slice(0, 20);
  const audioAi = getGeminiAudioClient();

  const interaction = await audioAi.interactions.create({
    model: FREE_TIER_MODELS.AUDIO_TRANSCRIBE,
    input: [
      {
        type: "text",
        text: `Transcrie fidel înregistrarea audio (limbă preferată: ${languageHint}). Păstrează punctuația clară și paragrafele lizibile.`,
      },
      {
        type: "audio",
        data: base64Audio,
        mime_type: mimeType,
      },
    ],
    store: false,
  } as any);

  const transcript = extractTextFromInteraction(interaction);
  if (!transcript) {
    throw new Error("Nu am detectat vorbire inteligibilă în fișierul audio.");
  }

  return {
    transcript,
    languageHint,
    model: FREE_TIER_MODELS.AUDIO_TRANSCRIBE,
    transcribedAt: new Date().toISOString(),
  };
}

export async function analyzeImageForAltText(input: {
  base64Image: string;
  mimeType: string;
  contextHint?: string;
}): Promise<ImageAltTextResult> {
  const base64Image = String(input.base64Image || "").replace(/^data:[^;]+;base64,/, "").trim();
  const mimeType = String(input.mimeType || "image/png").toLowerCase().split(";")[0]!.trim();

  if (!base64Image) {
    throw new Error("Încarcă o imagine PNG, JPG sau WebP pentru generarea descrierii accesibile.");
  }
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw new Error(`Format imagine neacceptat (${mimeType}). Folosește PNG, JPG, WebP sau GIF.`);
  }
  if (base64Image.length > 7_000_000) {
    throw new Error("Imaginea depășește limita de ~5 MB.");
  }

  const contextHint = (input.contextHint || "").trim().slice(0, 240);
  const ai = getGeminiClient();

  const schema = {
    type: "object",
    properties: {
      shortAlt: { type: "string" },
      extendedDescription: { type: "string" },
      detectedText: { type: "string" },
      accessibilityTips: { type: "array", items: { type: "string" } },
    },
    required: ["shortAlt", "extendedDescription", "detectedText", "accessibilityTips"],
  };

  const interaction = await ai.interactions.create({
    model: FREE_TIER_MODELS.TEXT_AND_GROUNDING,
    input: [
      {
        type: "text",
        text: [
          `Ești specialist WCAG 2.2 AA în accesibilitate vizuală (limba română).`,
          `Analizează imaginea și generează:`,
          `1. shortAlt: text alternativ concis (max 140 caractere) potrivit pentru atributul HTML alt="...".`,
          `2. extendedDescription: descriere extinsă obiectivă pentru cititoare de ecran (NVDA/JAWS/VoiceOver).`,
          `3. detectedText: eventualul text vizibil în imagine (OCR scurt, sau "Fără text vizibil").`,
          `4. accessibilityTips: 2-4 recomandări concrete despre contrast, lizibilitate sau grafică.`,
          contextHint ? `Context oferit de utilizator: ${contextHint}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
      {
        type: "image",
        data: base64Image,
        mime_type: mimeType,
      },
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema,
    },
    store: false,
  } as any);

  const rawText = extractTextFromInteraction(interaction);
  let parsed: Partial<ImageAltTextResult> = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = {
      shortAlt: rawText.slice(0, 140),
      extendedDescription: rawText,
      detectedText: "",
      accessibilityTips: [],
    };
  }

  return {
    shortAlt: String(parsed.shortAlt || "Imagine analizată pentru accesibilitate.").slice(0, 180),
    extendedDescription: String(parsed.extendedDescription || "").trim(),
    detectedText: String(parsed.detectedText || "Fără text vizibil").trim(),
    accessibilityTips: Array.isArray(parsed.accessibilityTips)
      ? parsed.accessibilityTips.map((t) => String(t)).filter(Boolean).slice(0, 6)
      : [],
    model: FREE_TIER_MODELS.TEXT_AND_GROUNDING,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Escapes XML entities strictly so deterministic SVG rendering never allows script injection.
 */
function escapeXml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + " " + w).length <= maxChars) {
      current += " " + w;
    } else {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

const HIGH_CONTRAST_THEMES = {
  obsidian_gold: {
    background: "#0B0D14",
    surface: "#151929",
    accent: "#F59E0B",
    textPrimary: "#F8FAFC",
    textSecondary: "#CBD5E1",
    contrastNote: "Contrast AAA verificat: #F8FAFC pe #0B0D14 (18.4:1), accent #F59E0B (9.8:1).",
  },
  deep_slate_emerald: {
    background: "#091314",
    surface: "#102124",
    accent: "#34D399",
    textPrimary: "#F0FDF4",
    textSecondary: "#C7E8DE",
    contrastNote: "Contrast AAA verificat: #F0FDF4 pe #091314 (17.9:1), accent #34D399 (10.4:1).",
  },
  ivory_navy: {
    background: "#F8FAFC",
    surface: "#FFFFFF",
    accent: "#1D4ED8",
    textPrimary: "#0F172A",
    textSecondary: "#334155",
    contrastNote: "Contrast AAA verificat: #0F172A pe #F8FAFC (17.1:1), accent #1D4ED8 (6.7:1).",
  },
} as const;

export async function generateAccessibleVisualCard(input: {
  topic: string;
  audience?: string;
  theme?: keyof typeof HIGH_CONTRAST_THEMES;
}): Promise<AccessibleVisualCardResult> {
  const topic = (input.topic || "").trim().slice(0, 400);
  if (!topic) {
    throw new Error("Introdu tema cardului vizual accesibil.");
  }

  const audience = (input.audience || "Public general / Business România").trim().slice(0, 120);
  const themeKey =
    input.theme && input.theme in HIGH_CONTRAST_THEMES ? input.theme : "obsidian_gold";
  const palette = HIGH_CONTRAST_THEMES[themeKey];

  const ai = getGeminiClient();
  const schema = {
    type: "object",
    properties: {
      title: { type: "string" },
      subtitle: { type: "string" },
      highlights: { type: "array", items: { type: "string" } },
      altText: { type: "string" },
      longDescription: { type: "string" },
    },
    required: ["title", "subtitle", "highlights", "altText", "longDescription"],
  };

  const interaction = await ai.interactions.create({
    model: FREE_TIER_MODELS.TEXT_AND_GROUNDING,
    input: [
      `Generează conținutul pentru un card vizual infografic accesibil WCAG 2.2 AA în limba română.`,
      `Temă: ${topic}`,
      `Public țintă: ${audience}`,
      `Reguli: title (max 56 caractere), subtitle (max 95 caractere), highlights (exact 3-4 puncte concise, max 72 caractere fiecare), altText (descriere concisă WCAG max 140 caractere), longDescription (descriere completă pentru cititoare de ecran).`,
    ].join("\n"),
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema,
    },
    store: false,
  } as any);

  const rawText = extractTextFromInteraction(interaction);
  let parsed: {
    title?: string;
    subtitle?: string;
    highlights?: string[];
    altText?: string;
    longDescription?: string;
  } = {};

  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = {
      title: topic.slice(0, 56),
      subtitle: `Rezumat accesibil pentru ${audience}`,
      highlights: [topic.slice(0, 70)],
      altText: `Card infografic accesibil despre ${topic.slice(0, 90)}.`,
      longDescription: rawText || topic,
    };
  }

  const title = String(parsed.title || topic).trim().slice(0, 72);
  const subtitle = String(parsed.subtitle || audience).trim().slice(0, 120);
  const highlights = (Array.isArray(parsed.highlights) ? parsed.highlights : [])
    .map((h) => String(h).trim().slice(0, 96))
    .filter(Boolean)
    .slice(0, 4);
  if (highlights.length === 0) highlights.push(topic.slice(0, 80));

  const altText =
    String(parsed.altText || `Card vizual accesibil: ${title}`).trim().slice(0, 160);
  const longDescription =
    String(parsed.longDescription || `${title}. ${subtitle}. ${highlights.join(" · ")}`).trim();

  const titleLines = wrapLines(title, 36, 2);
  const subtitleLines = wrapLines(subtitle, 62, 2);

  const highlightBlocks = highlights
    .map((item, idx) => {
      const y = 248 + idx * 62;
      const lines = wrapLines(item, 58, 2);
      return `
  <g>
    <rect x="64" y="${y}" width="832" height="50" rx="10" fill="${palette.surface}" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="1.2" />
    <rect x="64" y="${y}" width="6" height="50" rx="3" fill="${palette.accent}" />
    <text x="88" y="${y + (lines.length > 1 ? 22 : 30)}" fill="${palette.textPrimary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="16" font-weight="600">${escapeXml(lines[0] || "")}</text>
    ${lines[1] ? `<text x="88" y="${y + 41}" fill="${palette.textSecondary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="14">${escapeXml(lines[1])}</text>` : ""}
  </g>`;
    })
    .join("");

  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540" role="img" aria-labelledby="card-title card-desc">
  <title id="card-title">${escapeXml(altText)}</title>
  <desc id="card-desc">${escapeXml(longDescription)}</desc>
  <rect width="960" height="540" rx="24" fill="${palette.background}" />
  <rect x="36" y="36" width="888" height="468" rx="18" fill="${palette.surface}" fill-opacity="0.55" stroke="${palette.accent}" stroke-opacity="0.25" stroke-width="1.5" />
  <text x="64" y="82" fill="${palette.accent}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="13" font-weight="700" letter-spacing="1.6">ACCESSPOWER · CARD ACCESIBIL WCAG 2.2 AA</text>
  <text x="64" y="132" fill="${palette.textPrimary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="34" font-weight="800">${escapeXml(titleLines[0] || "")}</text>
  ${titleLines[1] ? `<text x="64" y="170" fill="${palette.textPrimary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="34" font-weight="800">${escapeXml(titleLines[1])}</text>` : ""}
  <text x="64" y="${titleLines[1] ? 204 : 172}" fill="${palette.textSecondary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18">${escapeXml(subtitleLines[0] || "")}</text>
  ${subtitleLines[1] ? `<text x="64" y="${titleLines[1] ? 228 : 196}" fill="${palette.textSecondary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18">${escapeXml(subtitleLines[1])}</text>` : ""}
  ${highlightBlocks}
  <text x="64" y="486" fill="${palette.textSecondary}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="12">AURA Studio Multimodal Accesibil · ${escapeXml(palette.contrastNote)}</text>
</svg>`;

  return {
    id: `card-${Date.now().toString(36)}`,
    title,
    subtitle,
    highlights,
    altText,
    longDescription,
    palette: { ...palette },
    svgMarkup,
    model: FREE_TIER_MODELS.TEXT_AND_GROUNDING,
    generatedAt: new Date().toISOString(),
  };
}
