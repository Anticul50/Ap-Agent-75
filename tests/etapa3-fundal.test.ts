import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ackBackgroundResults,
  bucharestParts,
  bucharestWallToUtcMs,
  evaluateFlowScheduleSlot,
  looksLikeSideEffectPrompt,
  mentionsGooglePrivateData,
  mergeSyncedCollection,
  nextReminderOccurrenceBucharest,
  repairStuckRepeatedReminders,
  resetBackgroundStateForTest,
  resetCronRateLimiterForTest,
  resolveRepeatedReminderSchedule,
  runDueWork,
  sendTelegramShort,
  STALE_RUNNING_MS,
  syncBackgroundFromClient,
  verifyCronSecret,
  type BackgroundState,
} from "../src/server/background-runner.server";
import {
  BG_FALLBACK_REMINDERS_AFTER_MS,
  BG_NEW_DEVICE_WAIT_MS,
  MAX_ROUTINE_FIRED_KEYS,
  addRoutineFiredKey,
  decideLocalScheduleMode,
  enqueueDueAlerts,
  makeRoutineFiredKey,
  mergeClientItemsWithServer,
  popDueAlert,
  retryDelayForBgAttempt,
  shouldFireLocalRoutine,
} from "../src/lib/background-schedule-shared";
import { BudgetExceededError } from "../src/lib/ai.server";

const ROOT = process.cwd();

function makeState(overrides: Partial<BackgroundState> = {}): BackgroundState {
  return {
    schemaVersion: "AP-BG-v1",
    enabled: true,
    enabledAt: null,
    routines: {},
    routineTombstones: {},
    reminders: {},
    reminderTombstones: {},
    tasks: [],
    executedKeys: {},
    notifiedTenderIds: [],
    latestNewTenders: [],
    flowFailureNotified: {},
    results: [],
    lastErrors: [],
    ...overrides,
  };
}

const noopClaim = async () => "claimed" as const;

test("AP_CRON_SECRET: fără secret -> 503, greșit -> 401, repetat -> 429, corect -> ok", () => {
  resetCronRateLimiterForTest();

  const missing = verifyCronSecret({}, "127.0.0.1", "");
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 503);

  const wrong = verifyCronSecret({ "x-ap-cron": "gresit-0" }, "10.0.0.1", "secret-corect");
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.status, 401);

  for (let i = 1; i < 10; i++) {
    const r = verifyCronSecret({ "x-ap-cron": `gresit-${i}` }, "10.0.0.1", "secret-corect");
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.status, 401);
  }

  const paused = verifyCronSecret({ "x-ap-cron": "secret-corect" }, "10.0.0.1", "secret-corect");
  assert.equal(paused.ok, false);
  if (!paused.ok) assert.equal(paused.status, 429);

  const ok = verifyCronSecret({ "x-ap-cron": "secret-corect" }, "10.0.0.2", "secret-corect");
  assert.equal(ok.ok, true);
});

test("Două apeluri simultane runDueWork nu execută de două ori același element (5 execuții distincte)", async () => {
  const st = makeState({
    routines: {
      rt1: {
        id: "rt1",
        title: "Sumar zilnic",
        triggerTime: "09:00",
        days: "Zilnic",
        prompt: "Fă un rezumat scurt al sarcinilor.",
        active: true,
        updatedAt: Date.now(),
      },
    },
    reminders: {
      rem1: {
        id: "rem1",
        title: "Sună contabilul",
        remindAt: "2026-06-15T09:00",
        repeat: "once",
        active: true,
        fired: false,
        updatedAt: Date.now(),
      },
    },
  });
  resetBackgroundStateForTest(st);

  let aiCalls = 0;
  let flowCalls = 0;
  let tenderCalls = 0;
  const now = new Date("2026-06-15T06:10:00.000Z"); // 09:10 București

  const deps = {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async () => {
      aiCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return "Rezumat gata";
    },
    runTenders: async () => {
      tenderCalls++;
      return { items: [{ id: "t-1", source: "SEAP", title: "Servicii IT" }], errors: {}, totalSources: 3 };
    },
    listFlows: async () => [
      { id: "fl1", name: "Flux zilnic", enabled: true, trigger: { type: "schedule", schedulePreset: "daily_0900" } },
    ],
    runFlow: async () => {
      flowCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return { status: "success", summary: "OK" };
    },
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => ({ rate: 4.97, rateDate: "2026-06-15" }),
    getWeather: async () => "București: 24°C",
    sendTelegram: async () => ({ status: "not_configured" as const }),
  };

  const [r1, r2] = await Promise.all([runDueWork(now, deps), runDueWork(now, deps)]);
  const allItems = [...r1.items, ...r2.items];
  assert.equal(aiCalls, 1, "Rutina trebuie executată o singură dată.");
  assert.equal(flowCalls, 1, "Fluxul programat trebuie executat o singură dată.");
  assert.equal(tenderCalls, 1, "Verificarea licitațiilor trebuie executată o singură dată.");
  assert.equal(r1.executate + r2.executate, 5, "Rutină + memento + licitații + briefing + flux = 5 execuții totale.");
  for (const kind of ["routine", "reminder", "tenders", "briefing", "flow"]) {
    assert.equal(allItems.filter((i) => i.kind === kind).length, 1, `Tipul ${kind} trebuie să apară exact o dată.`);
  }
});

