/**
 * Accesele pe care utilizatorul le-a dat deja (contacte, locație, clipboard, fișiere).
 * Ținute minte pe dispozitiv: agentul nu mai cere confirmare de fiecare dată și știe că are acces.
 * Se retrag din Setări → Confidențialitate.
 */
const KEY = "ap_device_grants_v1";

export type GrantMap = Record<string, string>; // resursă -> data acordării (ISO)

export function loadGrants(): GrantMap {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function recordGrant(resource: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadGrants(), [resource]: new Date().toISOString() }));
  } catch {
    /* ignorăm */
  }
}

export function revokeGrant(resource: string): void {
  try {
    const g = loadGrants();
    delete g[resource];
    localStorage.setItem(KEY, JSON.stringify(g));
  } catch {
    /* ignorăm */
  }
}

export function isGranted(resource: string): boolean {
  return Boolean(loadGrants()[resource]);
}

const LABEL: Record<string, string> = { contacts: "contacte", location: "locație", clipboard: "clipboard", files: "fișiere" };

/** Textul pentru agent: ce acces are deja, ca să nu mai ceară permisiunea din nou. */
export function grantsSummary(): string {
  const g = loadGrants();
  const items = Object.entries(g).map(([r, at]) => `${LABEL[r] || r} (din ${at.slice(0, 10)})`);
  return items.length
    ? `Acces acordat deja de utilizator pe acest dispozitiv: ${items.join(", ")}. Nu mai cere permisiunea pentru acestea; folosește request_device_access direct când ai nevoie de date.`
    : "";
}
