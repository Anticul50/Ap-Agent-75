/**
 * Google Meet API Helper for AP Agent.
 * Creates Google Meet conference spaces via Google Workspace OAuth token.
 */

async function gfetchWorkspace(url: string, init: RequestInit = {}): Promise<any> {
  const tokenMeta = (window as any).__AP_WORKSPACE_TOKEN__ || null;
  if (!tokenMeta?.token) {
    throw new Error("Nu ești conectat la Google Workspace (sau accesul a expirat).");
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${tokenMeta.token}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) throw new Error(`Google Meet API a răspuns cu eroarea ${res.status}.`);
  return res.status === 204 ? null : res.json();
}

export type MeetSpace = {
  name: string;
  meetingUri: string;
  meetingCode: string;
};

export async function createGoogleMeetSpace(): Promise<MeetSpace> {
  // Google Meet Spaces API endpoint
  const data = await gfetchWorkspace("https://meet.googleapis.com/v2/spaces", {
    method: "POST",
    body: JSON.stringify({}),
  });
  return {
    name: data?.name || "spațiu nou",
    meetingUri: data?.meetingUri || data?.uri || "",
    meetingCode: data?.meetingCode || "",
  };
}