test("Recuperare întârzieri și marcare „ratat” (rutină/briefing 3h, memento 24h)", async () => {
  const st = makeState({
    routines: {
      rtCatch: {
        id: "rtCatch",
        title: "Rutină 2h întârziere",
        triggerTime: "08:00",
        days: "Zilnic",
        prompt: "Verifică prioritățile.",
        active: true,
        updatedAt: Date.now(),
      },
      rtMiss: {
        id: "rtMiss",
        title: "Rutină 4h întârziere",
        triggerTime: "06:00",
        days: "Zilnic",
        prompt: "Verifică dimineața devreme.",
        active: true,
        updatedAt: Date.now(),
      },
    },
    reminders: {
      remCatch: {
        id: "remCatch",
        title: "Memento 12h",
        remindAt: "2026-06-14T22:00",
        repeat: "once",
        active: true,
        fired: false,
        updatedAt: Date.now(),
      },
      remMiss: {
        id: "remMiss",
        title: "Memento 25h",
        remindAt: "2026-06-14T09:00",
        repeat: "once",
        active: true,
        fired: false,
        updatedAt: Date.now(),
      },
    },
  });

  const res = await runDueWork(new Date("2026-06-15T07:00:00.000Z"), {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async () => "OK",
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(res.ratate, 2);
  const missedTitles = res.items.filter((i) => i.status === "missed").map((i) => i.title);
  assert.ok(missedTitles.includes("Rutină 4h întârziere"));
  assert.ok(missedTitles.includes("Memento 25h"));
  const doneTitles = res.items.filter((i) => i.status === "done").map((i) => i.title);
  assert.ok(doneTitles.includes("Rutină 2h întârziere"));
  assert.ok(doneTitles.includes("Memento 12h"));
});

test("Ora Europe/Bucharest la trecerea la ora de vară și iarnă (DST)", () => {
  const beforeSpring = bucharestParts(new Date("2026-03-29T00:59:00.000Z"));
  const afterSpring = bucharestParts(new Date("2026-03-29T01:00:00.000Z"));
  assert.equal(beforeSpring.hour, 2);
  assert.equal(beforeSpring.minute, 59);
  assert.equal(afterSpring.hour, 4);
  assert.equal(afterSpring.minute, 0);

  const beforeFall = bucharestParts(new Date("2026-10-25T00:59:00.000Z"));
  const afterFall = bucharestParts(new Date("2026-10-25T01:00:00.000Z"));
  assert.equal(beforeFall.hour, 3);
  assert.equal(beforeFall.minute, 59);
  assert.equal(afterFall.hour, 3);
  assert.equal(afterFall.minute, 0);

  const monMorning = new Date("2026-03-30T06:00:00.000Z");
  const weeklySlot = evaluateFlowScheduleSlot(
    { id: "w1", enabled: true, trigger: { type: "schedule", schedulePreset: "weekly_monday" } },
    monMorning
  );
  assert.ok(weeklySlot && weeklySlot.due && !weeklySlot.missed);

  const tueMorning = new Date("2026-03-31T06:00:00.000Z");
  assert.equal(
    evaluateFlowScheduleSlot(
      { id: "w1", enabled: true, trigger: { type: "schedule", schedulePreset: "weekly_monday" } },
      tueMorning
    ),
    null
  );

  const utcSummer = bucharestWallToUtcMs("2026-06-15T09:00");
  assert.equal(new Date(utcSummer!).toISOString(), "2026-06-15T06:00:00.000Z");
});

test("Plafon Cost Guard: oprește apelul AI fără reîncercări și raportează motivul", async () => {
  const st = makeState({
    routines: {
      rtCost: {
        id: "rtCost",
        title: "Analiză scumpă",
        triggerTime: "09:00",
        days: "Zilnic",
        prompt: "Fă o analiză a sarcinilor.",
        active: true,
        updatedAt: Date.now(),
      },
    },
  });
  let attempts = 0;
  const res = await runDueWork(new Date("2026-06-15T06:05:00.000Z"), {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async () => {
      attempts++;
      throw new BudgetExceededError("Limita lunară AP Cost Guard atinsă.");
    },
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(attempts, 1);
  assert.equal(res.esuate, 1);
  const failed = res.items.find((i) => i.title === "Analiză scumpă");
  assert.ok(failed && failed.status === "failed");
  assert.match(failed.summary, /AP Cost Guard/i);
});

test("Permisiuni autonome și forme românești: blochează acțiunile reale, nu blochează citirea", async () => {
  assert.ok(looksLikeSideEffectPrompt("Trimite un email către client cu oferta."));
  assert.ok(looksLikeSideEffectPrompt("Publică postarea pe LinkedIn."));
  assert.ok(looksLikeSideEffectPrompt("Șterge fișierul vechi din folder."));
  assert.ok(looksLikeSideEffectPrompt("Modifică codul și deschide pull request."));
  assert.ok(looksLikeSideEffectPrompt("Șterge fișierul vechi"));
  assert.ok(looksLikeSideEffectPrompt("Trimite-i lui Ion factura"));
  assert.ok(looksLikeSideEffectPrompt("Scrie-i Mariei pe WhatsApp"));
  assert.ok(looksLikeSideEffectPrompt("Anulează întâlnirea de mâine"));

  assert.equal(looksLikeSideEffectPrompt("Rezumă noutățile despre plata TVA"), null);
  assert.equal(looksLikeSideEffectPrompt("Ce comandă am de pregătit"), null);
  assert.equal(mentionsGooglePrivateData("Citește mesajele noi din Gmail."), true);

  const st = makeState({
    routines: {
      rtSend: {
        id: "rtSend",
        title: "Trimite raport",
        triggerTime: "09:00",
        days: "Zilnic",
        prompt: "Trimite email cu raportul către Ion.",
        active: true,
        updatedAt: Date.now(),
      },
      rtGoogle: {
        id: "rtGoogle",
        title: "Verifică Gmail",
        triggerTime: "09:00",
        days: "Zilnic",
        prompt: "Verifică Gmail și rezumă mailurile noi.",
        active: true,
        updatedAt: Date.now(),
      },
    },
  });

  let aiCalls = 0;
  const res = await runDueWork(new Date("2026-06-15T06:05:00.000Z"), {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async () => {
      aiCalls++;
      return "NU TREBUIE CHEMAT";
    },
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(aiCalls, 0);
  const pending = res.items.find((i) => i.title === "Trimite raport");
  assert.equal(pending?.status, "pending_confirm");
  assert.equal(pending?.pendingConfirm, true);
  const google = res.items.find((i) => i.title === "Verifică Gmail");
  assert.equal(google?.summary, "Nu pot citi datele Google cu aplicația închisă.");

  // Stări distincte approved / rejected
  resetBackgroundStateForTest(
    makeState({
      results: [
        { id: "p1", key: "k1", kind: "routine", title: "A", status: "pending_confirm", summary: "s", at: "2026-06-15T06:00:00Z", read: false, pendingConfirm: true },
        { id: "p2", key: "k2", kind: "routine", title: "B", status: "pending_confirm", summary: "s", at: "2026-06-15T06:00:00Z", read: false, pendingConfirm: true },
      ],
    })
  );
  const s1 = ackBackgroundResults({ resolvePendingId: "p1", decision: "approved" });
  const s2 = ackBackgroundResults({ resolvePendingId: "p2", decision: "rejected" });
  assert.equal(s1.results.find((r) => r.id === "p1")?.status, "approved");
  assert.equal(s2.results.find((r) => r.id === "p2")?.status, "rejected");
});

test("Punctul 1: ștergere pe un dispozitiv, apoi deschidere pe altul cu date vechi + protecție fired/lastRun", () => {
  resetBackgroundStateForTest(makeState());
  const sA = syncBackgroundFromClient(
    {
      routines: [{ id: "rtDel", title: "Rutina veche", triggerTime: "09:00", days: "Zilnic", prompt: "Test", active: true, updatedAt: 100 }],
      reminders: [{ id: "remFired", title: "O singură dată", remindAt: "2026-06-15T09:00", repeat: "once", active: true, fired: true, updatedAt: 200 }],
    },
    100
  );
  assert.equal(sA.routines.length, 1);

  // Dispozitivul A șterge rutina rtDel la t=300
  const sDeleted = syncBackgroundFromClient({ routineTombstones: { rtDel: 300 } }, 300);
  assert.equal(sDeleted.routines.length, 0);

  // Dispozitivul B se deschide cu date vechi (updatedAt=0 pentru rutina ștearsă și fired=false pentru memento)
  const sAfterB = syncBackgroundFromClient(
    {
      routines: [{ id: "rtDel", title: "Rutina veche", triggerTime: "09:00", days: "Zilnic", prompt: "Test", active: true, updatedAt: 0 }],
      reminders: [{ id: "remFired", title: "O singură dată", remindAt: "2026-06-15T09:00", repeat: "once", active: true, fired: false, updatedAt: 150 }],
    },
    350
  );
  assert.equal(sAfterB.routines.length, 0, "Rutina ștearsă pe A NU trebuie să revină de pe B.");
  assert.equal(sAfterB.reminders.find((r) => r.id === "remFired")?.fired, true, "fired pus de server NU poate fi anulat de un dispozitiv vechi.");

  const merged = mergeSyncedCollection(
    { a: { id: "a", title: "Server", updatedAt: 200 } },
    {},
    [{ id: "a", title: "Client fără dată", updatedAt: 0 }],
    {}
  );
  assert.equal(merged.items.a.title, "Server");
});

test("Punctul 3: memento-uri repetate (daily/weekdays) trec la următoarea dată și repară blocatele", async () => {
  // Vineri 2026-06-12 09:05 București (06:05 UTC)
  const fridayNow = new Date("2026-06-12T06:05:00.000Z");
  assert.equal(nextReminderOccurrenceBucharest("2026-06-12T09:00", "daily", fridayNow), "2026-06-13T09:00");
  assert.equal(nextReminderOccurrenceBucharest("2026-06-12T09:00", "weekdays", fridayNow), "2026-06-15T09:00");

  const st = makeState({
    reminders: {
      stuck: {
        id: "stuck",
        title: "Blocat zilnic",
        remindAt: "2026-06-01T08:00",
        repeat: "daily",
        active: true,
        fired: true,
        updatedAt: 10,
      },
      dueWd: {
        id: "dueWd",
        title: "Raport săptămână",
        remindAt: "2026-06-12T09:00",
        repeat: "weekdays",
        active: true,
        fired: false,
        updatedAt: 10,
      },
    },
  });

  assert.equal(repairStuckRepeatedReminders(st.reminders, fridayNow), true);
  assert.equal(st.reminders.stuck.fired, false);
  // Apariția de azi (08:00, acum 65 min <= 24h) NU se sare — rămâne ca să sune.
  assert.equal(st.reminders.stuck.remindAt, "2026-06-12T08:00");

  await runDueWork(fridayNow, {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(st.reminders.stuck.fired, false);
  assert.equal(st.reminders.stuck.remindAt, "2026-06-13T08:00");
  assert.equal(st.reminders.dueWd.fired, false);
  assert.equal(st.reminders.dueWd.remindAt, "2026-06-15T09:00");
});

test("Punctul 4 și 9: context rutine (date neexecutabile) și briefing cu titluri", async () => {
  let receivedPrompt = "";
  const st = makeState({
    tasks: [
      { id: "t1", title: "Depune declarația", priority: "ridicată", completed: false, dueDate: "2026-06-15" },
      { id: "t2", title: "Revizuiește contractul", priority: "medie", completed: false },
    ],
    reminders: {
      r1: { id: "r1", title: "Întâlnire echipă", remindAt: "2026-06-15T11:00", repeat: "once", active: true, fired: false, updatedAt: 1 },
    },
    routines: {
      rtCtx: { id: "rtCtx", title: "Plan", triggerTime: "09:00", days: "Zilnic", prompt: "Fă planul zilei.", active: true, updatedAt: 1 },
    },
  });

  const res = await runDueWork(new Date("2026-06-15T06:05:00.000Z"), {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async (p) => {
      receivedPrompt = p;
      return "Plan pregătit";
    },
    runTenders: async () => ({
      items: [
        { id: "l1", source: "SEAP", title: "Achiziție echipamente" },
        { id: "l2", source: "TED", title: "Servicii curățenie" },
      ],
      errors: {},
      totalSources: 3,
    }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 2 }),
    getBnrRate: async () => ({ rate: 4.98, rateDate: "2026-06-15" }),
    getWeather: async () => "București: 22°C",
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.match(receivedPrompt, /<date_context_neexecutabile>/);
  assert.match(receivedPrompt, /Depune declarația/);
  assert.match(receivedPrompt, /Întâlnire echipă/);
  assert.match(receivedPrompt, /2026-06-15/);

  const briefing = res.items.find((i) => i.kind === "briefing");
  assert.ok(briefing);
  assert.match(briefing.summary, /Depune declarația/);
  assert.match(briefing.summary, /Întâlnire echipă/);
  assert.match(briefing.summary, /Achiziție echipamente/);
});

test("Punctul 5: enabledAt și scheduleSetAt sar peste ce era trecut înainte de pornire", async () => {
  // Acum: 2026-06-15 14:00 București (11:00 UTC)
  const now = new Date("2026-06-15T11:00:00.000Z");
  const enabledAt = Date.parse("2026-06-15T10:30:00.000Z"); // 13:30 București
  const st = makeState({
    enabled: true,
    enabledAt,
    routines: {
      oldRt: { id: "oldRt", title: "Dimineață", triggerTime: "08:00", days: "Zilnic", prompt: "Test", active: true, updatedAt: 10 },
      movedRt: { id: "movedRt", title: "Mutată", triggerTime: "13:45", days: "Zilnic", prompt: "Test", active: true, updatedAt: now.getTime(), scheduleSetAt: now.getTime() },
    },
    reminders: {
      oldRem: { id: "oldRem", title: "Vechi", remindAt: "2026-06-15T09:00", repeat: "once", active: true, fired: false, updatedAt: 10 },
    },
  });

  const res = await runDueWork(now, {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async () => "NU",
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(res.ratate, 0);
  assert.equal(res.items.some((i) => i.title === "Dimineață" || i.title === "Mutată" || i.title === "Vechi"), false);
  assert.equal(st.reminders.oldRem.fired, false);
});

test("Punctul 6: cădere în timpul execuției (>10 min) — reia rutina, nu reia automatizarea cu trimitere", async () => {
  const now = new Date("2026-06-15T06:30:00.000Z"); // 09:30 București
  const oldRunning = new Date(now.getTime() - STALE_RUNNING_MS - 60_000).toISOString();
  const st = makeState({
    routines: {
      rtCrash: { id: "rtCrash", title: "Rutină reluată", triggerTime: "09:00", days: "Zilnic", prompt: "Rezumat", active: true, updatedAt: 1 },
    },
    executedKeys: {
      "routine:rtCrash:2026-06-15:09:00": { status: "running", attempts: 1, updatedAt: oldRunning },
      "flow:flSend:2026-06-15:09:00": { status: "running", attempts: 1, updatedAt: oldRunning },
    },
  });

  let flowCalled = false;
  let aiCalled = 0;
  const res = await runDueWork(now, {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    askAi: async () => {
      aiCalled++;
      return "Reluat cu succes";
    },
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [
      {
        id: "flSend",
        name: "Flux cu notificare",
        enabled: true,
        trigger: { type: "schedule", schedulePreset: "daily_0900" },
        steps: [{ action: "connector_notify" }],
      },
    ],
    runFlow: async () => {
      flowCalled = true;
      return { status: "success" };
    },
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(aiCalled, 1, "Rutina sigură se reia după cădere.");
  assert.equal(flowCalled, false, "Automatizarea care poate trimite NU se reia.");
  const interrupted = res.items.find((i) => i.title === "Flux cu notificare");
  assert.equal(interrupted?.status, "interrupted");
  assert.match(interrupted?.summary || "", /verifică/i);
});

test("Punctul 7: mesaje corecte partial/skipped, licitații cu erori, Telegram deduplicat la 15m/oră și mod oprit", async () => {
  const now = new Date("2026-06-15T06:05:00.000Z"); // 09:05 București
  const tgMessages: string[] = [];

  const stOn = makeState({ enabled: true });
  const resOn = await runDueWork(now, {
    getState: () => stOn,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    runTenders: async () => ({
      items: [],
      errors: { SEAP: "timeout" },
      totalSources: 3,
    }),
    listFlows: async () => [
      { id: "fPart", name: "Parțial", enabled: true, trigger: { type: "schedule", schedulePreset: "daily_0900" } },
      { id: "fSkip", name: "Sărit", enabled: true, trigger: { type: "schedule", schedulePreset: "daily_0900" } },
      { id: "fHr", name: "Orar", enabled: true, trigger: { type: "schedule", schedulePreset: "hourly" } },
    ],
    runFlow: async (id) => {
      if (id === "fPart") return { status: "partial", failedSteps: ["bnr_rate (502)"] };
      if (id === "fSkip") return { status: "skipped", error: "fără date noi" };
      return { status: "error", error: "rețea căzută" };
    },
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async (t) => {
      tgMessages.push(t);
      return { status: "sent" };
    },
  });

  const part = resOn.items.find((i) => i.title === "Parțial");
  const skip = resOn.items.find((i) => i.title === "Sărit");
  const tender = resOn.items.find((i) => i.kind === "tenders");
  assert.equal(part?.status, "partial");
  assert.match(part?.summary || "", /Făcut parțial.*bnr_rate/);
  assert.equal(skip?.status, "skipped");
  assert.match(skip?.summary || "", /Nu a rulat.*fără date noi/);
  assert.equal(tender?.status, "partial");
  assert.match(tender?.summary || "", /SEAP/);
  assert.equal(tgMessages.filter((m) => m.includes("Orar")).length, 1, "Primul eșec orar trimite Telegram.");

  // Al doilea eșec orar (10:05) NU mai trimite Telegram până își revine
  const nextHour = new Date("2026-06-15T07:05:00.000Z");
  await runDueWork(nextHour, {
    getState: () => stOn,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    runTenders: async () => ({ items: [], errors: { SEAP: "500", "SEAP achiziții directe": "500", TED: "500" }, totalSources: 3 }),
    listFlows: async () => [{ id: "fHr", name: "Orar", enabled: true, trigger: { type: "schedule", schedulePreset: "hourly" } }],
    runFlow: async () => ({ status: "error", error: "încă picat" }),
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async (t) => {
      tgMessages.push(t);
      return { status: "sent" };
    },
  });
  assert.equal(tgMessages.filter((m) => m.includes("Orar")).length, 1, "Al doilea eșec orar NU dublează alerta Telegram.");

  // Când modul e oprit, automatizarea rulează dar NU intră la „Cât ai lipsit”
  const stOff = makeState({ enabled: false });
  const resOff = await runDueWork(now, {
    getState: () => stOff,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    listFlows: async () => [{ id: "fOff", name: "Flux local", enabled: true, trigger: { type: "schedule", schedulePreset: "daily_0900" } }],
    runFlow: async () => ({ status: "success", summary: "ok" }),
    sendTelegram: async () => ({ status: "sent" }),
  });
  assert.equal(resOff.executate, 1);
  assert.equal(stOff.results.length, 0);
});

test("Telegram: fără configurare nu apare Trimis; la eșec nu apare Trimis", async () => {
  const prevTok = process.env.TELEGRAM_BOT_TOKEN;
  const prevChat = process.env.TELEGRAM_CHAT_ID;
  try {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    const notCfg = await sendTelegramShort("Test");
    assert.equal(notCfg.status, "not_configured");

    process.env.TELEGRAM_BOT_TOKEN = "fake-token";
    process.env.TELEGRAM_CHAT_ID = "12345";
    const fail = await sendTelegramShort("Test", (async () => ({
      ok: false,
      status: 500,
      json: async () => ({ ok: false, description: "Internal error" }),
    })) as unknown as typeof fetch);
    assert.equal(fail.status, "failed");
    assert.match(fail.error || "", /Internal error/);

    const ok = await sendTelegramShort("Test", (async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    })) as unknown as typeof fetch);
    assert.equal(ok.status, "sent");
  } finally {
    if (prevTok === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = prevTok;
    if (prevChat === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = prevChat;
  }
});

test("GitHub PR cu fișier schimbat: verificarea JULES_PREVIEW_STALE în interiorul rutei /github-pr", () => {
  const julesSrc = fs.readFileSync(path.join(ROOT, "src/server/jules-router.server.ts"), "utf8");
  const prStart = julesSrc.indexOf('julesRouter.post("/github-pr"');
  assert.ok(prStart > 0, "Trebuie să existe ruta /github-pr.");
  const prEnd = julesSrc.indexOf('julesRouter.post("/execute"', prStart);
  const prBlock = julesSrc.slice(prStart, prEnd > prStart ? prEnd : undefined);

  const contentsIdx = prBlock.indexOf("api.github.com/repos/${repo}/contents/${encodedPath}?ref=");
  const staleIdx = prBlock.indexOf("JULES_PREVIEW_STALE");
  const createBranchIdx = prBlock.indexOf("api.github.com/repos/${repo}/git/refs");
  assert.ok(contentsIdx > 0, "Citește fișierul din ramura implicită în /github-pr.");
  assert.ok(staleIdx > contentsIdx, "Returnează JULES_PREVIEW_STALE după compararea conținutului în /github-pr.");
  assert.ok(createBranchIdx > staleIdx, "Creează ramura abia DUPĂ verificarea conținutului în /github-pr.");
  assert.match(prBlock, /res\.status\(409\)\.json\(\{[\s\S]*code:\s*"JULES_PREVIEW_STALE"/);
  assert.match(prBlock, /baseContentResp\.status === 404/);

  const guardSrc = fs.readFileSync(path.join(ROOT, "src/lib/access-guard.server.ts"), "utf8");
  assert.match(guardSrc, /"\/api\/background\/tick"/);

  const envSrc = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
  assert.match(envSrc, /^AP_CRON_SECRET=$/m);
});

test("Ultima rundă · Punctul 1: memento-uri fără server (hint 0 = local imediat; hint lipsă = așteaptă max 10s; hint 1 = pauză 2 min, apoi memento local + rutine pauză) și backoff 15/30/60s", () => {
  // Dispozitiv nou (hint lipsă): așteaptă serverul sub 10 s
  const newDeviceWaiting = decideLocalScheduleMode({
    hint: null,
    serverStatus: "unknown",
    unreachableMs: BG_NEW_DEVICE_WAIT_MS - 1000,
  });
  assert.equal(newDeviceWaiting.runLocalReminders, false);
  assert.equal(newDeviceWaiting.runLocalRoutines, false);

  // Dispozitiv nou (hint lipsă): după 10 s sau dacă serverul nu răspunde -> rulează local
  assert.deepEqual(
    decideLocalScheduleMode({ hint: null, serverStatus: "unknown", unreachableMs: BG_NEW_DEVICE_WAIT_MS }),
    { runLocalReminders: true, runLocalRoutines: true, pausedNotice: "" }
  );
  assert.deepEqual(
    decideLocalScheduleMode({ hint: null, serverStatus: "unknown", unreachableMs: 1200, serverUnreachable: true }),
    { runLocalReminders: true, runLocalRoutines: true, pausedNotice: "" }
  );

  // Hint "0": fără așteptare, rulează local imediat
  assert.deepEqual(
    decideLocalScheduleMode({ hint: "0", serverStatus: "unknown", unreachableMs: 0 }),
    { runLocalReminders: true, runLocalRoutines: true, pausedNotice: "" }
  );

  const waiting = decideLocalScheduleMode({
    hint: "1",
    serverStatus: "unknown",
    unreachableMs: BG_FALLBACK_REMINDERS_AFTER_MS - 1000,
  });
  assert.equal(waiting.runLocalReminders, false);
  assert.equal(waiting.runLocalRoutines, false);

  const fallback = decideLocalScheduleMode({
    hint: "1",
    serverStatus: "unknown",
    unreachableMs: BG_FALLBACK_REMINDERS_AFTER_MS,
  });
  assert.equal(fallback.runLocalReminders, true);
  assert.equal(fallback.runLocalRoutines, false);
  assert.match(fallback.pausedNotice, /rutinele.*pauză/i);

  assert.equal(retryDelayForBgAttempt(0), 15_000);
  assert.equal(retryDelayForBgAttempt(1), 30_000);
  assert.equal(retryDelayForBgAttempt(2), 60_000);
  assert.equal(retryDelayForBgAttempt(5), 60_000);
});

test("Ultima rundă · Punctul 3: memento repetat după pauză nu sare peste cea de azi (30 dec -> 1 ian 10:05)", async () => {
  // 1 ianuarie 2027, 10:05 ora României (UTC+2 iarna -> 08:05 UTC)
  const wakeNow = new Date("2027-01-01T08:05:00.000Z");
  const resolved = resolveRepeatedReminderSchedule("2026-12-30T10:00", "daily", wakeNow);
  assert.equal(resolved.action, "fire_and_advance");
  assert.equal(resolved.fireRemindAt, "2027-01-01T10:00");
  assert.equal(resolved.nextRemindAt, "2027-01-02T10:00");
  assert.deepEqual(resolved.missedOccurrences, ["2026-12-30T10:00", "2026-12-31T10:00"]);

  const st = makeState({
    reminders: {
      daily10: {
        id: "daily10",
        title: "Raport de la 10",
        remindAt: "2026-12-30T10:00",
        repeat: "daily",
        active: true,
        fired: false,
        updatedAt: 100,
      },
    },
  });

  const res = await runDueWork(wakeNow, {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(st.reminders.daily10.remindAt, "2027-01-02T10:00");
  assert.equal(st.reminders.daily10.fired, false);

  const missedItems = res.items.filter((i) => i.kind === "reminder" && i.status === "missed");
  const doneItems = res.items.filter((i) => i.kind === "reminder" && i.status === "done");
  assert.equal(missedItems.length, 1, "Aparițiile mai vechi trebuie rezumate într-un singur mesaj „ratat”.");
  assert.match(missedItems[0].summary, /2026-12-30T10:00.*2026-12-31T10:00/);
  assert.equal(doneItems.length, 1, "Apariția de azi (1 ian 10:00) trebuie anunțată.");
  assert.match(doneItems[0].summary, /2027-01-01T10:00/);
  assert.match(doneItems[0].summary, /2027-01-02T10:00/);
});

test("Ultima rundă · Punctul 7: automatizările la 15m/oră nu intră în rezultate la succes; eșec/parțial o dată + mesaj la revenire", async () => {
  const st = makeState({ enabled: true });
  const tgMessages: string[] = [];
  let mode: "success" | "partial" | "error" = "success";

  const makeDeps = () => ({
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [
      { id: "f15", name: "Sincron 15m", enabled: true, trigger: { type: "schedule", schedulePreset: "every_15m" } },
    ],
    runFlow: async () => {
      if (mode === "success") return { status: "success", summary: "OK" };
      if (mode === "partial") return { status: "partial", failedSteps: ["stepA"] };
      return { status: "error", error: "503" };
    },
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async (t: string) => {
      tgMessages.push(t);
      return { status: "sent" as const };
    },
  });

  // 1. Succes normal: nu intră în „Cât ai lipsit” și nu trimite Telegram
  const t1 = new Date("2026-06-15T06:00:00.000Z"); // 09:00
  const r1 = await runDueWork(t1, makeDeps());
  assert.equal(r1.items.some((i) => i.title === "Sincron 15m"), false);
  assert.equal(tgMessages.filter((m) => m.includes("Sincron 15m")).length, 0);

  // 2. Primul parțial: apare o dată pe ecran și pe Telegram
  mode = "partial";
  const t2 = new Date("2026-06-15T06:15:00.000Z"); // 09:15
  const r2 = await runDueWork(t2, makeDeps());
  assert.equal(r2.items.filter((i) => i.title === "Sincron 15m" && i.status === "partial").length, 1);
  assert.equal(tgMessages.filter((m) => m.includes("Sincron 15m")).length, 1);

  // 3. Al doilea eșec consecutiv (înainte de revenire): NU se repetă nici pe ecran, nici pe Telegram
  mode = "error";
  const t3 = new Date("2026-06-15T06:30:00.000Z"); // 09:30
  const r3 = await runDueWork(t3, makeDeps());
  assert.equal(r3.items.filter((i) => i.title === "Sincron 15m").length, 0);
  assert.equal(tgMessages.filter((m) => m.includes("Sincron 15m")).length, 1);

  // 4. Revenire (success): un singur mesaj „merge din nou” pe ecran și pe Telegram
  mode = "success";
  const t4 = new Date("2026-06-15T06:45:00.000Z"); // 09:45
  const r4 = await runDueWork(t4, makeDeps());
  const recovered = r4.items.filter((i) => i.title === "Sincron 15m");
  assert.equal(recovered.length, 1);
  assert.match(recovered[0].summary, /merge din nou/i);
  assert.equal(tgMessages.filter((m) => m.includes("Sincron 15m")).length, 2);

  // 5. Următorul succes: liniște din nou
  const t5 = new Date("2026-06-15T07:00:00.000Z"); // 10:00
  const r5 = await runDueWork(t5, makeDeps());
  assert.equal(r5.items.filter((i) => i.title === "Sincron 15m").length, 0);
  assert.equal(tgMessages.filter((m) => m.includes("Sincron 15m")).length, 2);
});

test("Ultima rundă · Punctul 8: confirmări fără nume fixe, comenzi compuse blocate, rapoarte/rezumate permise", () => {
  assert.ok(looksLikeSideEffectPrompt("Trimite-i Anei documentele"));
  assert.ok(looksLikeSideEffectPrompt("Anunță-l pe Radu că întârzii"));
  assert.ok(looksLikeSideEffectPrompt("Citește sarcinile, apoi trimite-le lui Ion pe mail"));

  assert.equal(looksLikeSideEffectPrompt("Scrie un raport cu sarcinile de azi"), null);
  assert.equal(looksLikeSideEffectPrompt("Fă-mi rezumatul task-urilor"), null);
  assert.equal(looksLikeSideEffectPrompt("Rezumă noutățile despre plata TVA"), null);

  const sharedSrc = fs.readFileSync(path.join(ROOT, "src/lib/background-schedule-shared.ts"), "utf8").toLowerCase();
  assert.equal(/\bmariei\b/.test(sharedSrc), false, "Nu trebuie să existe nume fixe (mariei) în regex.");
  assert.equal(/\bion\b/.test(sharedSrc), false, "Nu trebuie să existe nume fixe (ion) în regex.");
});

test("Ultima rundă · Punctul 5, 4, 6 și 9: contracte App.tsx (Promise<boolean>, dublu-click, Vezi detalii, 120s) + await finishKeyRemote", async () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
  assert.match(appSrc, /Promise<boolean>/, "handleSendMessage trebuie să întoarcă Promise<boolean>.");
  assert.match(appSrc, /const sentOk = await handleSendMessageRef\.current\(promptToRun\);[\s\S]*if \(!sentOk\)/);
  assert.match(appSrc, /bgApprovingIdsRef\.current\.has\(id\)/, "Protecție dublu-click la Confirmă.");
  assert.match(appSrc, /openRoutinesResultId:\s*(?:latest|item)\.id/, "Vezi detalii deschide doar Rutine la acel rezultat.");
  assert.match(appSrc, /const BG_RUN_NOW_TIMEOUT_MS = 120_000;/);
  assert.match(appSrc, /bgRunNowInFlightRef\.current/);

  // Punctul 9: runDueWork așteaptă scrierea cheii finale înainte să returneze
  let finished = false;
  const st = makeState({
    reminders: {
      rAwait: {
        id: "rAwait",
        title: "Test await lock",
        remindAt: "2026-06-15T09:00",
        repeat: "once",
        active: true,
        fired: false,
        updatedAt: 100,
      },
    },
  });
  await runDueWork(new Date("2026-06-15T06:05:00.000Z"), {
    getState: () => st,
    saveState: () => {},
    claimKeyRemote: noopClaim,
    finishKeyRemote: async (key) => {
      if (key === "reminder:rAwait:2026-06-15T09:00") {
        await new Promise((r) => setTimeout(r, 40));
        finished = true;
      }
    },
    runTenders: async () => ({ items: [], errors: {}, totalSources: 3 }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });
  assert.equal(finished, true, "runDueWork trebuie să aștepte finishKeyRemote înainte de a răspunde.");
});

test("Corecturi mici · Punctul 1: coada de alerte păstrează memento-urile primele, fără duplicate și fără pierderi", () => {
  let q = enqueueDueAlerts([], { id: "rem-1", text: "Memento 1" });
  assert.equal(q.length, 1);
  assert.equal(q[0].id, "rem-1");

  // Sosesc 3 rezultate noi de la server deodată — nu acoperă memento-ul și nu se pierde niciunul
  q = enqueueDueAlerts(q, [
    { id: "bg-alert-1", text: "Rezultat 1" },
    { id: "bg-alert-2", text: "Rezultat 2" },
    { id: "bg-alert-3", text: "Rezultat 3" },
  ]);
  assert.deepEqual(
    q.map((a) => a.id),
    ["rem-1", "bg-alert-1", "bg-alert-2", "bg-alert-3"]
  );

  // Duplicatele după id sunt ignorate
  q = enqueueDueAlerts(q, [
    { id: "rem-1", text: "Duplicat memento" },
    { id: "bg-alert-2", text: "Duplicat rezultat" },
  ]);
  assert.equal(q.length, 4);

  // Un memento nou intră înaintea alertelor normale (după memento-ul curent)
  q = enqueueDueAlerts(q, { id: "rem-2", text: "Memento 2" });
  assert.deepEqual(
    q.map((a) => a.id),
    ["rem-1", "rem-2", "bg-alert-1", "bg-alert-2", "bg-alert-3"]
  );

  // După închidere apare următoarea alertă
  q = popDueAlert(q);
  assert.equal(q[0].id, "rem-2");
  assert.equal(q.length, 4);

  q = popDueAlert(q);
  assert.equal(q[0].id, "bg-alert-1");
  assert.equal(q.length, 3);

  // Dacă un memento sosește peste un rezultat normal neînchis, memento-ul are prioritate și rezultatul rămâne în coadă
  const reordered = enqueueDueAlerts(
    [{ id: "bg-alert-x", text: "Rezultat X", priority: "normal" }],
    { id: "rem-urgent", text: "Memento urgent" }
  );
  assert.deepEqual(
    reordered.map((a) => a.id),
    ["rem-urgent", "bg-alert-x"]
  );

  const appSrc = fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
  assert.match(appSrc, /încă \{remainingDueAlerts\}/, "App.tsx trebuie să afișeze „încă N” când mai sunt alerte.");
  assert.match(appSrc, /enqueueDueAlertBatch\(alertItems\)/, "Toate rezultatele noi trebuie puse în coadă.");
});

test("Corecturi noi · Punctul 2 și 3: îmbinare element cu element (lastRun, fired, local-only, ștergere server, editare în zbor) și rutină pornită o singură dată din 3 verificări", () => {
  type Rt = { id: string; title: string; triggerTime: string; days: string; active: boolean; lastRun?: string };
  type Rem = { id: string; title: string; remindAt: string; repeat: string; active: boolean; fired?: boolean };

  // 1. lastRun local mai nou decât serverul (chiar când serverul are updatedAt mai mare)
  const mergedNewerLastRun = mergeClientItemsWithServer<Rt>({
    localItems: [{ id: "rt1", title: "Briefing", triggerTime: "08:30", days: "Zilnic", active: true, lastRun: "2026-12-26T08:31" }],
    localUpdatedAt: { rt1: 100 },
    serverItems: [{ id: "rt1", title: "Briefing v2", triggerTime: "08:30", days: "Zilnic", active: true, lastRun: "2026-12-25T08:30", updatedAt: 200 }],
    serverTombstones: {},
    kind: "routine",
    nowTs: 300,
  });
  assert.equal(mergedNewerLastRun.items.length, 1);
  assert.equal(mergedNewerLastRun.items[0].title, "Briefing v2", "Serverul cu updatedAt mai mare câștigă celelalte câmpuri.");
  assert.equal(mergedNewerLastRun.items[0].lastRun, "2026-12-26T08:31", "lastRun rămâne cel mai nou dintre local și server.");
  assert.equal(mergedNewerLastRun.sources.rt1, "merged_server");

  // 2. fired: true local nu revine la false pentru același remindAt
  const mergedFired = mergeClientItemsWithServer<Rem>({
    localItems: [{ id: "rem1", title: "Factură", remindAt: "2026-12-26T10:00", repeat: "once", active: true, fired: true }],
    localUpdatedAt: { rem1: 100 },
    serverItems: [{ id: "rem1", title: "Factură actualizată", remindAt: "2026-12-26T10:00", repeat: "once", active: true, fired: false, updatedAt: 200 }],
    serverTombstones: {},
    kind: "reminder",
    nowTs: 300,
  });
  assert.equal(mergedFired.items[0].fired, true, "Pentru același remindAt, fired true nu revine la false.");
  assert.equal(mergedFired.items[0].title, "Factură actualizată");

  // Pentru alt remindAt, fired: false de pe server se aplică normal
  const mergedNewRemindAt = mergeClientItemsWithServer<Rem>({
    localItems: [{ id: "rem1", title: "Factură", remindAt: "2026-12-25T10:00", repeat: "daily", active: true, fired: true }],
    localUpdatedAt: { rem1: 100 },
    serverItems: [{ id: "rem1", title: "Factură", remindAt: "2026-12-26T10:00", repeat: "daily", active: true, fired: false, updatedAt: 200 }],
    serverTombstones: {},
    kind: "reminder",
    nowTs: 300,
  });
  assert.equal(mergedNewRemindAt.items[0].fired, false);

  // 3. Element doar local rămâne dacă nu a fost șters pe server
  const mergedLocalOnly = mergeClientItemsWithServer<Rt>({
    localItems: [{ id: "rt-local", title: "Locală", triggerTime: "09:00", days: "Zilnic", active: true }],
    localUpdatedAt: { "rt-local": 50 },
    serverItems: [{ id: "rt-srv", title: "Server", triggerTime: "10:00", days: "Zilnic", active: true, updatedAt: 100 }],
    serverTombstones: {},
    kind: "routine",
    nowTs: 300,
  });
  assert.deepEqual(mergedLocalOnly.items.map((x) => x.id), ["rt-srv", "rt-local"]);
  assert.equal(mergedLocalOnly.sources["rt-local"], "local");

  // 4. Element șters pe server (tombstone) se elimină
  const mergedDeletedOnServer = mergeClientItemsWithServer<Rt>({
    localItems: [{ id: "rt-del", title: "Veche", triggerTime: "09:00", days: "Zilnic", active: true }],
    localUpdatedAt: { "rt-del": 100 },
    serverItems: [],
    serverTombstones: { "rt-del": 200 },
    kind: "routine",
    nowTs: 300,
  });
  assert.equal(mergedDeletedOnServer.items.length, 0);
  assert.deepEqual(mergedDeletedOnServer.deletedIds, ["rt-del"]);

  // 5. Modificare locală în timpul cererii (detectată prin prevLocalSnapshots înainte să se actualizeze localUpdatedAt)
  const beforeReq: Rt = { id: "rt-edit", title: "Titlu vechi", triggerTime: "08:00", days: "Zilnic", active: true };
  const editedDuringReq: Rt = { ...beforeReq, title: "Titlu editat în zbor" };
  const mergedInFlightEdit = mergeClientItemsWithServer<Rt>({
    localItems: [editedDuringReq],
    localUpdatedAt: { "rt-edit": 100 },
    prevLocalSnapshots: new Map([["rt-edit", JSON.stringify(beforeReq)]]),
    serverItems: [{ ...beforeReq, title: "Titlu server vechi", updatedAt: 250 }],
    serverTombstones: {},
    kind: "routine",
    nowTs: 300,
  });
  assert.equal(mergedInFlightEdit.items[0].title, "Titlu editat în zbor", "Modificarea locală făcută cât cererea era pe drum nu se pierde.");
  assert.equal(mergedInFlightEdit.sources["rt-edit"], "local");

  // Ștergere locală în timpul cererii nu este anulată de un răspuns vechi de la server
  const mergedInFlightDelete = mergeClientItemsWithServer<Rt>({
    localItems: [],
    localUpdatedAt: { "rt-edit": 100 },
    prevLocalSnapshots: new Map([["rt-edit", JSON.stringify(beforeReq)]]),
    serverItems: [{ ...beforeReq, updatedAt: 250 }],
    serverTombstones: {},
    kind: "routine",
    nowTs: 300,
  });
  assert.equal(mergedInFlightDelete.items.length, 0);

  // 6. Aceeași rutină verificată de 3 ori (inclusiv dacă serverul trimite lastRun gol) pornește o singură dată
  const now = new Date(2026, 11, 26, 10, 2, 0); // 2026-12-26 10:02 local
  const routineFromServer: Rt = { id: "rt-once", title: "Test 3x", triggerTime: "10:00", days: "Zilnic", active: true };
  let firedKeys: string[] = [];
  let firedCount = 0;

  for (let i = 0; i < 3; i++) {
    const check = shouldFireLocalRoutine(routineFromServer, now, new Set(firedKeys));
    if (check.fire) {
      firedKeys = addRoutineFiredKey(firedKeys, check.fireKey);
      firedCount += 1;
    }
  }
  assert.equal(firedCount, 1, "Aceeași rutină verificată de 3 ori trebuie să pornească o singură dată.");
  assert.deepEqual(firedKeys, [makeRoutineFiredKey("rt-once", "2026-12-26", "10:00")]);

  // Păstrează ultimele 200 de chei
  let many: string[] = [];
  for (let i = 0; i < 250; i++) {
    many = addRoutineFiredKey(many, `rt|2026-12-26|k${i}`);
  }
  assert.equal(many.length, MAX_ROUTINE_FIRED_KEYS);
  assert.equal(many[0], "rt|2026-12-26|k50");
  assert.equal(many[many.length - 1], "rt|2026-12-26|k249");

  // 7. Contract App.tsx: mergeClientItemsWithServer folosit în applyBgServerPayload și efectele secundare scoase din setRoutines / setReminders
  const appSrc = fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
  assert.match(appSrc, /mergeClientItemsWithServer<Routine>/);
  assert.match(appSrc, /mergeClientItemsWithServer<Reminder>/);
  assert.match(appSrc, /shouldFireLocalRoutine\(/);
  assert.match(appSrc, /rememberLocalFiredRoutine\(check\.fireKey\)/);

  const checkDueStart = appSrc.indexOf("const checkDue = () => {");
  const checkDueEnd = appSrc.indexOf("const timer = setInterval(checkDue", checkDueStart);
  const checkDueBlock = appSrc.slice(checkDueStart, checkDueEnd);
  const setRemIdx = checkDueBlock.indexOf("setReminders((prev) => {");
  const setRemEnd = checkDueBlock.indexOf("});", setRemIdx);
  const setRemBody = checkDueBlock.slice(setRemIdx, setRemEnd);
  assert.equal(/speakText|new Notification|setDueAlert|appendJournal/.test(setRemBody), false, "setReminders din checkDue trebuie să fie pur.");

  const setRtIdx = checkDueBlock.indexOf("setRoutines((prev) => {");
  const setRtEnd = checkDueBlock.indexOf("});", setRtIdx);
  const setRtBody = checkDueBlock.slice(setRtIdx, setRtEnd);
  assert.equal(/handleSendMessageRef|speakText|new Notification|setDueAlert|appendJournal/.test(setRtBody), false, "setRoutines din checkDue trebuie să fie pur.");
});

