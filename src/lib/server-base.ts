/**
 * Unde e serverul AP Agent.
 * - În browser / AI Studio / aplicația publicată: aceeași adresă cu pagina (ca până acum).
 * - În aplicația Android cu interfața inclusă (https://appassets.androidplatform.net): serverul e opțional;
 *   adresa lui o alegi în Setări → Asistent → Server. Fără server, merg modelul de pe telefon și datele locale.
 */
export const BUNDLED_HOST = "appassets.androidplatform.net";

export function isBundledApp(): boolean {
  try {
    return window.location.host === BUNDLED_HOST;
  } catch {
    return false;
  }
}

function clean(u: string): string {
  const s = String(u || "").trim().replace(/\/+$/, "");
  return /^https:\/\/[^\s/]+/.test(s) ? s : "";
}

/** Adresa serverului (fără „/” la final) sau „” dacă nu există unul separat. */
export function getServerBase(): string {
  if (!isBundledApp()) return "";
  try {
    const native = (window as any).APNative?.getServerBase?.();
    if (native) return clean(native);
  } catch {}
  try {
    return clean(localStorage.getItem("ap_server_base_v1") || "");
  } catch {
    return "";
  }
}

export function setServerBase(url: string): string {
  const c = clean(url);
  try {
    localStorage.setItem("ap_server_base_v1", c);
  } catch {}
  try {
    (window as any).APNative?.setServerBase?.(c);
  } catch {}
  return c;
}

/** Originea către care merg cererile /api și /ws: serverul ales sau pagina. */
export function apiOrigin(): string {
  return getServerBase() || window.location.origin;
}

/** Adresa WebSocket pentru o cale (ex. „/ws/live”). */
export function wsUrl(path: string): string {
  const o = new URL(apiOrigin());
  return `${o.protocol === "https:" ? "wss:" : "ws:"}//${o.host}${path}`;
}
