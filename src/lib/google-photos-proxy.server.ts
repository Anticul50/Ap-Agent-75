import { isSafePublicHttpUrl, readLimited, safeFetch } from "./safe-fetch.server";

export const GOOGLE_PHOTOS_MAX_DIMENSION = 1600;
export const GOOGLE_PHOTOS_MAX_BYTES = 15 * 1024 * 1024;

/**
 * Verifică strict că adresa este https:// pe domeniul googleusercontent.com
 * (sau subdomeniu *.googleusercontent.com) și cere varianta redusă la max 1600 px.
 */
export function isAllowedGooglePhotoHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "googleusercontent.com" || host.endsWith(".googleusercontent.com");
}

export function validateAndResizeGooglePhotoUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("Adresa imaginii Google Foto lipsește.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Adresa imaginii Google Foto este invalidă.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Sunt acceptate exclusiv adrese https pentru Google Foto.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Adresa imaginii nu poate conține credențiale.");
  }
  if (!isAllowedGooglePhotoHost(parsed.hostname)) {
    throw new Error("Sunt acceptate exclusiv imagini de pe domeniul googleusercontent.com.");
  }
  if (!isSafePublicHttpUrl(parsed.toString())) {
    throw new Error("Adresa imaginii nu este permisă (protecție anti-SSRF).");
  }

  const withoutHash = parsed.toString().split("#")[0]!;
  const [originAndPath, query] = withoutHash.split("?");
  const lastSlash = originAndPath.lastIndexOf("/");
  const lastSeg = lastSlash >= 0 ? originAndPath.slice(lastSlash + 1) : originAndPath;
  const eqIdx = lastSeg.lastIndexOf("=");
  const basePath =
    eqIdx > 0 && /^=[a-zA-Z0-9_,-]+$/.test(lastSeg.slice(eqIdx))
      ? originAndPath.slice(0, lastSlash + 1 + eqIdx)
      : originAndPath;
  const resized = `${basePath}=w${GOOGLE_PHOTOS_MAX_DIMENSION}-h${GOOGLE_PHOTOS_MAX_DIMENSION}`;
  return query ? `${resized}?${query}` : resized;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

/**
 * Descarcă fotografia Google Photos Picker prin server:
 * - validează strict https:// + *.googleusercontent.com + anti-SSRF
 * - cere forma redusă la max 1600 px
 * - NU salvează și NU loghează tokenul OAuth
 * - urmează redirecționări doar dacă rămân pe googleusercontent.com
 */
export async function fetchGooglePhotoViaServer(
  rawUrl: string,
  token: string,
  fetchImpl: typeof safeFetch = safeFetch
): Promise<{ buffer: Buffer; mimeType: string }> {
  const safeUrl = validateAndResizeGooglePhotoUrl(rawUrl);
  const cleanToken = String(token || "").trim();
  if (!cleanToken) {
    throw new Error("Tokenul Google OAuth lipsește.");
  }

  let currentUrl = safeUrl;
  let res: Response | null = null;

  for (let hop = 0; hop <= 3; hop++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== "https:" || !isAllowedGooglePhotoHost(parsed.hostname)) {
      throw new Error("Redirecționare blocată: gazda nu aparține domeniului googleusercontent.com.");
    }
    res = await fetchImpl(
      currentUrl,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: "image/*",
        },
        signal: AbortSignal.timeout(20_000),
      },
      0
    );
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) break;
    void res.body?.cancel();
    currentUrl = new URL(location, currentUrl).href;
    res = null;
  }

  if (!res) {
    throw new Error("Prea multe redirecționări la descărcarea fotografiei.");
  }
  if (!res.ok) {
    throw new Error(`Descărcarea fotografiei a eșuat (HTTP ${res.status}).`);
  }

  const rawType = (res.headers.get("content-type") || "image/jpeg").split(";")[0]!.trim().toLowerCase();
  const mimeType = rawType.startsWith("image/") ? rawType : "image/jpeg";
  const buffer = await readLimited(res, GOOGLE_PHOTOS_MAX_BYTES);
  return { buffer, mimeType };
}
