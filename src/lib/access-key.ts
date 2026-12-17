/**
 * Cheia de acces AP Agent (AP_ACCESS_KEY în AI Studio → Secrets).
 * Cu ea setată pe server, doar dispozitivele care o știu pot folosi agentul (chat, voce, Live, fișiere).
 * Se scrie o dată pe fiecare dispozitiv și stă doar acolo. Fără ea pe server, aplicația rămâne deschisă (ca până acum).
 */
const KEY = "ap_access_key_v1";
export const ACCESS_HEADER = "x-ap-key";

export function getAccessKey(): string {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

export function setAccessKey(v: string): void {
  try {
    if (v.trim()) localStorage.setItem(KEY, v.trim());
    else localStorage.removeItem(KEY);
  } catch {
    /* ignorăm */
  }
}

let installed = false;

/** Serverul a cerut cheia: anunțăm interfața (apare câmpul pentru cheie). */
function notify401(res: Response): Response {
  if (res.status === 401) {
    try {
      window.dispatchEvent(new Event("ap-access-required"));
    } catch {
      /* ignorăm */
    }
  }
  return res;
}

/** Adaugă cheia la toate cererile către /api ale aplicației (aceeași origine), fără să schimbăm fiecare fetch. */
export function installAccessKeyFetch(): void {
  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const u = new URL(url, window.location.href);
      const key = getAccessKey();
      if (key && u.origin === window.location.origin && u.pathname.startsWith("/api/")) {
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        if (!headers.has(ACCESS_HEADER)) headers.set(ACCESS_HEADER, key);
        return original(input instanceof Request ? new Request(input, { headers }) : input, { ...init, headers }).then(notify401);
      }
      if (u.origin === window.location.origin && u.pathname.startsWith("/api/")) {
        return original(input as any, init).then(notify401);
      }
    } catch {
      /* adresă neobișnuită: trimitem ca atare */
    }
    return original(input as any, init);
  };
}

/** Pentru WebSocket (nu suportă antete): cheia merge în adresă. */
export function accessKeyQuery(): string {
  const k = getAccessKey();
  return k ? `&k=${encodeURIComponent(k)}` : "";
}
