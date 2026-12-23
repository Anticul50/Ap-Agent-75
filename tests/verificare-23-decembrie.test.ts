/** Problemele dovedite la verificarea din 23 decembrie 2026: fiecare test cade dacă greșeala revine. */
import test from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { matchPeople, matchTitles } from "../src/lib/pick-match";
import { CostBudgetGuard } from "../src/sdk/security-cost-guard";

const home = process.cwd();
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ap-verificare-"))); // datele de probă nu ating .ap-agent-data

test("numele: „Ana” nu e „Mariana”; la mai multe potriviri nu ghicim", () => {
  const people = ["Mariana Contabil", "Ana Pop", "Ștefan Ionuț"].map((name) => ({ name }));
  const find = (q: string) => matchPeople(people, q, (p) => p.name).map((p) => p.name);
  assert.deepEqual(find("Ana"), ["Ana Pop"]);
  assert.deepEqual(find("stefan"), ["Ștefan Ionuț"]);
  assert.deepEqual(find("  "), []);
  const events = [{ id: "1", title: "Ședință" }, { id: "2", title: "Ședință buget" }, { id: "3", title: "Ședință echipă" }];
  assert.deepEqual(matchTitles(events, "sedinta").map((e) => e.id), ["1"], "titlul exact câștigă");
  assert.equal(matchTitles(events.slice(1), "sedinta").length, 2);
  assert.deepEqual(matchTitles(events, "sedinta", "3").map((e) => e.id), ["3"]);
});

test("WhatsApp: mesajul ajunge la persoana cerută, iar fără chei nu spunem „trimis”", async () => {
  const wa = await import("../src/lib/whatsapp-cloud.server");
  const adv = await import("../src/lib/whatsapp-advanced.server");
  const at = String(Math.floor(Date.now() / 1000));
  const person = (id: string, name: string) => ({
    contacts: [{ wa_id: id, profile: { name } }],
    messages: [{ id: `m-${id}`, from: id, timestamp: at, type: "text", text: { body: "salut" } }],
  });
  const body = { entry: [{ changes: [{ value: person("40711111111", "Mariana Contabil") }, { value: person("40722222222", "Ana Pop") }, { value: person("40733333333", "Dan Popa") }, { value: person("40744444444", "Dan Marin") }] }] };
  wa.waIngest(body);
  adv.ingestWebhookPayload(body);
  const sent: any[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_u: any, o: any) => (sent.push(JSON.parse(o.body)), new Response('{"messages":[{"id":"x"}]}'))) as any;
  process.env.WHATSAPP_TOKEN = "t";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "1";
  try {
    assert.equal((await wa.waSend("Ana", "salut")).ok, true);
    assert.equal(sent[0].to, "40722222222");
    const two = await wa.waSend("Dan", "salut");
    assert.match((two as any).error, /Dan Popa.*Dan Marin/);
    assert.equal(sent.length, 1);
  } finally {
    globalThis.fetch = real;
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  }
  assert.equal((await adv.sendWhatsAppMessage("40722222222", "salut", { approvedByHuman: true })).ok, false);
});

