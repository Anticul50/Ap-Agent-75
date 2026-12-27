import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = {
  get length() {
    return store.size;
  },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
g.window = Object.assign(new EventTarget(), {
  localStorage: g.localStorage,
  location: { search: "", origin: "https://x.ro" },
});

const H = await import("../src/lib/haptics");
const L = await import("../src/lib/lock-replies");
const Hands = await import("../src/lib/hands");

let originalNavigatorDescriptor: PropertyDescriptor | undefined;

function setNavigatorVibrate(fn: ((pattern: number | number[]) => boolean) | undefined) {
  if (!originalNavigatorDescriptor) {
    originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  }
  const nav = fn ? { vibrate: fn } : {};
  Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true, writable: true });
}

beforeEach(() => {
  store.clear();
  // Orele de liniște standard pentru teste deterministe.
  store.set("ap_bg_listen_v1", JSON.stringify({ enabled: false, quietFrom: "23:00", quietTo: "07:00" }));
  delete g.window.APNative;
  delete g.document;
  setNavigatorVibrate(undefined);
  H.hapticsStore.set([]);
  H.resetHapticDedupe();
});

test("toate cele 6 modele standard și cele 5 modele personale sunt distincte și nenule", () => {
  assert.equal(H.HAPTIC_MODELS.length, 6);
  assert.deepEqual(
    H.HAPTIC_MODELS.map((m) => m.kind),
    ["yes", "no", "urgent", "confirm", "message", "done"]
  );
  assert.equal(H.VIP_PATTERNS.length, 5);
  const all = [
    ...H.HAPTIC_MODELS.map((m) => m.timings.join(",")),
    ...H.VIP_PATTERNS.map((v) => v.timings.join(",")),
  ];
  assert.equal(new Set(all).size, all.length, "Fiecare model de vibrație trebuie să fie ușor de deosebit și unic");
  for (const m of [...H.HAPTIC_MODELS, ...H.VIP_PATTERNS]) {
    assert.ok(m.timings.length >= 1 && m.timings.every((ms) => ms > 0));
  }
});

test("implicit vibrațiile sunt oprite; butonul Încearcă funcționează și spune clar când browserul nu suportă vibrații", () => {
  const def = H.readHaptics();
  assert.equal(def.enabled, false);
  assert.equal(def.intensity, "medium");
  assert.deepEqual(def.people, []);
  assert.equal(H.hapticsSupported(), false);

  const disabledRes = H.vibrateHaptic("yes", { now: new Date(2026, 5, 10, 14, 0) });
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.skipped, "disabled");

  const noSupport = H.previewHaptic("confirm");
  assert.equal(noSupport.ok, false);
  assert.equal(noSupport.channel, "none");
  assert.match(noSupport.reason, /nu suportă vibrații/i);

  const calls: number[][] = [];
  setNavigatorVibrate((p) => {
    calls.push(Array.isArray(p) ? p : [p]);
    return true;
  });
  assert.equal(H.hapticsSupported(), true);
  const okPreview = H.previewHaptic("confirm", "high");
  assert.equal(okPreview.ok, true);
  assert.equal(okPreview.channel, "web");
  assert.equal(calls.length, 1);
  assert.ok(calls[0]![2]! > H.getHapticModel("confirm").timings[2]!, "Intensitatea puternică prelungește bătăile în browser");
});

test("respectă orele de liniște pentru toate modelele, cu excepția semnalului urgent", () => {
  H.saveHaptics({ enabled: true, intensity: "medium" });
  const calls: number[][] = [];
  setNavigatorVibrate((p) => {
    calls.push(Array.isArray(p) ? p : [p]);
    return true;
  });

  const night = new Date(2026, 5, 10, 2, 30); // în intervalul 23:00–07:00
  const day = new Date(2026, 5, 10, 14, 30);

  for (const kind of ["yes", "no", "confirm", "message", "done"] as const) {
    H.resetHapticDedupe();
    const r = H.vibrateHaptic(kind, { now: night });
    assert.equal(r.ok, false, `${kind} nu trebuie să vibreze în orele de liniște`);
    assert.equal(r.skipped, "quiet");
  }
  assert.equal(calls.length, 0);

  // Semnalul urgent trece și peste orele de liniște!
  const urgentNight = H.vibrateHaptic("urgent", { now: night });
  assert.equal(urgentNight.ok, true);
  assert.equal(calls.length, 1);

  // În afara orelor de liniște vibrează normal.
  H.resetHapticDedupe();
  const doneDay = H.vibrateHaptic("done", { now: day });
  assert.equal(doneDay.ok, true);
  assert.equal(calls.length, 2);
});

