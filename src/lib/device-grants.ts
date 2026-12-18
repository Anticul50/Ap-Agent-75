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

/**
 * Permisiuni generale date verbal („îți permit să…”, „ai voie să…”). Cheia e „perm:<text>”.
 * Rămân până le retrage utilizatorul; se sincronizează între dispozitive (state-sync: „grants”).
 * Nu ocolesc confirmarea pentru trimiteri și plăți: acelea cer „da” la fiecare mesaj (action-policy).
 */
export function recordPermission(text: string): string {
  const t = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!t) return "";
  const key = `perm:${t}`;
  const g = loadGrants();
  const dup = Object.keys(g).find((k) => k.toLowerCase() === key.toLowerCase());
  if (!dup) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...g, [key]: new Date().toISOString() }));
    } catch {}
  }
  return t;
}

export function revokePermission(text: string): boolean {
  const q = String(text || "").toLowerCase().trim();
  const g = loadGrants();
  const hit = Object.keys(g).find((k) => k.startsWith("perm:") && k.toLowerCase().includes(q));
  if (!hit) return false;
  revokeGrant(hit);
  return true;
}

export function grantLabel(key: string): string {
  return key.startsWith("perm:") ? key.slice(5) : LABEL[key] || key;
}

/** Textul pentru agent: ce acces are deja, ca să nu mai ceară permisiunea din nou. */
export function grantsSummary(): string {
  const g = loadGrants();
  const device = Object.entries(g).filter(([r]) => !r.startsWith("perm:")).map(([r, at]) => `${LABEL[r] || r} (din ${at.slice(0, 10)})`);
  const general = Object.entries(g).filter(([r]) => r.startsWith("perm:")).map(([r, at]) => `„${r.slice(5)}” (din ${at.slice(0, 10)})`);
  const parts: string[] = [];
  if (device.length)
    parts.push(`Acces la dispozitiv acordat deja: ${device.join(", ")}. Nu mai cere permisiunea pentru acestea; folosește request_device_access direct când ai nevoie de date.`);
  if (general.length)
    parts.push(`PERMISIUNI DATE DEJA DE UTILIZATOR (valabile permanent, până le retrage el): ${general.join("; ")}. Nu le mai cere și nu spune că ai permisiuni limitate pentru ele. Trimiterile de mesaje și plățile cer totuși „da” la fiecare acțiune.`);
  return parts.join(" ");
}

/** Permisiunile ca linii scurte (una pe permisiune), puse PRIMELE în lista trimisă agentului, ca să nu fie tăiate. */
export function grantsLines(): string[] {
  const g = loadGrants();
  const out: string[] = [];
  const device = Object.keys(g).filter((r) => !r.startsWith("perm:")).map((r) => LABEL[r] || r);
  if (device.length) out.push(`Acces la dispozitiv acordat deja (nu mai cere): ${device.join(", ")}.`);
  Object.keys(g)
    .filter((r) => r.startsWith("perm:"))
    .forEach((r) => out.push(`Permisiune dată permanent de utilizator (nu o mai cere): ${r.slice(5)}`.slice(0, 290)));
  return out;
}
