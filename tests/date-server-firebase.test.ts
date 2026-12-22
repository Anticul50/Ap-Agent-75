/** Datele serverului în Firebase: readucere la pornire, salvare, unirea variantelor, erori. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import * as Y from "yjs";

const home = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-date-"));
process.chdir(dir); // înaintea oricărui fișier de date
test.after(() => {
  process.chdir(home);
  fs.rmSync(dir, { recursive: true, force: true });
});

const load = () => import("../src/lib/durable-data.server");
const data = (name: string) => path.join(dir, ".ap-agent-data", name);
const json = (name: string) => JSON.parse(fs.readFileSync(data(name), "utf8"));

function memoryCloud() {
  const docs = new Map<string, { rev: number; text: string }>();
  return {
    docs,
    fail: "",
    async read(id: string) {
      if (this.fail) throw new Error(this.fail);
      return docs.get(id) ?? null;
    },
    async write(id: string, text: string, expected: number) {
      if (this.fail) throw new Error(this.fail);
      const cur = docs.get(id) ?? null;
      if ((cur?.rev ?? 0) !== expected) return { ok: false as const, remote: cur };
      docs.set(id, { rev: expected + 1, text });
      return { ok: true as const, rev: expected + 1 };
    },
  };
}

test("după republicare (disc gol), datele revin din cloud și ajung în memorie", async () => {
  const d = await load();
  const cloud = memoryCloud();
  cloud.docs.set("a", { rev: 4, text: '{"items":[{"id":"x"}]}' });
  let reloaded = 0;
  const file = d.durableFile("a.json", { reload: () => reloaded++ });
  await d.startDurableData(cloud);
  assert.deepEqual(json("a.json"), { items: [{ id: "x" }] });
  assert.equal(reloaded, 1);
  // o schimbare nouă, inclusiv o ștergere, ajunge în cloud ca atare
  file.write('{"items":[]}');
  await d.flushDurableData();
  assert.deepEqual(cloud.docs.get("a"), { rev: 5, text: '{"items":[]}' });
  assert.equal(d.durableStatus().mode, "firebase");
});

test("datele de pe disc care nu sunt încă în cloud sunt urcate la pornire", async () => {
  const d = await load();
  const cloud = memoryCloud();
  fs.writeFileSync(data("b.json"), '{"vechi":1}');
  d.durableFile("b.json");
  await d.startDurableData(cloud);
  assert.equal(cloud.docs.get("b")?.text, '{"vechi":1}');
});

test("dacă altă instanță a scris între timp, mesajele se unesc, în ordinea datei", async () => {
  const d = await load();
  const cloud = memoryCloud();
  const file = d.durableFile("c.json");
  file.write(JSON.stringify({ messages: [{ id: "1", at: 1 }] }));
  await d.startDurableData(cloud);
  cloud.docs.set("c", { rev: 7, text: JSON.stringify({ messages: [{ id: "1", at: 1 }, { id: "2", at: 2 }] }) });
  file.write(JSON.stringify({ messages: [{ id: "1", at: 1 }, { id: "3", at: 3 }] }));
  await d.flushDurableData();
  const ids = JSON.parse(cloud.docs.get("c")!.text).messages.map((m: any) => m.id);
  assert.deepEqual(ids, ["1", "2", "3"]);
  assert.deepEqual(json("c.json").messages.map((m: any) => m.id), ids);
});

test("când Firebase nu merge, datele rămân pe disc, eroarea se vede, iar salvarea se reia", async () => {
  const d = await load();
  const cloud = memoryCloud();
  const file = d.durableFile("d.json");
  await d.startDurableData(cloud);
  cloud.fail = "PERMISSION_DENIED";
  file.write('{"n":1}');
  await d.flushDurableData();
  assert.equal(d.durableStatus().mode, "error");
  assert.deepEqual(json("d.json"), { n: 1 });
  cloud.fail = "";
  await d.flushDurableData();
  assert.equal(cloud.docs.get("d")?.text, '{"n":1}');
  assert.equal(d.durableStatus().mode, "firebase");
});

test("răspunsul la o cerere care schimbă date pleacă după ce ele sunt în Firebase", async () => {
  const d = await load();
  const cloud = memoryCloud();
  const file = d.durableFile("e.json");
  await d.startDurableData(cloud);
  const app = express();
  app.use(d.saveBeforeResponse);
  app.post("/schimba", (_req, res) => {
    file.write('{"nou":true}');
    res.json({ ok: true });
  });
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/schimba`, { method: "POST" });
    assert.deepEqual(await r.json(), { ok: true });
    assert.equal(cloud.docs.get("e")?.text, '{"nou":true}');
  } finally {
    server.close();
  }
});

test("un fișier stricat pe disc nu șterge varianta bună din cloud", async () => {
  const { mergeJson } = await load();
  assert.equal(mergeJson('{"a":1}', "{stricat"), '{"a":1}');
  assert.equal(mergeJson("{stricat", '{"a":1}'), '{"a":1}');
});

test("spațiul de lucru (Yjs) unește documentele scrise în două locuri", async () => {
  const { mergePkw } = await import("../src/modules/ap-knowledge-workspace/pkw-file.server");
  const state = (k: string) => {
    const doc = new Y.Doc();
    doc.getMap("pkw_documents").set(k, "x");
    return JSON.stringify({ revision: 1, stateBase64: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64") });
  };
  const out = new Y.Doc();
  Y.applyUpdate(out, Buffer.from(JSON.parse(mergePkw(state("telefon"), state("server"))).stateBase64, "base64"));
  assert.deepEqual([...out.getMap("pkw_documents").keys()].sort(), ["server", "telefon"]);
});

test("toate modulele serverului își salvează datele prin stratul Firebase", async () => {
  const d = await load();
  await Promise.all([
    import("../src/lib/whatsapp-cloud.server"),
    import("../src/lib/whatsapp-advanced.server"),
    import("../src/lib/tenders.server"),
    import("../src/modules/ap-efactura-intelligence/efactura-vault.server"),
    import("../src/modules/ap-automation-flows/ap-automation-engine.server"),
  ]);
  const names = d.durableStatus().files.map((f) => f.name);
  for (const n of ["whatsapp", "whatsapp_advanced", "tenders", "ap-efactura-vault", "ap-automation-flows", "ap-knowledge-workspace.yjs", "ap-nango-adapter-state", "connector-universal-prefs"])
    assert.ok(names.includes(n), n);
});

test("pornirea nu trage bibliotecile grele în ecranul principal", () => {
  const read = (f: string) => fs.readFileSync(path.join(home, f), "utf8");
  for (const f of ["src/voice-hybrid/lib/llm/webllm-engine.ts", "src/voice-hybrid/lib/llm/webllm-hardware.ts"])
    assert.doesNotMatch(read(f), /^import (?!type)[^;]*"@mlc-ai\/web-llm"/m, f);
  assert.doesNotMatch(read("src/App.tsx"), /^import \{ IntegrationsHub \}/m);
});
