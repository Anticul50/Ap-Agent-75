/**
 * Google People API & Contacts Management for AP Agent.
 * Connected directly to the in-memory Google Workspace OAuth session.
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
    throw new Error(`Google People API a răspuns cu eroarea: ${detail}`);
  }
  return res.status === 204 ? null : res.json();
}

export type ContactItem = {
  resourceName?: string;
  etag?: string;
  name: string;
  email?: string;
  phone?: string;
};

export async function listGoogleContacts(max = 20): Promise<ContactItem[]> {
  const data = await gfetchWorkspace(
    `https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers&pageSize=${max}`
  );
  const connections = data?.connections || [];
  return connections.map((c: any) => ({
    resourceName: c.resourceName,
    etag: c.etag,
    name: c.names?.[0]?.displayName || "(fără nume)",
    email: c.emailAddresses?.[0]?.value,
    phone: c.phoneNumbers?.[0]?.value,
  }));
}

export async function searchGoogleContacts(query: string, max = 20): Promise<ContactItem[]> {
  const q = query.trim();
  if (!q) return listGoogleContacts(max);
  const data = await gfetchWorkspace(
    `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(q)}&readMask=names,emailAddresses,phoneNumbers&pageSize=${max}`
  );
  const results = data?.results || [];
  return results.map((r: any) => {
    const c = r?.person || {};
    return {
      resourceName: c.resourceName,
      etag: c.etag,
      name: c.names?.[0]?.displayName || "(fără nume)",
      email: c.emailAddresses?.[0]?.value,
      phone: c.phoneNumbers?.[0]?.value,
    };
  });
}

export async function createGoogleContact(input: {
  name: string;
  email?: string;
  phone?: string;
}): Promise<{ ok: boolean; resourceName?: string; error?: string }> {
  try {
    const body: any = {
      names: [{ givenName: input.name }],
    };
    if (input.email) body.emailAddresses = [{ value: input.email }];
    if (input.phone) body.phoneNumbers = [{ value: input.phone }];

    const data = await gfetchWorkspace("https://people.googleapis.com/v1/people:createContact", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return { ok: true, resourceName: data?.resourceName };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Nu am putut crea contactul în Google." };
  }
}