test("mementourile ajunse la oră folosesc modelul urgent (trec și peste orele de liniște) și sunt legate în App.tsx", () => {
  H.saveHaptics({ enabled: true, intensity: "medium" });
  const payloads: Array<{ timings: number[]; amplitudes: number[] }> = [];
  g.window.APNative = {
    vibrate: (json: string) => {
      payloads.push(JSON.parse(json));
      return "";
    },
  };
  const night = new Date(2026, 5, 10, 3, 15); // ore de liniște 23:00–07:00
  const res = H.vibrateDueReminder("rem-42", { now: night });
  assert.equal(res.ok, true);
  assert.equal(res.channel, "android");
  assert.deepEqual(payloads[0]!.timings, [0, ...H.getHapticModel("urgent").timings]);

  // Același memento în fereastra scurtă nu vibrează de două ori.
  const dup = H.vibrateDueReminder("rem-42", { now: new Date(night.getTime() + 100) });
  assert.equal(dup.ok, false);
  assert.equal(dup.skipped, "duplicate");

  // Verificăm legarea în App.tsx (atât pentru mementourile locale din checkDue, cât și pentru cele venite de pe server).
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
  assert.match(appSrc, /for \(const ev of remDueEvents\) \{\s*vibrateDueReminder\(ev\.alertId\);/);
  assert.match(appSrc, /const dueBgReminder = freshUnread\.find\(\(item\) => item\.kind === "reminder"\);\s*if \(dueBgReminder\) \{\s*vibrateDueReminder\(dueBgReminder\.id\);/);
});

test("cel mult 5 persoane alese, cu model personal recunoscut la mesaje", () => {
  H.saveHaptics({ enabled: true });
  const addedIds: string[] = [];
  for (const [name, pattern] of [
    ["Maria Pop", "p1"],
    ["Ion", "p2"],
    ["Ana-Maria", "p3"],
    ["Dan", "p4"],
    ["Elena", "p5"],
  ] as const) {
    const res = H.addVipPerson(name, pattern);
    assert.equal(res.ok, true);
    addedIds.push(res.person!.id);
  }
  assert.equal(H.readHaptics().people.length, 5);
  const sixth = H.addVipPerson("Radu");
  assert.equal(sixth.ok, false);
  assert.match(sixth.error || "", /cel mult 5/);

  // Ștergere și verificare duplicat fără diacritice
  H.removeVipPerson(addedIds[4]!);
  assert.equal(H.readHaptics().people.length, 4);
  const dup = H.addVipPerson("maria pop");
  assert.equal(dup.ok, false);
  const withDiacritics = H.addVipPerson("Ștefan", "p5");
  assert.equal(withDiacritics.ok, true);

  const sent: string[] = [];
  g.window.APNative = {
    vibrate: (json: string) => {
      sent.push(json);
      return "";
    },
  };
  const day = new Date(2026, 5, 10, 15, 0);

  const mariaRes = H.vibrateForMessage("Maria Pop (2 mesaje)", { now: day });
  assert.equal(mariaRes.ok, true);
  assert.equal(mariaRes.channel, "android");
  assert.equal(mariaRes.matchedPerson?.name, "Maria Pop");
  const mariaPayload = JSON.parse(sent[0]!);
  assert.deepEqual(mariaPayload.timings, [0, ...H.getVipPattern("p1").timings]);
  assert.equal(mariaPayload.amplitudes[1], 175); // intensitate medie

  H.resetHapticDedupe();
  const otherRes = H.vibrateForMessage("Curier Fan", { now: day });
  assert.equal(otherRes.ok, true);
  assert.equal(otherRes.matchedPerson, null);
  const otherPayload = JSON.parse(sent[1]!);
  assert.deepEqual(otherPayload.timings, [0, ...H.getHapticModel("message").timings]);

  // Intensitate scăzută vs puternică pe Android
  H.saveHaptics({ intensity: "low" });
  H.resetHapticDedupe();
  H.vibrateHaptic("yes", { now: day });
  const lowAmp = JSON.parse(sent[2]!).amplitudes[1];
  H.saveHaptics({ intensity: "high" });
  H.resetHapticDedupe();
  H.vibrateHaptic("yes", { now: day });
  const highAmp = JSON.parse(sent[3]!).amplitudes[1];
  assert.ok(lowAmp < 175 && highAmp === 255);
});

test("notifyIfAway și finalul lucrului în alte aplicații (hands.ts) declanșează vibrația potrivită", async () => {
  // Dezactivăm orele de liniște pentru a testa indiferent de ora ceasului sistemului
  store.set("ap_bg_listen_v1", JSON.stringify({ enabled: false, quietFrom: "", quietTo: "" }));
  H.saveHaptics({ enabled: true, intensity: "medium" });

  const lockCalls: string[] = [];
  const vibCalls: Array<{ timings: number[]; amplitudes: number[] }> = [];
  g.window.APNative = {
    lockNotify: (kind: string, id: string) => lockCalls.push(`${kind}:${id}`),
    vibrate: (json: string) => {
      vibCalls.push(JSON.parse(json));
      return "";
    },
  };

  // notifyIfAway: doar când aplicația e ascunsă
  g.document = { visibilityState: "visible" };
  L.notifyIfAway("confirm", "c1", "Aura", "Trimit?");
  assert.equal(lockCalls.length, 0);
  assert.equal(vibCalls.length, 0);

  g.document = { visibilityState: "hidden" };
  L.notifyIfAway("confirm", "c1", "Aura", "Trimit?");
  assert.deepEqual(lockCalls, ["confirm:c1"]);
  assert.deepEqual(vibCalls[0]!.timings, [0, ...H.getHapticModel("confirm").timings]);

  H.resetHapticDedupe();
  L.notifyIfAway("answer", "a1", "Aura", "Gata");
  assert.deepEqual(vibCalls[1]!.timings, [0, ...H.getHapticModel("done").timings]);

  // hands.ts: confirmare la ask + done la final ✓
  vibCalls.length = 0;
  H.resetHapticDedupe();
  let stepNo = 0;
  const outOk = await Hands.runHands("Trimite mesaj", "", {
    look: () => ({ pkg: "com.whatsapp", app: "WhatsApp", nodes: [{ i: 1, t: "Trimite", tap: true }] }),
    act: () => "",
    say: () => {},
    ask: async () => "yes",
    next: async () => (stepNo++ === 0 ? { do: "tap", i: 1 } : { do: "done", say: "Am trimis" }),
    stopped: () => false,
    apps: [],
    mode: "balanced",
    wait: async () => {},
  });
  assert.equal(outOk, "✓ Am trimis");
  assert.equal(vibCalls.length, 2);
  assert.deepEqual(vibCalls[0]!.timings, [0, ...H.getHapticModel("confirm").timings]);
  assert.deepEqual(vibCalls[1]!.timings, [0, ...H.getHapticModel("done").timings]);

  // hands.ts: la eșec (✗ fără oprire manuală) -> modelul „no”
  vibCalls.length = 0;
  H.resetHapticDedupe();
  const outFail = await Hands.runHands("Ceva", "", {
    look: () => ({ pkg: "com.bank", app: "Banca", nodes: [], forbidden: true }),
    act: () => "",
    say: () => {},
    ask: async () => "no",
    next: async () => ({ do: "done" }),
    stopped: () => false,
    apps: [],
    mode: "balanced",
    wait: async () => {},
  });
  assert.match(outFail, /^✗/);
  assert.equal(vibCalls.length, 1);
  assert.deepEqual(vibCalls[0]!.timings, [0, ...H.getHapticModel("no").timings]);
});

test("contracte Android, native-bridge, App.tsx și AppearancePanel", () => {
  const root = process.cwd();
  const manifest = fs.readFileSync(path.join(root, "apps/android/app/src/main/AndroidManifest.xml"), "utf8");
  assert.match(manifest, /android\.permission\.VIBRATE/);

  const bridge = fs.readFileSync(path.join(root, "apps/android/app/src/main/java/ro/accesspower/agent/ApBridge.java"), "utf8");
  assert.match(bridge, /public String vibrate\(String patternJson\)/);
  assert.match(bridge, /VibrationEffect\.createWaveform/);
  assert.match(bridge, /VibratorManager/);

  const nativeBridge = fs.readFileSync(path.join(root, "src/platform/native-bridge.ts"), "utf8");
  assert.match(nativeBridge, /vibrate\?\(patternJson: string\): string;/);

  const panel = fs.readFileSync(path.join(root, "src/components/AppearancePanel.tsx"), "utf8");
  assert.match(panel, /Răspuns prin vibrații/);
  assert.match(panel, /Pornește răspunsul prin vibrații/);
  assert.match(panel, /Încearcă/);
  assert.match(panel, /MAX_VIP_PEOPLE/);

  const app = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");
  assert.match(app, /vibrateHaptic\("confirm"/);
  assert.match(app, /ev\.type === "notification"/);
  assert.match(app, /vibrateForMessage/);
  assert.match(app, /vibrateDueReminder/);
});
