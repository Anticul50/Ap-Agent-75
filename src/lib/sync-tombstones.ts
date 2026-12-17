/**
 * Ștergerile, ținute minte ca sincronizarea să nu readucă un element șters pe alt dispozitiv.
 * { [stateKey]: { [id]: ISO-time } }, păstrate 90 de zile.
 */
const KEY = "ap_sync_tombstones_v1";
const KEEP_DAYS = 90;

export type Tombstones = Record<string, Record<string, string>>;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadTombstones(): Tombstones {
  try {
    const v = JSON.parse(storage()?.getItem(KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function saveTombstones(t: Tombstones): void {
  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  const pruned: Tombstones = {};
  for (const [k, ids] of Object.entries(t)) {
    pruned[k] = {};
    for (const [id, at] of Object.entries(ids || {})) if (Date.parse(at) >= cutoff) pruned[k][id] = at;
  }
  try {
    storage()?.setItem(KEY, JSON.stringify(pruned));
  } catch {
    /* ignorăm */
  }
}

export function recordTombstone(stateKey: string, id: string): void {
  const t = loadTombstones();
  t[stateKey] = { ...(t[stateKey] || {}), [id]: new Date().toISOString() };
  saveTombstones(t);
}

/** Marchează momentul ultimei schimbări pentru valorile „întregi” (ex. lista de competențe oprite). */
export function touchStamp(stateKey: string): void {
  try {
    storage()?.setItem(`ap_sync_stamp_${stateKey}`, new Date().toISOString());
  } catch {
    /* ignorăm */
  }
}

export function getStamp(stateKey: string): string {
  try {
    return storage()?.getItem(`ap_sync_stamp_${stateKey}`) || "";
  } catch {
    return "";
  }
}
