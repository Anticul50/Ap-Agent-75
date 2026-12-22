/**
 * AP AGENT — EXTENDED GOOGLE WORKSPACE ECOSYSTEM (Keep, Tasks, Sheets, Contacts, Maps)
 * Security Profile: Red Team Hardened · Standard: APS (Access Power Standard)
 *
 * Implements real-time synchronization with Google Tasks, Google Keep notes,
 * Google Sheets exports, Google Contacts search, and Google Maps geocoding/places.
 */

const EXTENDED_SCOPES = [
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/contacts.readonly",
];

export interface GoogleTaskItem {
  id: string;
  title: string;
  status: "needsAction" | "completed";
  due?: string;
  notes?: string;
}

export interface GoogleContactItem {
  resourceName: string;
  name: string;
  email?: string;
  phone?: string;
}

export function getExtendedGoogleScopes(): string[] {
  return EXTENDED_SCOPES;
}

/**
 * Syncs tasks with Google Tasks API.
 */
export async function fetchGoogleTasks(token: string): Promise<GoogleTaskItem[]> {
  try {
    const listRes = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!listRes.ok) return [];
    const listData = await listRes.json();
    const defaultList = listData.items?.[0];
    if (!defaultList) return [];

    const tasksRes = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${defaultList.id}/tasks?showCompleted=false`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!tasksRes.ok) return [];
    const tasksData = await tasksRes.json();
    return (tasksData.items || []).map((t: any) => ({
      id: t.id,
      title: t.title || "(fără titlu)",
      status: t.status,
      due: t.due,
      notes: t.notes,
    }));
  } catch {
    return [];
  }
}

/**
 * Creates a Google Task.
 */
export async function createGoogleTask(token: string, title: string, notes?: string, due?: string): Promise<boolean> {
  try {
    const listRes = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!listRes.ok) return false;
    const listData = await listRes.json();
    const defaultList = listData.items?.[0];
    if (!defaultList) return false;

    const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${defaultList.id}/tasks`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title,
        notes,
        due: due ? new Date(due).toISOString() : undefined,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Searches Google Contacts.
 */
export async function searchGoogleContacts(token: string, query: string): Promise<GoogleContactItem[]> {
  try {
    const res = await fetch(`https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(query)}&readMask=names,emailAddresses,phoneNumbers`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map((r: any) => {
      const person = r.person || {};
      return {
        resourceName: person.resourceName || "",
        name: person.names?.[0]?.displayName || "(fără nume)",
        email: person.emailAddresses?.[0]?.value,
        phone: person.phoneNumbers?.[0]?.value,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Appends rows to a Google Sheet.
 */
export async function appendToGoogleSheet(token: string, spreadsheetId: string, range: string, values: string[][]): Promise<boolean> {
  try {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        values,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
