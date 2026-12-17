import { touchStamp } from "../lib/sync-tombstones";
/** Stilul de răspuns ales și stilurile personale (Setări → Stil), păstrate pe dispozitiv. */
import {
  DEFAULT_STYLE_ID,
  MAX_CUSTOM_STYLES,
  MAX_STYLE_INSTRUCTIONS,
  MAX_STYLE_NAME,
  PRESET_STYLES,
  type ResponseStyle,
} from "./response-styles";

const ACTIVE_KEY = "ap_response_style_v1";
const CUSTOM_KEY = "ap_custom_styles_v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    touchStamp("style");
  } catch {}
}

export function getCustomStyles(): ResponseStyle[] {
  const v = read<unknown>(CUSTOM_KEY, []);
  if (!Array.isArray(v)) return [];
  return v
    .filter((s: any) => s && typeof s.id === "string" && s.id.startsWith("custom-"))
    .slice(0, MAX_CUSTOM_STYLES)
    .map((s: any) => ({
      id: s.id,
      name: String(s.name || "Stil personal").slice(0, MAX_STYLE_NAME),
      summary: String(s.summary || "Stil personal."),
      instructions: String(s.instructions || "").slice(0, MAX_STYLE_INSTRUCTIONS),
      group: "personal" as const,
    }));
}

export function setCustomStyles(list: ResponseStyle[]): void {
  write(CUSTOM_KEY, list.slice(0, MAX_CUSTOM_STYLES));
}

export function getActiveStyleId(): string {
  try {
    return (typeof localStorage !== "undefined" && localStorage.getItem(ACTIVE_KEY)) || DEFAULT_STYLE_ID;
  } catch {
    return DEFAULT_STYLE_ID;
  }
}

export function setActiveStyleId(id: string): void {
  write(ACTIVE_KEY, id);
}

export function allStyles(custom: ResponseStyle[] = getCustomStyles()): ResponseStyle[] {
  return [...PRESET_STYLES, ...custom];
}

/** Ce se trimite la server cu fiecare mesaj. Presetările merg doar cu id-ul. */
export function getActiveStylePayload(): { id: string; name?: string; instructions?: string } {
  const id = getActiveStyleId();
  if (!id.startsWith("custom-")) return { id };
  const s = getCustomStyles().find((x) => x.id === id);
  return s ? { id: s.id, name: s.name, instructions: s.instructions } : { id: DEFAULT_STYLE_ID };
}
