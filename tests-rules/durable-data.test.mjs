/** Datele serverului pe un Firestore adevărat (emulator): bucăți, revizii, unire. */
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { firestoreBackend } from "../src/lib/durable-data.server.ts";

const db = getFirestore(initializeApp({ projectId: "demo-ap" }));
const cloud = firestoreBackend(db);
test.after(() => db.terminate());

test("scriere, citire și conflict de revizie", async () => {
  assert.equal(await cloud.read("proba"), null);
  assert.deepEqual(await cloud.write("proba", '{"a":"ăîșț"}', 0), { ok: true, rev: 1 });
  assert.deepEqual(await cloud.read("proba"), { rev: 1, text: '{"a":"ăîșț"}' });
  assert.deepEqual(await cloud.write("proba", "{}", 0), { ok: false, remote: { rev: 1, text: '{"a":"ăîșț"}' } });
});

test("datele peste 1 MB se împart în bucăți, iar bucățile rămase în plus se șterg", async () => {
  const big = JSON.stringify({ x: randomBytes(1_500_000).toString("base64") });
  assert.deepEqual(await cloud.write("mare", big, 0), { ok: true, rev: 1 });
  assert.equal((await cloud.read("mare")).text, big);
  assert.deepEqual(await cloud.write("mare", "{}", 1), { ok: true, rev: 2 });
  assert.equal((await db.collection("server_state/mare/parts").get()).size, 1);
  assert.equal((await cloud.read("mare")).text, "{}");
});
