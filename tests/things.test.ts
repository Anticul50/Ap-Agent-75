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

import { loadThingsLocal, saveThingsLocal, recognizeThing, type ThingRecord } from "../src/lib/things";

test("loadThingsLocal și saveThingsLocal salvează și încarcă corect", () => {
  const testThings: ThingRecord[] = [
    {
      id: "thing-123",
      name: "Centrala termică",
      photos: [],
      serial: "SER-9988",
      model: "Buderus 24kW",
      location: "Hol tehnic",
      history: [{ date: "2026-12-27", action: "Revizie", actor: "Mihai", cost: 250 }],
      warranty: "2028-12-27",
      nextCheck: "2027-06-01",
      updatedAt: new Date().toISOString(),
    },
  ];

  saveThingsLocal(testThings);
  const loaded = loadThingsLocal();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0]?.name, "Centrala termică");
  assert.equal(loaded[0]?.serial, "SER-9988");
});

test("recognizeThing recunoaște corect după QR, serie și AI guess", () => {
  const things: ThingRecord[] = [
    {
      id: "t-1",
      name: "Filtru aer",
      photos: [],
      serial: "FLT-100",
      model: "Hepaa",
      history: [],
      updatedAt: new Date().toISOString(),
    },
  ];

  // 1) QR match
  const rQr = recognizeThing(things, "ap-thing:t-1");
  assert.equal(rQr.matchType, "qr");
  assert.equal(rQr.thing?.id, "t-1");

  // 2) Serial match
  const rSerial = recognizeThing(things, "Am găsit seria FLT-100 pe etichetă", "FLT-100");
  assert.equal(rSerial.matchType, "serial");
  assert.equal(rSerial.thing?.name, "Filtru aer");

  // 3) AI guess
  const rGuess = recognizeThing(things, "Asta este un filtru aer pentru camera de zi");
  assert.equal(rGuess.matchType, "ai_guess");
  assert.match(rGuess.confidenceText, /Pare a fi/);

  // 4) Not found
  const rNone = recognizeThing(things, "ceva necunoscut complet");
  assert.equal(rNone.thing, null);
  assert.equal(rNone.matchType, "none");
});
