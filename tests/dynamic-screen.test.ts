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

import { validateScreenSpec, buildScreenForQuery, loadSavedScreens, saveSavedScreens } from "../src/lib/dynamic-screen";

test("validateScreenSpec acceptă JSON valid și respinge HTML/cod sau componente nepermise", () => {
  const validSpec = {
    title: "Test Ecran",
    source: "Sarcini",
    components: [
      { type: "title", value: "Titlu secțiune" },
      { type: "big_number", label: "Total", value: 10 },
    ],
  };

  const resValid = validateScreenSpec(validSpec);
  assert.equal(resValid.valid, true);
  assert.equal(resValid.spec?.title, "Test Ecran");

  const invalidHtmlSpec = {
    title: "Hacking Ecran",
    components: [
      { type: "text", value: "<script>alert(1)</script>" },
    ],
  };

  const resInvalid = validateScreenSpec(invalidHtmlSpec);
  assert.equal(resInvalid.valid, false);
});

test("buildScreenForQuery generează ecranul pe baza datelor reale", () => {
  const tasks = [{ title: "Cumpără lapte", completed: false }];
  const reminders = [{ title: "Apel urgent", time: "14:00" }];
  const things = [{ name: "Centrală", location: "Hol" }];

  const screen = buildScreenForQuery("arată-mi ziua de azi", tasks, reminders, things);
  assert.equal(screen.title, "Ziua de azi - Sinteză");
  assert.ok(screen.components.length > 0);
});

test("loadSavedScreens și saveSavedScreens stochează și păstrează ecranul", () => {
  const spec = {
    title: "Ecran păstrat",
    source: "Test",
    timestamp: "Azi",
    components: [{ type: "text" as const, value: "Salut" }],
  };

  saveSavedScreens([spec]);
  const loaded = loadSavedScreens();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0]?.title, "Ecran păstrat");
});
