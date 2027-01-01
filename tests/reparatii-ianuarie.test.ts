import assert from "node:assert/strict";
import test from "node:test";
import { mergeJson } from "../src/lib/durable-data.server";
import { calculateCostEur } from "../src/sdk/pricing.config";
import { defaultBudgetGuard } from "../src/sdk/security-cost-guard";
import { transcribeGroq } from "../src/voice-hybrid/server/groq-stt";

const merge = (remote: unknown, local: unknown, base?: unknown) =>
  JSON.parse(mergeJson(JSON.stringify(remote), JSON.stringify(local), base === undefined ? undefined : JSON.stringify(base)));

test("ce ștergi rămâne șters când altă instanță a salvat între timp, oricare parte a șters", () => {
  const base = { list: [{ id: "1" }, { id: "2" }], codes: { x: 1, y: 2 } };
  const deleted = { list: [{ id: "1" }], codes: { x: 1 } };
  const added = { list: [{ id: "1" }, { id: "2" }, { id: "3" }], codes: { x: 1, y: 2, z: 3 } };
  const want = { list: [{ id: "1" }, { id: "3" }], codes: { x: 1, z: 3 } };
  assert.deepEqual(merge(added, deleted, base), want);
  assert.deepEqual(merge(deleted, added, base), want);
});

test("o schimbare nu se pierde: nici lângă o ștergere, nici când cealaltă parte nu a atins elementul", () => {
  const base = { list: [{ id: "1", n: "a", on: true }, { id: "2", n: "b" }] };
  // Șters aici, schimbat dincolo: rămâne varianta schimbată.
  assert.deepEqual(merge({ list: [{ id: "1", n: "a", on: true }, { id: "2", n: "nou" }] }, { list: [{ id: "1", n: "a", on: true }] }, base).list[1], { id: "2", n: "nou" });
  // Schimbat dincolo, neatins aici: nu se întoarce valoarea veche; două câmpuri schimbate separat se păstrează amândouă.
  const out = merge({ list: [{ id: "1", n: "a", on: false }, { id: "2", n: "b" }] }, { list: [{ id: "1", n: "c", on: true }, { id: "2", n: "b" }] }, base);
  assert.deepEqual(out.list[0], { id: "1", n: "c", on: false });
});

test("fără varianta comună, unirea rămâne ca înainte: nu se pierde nimic", () => {
  assert.deepEqual(merge({ list: [{ id: "1" }, { id: "2" }] }, { list: [{ id: "1" }, { id: "3" }] }).list.map((x: any) => x.id).sort(), ["1", "2", "3"]);
});

test("transcrierea Groq intră în plafon, cu minimum 10 secunde, și se oprește la limită", async () => {
  assert.equal(calculateCostEur("whisper-large-v3", 0, 0, 3600 * 25).costEur?.toFixed(3), (0.111 * 0.92).toFixed(3));
  process.env.GROQ_API_KEY = "proba";
  process.env.GROQ_STT_MODEL = "whisper-large-v3";
  const real = defaultBudgetGuard.canSpend;
  const record = defaultBudgetGuard.recordUsage;
  const seen: any[] = [];
  let calls = 0;
  const fetchImpl = (async () => (calls++, new Response(JSON.stringify({ text: "bună", duration: 2 })))) as any;
  try {
    defaultBudgetGuard.recordUsage = ((u: any) => (seen.push(u), 0)) as any;
    assert.equal(await transcribeGroq(Buffer.alloc(2000), "audio/wav", { fetchImpl }), "bună");
    assert.equal(seen[0].model, "whisper-large-v3");
    assert.equal(seen[0].audioInSeconds, 10);
    defaultBudgetGuard.canSpend = (() => ({ allowed: false, reason: "plafon" })) as any;
    assert.equal(await transcribeGroq(Buffer.alloc(2000), "audio/wav", { fetchImpl }), null);
    assert.equal(calls, 1);
  } finally {
    defaultBudgetGuard.canSpend = real;
    defaultBudgetGuard.recordUsage = record;
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_STT_MODEL;
  }
});
