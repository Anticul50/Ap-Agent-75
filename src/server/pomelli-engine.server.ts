import { askAi } from "../lib/ai.server";

export interface PomelliBrandProfile {
  brandName: string;
  tagline: string;
  toneOfVoice: "professional" | "accessible" | "engaging" | "corporate" | "warm";
  coreValues: string[];
  primaryColor: string;
  backgroundColor?: string;
  accessibilityStandard: "WCAG_2_2_AA" | "APCA_HIGH_CONTRAST" | "DISLEXIA_FRIENDLY";
  defaultHashtags: string[];
}

export interface WcagContrastReport {
  foreground: string;
  background: string;
  ratio: number;
  aaNormal: boolean; // >= 4.5:1
  aaLarge: boolean; // >= 3.0:1
  aaaNormal: boolean; // >= 7.0:1
  aaaLarge: boolean; // >= 4.5:1
  summary: string;
}

const DEFAULT_POMELLI_PROFILE: PomelliBrandProfile = {
  brandName: "Business Disability Magazine & Access Power",
  tagline: "Create. Analyze. Make Accessible. Verify. Publish.",
  toneOfVoice: "accessible",
  coreValues: ["Inovare", "Incluzie", "Accesibilitate by Design", "Autonomie"],
  primaryColor: "#8b46ff",
  backgroundColor: "#ffffff",
  accessibilityStandard: "WCAG_2_2_AA",
  defaultHashtags: ["#Incluzie", "#Accesibilitate", "#BusinessDisability", "#AccessPower", "#Diversitate"],
};

function parseHexColor(hex: string): [number, number, number] {
  const clean = String(hex || "").trim().replace(/^#/, "");
  const normalized =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean;
  if (!/^[0-9a-f]{6}$/i.test(normalized)) {
    throw new Error(`Culoare hex invalidă: „${hex}”. Folosește formatul #RRGGBB (ex: #8b46ff).`);
  }
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Calcul real WCAG 2.2 al raportului de contrast dintre două culori hex.
 */
export function calculateWcagContrast(foreground: string, background: string): WcagContrastReport {
  const lum1 = relativeLuminance(parseHexColor(foreground));
  const lum2 = relativeLuminance(parseHexColor(background));
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  const ratio = Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
  const aaNormal = ratio >= 4.5;
  const aaLarge = ratio >= 3.0;
  const aaaNormal = ratio >= 7.0;
  const aaaLarge = ratio >= 4.5;

  const summary = aaaNormal
    ? `Contrast excelent ${ratio}:1 (trece WCAG AA și AAA)`
    : aaNormal
    ? `Contrast bun ${ratio}:1 (trece WCAG AA text normal)`
    : aaLarge
    ? `Contrast parțial ${ratio}:1 (trece doar pentru text mare ≥18pt)`
    : `Contrast insuficient ${ratio}:1 (nu trece WCAG AA — schimbă culorile)`;

  return {
    foreground: foreground.trim(),
    background: background.trim(),
    ratio,
    aaNormal,
    aaLarge,
    aaaNormal,
    aaaLarge,
    summary,
  };
}

export async function applyPomelliCrossCuttingLayer(
  moduleType: "image" | "post" | "carousel" | "video" | "reel" | "short" | "billing" | "general",
  rawContent: string,
  userProfile?: Partial<PomelliBrandProfile>
): Promise<{
  enhancedContent: string;
  brandApplied: boolean;
  accessibilityChecks: string[];
  contrastReport: WcagContrastReport;
}> {
  const profile = { ...DEFAULT_POMELLI_PROFILE, ...userProfile };
  const contrastReport = calculateWcagContrast(profile.primaryColor, profile.backgroundColor || "#ffffff");

  const prompt = `Ești Pomelli, motorul transversal de brand și accesibilitate integrat în AP Agent.
Aplică "Business DNA" și standardul de accesibilitate asupra conținutului din modulul "${moduleType}".

Profil Brand: ${profile.brandName} (${profile.tagline})
Ton: ${profile.toneOfVoice}
Valori: ${profile.coreValues.join(", ")}
Standard Accesibilitate: ${profile.accessibilityStandard}
Contrast culori brand (${contrastReport.foreground} pe ${contrastReport.background}): ${contrastReport.ratio}:1 (${contrastReport.aaNormal ? "trece AA" : "sub AA"})

Conținut de prelucrat:
"""
${rawContent}
"""

Reguli:
1. Mesaj clar, fără jargon inutil, optimizat pentru cititoare de ecran.
2. Include identitatea de brand și hashtag-urile: ${profile.defaultHashtags.join(" ")}.
Returnează conținutul rafinat gata de publicare.`;

  const aiResp = await askAi({
    messages: [{ role: "user", content: prompt }],
    maxTokens: 1200,
    taskId: `pomelli-${moduleType}`,
  });

  return {
    enhancedContent: aiResp.text || rawContent,
    brandApplied: true,
    contrastReport,
    accessibilityChecks: [
      contrastReport.summary,
      `Aplicat ton ${profile.toneOfVoice}`,
      `Inclus Business DNA (${profile.brandName})`,
      `Model folosit: ${aiResp.model}`,
    ],
  };
}
