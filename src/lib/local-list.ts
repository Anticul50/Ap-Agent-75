/** O listă mică păstrată pe dispozitiv, cu anunț la schimbare (pentru useSyncExternalStore). */
export interface LocalList<T> {
  get: () => T[];
  /** Aruncă o eroare când telefonul nu poate salva: nimeni nu spune „notat” fără să fie notat. */
  set: (next: T[]) => void;
  subscribe: (fn: () => void) => () => void;
}

export function localList<T>(key: string, max: number, valid: (x: any) => boolean): LocalList<T> {
  const event = `ap-list:${key}`;
  let raw: string | null = null;
  let cached: T[] = [];
  const get = () => {
    let now: string | null = null;
    try {
      now = localStorage.getItem(key);
    } catch {}
    if (now !== raw) {
      raw = now;
      try {
        const v = JSON.parse(now || "[]");
        cached = Array.isArray(v) ? v.filter(valid) : [];
      } catch {
        cached = [];
      }
    }
    return cached;
  };
  return {
    get,
    set: (next) => {
      try {
        localStorage.setItem(key, JSON.stringify(next.slice(0, max)));
      } catch {
        throw new Error("Nu am putut salva pe telefon: memoria aplicației e plină sau blocată.");
      }
      window.dispatchEvent(new CustomEvent(event));
    },
    subscribe: (fn) => {
      const names = [event, "storage", "ap-state-synced"]; // altă filă, alt dispozitiv
      names.forEach((n) => window.addEventListener(n, fn));
      return () => names.forEach((n) => window.removeEventListener(n, fn));
    },
  };
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const foldText = (s: string) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
