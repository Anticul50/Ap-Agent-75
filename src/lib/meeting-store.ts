/** Întâlnirile de pe acest dispozitiv (IndexedDB): notițele și sunetul care încă nu a devenit text. */
import type { Meeting } from "./meeting-notes";

export interface MeetingAudio {
  key: string;
  blob: Blob;
  mime: string;
  seconds: number;
  /** Cel mai tare moment (RMS 0–1); lipsește când nu s-a putut măsura. */
  peak?: number;
}

let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return (opening ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("ap-meetings", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("meetings", { keyPath: "id" });
      r.result.createObjectStore("audio", { keyPath: "key" });
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => {
        r.result.close();
        opening = null;
      };
      ok(r.result);
    };
    r.onerror = () => no(r.error);
  }).catch((e) => {
    opening = null;
    throw e;
  }));
}

async function run<T>(store: "meetings" | "audio", mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((ok, no) => {
    const tx = d.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req ? req.result : undefined);
    tx.onerror = tx.onabort = () => no(tx.error || new Error("Nu am putut salva pe telefon."));
  });
}

export const audioKey = (id: string, n: number) => `${id}:${String(n).padStart(4, "0")}`;
const rangeOf = (id: string) => IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);

export const listMeetings = async (): Promise<Meeting[]> =>
  ((await run<Meeting[]>("meetings", "readonly", (s) => s.getAll())) || []).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
export const getMeeting = (id: string) => run<Meeting>("meetings", "readonly", (s) => s.get(id));
export const saveMeeting = async (m: Meeting): Promise<void> => void (await run("meetings", "readwrite", (s) => s.put(m)));
export const saveAudio = async (a: MeetingAudio): Promise<void> => void (await run("audio", "readwrite", (s) => s.put(a)));
export const getAudio = (id: string, n: number) => run<MeetingAudio>("audio", "readonly", (s) => s.get(audioKey(id, n)));
export const deleteAudio = async (id: string, n: number): Promise<void> => void (await run("audio", "readwrite", (s) => s.delete(audioKey(id, n))));
export const listAudio = async (id: string): Promise<MeetingAudio[]> => (await run<MeetingAudio[]>("audio", "readonly", (s) => s.getAll(rangeOf(id)))) || [];
export async function deleteMeeting(id: string): Promise<void> {
  await run("audio", "readwrite", (s) => s.delete(rangeOf(id)));
  await run("meetings", "readwrite", (s) => s.delete(id));
}
