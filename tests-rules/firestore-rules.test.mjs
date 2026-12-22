/**
 * Regulile Firestore, testate cu emulatorul oficial (rulează în CI):
 *   npx firebase-tools emulators:exec --only firestore --project demo-ap "node --test tests-rules/firestore-rules.test.mjs"
 * Verifică: doar proprietarul își citește/scrie datele; alți utilizatori și vizitatorii nu; evidența costurilor e închisă.
 */
import test, { before, after } from "node:test";
import fs from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-ap",
    firestore: { rules: fs.readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
  // date de pornire scrise ocolind regulile
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/cj"), { uid: "cj" });
    await setDoc(doc(db, "users/cj/appState/memories"), { ownerId: "cj", stateKey: "memories", payload: "[]" });
    await setDoc(doc(db, "cost_ledger/month_2026-12"), { monthlySpentEur: 1 });
  });
});
after(async () => env && (await env.cleanup()));

const cj = () => env.authenticatedContext("cj", { email: "cj@example.com", email_verified: true }).firestore();
const other = () => env.authenticatedContext("altcineva", { email: "x@example.com", email_verified: true }).firestore();
const unverified = () => env.authenticatedContext("cj", { email: "cj@example.com", email_verified: false }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const state = (owner, key, extra = {}) => ({
  ownerId: owner,
  stateKey: key,
  deviceLabel: "telefon",
  encrypted: false,
  payload: "[]",
  updatedAt: serverTimestamp(),
  ...extra,
});

test("Proprietarul își citește și își scrie starea sincronizată", async () => {
  await assertSucceeds(getDoc(doc(cj(), "users/cj/appState/memories")));
  await assertSucceeds(setDoc(doc(cj(), "users/cj/appState/finance"), state("cj", "finance")));
});

test("Alt utilizator și vizitatorii nu au acces", async () => {
  await assertFails(getDoc(doc(other(), "users/cj/appState/memories")));
  await assertFails(setDoc(doc(other(), "users/cj/appState/finance"), state("altcineva", "finance")));
  await assertFails(getDoc(doc(anon(), "users/cj/appState/memories")));
});

test("Cont cu e-mail neverificat: fără acces", async () => {
  await assertFails(getDoc(doc(unverified(), "users/cj/appState/memories")));
});

test("Date invalide refuzate (cheie greșită, câmpuri în plus, proprietar fals)", async () => {
  await assertFails(setDoc(doc(cj(), "users/cj/appState/bad-key_1"), state("cj", "bad-key_1")));
  await assertFails(setDoc(doc(cj(), "users/cj/appState/team"), state("cj", "team", { hack: true })));
  await assertFails(setDoc(doc(cj(), "users/cj/appState/team"), state("altcineva", "team")));
});

test("Evidența costurilor (cost_ledger) e închisă tuturor clienților", async () => {
  await assertFails(getDoc(doc(anon(), "cost_ledger/month_2026-12")));
  await assertFails(getDoc(doc(cj(), "cost_ledger/month_2026-12")));
  await assertFails(setDoc(doc(cj(), "cost_ledger/month_2026-12"), { monthlySpentEur: 0 }));
});

test("Datele serverului (server_state) sunt închise tuturor clienților", async () => {
  for (const p of ["server_state/whatsapp", "server_state/whatsapp/parts/0"]) {
    await assertFails(getDoc(doc(anon(), p)));
    await assertFails(getDoc(doc(cj(), p)));
    await assertFails(setDoc(doc(cj(), p), { rev: 9 }));
  }
});

test("Orice altă colecție e închisă implicit", async () => {
  await assertFails(getDoc(doc(cj(), "altceva/x")));
  await assertFails(setDoc(doc(anon(), "altceva/x"), { a: 1 }));
});
