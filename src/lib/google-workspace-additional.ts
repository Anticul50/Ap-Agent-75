/**
 * AP AGENT — ADDITIONAL GOOGLE ECOSERVICE (Meet, Chat, Forms, Slides, Business Profile)
 * Security Profile: Red Team Hardened · Standard: APS (Access Power Standard)
 */

const ADDITIONAL_SCOPES = [
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/chat.messages",
];

export function getAdditionalGoogleScopes(): string[] {
  return ADDITIONAL_SCOPES;
}

/**
 * Creates a Google Slides presentation.
 */
export async function createGooglePresentation(token: string, title: string): Promise<{ presentationId: string; url: string } | null> {
  try {
    const res = await fetch("https://slides.googleapis.com/v1/presentations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      presentationId: data.presentationId,
      url: `https://docs.google.com/presentation/d/${data.presentationId}/edit`,
    };
  } catch {
    return null;
  }
}

/**
 * Sends a message to a Google Chat space.
 */
export async function sendGoogleChatMessage(token: string, spaceName: string, text: string): Promise<boolean> {
  try {
    const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
