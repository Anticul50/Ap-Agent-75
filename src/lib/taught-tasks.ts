/**
 * Treburi învățate: îi arăți Aurei o dată pașii (vorbind sau apăsând), iar ea îi repetă când spui numele treburii.
 * Pașii trec prin aceleași reguli: ce cere „da” o dată, cere și la repetare.
 */
import { useSyncExternalStore } from "react";
import type { AgentAction } from "./agent-types";
import { foldText, localList, newId } from "./local-list";

export type TaughtStep = { kind: "say"; text: string } | { kind: "do"; actions: AgentAction[]; label: string } | { kind: "view"; view: string; label: string };
export interface TaughtTask {
  id: string;
  name: string;
  steps: TaughtStep[];
  updatedAt: string;
}
export const taughtTasks = localList<TaughtTask>("ap_taught_tasks_v1", 40, (t) => typeof t?.id === "string" && typeof t.name === "string" && Array.isArray(t.steps));
export const useTaughtTasks = () => useSyncExternalStore(taughtTasks.subscribe, taughtTasks.get);

export interface Lesson {
  name: string;
  steps: TaughtStep[];
}
let lesson: Lesson | null = null;
const listeners = new Set<() => void>();
const change = (l: Lesson | null) => {
  lesson = l;
  listeners.forEach((f) => f());
};
export const currentLesson = () => lesson;
export const useLesson = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), currentLesson);

/** Citiri și calcule: rezultatul lor depinde de întrebare, deci ținem minte întrebarea, nu acțiunea. */
const ASK_AGAIN = /^(?:drive|mcp_call|contact_find|maps|chart|decision|photo_describe|web|read_|timer_read|undo_last|calendar_read|.*_find|.*_search|.*_read)/;
/** O dată fixă („2026-12-28”) ar face treaba bună o singură zi. */
const hasDate = (a: AgentAction) => /\b20\d{2}-\d{2}-\d{2}/.test(JSON.stringify(a));
export const repeatable = (list: AgentAction[]) => list.length > 0 && list.every((a) => !ASK_AGAIN.test(String(a.type)) && !hasDate(a));

const add = (s: TaughtStep) => lesson && lesson.steps.length < 20 && change({ ...lesson, steps: [...lesson.steps, s] });

export function startLesson(name: string): string {
  const clean = name.trim().replace(/[.!?„”"]+/g, "").slice(0, 60);
  if (lesson) return `✗ Învăț deja „${lesson.name}”. Spune „gata” când termini`;
  if (clean.length < 3) return "✗ Spune-mi numele treburii, de exemplu: învață o treabă, raportul de dimineață";
  change({ name: clean, steps: [] });
  return `✓ Învăț „${clean}”. Arată-mi pașii, unul câte unul, apoi spune „gata”`;
}

/** Ce spui sau scrii în timpul lecției. Dacă din mesaj ies acțiuni care se pot repeta exact, ele îi iau locul. */
export function noteMessage(text: string): void {
  if (text.trim()) add({ kind: "say", text: text.trim().slice(0, 600) });
}
export function noteActions(actions: AgentAction[], label: string): void {
  if (!lesson || !actions.length || actions.some((a) => a.type === "teach_start" || a.type === "teach_stop" || a.type === "teach_run")) return;
  const last = lesson.steps.at(-1);
  if (!repeatable(actions)) {
    if (last?.kind !== "say") add({ kind: "do", actions, label }); // făcut din butoane: nu există întrebare de repetat
    return;
  }
  const step: TaughtStep = { kind: "do", actions, label };
  if (last?.kind === "say") change({ ...lesson, steps: [...lesson.steps.slice(0, -1), step] });
  else add(step);
}
export function noteView(view: string, label: string): void {
  const last = lesson?.steps.at(-1);
  if (last?.kind === "view") change({ ...lesson!, steps: [...lesson!.steps.slice(0, -1), { kind: "view", view, label }] });
  else add({ kind: "view", view, label });
}

export function endLesson(keep: boolean): string {
  const l = lesson;
  if (!l) return "✗ Nu învățam nimic acum";
  if (!keep) {
    change(null);
    return `✓ Am renunțat la „${l.name}”`;
  }
  if (!l.steps.length) return "✗ Nu am văzut niciun pas. Arată-mi măcar unul sau spune „renunță la învățat”";
  const key = foldText(l.name);
  taughtTasks.set([{ id: newId(), name: l.name, steps: l.steps, updatedAt: new Date().toISOString() }, ...taughtTasks.get().filter((t) => foldText(t.name) !== key)]);
  change(null);
  return `✓ Am învățat „${l.name}” (${l.steps.length === 1 ? "un pas" : `${l.steps.length} pași`}). Spune „fă ${l.name}” când vrei s-o repet`;
}

export const stepText = (s: TaughtStep) => (s.kind === "say" ? `Spun: „${s.text}”` : s.kind === "do" ? s.label.charAt(0).toUpperCase() + s.label.slice(1) : `Deschid ${s.label}`);

export function findTaught(name: string): TaughtTask | undefined {
  const q = foldText(name).replace(/[.!?]+$/, "");
  return taughtTasks.get().find((t) => foldText(t.name) === q);
}

export function parseTeachCommand(raw: string): AgentAction | null {
  const t = raw.trim().replace(/[.!?]+$/, "");
  const f = foldText(t);
  if (lesson) {
    if (/^(?:gata|am terminat|asta e tot|atat|gata,? (?:ai invatat|asta e tot))$/.test(f)) return { type: "teach_stop", value: "save" };
    if (/^(?:renunta(?: la (?:invatat|lectie|treaba))?|nu mai invata|lasa asta)$/.test(f)) return { type: "teach_stop", value: "cancel" };
  }
  const start = /^(?:te rog )?(?:învață|invata|învăță)(?:-te)? (?:o )?(?:treab[ăa]|sarcin[ăa]|rutin[ăa])(?: nou[ăa])?(?:(?: numit[ăa]| cu numele)?[:,]? (.+))?$/i.exec(t);
  if (start) return { type: "teach_start", title: (start[1] || "").trim() };
  const run = /^(?:te rog )?(?:fa|ruleaza|repeta|executa|porneste)(?:-mi)? (?:treaba )?(.+)$/.exec(f);
  const hit = findTaught(t) || (run && findTaught(run[1]!));
  return hit && !lesson ? { type: "teach_run", title: hit.name } : null;
}
