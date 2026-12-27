/**
 * Fără internet: cererile care au nevoie de model se păstrează pe dispozitiv și se trimit
 * când revine conexiunea. Ce merge local (sarcini, memento-uri, comenzi rapide) merge oricum.
 */
const KEY = "ap_offline_queue_v1";
const MAX = 30;

export interface QueuedRequest {
  id: string;
  text: string;
  at: string;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadQueue(): QueuedRequest[] {
  try {
    const v = JSON.parse(storage()?.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(list: QueuedRequest[]): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {
    /* ignorăm */
  }
}

export function enqueueRequest(text: string): QueuedRequest {
  const item = { id: `q_${Date.now().toString(36)}`, text: text.slice(0, 4000), at: new Date().toISOString() };
  save([...loadQueue(), item]);
  return item;
}

/** Scoate toate cererile din coadă (pentru trimitere). */
export function drainQueue(): QueuedRequest[] {
  const list = loadQueue();
  save([]);
  return list;
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Eroare de rețea (serverul nu poate fi atins), nu eroare a serverului. */
export function isNetworkError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "");
  return err instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed/i.test(msg);
}

export const OFFLINE_CAPABILITIES =
  "Sunt fără internet acum. Pot în continuare: să notez sarcini, să setez și să-ți spun memento-urile, să-ți spun ce ai azi, ora și data, să bifez sarcini, să pornesc un cronometru, să anulez ultima acțiune și să rulez comenzile tale vocale proprii. Căutarea, răspunsurile cu model, vocea Mihai și Gemini Live revin când se reconectează telefonul.";
