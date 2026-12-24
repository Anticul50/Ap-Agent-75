/**
 * Google People API & Contacts Management for AP Agent.
 * Allows creating and updating contacts directly using Google Workspace OAuth token.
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
  if (!res.ok) throw new Error(`Google People API a răspuns cu eroarea ${res.status}.`);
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
  try {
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
  } catch {
    return [];
  }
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
