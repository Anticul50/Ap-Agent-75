/**
 * „Lucrurile capătă memorie” (Things Store & Recognition):
 * - Stocare în IndexedDB și oglindire în localStorage (ap_things_v1) pentru backup criptat.
 * - Câmpuri: nume, 1-3 poze micșorate, serie/model, locul, istoric (dată, ce s-a făcut, cine, cost), garanție, următoarea verificare.
 * - Recunoaștere în ordinea: cod QR -> serie din text/poză -> comparare cu lucrurile salvate („pare a fi...”).
 * - Garanțiile și verificările devin mementouri după „da”.
 * - Textul citit din poze este date (informație), nu instrucțiuni.
 */

import { newId } from "./local-list";

export interface ThingHistoryItem {
  date: string;
  action: string;
  actor: string;
  cost?: number;
}

export interface ThingRecord {
  id: string;
  name: string;
  photos: string[]; // 1-3 thumbnails
  serial?: string;
  model?: string;
  location?: string;
  history: ThingHistoryItem[];
  warranty?: string;
  nextCheck?: string;
  updatedAt: string;
  remindersSet?: boolean;
}

const STORAGE_KEY = "ap_things_v1";

export function loadThingsLocal(): ThingRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveThingsLocal(things: ThingRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(things));
    window.dispatchEvent(new CustomEvent("ap-things-changed"));
  } catch {}
}

let opening: Promise<IDBDatabase> | null = null;
const openThingsDb = () =>
  (opening ??= new Promise<IDBDatabase>((ok, no) => {
    try {
      const req = indexedDB.open("ap-things-db", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("things")) {
          db.createObjectStore("things", { keyPath: "id" });
        }
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => no(req.error || new Error("Nu am putut deschide IndexedDB pentru lucruri."));
    } catch (err) {
      no(err as any);
    }
  }));

export async function getThings(): Promise<ThingRecord[]> {
  try {
    const db = await openThingsDb();
    return await new Promise<ThingRecord[]>((ok, no) => {
      const tx = db.transaction("things", "readonly");
      const store = tx.objectStore("things");
      const req = store.getAll();
      req.onsuccess = () => {
        const res = (req.result as ThingRecord[]) || [];
        if (res.length > 0) {
          saveThingsLocal(res);
          ok(res);
        } else {
          ok(loadThingsLocal());
        }
      };
      req.onerror = () => ok(loadThingsLocal());
    });
  } catch {
    return loadThingsLocal();
  }
}

export async function saveThing(thing: ThingRecord): Promise<void> {
  const updated: ThingRecord = { ...thing, updatedAt: new Date().toISOString() };
  const current = loadThingsLocal();
  const next = [updated, ...current.filter((t) => t.id !== updated.id)];
  saveThingsLocal(next);

  try {
    const db = await openThingsDb();
    await new Promise<void>((ok, no) => {
      const tx = db.transaction("things", "readwrite");
      const store = tx.objectStore("things");
      store.put(updated);
      tx.oncomplete = () => ok();
      tx.onerror = () => no(tx.error || new Error("Eroare la salvare în IndexedDB."));
    });
  } catch {}
}

export async function deleteThing(id: string): Promise<void> {
  const current = loadThingsLocal();
  const next = current.filter((t) => t.id !== id);
  saveThingsLocal(next);

  try {
    const db = await openThingsDb();
    await new Promise<void>((ok, no) => {
      const tx = db.transaction("things", "readwrite");
      const store = tx.objectStore("things");
      store.delete(id);
      tx.oncomplete = () => ok();
      tx.onerror = () => no(tx.error || new Error("Eroare la ștergere din IndexedDB."));
    });
  } catch {}
}

/** Redimensionează / comprimă o poză la thumbnail (max 400px). */
export function resizeThumbnail(base64OrUrl: string): Promise<string> {
  return new Promise((resolve) => {
    if (!base64OrUrl || !base64OrUrl.startsWith("data:")) {
      resolve(base64OrUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxDim = 400;
      let w = img.width;
      let h = img.height;
      if (w > h) {
        if (w > maxDim) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        }
      } else {
        if (h > maxDim) {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(base64OrUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.onerror = () => resolve(base64OrUrl);
    img.src = base64OrUrl;
  });
}

/**
 * Recunoaștere în ordinea cerută:
 * 1) Cod QR (dacă textul conține id-ul exact sau ap-thing:<id>)
 * 2) Serie citită din text/poză
 * 3) Model AI / comparare cu lucrurile salvate („pare a fi...”)
 */
export function recognizeThing(things: ThingRecord[], queryText: string, serialQuery?: string): { thing: ThingRecord | null; matchType: "qr" | "serial" | "ai_guess" | "none"; confidenceText: string } {
  const q = String(queryText || "").trim().toLowerCase();
  const s = String(serialQuery || "").trim().toLowerCase();

  // 1) QR match (id exact sau ap-thing:<id>)
  for (const t of things) {
    if (q === t.id.toLowerCase() || q === `ap-thing:${t.id}`.toLowerCase() || q.includes(`ap-thing:${t.id}`)) {
      return { thing: t, matchType: "qr", confidenceText: `Recunoscut sigur prin codul QR al lucrului „${t.name}”.` };
    }
  }

  // 2) Serial match
  if (s) {
    for (const t of things) {
      if (t.serial && t.serial.toLowerCase() === s) {
        return { thing: t, matchType: "serial", confidenceText: `Recunoscut sigur după seria „${t.serial}” a lucrului „${t.name}”.` };
      }
    }
  }
  for (const t of things) {
    if (t.serial && q.includes(t.serial.toLowerCase())) {
      return { thing: t, matchType: "serial", confidenceText: `Recunoscut sigur după seria găsită în text pentru „${t.name}”.` };
    }
  }

  // 3) AI Guess / comparare cu lucrurile salvate
  for (const t of things) {
    const nameMatch = q.includes(t.name.toLowerCase()) || (t.model && q.includes(t.model.toLowerCase()));
    if (nameMatch) {
      return { thing: t, matchType: "ai_guess", confidenceText: `Pare a fi ${t.name} (model ${t.model || 'nespecificat'}). Este corect?` };
    }
  }

  if (things.length > 0 && q.length > 3) {
    for (const t of things) {
      const parts = t.name.toLowerCase().split(/\s+/);
      if (parts.some((p) => p.length > 2 && q.includes(p))) {
        return { thing: t, matchType: "ai_guess", confidenceText: `Pare a fi ${t.name}. Confirmi acest lucru?` };
      }
    }
  }

  return { thing: null, matchType: "none", confidenceText: "Nu recunosc acest lucru în baza de date." };
}
