import test from "node:test";
import assert from "node:assert/strict";
import { tryQuickCommand, generateOperationalBriefing } from "../src/sdk/quick-commands";
import { evaluateProactiveSignals } from "../src/sdk/proactive-engine";
import type { Routine, Reminder, Task } from "../src/lib/agent-types";

test("Quick Commands: generates comprehensive Romanian operational briefing deterministically at zero cost", () => {
  const tasks: Task[] = [
    {
      id: "t1",
      title: "Negociere contract UPA",
      category: "Muncă",
      priority: "ridicată",
      status: "Planificată",
      completed: false,
    },
    {
      id: "t2",
      title: "Verificare bilanț financiar",
      category: "Muncă",
      priority: "ridicată",
      status: "Blocată",
      completed: false,
    },
    {
      id: "t3",
      title: "Apel partener evenimente",
      category: "Personal",
      priority: "medie",
      status: "Identificată",
      completed: false,
    },
  ];

  const now = new Date(2026, 3, 15, 9, 30); // 15 aprilie 2026, 09:30 dimineața (Miercuri)
  const reminders: Reminder[] = [
    {
      id: "r1",
      title: "Ședință consiliu",
      remindAt: "2026-04-15T11:00",
      repeat: "once",
      active: true,
      fired: false,
    },
  ];

  const routines: Routine[] = [
    {
      id: "rt1",
      title: "Briefing de dimineață",
      triggerTime: "08:30",
      days: "Luni-Vineri",
      prompt: "Fă-mi briefingul",
      active: true,
    },
  ];

  const briefing = generateOperationalBriefing({ tasks, reminders, routines, now });
  assert.ok(briefing.includes("Bună dimineața!"), "Must greet appropriately for morning");
  assert.ok(briefing.includes("sarcină blocată"), "Must identify blocked tasks");
  assert.ok(briefing.includes("Verificare bilanț financiar"), "Must name blocked task");
  assert.ok(briefing.includes("Priorități pe azi"), "Must mention high priorities");
  assert.ok(briefing.includes("Negociere contract UPA"), "Must name urgent task");
  assert.ok(briefing.includes("Ședință consiliu"), "Must include today's reminders");
  assert.ok(briefing.includes("Briefing de dimineață"), "Must list active routines");

  // Test natural utterance matching in tryQuickCommand
  const quick1 = tryQuickCommand("fă-mi briefingul", { tasks, reminders, routines, now });
  assert.ok(quick1, "Should recognize 'fă-mi briefingul'");
  assert.equal(quick1?.command, "briefing");
  assert.ok(quick1?.reply.includes("Bună dimineața!"));

  const quick2 = tryQuickCommand("briefing", { tasks, reminders, routines, now });
  assert.ok(quick2, "Should recognize 'briefing'");
  assert.equal(quick2?.command, "briefing");

  const quick3 = tryQuickCommand("sinteza zilei", { tasks, reminders, routines, now });
  assert.ok(quick3, "Should recognize 'sinteza zilei'");
  assert.equal(quick3?.command, "briefing");

  const quick4 = tryQuickCommand("rezumat operațional", { tasks, reminders, routines, now });
  assert.ok(quick4, "Should recognize 'rezumat operațional'");
  assert.equal(quick4?.command, "briefing");
});

test("Quick Commands: deterministic routine scheduling from natural Romanian utterance", () => {
  const quick = tryQuickCommand("adaugă rutină Radar Hunter la 13:00", {
    tasks: [],
    reminders: [],
    routines: [],
  });

  assert.ok(quick, "Must recognize routine addition");
  assert.equal(quick?.command, "rutină");
  assert.ok(quick?.reply.includes("Radar Hunter"));
  assert.ok(quick?.reply.includes("13:00"));
  assert.equal(quick?.actions.length, 1);
  assert.equal(quick?.actions[0]?.type, "add_routine");
  assert.equal(quick?.actions[0]?.title, "Radar Hunter");
  assert.equal(quick?.actions[0]?.triggerTime, "13:00");
});

test("Proactive Engine: alerts about upcoming routines within scheduled 15-minute window", () => {
  const now = new Date(2026, 3, 15, 8, 25); // 08:25
  const routines: Routine[] = [
    {
      id: "rt1",
      title: "Briefing de dimineață",
      triggerTime: "08:30",
      days: "Luni-Vineri",
      prompt: "Fă-mi briefingul",
      active: true,
    },
  ];

  const signals = evaluateProactiveSignals({
    tasks: [],
    reminders: [],
    routines,
    memoryItems: [],
    now,
  });

  const routineSignal = signals.find((s) => s.category === "routine_due");
  assert.ok(routineSignal, "Routine within 5 min should be detected as proactive signal");
  assert.equal(routineSignal?.title, "Rutină programată: Briefing de dimineață");
  assert.equal(routineSignal?.recommendedAction, "Fă-mi briefingul");
});
