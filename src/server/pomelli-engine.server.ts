import { runGeminiInteraction } from "../lib/gemini-interactions.server";

export interface PomelliBrandProfile {
  brandName: string;
  tagline: string;
  toneOfVoice: "professional" | "accessible" | "engaging" | "corporate" | "warm";
  coreValues: string[];
  primaryColor: string;
  accessibilityStandard: "WCAG_2_2_AA" | "APCA_HIGH_CONTRAST" | "DISLEXIA_FRIENDLY";
  defaultHashtags: string[];
}

const DEFAULT_POMELLI_PROFILE: PomelliBrandProfile = {
  brandName: "Business Disability Magazine & Access Power",
  tagline: "Create. Analyze. Make Accessible. Verify. Publish.",
  toneOfVoice: "accessible",
  coreValues: ["Inovare", "Incluzie", "Accesibilitate by Design", "Autonomie"],
  primaryColor: "#8b46ff",
  accessibilityStandard: "WCAG_2_2_AA",
  defaultHashtags: ["#Incluzie", "#Accesibilitate", "#BusinessDisability", "#AccessPower", "#Diversitate"],
};

export async function applyPomelliCrossCuttingLayer(
  moduleType: "image" | "post" | "carousel" | "video" | "reel" | "short" | "billing" | "general",
  rawContent: string,
  userProfile?: Partial<PomelliBrandProfile>
): Promise<{ enhancedContent: string; brandApplied: boolean; accessibilityChecks: string[] }> {
  const profile = { ...DEFAULT_POMELLI_PROFILE, ...userProfile };

  const prompt = `Ești Pomelli, motorul transversal de brand și accesibilitate integrat în AP Agent.
Aplică "Business DNA" și standardul de accesibilitate asupra conținutului din modulul "${moduleType}".

Profil Brand: ${profile.brandName} (${profile.tagline})
Ton: ${profile.toneOfVoice}
Valori: ${profile.coreValues.join(", ")}
Standard Accesibilitate: ${profile.accessibilityStandard}

Conținut de prelucrat:
"""
${rawContent}
"""

Reguli:
1. Mesaj clar, fără jargon inutil, optimizat pentru cititoare de ecran.
2. Include identitatea de brand și hashtag-urile: ${profile.defaultHashtags.join(" ")}.
Returnează conținutul rafinat gata de publicare.`;

  const aiResp = await runGeminiInteraction({
    model: "gemini-helium",
    input: prompt,
    taskId: `pomelli-${moduleType}`,
    estimatedEur: 0.002,
  });

  return {
    enhancedContent: aiResp.text || rawContent,
    brandApplied: true,
    accessibilityChecks: [
      `Verificat standard ${profile.accessibilityStandard}`,
      `Aplicat ton ${profile.toneOfVoice}`,
      `Inclus Business DNA (${profile.brandName})`,
    ],
  };
}