test("pagini web: adresele interne sunt refuzate, și după redirecționare sau prin DNS", async () => {
  const { isSafePublicHttpUrl, safeFetch, readLimited } = await import("../src/lib/safe-fetch.server");
  for (const u of ["http://[::ffff:127.0.0.1]:3000/", "http://[::]/", "http://localhost./", "http://metadata.google.internal./", "http://2130706433/", "http://[fd00::1]/", "file:///etc/passwd", "nu e adresă"])
    assert.equal(isSafePublicHttpUrl(u), false, u);
  for (const u of ["https://legislatie.just.ro/", "http://8.8.8.8/", "https://[2606:4700::1111]/"]) assert.equal(isSafePublicHttpUrl(u), true, u);

  const [lookup, real] = [dns.lookup, globalThis.fetch];
  const seen: string[] = [];
  (dns as any).lookup = async (h: string) => [{ address: h === "intern.example" ? "10.0.0.5" : "93.184.216.34", family: 4 }];
  globalThis.fetch = (async (u: any) => (seen.push(String(u)), String(u).includes("/sari") ? new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } }) : new Response("x".repeat(50)))) as any;
  try {
    await assert.rejects(safeFetch("https://bun.example/sari"), /anti-SSRF/);
    await assert.rejects(safeFetch("https://intern.example/"), /anti-SSRF/);
    assert.deepEqual(seen, ["https://bun.example/sari"]);
    assert.equal((await readLimited(await safeFetch("https://bun.example/"))).length, 50);
    await assert.rejects(readLimited(await safeFetch("https://bun.example/"), 20), /prea mare/);
  } finally {
    dns.lookup = lookup;
    globalThis.fetch = real;
  }
});

test("parola: 10 încercări diferite greșite opresc adresa; una veche repetată nu", async () => {
  const { tryKey } = await import("../src/lib/access-guard.server");
  process.env.AP_ACCESS_KEY = "parola-buna";
  const from = (ip: string) => ({ headers: { "x-forwarded-for": `1.2.3.4, ${ip}` }, socket: {} }) as any;
  try {
    for (let i = 0; i < 50; i++) assert.equal(tryKey(from("a"), "parola-veche"), "wrong");
    for (let i = 0; i < 50; i++) assert.equal(tryKey(from("a"), undefined), "wrong");
    assert.equal(tryKey(from("a"), "parola-buna"), "ok");
    for (let i = 0; i < 10; i++) assert.equal(tryKey(from("b"), `ghicit-${i}`), "wrong");
    assert.equal(tryKey(from("b"), "parola-buna"), "paused");
    assert.equal(tryKey(from("a"), "parola-buna"), "ok", "ceilalți nu sunt afectați");
  } finally {
    delete process.env.AP_ACCESS_KEY;
  }
});

test("vocea live se oprește când se termină minutele, și în timpul convorbirii", async () => {
  const { guardLiveVoice } = await import("../src/lib/live-voice-guard.server");
  const budget = new CostBudgetGuard({ maxLiveVoiceSecondsPerDay: 60 });
  budget.recordUsage({ model: "groq-whisper", audioInSeconds: 500 });
  assert.equal(budget.canSpendLiveVoice(1).allowed, true, "dictarea nu consumă minutele de voce live");
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  guardLiveVoice(wss, budget, 30);
  await new Promise<void>((r) => http.listen(0, r));
  const open = () => {
    const ws = new WebSocket(`ws://127.0.0.1:${(http.address() as any).port}/ws/live`);
    const closed = new Promise<any>((r) => {
      let last: any;
      ws.on("message", (m) => (last = JSON.parse(String(m))));
      ws.on("close", () => r(last));
    });
    return { closed, opened: new Promise((r) => ws.on("open", r)) };
  };
  try {
    const talk = open();
    await talk.opened;
    budget.recordUsage({ model: "gemini-4-live", audioOutSeconds: 60 });
    assert.equal((await talk.closed).budgetBlocked, true);
    assert.match((await open().closed).error, /minute de voce live/);
  } finally {
    wss.close();
    http.close();
  }
});

test("automatizările gata făcute, odată șterse, nu revin la repornire", async () => {
  const { APAutomationFlowsEngine } = await import("../src/modules/ap-automation-flows/ap-automation-engine.server");
  const engine = new APAutomationFlowsEngine();
  const ids = engine.listFlows().map((f) => f.id);
  engine.deleteFlow(ids[0]!);
  assert.deepEqual(new APAutomationFlowsEngine().listFlows().map((f) => f.id), ids.slice(1));
  ids.slice(1).forEach((id) => engine.deleteFlow(id));
  assert.equal(new APAutomationFlowsEngine().listFlows().length, 0);
});

test.after(() => process.chdir(home));
