import type { MemoryItem, Reminder, Routine, Task } from "../lib/agent-types";
import type { ProactiveSignal } from "./types";

export interface ProactiveEvaluationInput {
  tasks: Task[];
  reminders: Reminder[];
  routines: Routine[];
  memoryItems: MemoryItem[];
  now?: Date;
  suppressedKeys?: string[];
}

/**
 * Deterministic proactive signal evaluator.
 * Detects real operational bottlenecks, impending reminders, due routines,
 * and Law 448 / strategic follow-ups without generating repetitive spam.
 */
export function evaluateProactiveSignals(input: ProactiveEvaluationInput): ProactiveSignal[] {
  const now = input.now ?? new Date();
  const suppressed = new Set(input.suppressedKeys ?? []);
  const signals: ProactiveSignal[] = [];

  const pad = (n: number) => String(n).padStart(2, "0");
  const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const pushIfNew = (signal: ProactiveSignal) => {
    if (!suppressed.has(signal.dedupeKey)) {
      signals.push(signal);
    }
  };

  // 1. Blocked tasks
  const blockedTasks = input.tasks.filter((t) => !t.completed && t.status === "Blocată");
  for (const t of blockedTasks.slice(0, 3)) {
    pushIfNew({
      id: `sig-blk-${t.id}`,
      dedupeKey: `blocked:${t.id}:${todayIso}`,
      severity: "critical",
      category: "blocked_task",
      title: `Sarcină blocată: ${t.title}`,
      message: `Task-ul „${t.title}” (${t.category}) este marcat ca Blocată.`,
      recommendedAction: `Identifică cauza blocajului și sparge „${t.title}” într-un pas de 15 minute.`,
      createdAt: now.toISOString(),
    });
  }

  // 2. High priority pending tasks for today
  const urgentToday = input.tasks.filter(
    (t) =>
      !t.completed &&
      t.priority === "ridicată" &&
      t.status !== "Blocată" &&
      (!t.dueDate || /ast[ăa]zi|azi/i.test(t.dueDate))
  );
  if (urgentToday.length > 0 && now.getHours() >= 15) {
    const first = urgentToday[0]!;
    pushIfNew({
      id: `sig-urg-${todayIso}`,
      dedupeKey: `urgent_today:${urgentToday.length}:${todayIso}`,
      severity: "attention",
      category: "deadline_risk",
      title: `${urgentToday.length} priorități ridicate deschise azi`,
      message: `Cel mai urgent element nefinalizat: „${first.title}”.`,
      recommendedAction: `Rezervă un bloc de lucru imediat pentru „${first.title}”.`,
      createdAt: now.toISOString(),
    });
  }

  // 3. Upcoming reminders within next 45 minutes
  for (const r of input.reminders) {
    if (!r.active || r.fired) continue;
    const remDate = new Date(r.remindAt);
    if (Number.isNaN(remDate.getTime())) continue;
    const diffMin = Math.round((remDate.getTime() - now.getTime()) / 60_000);
    if (diffMin > 0 && diffMin <= 45) {
      pushIfNew({
        id: `sig-rem-${r.id}`,
        dedupeKey: `reminder_soon:${r.id}:${r.remindAt}`,
        severity: "attention",
        category: "upcoming_reminder",
        title: `Memento în ${diffMin} minute`,
        message: r.title,
        recommendedAction: `Pregătește materialele necesare pentru „${r.title}”.`,
        createdAt: now.toISOString(),
      });
    }
  }

  // 4. Routines due within +/- 15 minutes today (not yet run today)
  for (const rt of input.routines) {
    if (!rt.active || !rt.triggerTime) continue;
    if (rt.lastRun && rt.lastRun.startsWith(todayIso)) continue;
    const [hh, mm] = rt.triggerTime.split(":").map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
    const rtMinutes = hh * 60 + mm;
    if (Math.abs(nowMinutes - rtMinutes) <= 15) {
      pushIfNew({
        id: `sig-rt-${rt.id}`,
        dedupeKey: `routine_due:${rt.id}:${todayIso}`,
        severity: "info",
        category: "routine_due",
        title: `Rutină programată: ${rt.title}`,
        message: `Este ora ${rt.triggerTime} pentru rutina „${rt.title}”.`,
        recommendedAction: rt.prompt,
        createdAt: now.toISOString(),
      });
    }
  }

  // 5. Strategic Law 448 UPA opportunity from remembered companies
  for (const m of input.memoryItems) {
    if (m.validTo) continue;
    if (m.memoryType !== "relationala" || !m.key.startsWith("Companie ")) continue;
    const empMatch = m.value.match(/(\d+)\s+salaria[țt]i/i);
    const empCount = empMatch ? Number(empMatch[1]) : 0;
    if (empCount >= 50) {
      const compName = m.key.replace(/^Companie\s+/i, "");
      const hasFollowupTask = input.tasks.some((t) =>
        t.title.toLowerCase().includes(compName.toLowerCase())
      );
      if (!hasFollowupTask) {
        pushIfNew({
          id: `sig-upa-${m.id}`,
          dedupeKey: `upa_followup:${compName.toLowerCase()}`,
          severity: "info",
          category: "upa_opportunity",
          title: `Oportunitate UPA neasignată: ${compName}`,
          message: `${compName} are ${empCount} salariați (>= 50, eligibilă Legea 448/2006), fără task de ofertare activ.`,
          recommendedAction: `Generează dosarul PDF și adaugă un task de contactare pentru ${compName}.`,
          createdAt: now.toISOString(),
        });
      }
    }
  }

  return signals.sort((a, b) => {
    const rank = { critical: 0, attention: 1, info: 2 };
    return rank[a.severity] - rank[b.severity];
  });
}
