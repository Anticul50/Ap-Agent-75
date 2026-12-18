/** Nivelul Reflex: calcule, date și contorul gratuit/cloud. */
import test from "node:test";
import assert from "node:assert/strict";
import { tryQuickCommand } from "../src/sdk/quick-commands";
import { tryCalc, tryDate } from "../src/sdk/reflex-math";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.!?]+$/g, "").trim();
const calc = (s: string) => tryCalc(fold(s))?.reply ?? null;

test("Calcule: procente, înmulțire, împărțire, numere românești", () => {
  assert.equal(calc("Cât face 15% din 240?"), "Face 36.");
  assert.equal(calc("cât face 15 la sută din 240"), "Face 36.");
  assert.equal(calc("cât e 12 ori 7"), "Face 84.");
  assert.equal(calc("cât face 1.200 împărțit la 3 plus 50"), "Face 450.");
  assert.equal(calc("calculează 19,5 înmulțit cu 2"), "Face 39.");
  assert.equal(calc("cât face 10 / 4"), "Face 2,5.");
});

test("Calcule: ce nu e calcul curat merge la model", () => {
  assert.equal(calc("cât face o pizza"), null);
  assert.equal(calc("cât e 5"), null);
  assert.equal(calc("cât costă 100 lei pe lună la Netflix"), null);
  assert.equal(calc("cât e ceasul"), null);
});

test("Date: mâine, poimâine, zile până la o dată", () => {
  const now = new Date(2026, 11, 18, 21, 0); // vineri 18 decembrie 2026
  assert.equal(tryDate(fold("Ce dată e mâine?"), now), "Mâine e sâmbătă, 19 decembrie 2026.");
  assert.equal(tryDate(fold("ce zi e poimâine"), now), "Poimâine e duminică, 20 decembrie 2026.");
  assert.equal(tryDate(fold("câte zile mai sunt până la Crăciun"), now), "Până la Crăciun mai sunt 7 zile (vineri).");
  assert.equal(tryDate(fold("câte zile mai sunt până la 1 martie"), now), "Până la 1 martie mai sunt 73 de zile (luni).");
  assert.equal(tryDate(fold("câte zile mai sunt până la revelion"), now), "Până la Anul Nou mai sunt 14 zile (vineri).");
  assert.equal(tryDate(fold("câte zile mai sunt până la 18 decembrie"), now), "18 decembrie e azi.");
  assert.equal(tryDate(fold("câte zile până la nunta lui Andrei"), now), null);
});

test("Comenzile rapide includ calculele și datele (cost 0)", () => {
  const now = new Date(2026, 11, 18, 21, 0);
  assert.equal(tryQuickCommand("Cât face 20% din 500?", { now })?.command, "calcul");
  assert.equal(tryQuickCommand("Ce dată e mâine?", { now })?.command, "dată");
  assert.equal(tryQuickCommand("Cât e ceasul?", { now })?.command, "ora");
  assert.equal(tryQuickCommand("Scrie-mi un e-mail către Ana", { now }), null);
});

test("Contorul gratuit/cloud: procentul corect, pe zile", async () => {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) };
  (globalThis as any).window = { dispatchEvent: () => true };
  (globalThis as any).CustomEvent = class { constructor(public type: string) {} };
  const r = await import("../src/lib/reflex-stats");
  r.recordAnswer("gratuit");
  r.recordAnswer("gratuit");
  r.recordAnswer("local");
  r.recordAnswer("cloud");
  const s = r.reflexSummary(1);
  assert.equal(s.total, 4);
  assert.equal(s.freePct, 75);
  assert.equal(s.cloud, 1);
});
