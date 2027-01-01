/**
 * Datele serverului (WhatsApp, e-Factura, licitații, automatizări, sarcini, workspace) păstrate în Firebase.
 *
 * Modulele scriu în continuare fișiere JSON în .ap-agent-data/, prin durableFile(). De aici, fiecare fișier schimbat
 * se copiază în Firestore (server_state/<nume>), iar la pornire se readuce de acolo. Pe Cloud Run discul se golește la
 * fiecare publicare sau repornire; fără asta, datele s-ar pierde.
 *
 * Fiecare copie are un număr de revizie. Dacă altă instanță a scris între timp, cele două variante se unesc
 * (nu se suprascriu). Colecția e închisă tuturor clienților de regula generală din firestore.rules.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { NextFunction, Request, Response } from "express";
import type { Firestore } from "firebase-admin/firestore";

const SAVE_DELAY_MS = 1500;
const RETRY_DELAY_MS = 60_000;
/** Un document Firestore are cel mult 1 MiB. */
const PART_BYTES = 900_000;
/** O tranzacție Firestore are cel mult 10 MiB. */
const MAX_PARTS = 10;

const dataDir = () => path.resolve(process.cwd(), ".ap-agent-data");
const sideFile = () => path.join(dataDir(), ".sync-state.json");
const baseFile = (name: string) => path.join(dataDir(), ".sync-base", name);
const sha = (text: string) => crypto.createHash("sha256").update(text).digest("hex");

export type Remote = { rev: number; text: string };
export type WriteResult = { ok: true; rev: number } | { ok: false; remote: Remote | null };
export interface DurableBackend {
  read(id: string): Promise<Remote | null>;
  /** Scrie doar dacă revizia din cloud este încă `expectedRev` (0 = nu există). */
  write(id: string, text: string, expectedRev: number): Promise<WriteResult>;
}

/** `base` = ultima variantă pe care o aveau și serverul, și Firebase; arată ce s-a șters între timp. */
type Merge = (remote: string, local: string, base?: string) => string;
type Entry = { name: string; reload?: () => void; merge: Merge; chain: Promise<void>; timer: NodeJS.Timeout | null; error: string; savedAt: string; synced: boolean };

const entries = new Map<string, Entry>();
let backend: DurableBackend | null = null;
let initialSyncCompleted = false;
const startupWrites = new Map<string, string>();
let startupPromise: Promise<void> = Promise.resolve();
let startupWaitExpired = false;

export interface DurableFile {
  path: string;
  write(text: string): void;
}

/** Setează promisiunea de inițializare la pornire, folosită de bariera /api. */
export function setDurableStartupPromise(p: Promise<void>): void {
  startupPromise = p;
  startupWaitExpired = false;
}

/** Așteaptă terminarea inițializării datelor din Firebase, cel mult timeoutMs (implicit 8 s).
 * Dacă așteptarea a expirat o dată, cererile următoare nu mai așteaptă. */
export async function waitForDurableData(timeoutMs = 8000): Promise<boolean> {
  if (startupWaitExpired) return false;
  let timedOut = false;
  let timer: NodeJS.Timeout | null = null;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      startupWaitExpired = true;
      resolve();
    }, timeoutMs);
    timer.unref?.();
  });
  await Promise.race([startupPromise.catch(() => undefined), timeout]);
  if (timer) clearTimeout(timer);
  return !timedOut;
}

/** Înregistrează un fișier de date. `reload` recitește fișierul în memorie după ce vine o variantă nouă din cloud. */
export function durableFile(name: string, opts: { reload?: () => void; merge?: Merge } = {}): DurableFile {
  const known = entries.get(name);
  const entry: Entry = known || { name, merge: mergeJson, chain: Promise.resolve(), timer: null, error: "", savedAt: "", synced: false };
  if (opts.reload) entry.reload = opts.reload;
  if (opts.merge) entry.merge = opts.merge;
  entries.set(name, entry);
  if (!known && backend) void sync(entry);
  const file = path.join(dataDir(), name);
  return {
    path: file,
    write(text) {
      if ((!initialSyncCompleted || !entry.synced) && !readSide()[name]) {
        startupWrites.set(name, text);
      }
      writeLocal(file, text);
      schedule(entry, SAVE_DELAY_MS);
    },
  };
}

/** Așteaptă terminarea sincronizării curente (entry.chain) pentru toate fișierele înregistrate, cel mult timeoutMs. */
export async function durableSettled(timeoutMs = 8000): Promise<boolean> {
  let timedOut = false;
  let timer: NodeJS.Timeout | null = null;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve();
    }, timeoutMs);
    timer.unref?.();
  });
  const chains = [...entries.values()].map((e) => e.chain.catch(() => undefined));
  await Promise.race([Promise.all(chains), timeout]);
  if (timer) clearTimeout(timer);
  return !timedOut;
}

