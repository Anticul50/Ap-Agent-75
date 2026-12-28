import test from "node:test";
import assert from "node:assert";

// Polyfill window / localStorage for Node test runner if needed
if (typeof globalThis.window === "undefined") {
  const storeMap = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => storeMap.get(k) || null,
    setItem: (k: string, v: string) => storeMap.set(k, v),
    removeItem: (k: string) => storeMap.delete(k),
    clear: () => storeMap.clear(),
  };
  (globalThis as any).window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
  (globalThis as any).CustomEvent = class CustomEvent {
    type: string;
    constructor(type: string) { this.type = type; }
  };
}

import { selfHealJournal, sanitizeErrorText, logErrorEntry, checkDailySelfHeal, retryProbeSimulation } from "../src/lib/self-heal";

test("sanitizeErrorText elimină parolele, cheile și tokenurile sensibile", () => {
  const clean = sanitizeErrorText("Eroare la conexiune cu cheia sk-proj-1234567890abcdefghijklmnop și parola mysecret123");
  assert.equal(clean.includes("sk-proj-"), false);
  assert.equal(clean.includes("mysecret123"), false);
  assert.match(clean, /\[SECURE_REDACTED\]/);
});

test("logErrorEntry adaugă în jurnal și grupează corect, fără duplicate imediate", () => {
  selfHealJournal.set([]);
  logErrorEntry("Eroare de rețea la server", "failure");
  logErrorEntry("Eroare de rețea la server", "failure"); // duplicat în 5 minute -> ignorat
  const list = selfHealJournal.get();
  assert.equal(list.length, 1);
  assert.equal(list[0]?.category, "failure");
});

test("checkDailySelfHeal generează propuneri de reparație pentru erori nerezolvate", () => {
  selfHealJournal.set([
    {
      id: "err-1",
      timestamp: new Date().toISOString(),
      text: "Eroare tsc build lipsă export",
      category: "failure",
      groupKey: "eroare tsc build lipsa export",
      resolved: false,
    },
  ]);
  try {
    localStorage.removeItem("ap_self_heal_last_checked_date");
  } catch {}

  checkDailySelfHeal();
  const list = selfHealJournal.get();
  assert.equal(list.length, 1);
  assert.ok(list[0]?.repair);
  assert.equal(list[0]?.repair?.type, "code_jules");
});

test("retryProbeSimulation rulează o simulare de probă fără efecte secundare", () => {
  const res = retryProbeSimulation("Eroare de test");
  assert.equal(res.success, true);
  assert.match(res.before, /Eroare de test/);
  assert.match(res.after, /Simulare probă/);
});
