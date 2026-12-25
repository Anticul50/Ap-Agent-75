/**
 * Google Meet API Helper for AP Agent.
 * Creates Google Meet conference spaces via the connected Google Workspace OAuth session.
 */
import { getInMemoryTokenMeta } from "./google-workspace-suite";

async function gfetchWorkspace(url: string, init: RequestInit = {}): Promise<any> {
  const tokenMeta = getInMemoryTokenMeta();
  if (!tokenMeta?.token) {
    throw new Error("Nu ești conectat la contul Google (sau accesul a expirat). Conectează-te din Google Workspace.");
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${tokenMeta.token}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      detail = json?.error?.message || detail;
    } catch {}
    throw new Error(`Google Meet API a răspuns cu eroarea: ${detail}`);
  }
  return res.status === 204 ? null : res.json();
}

export type MeetSpace = {
  name: string;
  meetingUri: string;
  meetingCode: string;
};

export async function createGoogleMeetSpace(): Promise<MeetSpace> {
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
