import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  bucharestParts,
  bucharestWallToUtcMs,
  evaluateFlowScheduleSlot,
  looksLikeSideEffectPrompt,
  mentionsGooglePrivateData,
  mergeSyncedCollection,
  resetBackgroundStateForTest,
  resetCronRateLimiterForTest,
  runDueWork,
  sendTelegramShort,
  verifyCronSecret,
  type BackgroundState,
} from "../src/server/background-runner.server";
import { BudgetExceededError } from "../src/lib/ai.server";

const ROOT = process.cwd();

function makeState(overrides: Partial<BackgroundState> = {}): BackgroundState {
  return {
    schemaVersion: "AP-BG-v1",
    enabled: true,
    routines: {},
    routineTombstones: {},
    reminders: {},
    reminderTombstones: {},
    tasks: [],
    executedKeys: {},
    notifiedTenderIds: [],
    results: [],
    lastErrors: [],
    ...overrides,
  };
}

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

test("Două apeluri simultane runDueWork nu execută de două ori același element", async () => {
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
  // 2026-06-15 09:10 Europe/Bucharest (EEST +03:00) = 06:10 UTC
  const now = new Date("2026-06-15T06:10:00.000Z");

  const deps = {
    getState: () => st,
    saveState: () => {},
    askAi: async () => {
      aiCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return "Rezumat gata";
    },
    runTenders: async () => ({ items: [], errors: {} }),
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
  assert.equal(aiCalls, 1, "Rutina trebuie executată o singură dată.");
  assert.equal(flowCalls, 1, "Fluxul programat trebuie executat o singură dată.");
  assert.equal(r1.executate + r2.executate, 4, "Rutină + memento + briefing + flux = 4 execuții totale.");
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

  // 2026-06-15 10:00 Europe/Bucharest (EEST +03:00) = 07:00 UTC
  const res = await runDueWork(new Date("2026-06-15T07:00:00.000Z"), {
    getState: () => st,
    saveState: () => {},
    askAi: async () => "OK",
    runTenders: async () => ({ items: [], errors: {} }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(res.ratate, 2, "Rutina 4h și memento-ul 25h trebuie marcate ratate.");
  const missedTitles = res.items.filter((i) => i.status === "missed").map((i) => i.title);
  assert.ok(missedTitles.includes("Rutină 4h întârziere"));
  assert.ok(missedTitles.includes("Memento 25h"));
  const doneTitles = res.items.filter((i) => i.status === "done").map((i) => i.title);
  assert.ok(doneTitles.includes("Rutină 2h întârziere"));
  assert.ok(doneTitles.includes("Memento 12h"));
});

test("Ora Europe/Bucharest la trecerea la ora de vară și iarnă (DST)", () => {
  // Primăvară 2026-03-29: 00:59 UTC = 02:59 EET (+02:00); 01:00 UTC = 04:00 EEST (+03:00)
  const beforeSpring = bucharestParts(new Date("2026-03-29T00:59:00.000Z"));
  const afterSpring = bucharestParts(new Date("2026-03-29T01:00:00.000Z"));
  assert.equal(beforeSpring.hour, 2);
  assert.equal(beforeSpring.minute, 59);
  assert.equal(afterSpring.hour, 4);
  assert.equal(afterSpring.minute, 0);

  // Toamnă 2026-10-25: 00:59 UTC = 03:59 EEST (+03:00); 01:00 UTC = 03:00 EET (+02:00)
  const beforeFall = bucharestParts(new Date("2026-10-25T00:59:00.000Z"));
  const afterFall = bucharestParts(new Date("2026-10-25T01:00:00.000Z"));
  assert.equal(beforeFall.hour, 3);
  assert.equal(beforeFall.minute, 59);
  assert.equal(afterFall.hour, 3);
  assert.equal(afterFall.minute, 0);

  // daily_0900 pe 2026-03-30 (Luni, EEST +03:00): 06:00 UTC = 09:00 București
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

  // Verificare bucharestWallToUtcMs în vară (EEST +03:00)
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
    askAi: async () => {
      attempts++;
      throw new BudgetExceededError("Limita lunară AP Cost Guard atinsă.");
    },
    runTenders: async () => ({ items: [], errors: {} }),
    listFlows: async () => [],
    getWaUnreadCount: async () => ({ ok: true, count: 0 }),
    getBnrRate: async () => null,
    getWeather: async () => null,
    sendTelegram: async () => ({ status: "not_configured" }),
  });

  assert.equal(attempts, 1, "Nu trebuie reîncercat după BudgetExceededError.");
  assert.equal(res.esuate, 1);
  const failed = res.items.find((i) => i.title === "Analiză scumpă");
  assert.ok(failed && failed.status === "failed");
  assert.match(failed.summary, /AP Cost Guard/i);
});

test("Permisiuni autonome: trimitere/ștergere/publicare/cod rămân în așteptare; Google declară limitarea", async () => {
  assert.ok(looksLikeSideEffectPrompt("Trimite un email către client cu oferta."));
  assert.ok(looksLikeSideEffectPrompt("Publică postarea pe LinkedIn."));
  assert.ok(looksLikeSideEffectPrompt("Șterge fișierul vechi din folder."));
  assert.ok(looksLikeSideEffectPrompt("Modifică codul și deschide pull request."));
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
    askAi: async () => {
      aiCalls++;
      return "NU TREBUIE CHEMAT";
    },
    runTenders: async () => ({ items: [], errors: {} }),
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

test("Sincronizare cu tombstones: ștergerile rămân șterse și două dispozitive nu se suprascriu", () => {
  const merged = mergeSyncedCollection(
    {
      a: { id: "a", title: "Pe server", updatedAt: 100 },
      b: { id: "b", title: "Șters pe client", updatedAt: 100 },
    },
    { c: 200 },
    [
      { id: "c", title: "Vechi de pe alt dispozitiv", updatedAt: 150 },
      { id: "d", title: "Nou de pe client", updatedAt: 250 },
    ],
    { b: 200 }
  );

  assert.ok(merged.items.a, "Elementul de pe server rămâne.");
  assert.ok(merged.items.d, "Elementul nou de pe client rămâne.");
  assert.equal(merged.items.b, undefined, "Elementul șters pe client nu revine.");
  assert.equal(merged.items.c, undefined, "Elementul șters pe server nu revine.");
});

test("GitHub PR cu fișier schimbat: verificarea JULES_PREVIEW_STALE rulează înainte de crearea ramurii", () => {
  const julesSrc = fs.readFileSync(path.join(ROOT, "src/server/jules-router.server.ts"), "utf8");
  const contentsIdx = julesSrc.indexOf("api.github.com/repos/${repo}/contents/${encodedPath}?ref=");
  const staleIdx = julesSrc.indexOf("JULES_PREVIEW_STALE");
  const createBranchIdx = julesSrc.indexOf("api.github.com/repos/${repo}/git/refs");
  assert.ok(contentsIdx > 0, "Citește fișierul din ramura implicită.");
  assert.ok(staleIdx > contentsIdx, "Returnează JULES_PREVIEW_STALE după compararea conținutului.");
  assert.ok(createBranchIdx > staleIdx, "Creează ramura abia DUPĂ verificarea conținutului.");
  assert.match(julesSrc, /res\.status\(409\)\.json\(\{[\s\S]*code:\s*"JULES_PREVIEW_STALE"/);
  assert.match(julesSrc, /baseContentResp\.status === 404/);

  const guardSrc = fs.readFileSync(path.join(ROOT, "src/lib/access-guard.server.ts"), "utf8");
  assert.match(guardSrc, /"\/api\/background\/tick"/);

  const envSrc = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
  assert.match(envSrc, /^AP_CRON_SECRET=$/m);
});