/** Conectează Firestore și readuce datele. Se așteaptă înainte ca rutele /api să răspundă (cel mult 8 s). */
export async function startDurableData(target: DurableBackend | null): Promise<void> {
  backend = target;
  if (!backend) {
    initialSyncCompleted = true;
    startupWrites.clear();
    return;
  }
  await Promise.all([...entries.values()].map(sync));
  initialSyncCompleted = true;
  startupWrites.clear();
}

/** Trimite imediat ce n-a ajuns încă în cloud (la oprirea serverului). */
export async function flushDurableData(): Promise<void> {
  await Promise.all([...entries.values()].filter((e) => e.timer).map(sync));
}

/**
 * O cerere care a schimbat date primește răspunsul abia după ce ele au ajuns în Firebase (cel mult 3 s).
 * După răspuns, Cloud Run poate opri procesorul, iar o salvare amânată s-ar pierde.
 */
export function saveBeforeResponse(req: Request, res: Response, next: NextFunction): void {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const end = res.end.bind(res) as (...args: any[]) => Response;
    res.end = ((...args: any[]) => {
      if (![...entries.values()].some((e) => e.timer)) return end(...args);
      void Promise.race([flushDurableData(), new Promise((r) => setTimeout(r, 3000))]).finally(() => end(...args));
      return res;
    }) as Response["end"];
  }
  next();
}

export function durableStatus() {
  const files = [...entries.values()].map((e) => ({ name: e.name.replace(/\.json$/, ""), savedAt: e.savedAt, pending: Boolean(e.timer), error: e.error }));
  const error = files.find((f) => f.error)?.error || "";
  return { mode: !backend ? ("disk" as const) : error ? ("error" as const) : ("firebase" as const), error, files };
}

function schedule(entry: Entry, delay: number): void {
  if (!backend || entry.timer) return;
  entry.timer = setTimeout(() => void sync(entry), delay);
  entry.timer.unref?.();
}

function sync(entry: Entry): Promise<void> {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  entry.chain = entry.chain.then(async () => {
    try {
      await syncOnce(entry);
      entry.synced = true;
      entry.error = "";
    } catch (e: any) {
      entry.error = String(e?.message || e).slice(0, 300);
      console.warn(`[date server] ${entry.name} n-a ajuns în Firebase; reîncerc.`, entry.error);
      schedule(entry, RETRY_DELAY_MS);
    }
  });
  return entry.chain;
}

async function syncOnce(entry: Entry): Promise<void> {
  const file = path.join(dataDir(), entry.name);
  const id = entry.name.replace(/\.json$/, "");
  for (let attempt = 0; attempt < 6; attempt++) {
    const local = readText(file);
    const side = readSide()[entry.name];
    const hasStartupWrite = startupWrites.has(entry.name);
    const dirty = local !== null && sha(local) !== side?.sha;

    // La pornire (fără stare sincronizată anterior), citim întâi Firebase ca o scriere făcută
    // la pornire să NU înlocuiască datele existente din cloud.
    if (!side && hasStartupWrite) {
      const remote = await backend!.read(id);
      if (remote) {
        startupWrites.delete(entry.name);
        accept(entry, file, remote.text, remote.rev, sha(remote.text));
        entry.savedAt = new Date().toISOString();
        return;
      }
      startupWrites.delete(entry.name);
    }

    if (!dirty) {
      const remote = await backend!.read(id);
      if (readText(file) !== local) continue; // s-a scris între timp
      if (!remote) {
        if (local === null) return;
        writeSide(entry.name, 0, ""); // lipsește din cloud: îl urcăm la următoarea trecere
        continue;
      }
      if (local === null || remote.rev !== side?.rev) accept(entry, file, remote.text, remote.rev, sha(remote.text));
      entry.savedAt = new Date().toISOString();
      return;
    }

    const res = await backend!.write(id, local, side?.rev ?? 0);
    if (res.ok) {
      writeSide(entry.name, res.rev, sha(local), local);
      entry.savedAt = new Date().toISOString();
      if (readText(file) === local) return;
      continue;
    }
    if (!res.remote) {
      writeSide(entry.name, 0, "");
      continue;
    }
    const merged = entry.merge(res.remote.text, readText(file) ?? local, readText(baseFile(entry.name)) || undefined);
    accept(entry, file, merged, res.remote.rev, merged === res.remote.text ? sha(merged) : "", res.remote.text);
  }
  throw new Error("Datele se schimbă prea des; salvarea se reia.");
}

function accept(entry: Entry, file: string, text: string, rev: number, syncedSha: string, inCloud = text): void {
  writeLocal(file, text);
  writeSide(entry.name, rev, syncedSha, inCloud);
  entry.reload?.();
}

