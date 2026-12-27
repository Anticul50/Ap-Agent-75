/**
 * „Anulează ultima acțiune”: ținem minte ce s-a schimbat (nu copii întregi) și punem la loc.
 * Ce a plecat deja la altcineva nu se poate anula, iar asta se spune cinstit.
 */
import { localList, newId } from "./local-list";

export type UndoLists = Record<string, Array<{ id: string } & Record<string, any>>>;
export interface UndoDiff {
  added: string[];
  /** Variantele de dinainte ale elementelor schimbate sau șterse, cu locul lor în listă. */
  old: Array<{ at: number; item: any }>;
}
export interface UndoEntry {
  id: string;
  label: string;
  at: number;
  lists?: Record<string, UndoDiff>;
  /** Ceva creat la Google, care se șterge de acolo. */
  google?: { kind: "event" | "draft"; id: string; accountEmail?: string };
  /** Motivul pentru care nu se poate anula. */
  final?: string;
}

const DAY = 24 * 3600_000;
export const undoStack = localList<UndoEntry>("ap_undo_v1", 20, (e) => typeof e?.id === "string" && typeof e.label === "string" && typeof e.at === "number");

export function diffLists(before: UndoLists, after: UndoLists): Record<string, UndoDiff> | null {
  const out: Record<string, UndoDiff> = {};
  for (const [name, was] of Object.entries(before)) {
    const now = after[name] || [];
    if (now === was) continue;
    const nowById = new Map(now.map((x) => [x.id, x]));
    const wasIds = new Set(was.map((x) => x.id));
    const added = now.filter((x) => !wasIds.has(x.id)).map((x) => x.id);
    const old = was.flatMap((item, at) => {
      const n = nowById.get(item.id);
      return n === item || (n && JSON.stringify(n) === JSON.stringify(item)) ? [] : [{ at, item }];
    });
    if (added.length || old.length) out[name] = { added, old };
  }
  return Object.keys(out).length ? out : null;
}

export function revertList<T extends { id: string }>(current: T[], diff: UndoDiff, stamp = new Date().toISOString()): T[] {
  const gone = new Set(diff.added);
  const oldById = new Map(diff.old.map((o) => [o.item.id, o]));
  // Marcăm momentul, ca sincronizarea între dispozitive să nu readucă varianta anulată.
  const fresh = (item: any) => (typeof item.updatedAt === "string" ? { ...item, updatedAt: stamp } : item);
  const next = current.filter((x) => !gone.has(x.id)).map((x) => (oldById.has(x.id) ? fresh(oldById.get(x.id)!.item) : x));
  const have = new Set(next.map((x) => x.id));
  for (const o of diff.old) if (!have.has(o.item.id)) next.splice(Math.min(o.at, next.length), 0, fresh(o.item));
  return next;
}

export function pushUndo(entry: Omit<UndoEntry, "id" | "at">): void {
  const e: UndoEntry = { ...entry, id: newId(), at: Date.now() };
  try {
    undoStack.set([e, ...undoStack.get().filter((x) => e.at - x.at < DAY)]);
  } catch {
    /* fără loc: acțiunea rămâne făcută, doar că nu se poate anula din listă */
  }
}

export function takeUndo(id?: string): UndoEntry | null {
  const list = undoStack.get().filter((x) => Date.now() - x.at < DAY);
  const e = id ? list.find((x) => x.id === id) : list[0];
  if (e) undoStack.set(list.filter((x) => x !== e));
  return e || null;
}

/** „anulează ultima acțiune”, „desfă ce ai făcut”, „undo”. „Anulează” simplu rămâne pentru ce așteaptă confirmarea. */
export function isUndoCommand(folded: string): boolean {
  return /^(?:te rog )?(?:undo|(?:anuleaza|desfa|da inapoi|retrage) (?:ultima(?: (?:actiune|comanda|modificare|schimbare))?|ce (?:ai|am) facut(?: acum)?|actiunea))(?: te rog)?[.!]*$/.test(folded);
}
