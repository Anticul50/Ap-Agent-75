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

import {
  loadThingsLocal,
  saveThingsLocal,
  recognizeThing,
  thingsSnapshot,
  parseThingVoiceCommand,
  queryThingLastAction,
  queryExpiringWarranties,
  syncThingReminders,
  deleteThingReminders,
  type ThingRecord,
} from "../src/lib/things";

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

test("thingsSnapshot formatează corect catalogul salvat", () => {
  const things: ThingRecord[] = [
    {
      id: "t-snap-1",
      name: "Frigider",
      photos: [],
      serial: "FRG-5544",
      model: "NoFrost",
      location: "Bucătărie",
      warranty: "2029-01-01",
      nextCheck: "2028-01-01",
      history: [],
      updatedAt: new Date().toISOString(),
    },
  ];
  saveThingsLocal(things);
  const snap = thingsSnapshot();
  assert.match(snap, /LUCRURILE MELE ÎNREGISTRATE/);
  assert.match(snap, /Frigider/);
  assert.match(snap, /FRG-5544/);
  assert.match(snap, /Bucătărie/);
});

test("parseThingVoiceCommand recunoaște interogările de istoric și garanții", () => {
  const things: ThingRecord[] = [
    {
      id: "t-vc-1",
      name: "Filtru apă",
      photos: [],
      history: [{ date: "2026-10-15", action: "Schimbat cartuș", actor: "Ion", cost: 120 }],
      warranty: "2027-10-15",
      updatedAt: new Date().toISOString(),
    },
  ];
  saveThingsLocal(things);

  // Când am schimbat
  const res1 = parseThingVoiceCommand("când am schimbat ultima dată filtru apă?");
  assert.ok(res1);
  assert.match(res1.reply, /Schimbat cartuș/);
  assert.match(res1.reply, /120 lei/);

  // Garanții
  const res2 = parseThingVoiceCommand("ce garanții expiră?");
  assert.ok(res2);
  assert.match(res2.reply, /Filtru apă/);
  assert.match(res2.reply, /2027-10-15/);

  // Ce e asta cu identificator
  const res3 = parseThingVoiceCommand("ce e asta? ap-thing:t-vc-1");
  assert.ok(res3);
  assert.match(res3.reply, /Recunoscut sigur prin codul QR/);
});

test("syncThingReminders și deleteThingReminders conectează și curăță mementourile", () => {
  const thing: ThingRecord = {
    id: "th-rem-1",
    name: "Aparatul de aer condiționat",
    photos: [],
    warranty: "2028-05-20",
    nextCheck: "2027-05-20",
    history: [],
    updatedAt: new Date().toISOString(),
  };

  localStorage.removeItem("ap_agent_reminders");
  const count = syncThingReminders(thing);
  assert.equal(count, 2);

  const rawStored = localStorage.getItem("ap_agent_reminders");
  assert.ok(rawStored);
  const parsed = JSON.parse(rawStored);
  assert.equal(parsed.length, 2);
  assert.ok(parsed.some((r: any) => r.title.includes("Expiră garanția") && r.remindAt.includes("2028-05-20")));
  assert.ok(parsed.some((r: any) => r.title.includes("Verificare scadentă") && r.remindAt.includes("2027-05-20")));

  // Ștergere mementouri asociate
  const removed = deleteThingReminders(thing);
  assert.equal(removed, 2);
  const afterDelete = JSON.parse(localStorage.getItem("ap_agent_reminders") || "[]");
  assert.equal(afterDelete.length, 0);
});