function writeLocal(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function readSide(): Record<string, { rev: number; sha: string }> {
  try {
    return JSON.parse(fs.readFileSync(sideFile(), "utf8")) || {};
  } catch {
    return {};
  }
}

function writeSide(name: string, rev: number, syncedSha: string, inCloud = ""): void {
  writeLocal(baseFile(name), inCloud);
  writeLocal(sideFile(), JSON.stringify({ ...readSide(), [name]: { rev, sha: syncedSha } }));
}

// ── Unirea a două variante ──

const TIME_KEYS = ["at", "timestamp", "createdAt", "startedAt", "receivedAt", "foundAt", "uploadedAt"];

/**
 * Unește două fișiere JSON: listele cu `id` se completează reciproc; unde diferă aceeași valoare, câștigă cea locală.
 * Cu varianta comună de dinainte (`base`), ce s-a șters într-o parte rămâne șters, iar ce s-a schimbat doar într-o parte se păstrează.
 */
export function mergeJson(remote: string, local: string, base?: string): string {
  const [r, l, b] = [remote, local, base].map((text) => {
    try {
      return text === undefined ? undefined : JSON.parse(text);
    } catch {
      return undefined; // fișier stricat: rămâne cealaltă variantă
    }
  });
  if (l === undefined) return remote;
  return r === undefined ? local : JSON.stringify(mergeValue(r, l, b));
}

const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (v: any) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const keyOf = (v: any) => (isObject(v) && v.id !== undefined ? `id:${v.id}` : JSON.stringify(v));

/** undefined = lipsește din varianta aceea. */
function mergeValue(remote: any, local: any, base?: any): any {
  if (base !== undefined) {
    if (same(local, base)) return remote;
    if (same(remote, base)) return local;
  }
  if (Array.isArray(remote) && Array.isArray(local)) {
    const map = (list: any) => new Map<string, any>(Array.isArray(list) ? list.map((v) => [keyOf(v), v]) : []);
    const [inRemote, inLocal, before] = [map(remote), map(local), map(base)];
    const kept: any[] = [];
    for (const v of local) {
      const k = keyOf(v);
      const was = before.get(k);
      if (was === undefined) kept.push(v);
      else if (inRemote.has(k)) kept.push(mergeValue(inRemote.get(k), v, was));
      else if (!same(v, was)) kept.push(v); // șters dincolo, dar schimbat aici: schimbarea nu se pierde
    }
    const extra = remote.filter((v) => !inLocal.has(keyOf(v)) && (!before.has(keyOf(v)) || !same(v, before.get(keyOf(v)))));
    return extra.length ? sortLike(local.length > 1 ? local : remote, [...kept, ...extra]) : kept;
  }
  if (isObject(remote) && isObject(local)) {
    const out: Record<string, any> = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const v = mergeValue(remote[k], local[k], isObject(base) ? base[k] : undefined);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return local === undefined ? remote : local;
}

/** Păstrează ordinea după dată a listei (unele sunt cu cele noi primele, altele la final). */
function sortLike(model: any[], list: any[]): any[] {
  const key = TIME_KEYS.find((k) => list.every((v) => v && typeof v === "object" && v[k] !== undefined));
  if (!key) return list;
  const t = (v: any) => (typeof v[key] === "number" ? v[key] : Date.parse(v[key]) || 0);
  const newestFirst = model.length > 1 && t(model[0]) > t(model[model.length - 1]);
  return [...list].sort((a, b) => (newestFirst ? t(b) - t(a) : t(a) - t(b)));
}

// ── Firestore ──

export function firestoreBackend(db: Firestore): DurableBackend {
  const head = (id: string) => db.collection("server_state").doc(id);
  const part = (id: string, i: number) => head(id).collection("parts").doc(String(i));

  const readIn = async (tx: FirebaseFirestore.Transaction, id: string): Promise<{ remote: Remote | null; parts: number }> => {
    const h = await tx.get(head(id));
    if (!h.exists) return { remote: null, parts: 0 };
    const { rev, parts } = h.data() as { rev: number; parts: number };
    const docs = await tx.getAll(...Array.from({ length: parts }, (_, i) => part(id, i)));
    const text = gunzipSync(Buffer.concat(docs.map((d) => d.get("data") as Buffer))).toString("utf8");
    return { remote: { rev, text }, parts };
  };

  return {
    read: (id) => db.runTransaction(async (tx) => (await readIn(tx, id)).remote, { readOnly: true }),
    write: (id, text, expectedRev) =>
      db.runTransaction(async (tx): Promise<WriteResult> => {
        const h = await tx.get(head(id));
        const currentRev = h.exists ? Number(h.get("rev")) : 0;
        if (currentRev !== expectedRev) return { ok: false, remote: (await readIn(tx, id)).remote };
        const packed = gzipSync(text);
        const count = Math.ceil(packed.length / PART_BYTES);
        if (count > MAX_PARTS) throw new Error(`${id}: datele depășesc limita de salvare (${Math.round(packed.length / 1e6)} MB).`);
        for (let i = 0; i < count; i++) tx.set(part(id, i), { data: packed.subarray(i * PART_BYTES, (i + 1) * PART_BYTES) });
        for (let i = count; i < Number(h.get("parts") || 0); i++) tx.delete(part(id, i));
        tx.set(head(id), { rev: currentRev + 1, parts: count, updatedAt: new Date().toISOString() });
        return { ok: true, rev: currentRev + 1 };
      }),
  };
}
