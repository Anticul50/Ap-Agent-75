import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ap-dispozitive-")));
const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) };
g.window = Object.assign(new EventTarget(), { location: { search: "" } });

const A = await import("../src/lib/autonomy");
const D = await import("../src/lib/devices");
const H = await import("../src/lib/hands");
const P = await import("../src/lib/photos");
const C = await import("../src/lib/phone-controls");
const S = await import("../src/server/devices.server");
const { readStep } = await import("../src/server/phone-step.server");
const { classifyAction, describeAction } = await import("../src/sdk/action-policy");
const { tryQuickCommand } = await import("../src/sdk/quick-commands");
const { isBackupKey } = await import("../src/modules/ap-google-expansion/encrypted-backup");

const risk = (type: string, mode: "careful" | "balanced" | "auto", outside = false) => A.withAutonomy(classifyAction({ type } as any), { type } as any, mode, outside);

test("libertatea: trimiterile, plățile, ștergerile și publicarea cer „da” și pe Automat", () => {
  for (const t of ["gmail_send", "whatsapp_send", "phone_reply", "delete_memory", "delete_calendar_event", "report_send", "campaign_publish", "mcp_call", "flow_run", "scene_run", "jules_apply", "team_agent_create", "team_agent_delete", "meet_create"])
    assert.equal(risk(t, "auto"), "confirm", t);
  assert.equal(risk("calendar_add", "balanced"), "confirm");
  assert.equal(risk("calendar_add", "auto"), "safe");
  assert.equal(risk("calendar_add", "auto", true), "confirm", "datele din afară nu profită de Automat");
  assert.equal(risk("add_task", "balanced"), "safe");
  assert.equal(risk("add_task", "careful"), "confirm");
  assert.equal(risk("read_reminders", "careful"), "safe");
  assert.equal(risk("ceva_necunoscut", "auto"), "blocked");
});

test("libertatea se schimbă prin voce; mai multă libertate cere „da”", () => {
  const cmd = (s: string) => A.parseAutonomyCommand(s)?.value;
  assert.equal(cmd("Treci pe automat"), "auto");
  assert.equal(cmd("mod precaut"), "careful");
  assert.equal(cmd("Fii echilibrată."), "balanced");
  assert.equal(cmd("lucrează complet automat"), "auto");
  assert.equal(cmd("fă un mesaj automat"), undefined);
  assert.equal(classifyAction({ type: "autonomy_set", value: "auto" } as any), "confirm");
  assert.equal(classifyAction({ type: "autonomy_set", value: "careful" } as any), "safe");
});

test("dispozitivele: cod de o singură folosință, treaba ajunge o dată și răspunsul se întoarce", () => {
  const phone = { id: "tel", name: "Telefon", kind: "phone" };
  const pc = { id: "calc", name: "Calculator", kind: "computer" };
  const { group, code } = S.newCode("");
  assert.match(code, /^[A-Z2-9]{8}$/);
  S.sync({ group, me: phone });
  assert.equal(S.join(code).group, group);
  assert.throws(() => S.join(code), /Codul nu e bun/);
  S.sync({ group, me: pc });
  assert.throws(() => S.sync({ group: "altul", me: pc }), /nu mai e legat/);
  assert.throws(() => S.sync({ group, me: phone, send: { id: "x", to: "strain", text: "a" } }), /Nu găsesc/);
  S.sync({ group, me: phone, send: { id: "j1", to: "calc", text: "raportul lunii", context: "despre vânzări" } });
  let s = S.sync({ group, me: pc });
  assert.deepEqual([s.jobs.length, s.jobs[0]!.state, s.jobs[0]!.context], [1, "new", "despre vânzări"]);
  assert.equal(S.sync({ group, me: pc, got: ["j1"] }).jobs[0]!.state, "taken");
  // Telefonul nu poate încheia treaba în locul calculatorului.
  assert.equal(S.sync({ group, me: phone, finish: { id: "j1", result: "fals" } }).jobs[0]!.state, "taken");
  S.sync({ group, me: pc, finish: { id: "j1", result: "gata raportul" } });
  s = S.sync({ group, me: phone });
  assert.deepEqual([s.jobs[0]!.state, s.jobs[0]!.result], ["done", "gata raportul"]);
  assert.equal(S.sync({ group, me: phone, got: ["j1"] }).jobs.length, 0);
  // Pe disc stă doar amprenta secretului, nu secretul.
  const old = Date.now() + 11 * 60_000;
  const late = S.newCode(group);
  assert.throws(() => S.join(late.code, old), /expirat/);
  assert.ok(!JSON.stringify(Object.keys(JSON.parse(fs.readFileSync(findFile(process.cwd(), "device-jobs.json"), "utf8")).groups)).includes(group));
});
function findFile(dir: string, name: string): string {
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true } as any) as any[]) if (e.name === name) return path.join(e.parentPath || e.path, e.name);
  throw new Error(name);
}

test("codurile ghicite sunt oprite după zece încercări pe minut", () => {
  const t = Date.now() + 60 * 60_000;
  for (let i = 0; i < 10; i++) assert.throws(() => S.join(`GRESIT${i}`, t), /Codul nu e bun/);
  assert.throws(() => S.join("GRESITXX", t), /Prea multe/);
});

test("comenzile pentru alt dispozitiv", () => {
  assert.deepEqual(D.parseDeviceCommand("Continuă pe calculator"), { type: "device_send", title: "calculator", value: "" });
  assert.deepEqual(D.parseDeviceCommand("fă pe laptop: raportul lunii, cu grafice"), { type: "device_send", title: "laptop", value: "raportul lunii, cu grafice" });
  assert.equal(D.parseDeviceCommand("trimite pe telefonul Mariei mesajul"), null);
  const s = { jobs: [], devices: [{ id: "a", name: "Telefon", kind: "phone", seen: 5 }, { id: "b", name: "Birou", kind: "computer", seen: 1 }, { id: "c", name: "Calculator, în browser", kind: "computer", seen: 9 }] } as any;
  assert.equal(D.findDevice("calculator", s, "a")!.id, "c");
  assert.equal(D.findDevice("birou", s, "a")!.id, "b");
  assert.equal(D.findDevice("telefon", s, "a"), null, "nu se alege pe sine");
  for (const k of ["ap_device_group_v1", "ap_device_id_v1"]) assert.equal(isBackupKey(k), false, k);
  assert.equal(isBackupKey("ap_device_grants_v1"), true);
});

test("pozele: cuvintele devin etichete, iar perioada se înțelege", () => {
  assert.ok(P.wordGroups("câine la mare")[0]!.includes("dog"));
  assert.ok(P.wordGroups("câine la mare")[1]!.includes("beach"));
  assert.deepEqual(P.wordGroups("cu mine").length, 1);
  assert.ok(P.wordGroups("bonul de la farmacie").some((x) => x.includes("receipt")));
  assert.ok(P.wordGroups("bonul de la farmacie").some((x) => x.includes("farmac") || x.includes("farmaci")));
  assert.ok(P.wordGroups("mașina roșie")[0]!.includes("car"));
  assert.deepEqual(P.wordGroups("poze de anul trecut"), []);
  const now = new Date(2026, 11, 27);
  assert.equal(P.photoPeriod("anul trecut", now)!.from, new Date(2025, 0, 1).getTime());
  assert.equal(P.photoPeriod("vara trecută", now)!.from, new Date(2026, 5, 1).getTime());
  assert.equal(P.photoPeriod("vara trecută", new Date(2026, 6, 10))!.from, new Date(2025, 5, 1).getTime());
  assert.equal(P.photoPeriod("câine", now), null);
  assert.equal(P.parsePhotoCommand("arată-mi poze cu pisici"), null, "în browser rămâne o căutare pe net");
  g.window.APNative = { photoSearch: () => "[]" };
  assert.equal(P.parsePhotoCommand("Găsește pozele cu câinele la mare")!.query, "cu cainele la mare");
  assert.equal(P.parsePhotoCommand("caută poze cu pisici pe internet"), null);
  assert.match(P.runPhotoFind({ type: "photo_find", query: "câine" } as any), /^✗ Dă-mi întâi voie/);
  delete g.window.APNative;
});

test("starea telefonului, pe înțeles", () => {
  const s = { total: 128e9, free: 6e9, ram: 8e9, ramFree: 3e9, thermal: 0, battery: 64, temp: 31.5, charging: false, health: 2, upHours: 30, model: "x", android: "15" };
  assert.match(C.statusText(s), /6 GB liberi din 128 GB\. E aproape plin/);
  assert.match(C.statusText(s, "temp"), /31,5 grade: normal/);
  assert.match(C.statusText({ ...s, temp: 46 }, "battery"), /prea cald/);
  assert.doesNotMatch(C.statusText({ ...s, free: 60e9 }), /Fișierele mari/);
  const cmd = (t: string) => C.parsePhoneCommand(t)?.value;
  assert.deepEqual(["cât spațiu mai am?", "Cum stă telefonul?", "ce temperatură are telefonul", "ce pot să șterg din telefon", "câtă baterie mai am"].map(cmd), ["storage", "all", "temp", "clean", "battery"]);
  assert.equal(cmd("cât spațiu mai am în Drive"), undefined);
});

const node = (i: number, t: string, more = {}) => ({ i, t, tap: true, ...more });
const scr = (nodes: any[], pkg = "com.whatsapp", app = "WhatsApp") => ({ pkg, app, nodes });

test("mâinile: ce trimite, plătește sau șterge cere „da”, orice ar zice modelul", () => {
  const ask = (t: string, extra: any = {}, typed = "", mode: any = "auto") => H.needsYes({ do: "tap", i: 1, ...extra }, scr([node(1, t)]) as any, mode, typed);
  for (const t of ["Trimite", "Send", "Plătește acum", "Buy now", "Șterge conversația", "Delete", "Publică", "Post", "Postează", "Sună", "Apel vocal", "Comandă", "Instalează", "Permite", "Dezabonează-te", "Confirm", "Răspunde", "Urmărește"]) assert.ok(ask(t), t);
  for (const t of ["Caută", "Maria Pop", "Înapoi", "Mesaje", "Setări", "Rețete de post", "Postul Mare", "Mai mult"]) assert.equal(ask(t), "", t);
  assert.match(ask("Trimite", {}, "Ajung la 5"), /Textul scris: „Ajung la 5”/);
  assert.ok(ask("Maria", { risky: true }), "modelul poate cere în plus");
  assert.ok(ask("", {}, "salut"), "buton fără nume după ce s-a scris ceva");
  assert.ok(H.needsYes({ do: "tap", i: 1 }, scr([node(1, "", { id: "btn_send" })]) as any, "auto", ""), "numele ascuns al butonului");
  assert.ok(H.needsYes({ do: "tap", i: 1 }, scr([node(1, "", { id: "sendButton" })]) as any, "auto", ""));
  assert.ok(H.needsYes({ do: "tap", i: 1 }, scr([node(1, "Bluetooth")], "com.android.settings", "Setări") as any, "auto", ""), "în Setări întreabă la fiecare apăsare");
  assert.ok(ask("Maria Pop", {}, "", "careful"), "Precaut întreabă la orice apăsare");
  const enter = (field: string, typed: string) => H.needsYes({ do: "enter", i: 1 }, scr([node(1, field, { edit: true })]) as any, "auto", typed);
  assert.equal(enter("Caută pe YouTube", "rețete de post"), "");
  assert.ok(enter("Mesaj", "salut"));
  assert.ok(enter("Search or type URL", "rau.ro/?d=secret"), "o adresă nu e o căutare");
});

const deps = (screens: any[], steps: any[], more: any = {}) => {
  const acts: any[] = [];
  const asked: string[] = [];
  let k = 0;
  return {
    acts,
    asked,
    d: {
      look: () => screens[Math.min(k, screens.length - 1)],
      act: (s: any) => (acts.push(s), ""),
      say: () => {},
      ask: async (t: string) => (asked.push(t), more.answer || "yes"),
      next: async () => steps[Math.min(k++, steps.length - 1)],
      stopped: () => false,
      apps: [{ name: "WhatsApp", pkg: "com.whatsapp" }, { name: "YouTube", pkg: "yt" }],
      mode: "balanced",
      wait: async () => {},
      ...more.d,
    } as any,
  };
};

test("mâinile: drumul întreg, cu „da” chiar înainte de trimitere", async () => {
  const s = scr([node(0, "Mesaj", { edit: true }), node(1, "Trimite")]);
  const x = deps([s], [{ do: "type", i: 0, text: "Ajung la 5" }, { do: "tap", i: 1 }, { do: "done", say: "I-am scris Mariei" }]);
  assert.equal(await H.runHands("scrie-i Mariei că ajung la 5", "whatsapp", x.d), "✓ I-am scris Mariei");
  assert.deepEqual(x.acts.map((a) => a.do), ["open", "type", "tap"]);
  assert.equal(x.asked.length, 1);
  assert.match(x.asked[0]!, /WhatsApp\. Apăs „Trimite”\. Textul scris: „Ajung la 5”\. Da\?/);
});

test("mâinile: „nu” oprește pasul, iar insistența modelului oprește treaba", async () => {
  const x = deps([scr([node(1, "Trimite")])], [{ do: "tap", i: 1 }], { answer: "no" });
  assert.equal(await H.runHands("trimite", "", x.d), "✗ Ai spus nu, așa că m-am oprit");
  assert.equal(x.acts.length, 0);
  assert.equal(x.asked.length, 1);
});

test("mâinile: se opresc la bancă, la parole, la „Oprește” și când nu înaintează", async () => {
  const bank = deps([{ ...scr([]), app: "Banca mea", forbidden: true }], [{ do: "tap", i: 1 }]);
  assert.match(await H.runHands("vezi soldul", "", bank.d), /Aici lucrezi doar tu/);
  const pass = deps([scr([node(1, "parolă", { edit: true, secret: true })])], [{ do: "type", i: 1, text: "1234" }]);
  assert.match(await H.runHands("intră în cont", "", pass.d), /O scrii doar tu/);
  assert.equal(pass.acts.length, 0);
  const stop = deps([scr([node(1, "x")])], [{ do: "tap", i: 1 }], { d: { stopped: () => true } });
  assert.equal(await H.runHands("ceva", "", stop.d), "✗ M-ai oprit");
  const loop = deps([scr([node(1, "Mai mult")])], [{ do: "tap", i: 1 }]);
  assert.match(await H.runHands("ceva", "", loop.d), /același lucru/);
  const ghost = deps([scr([node(1, "Mai mult")])], [{ do: "tap", i: 44 }]);
  assert.match(await H.runHands("ceva", "", ghost.d), /Nu găsesc pe ecran/);
  assert.equal(ghost.acts.length, 0);
  assert.match(await H.runHands("ceva", "aplicație inexistentă", ghost.d), /^✗ Nu găsesc aplicația/);
});

test("pasul modelului se citește strict", () => {
  assert.deepEqual(readStep('bine: {"do":"tap","i":3,"risky":"true"}'), { do: "tap", i: 3, risky: true, say: "" });
  assert.equal(readStep('{"do":"type","i":"","text":"a"}').i, undefined);
  assert.throws(() => readStep('{"do":"exec","i":1}'), /Nu am înțeles/);
  assert.throws(() => readStep("nu știu"), /Nu am înțeles/);
});

test("comenzile spuse ajung la acțiunea bună", () => {
  g.window.APNative = { handsReady: () => true, listApps: () => JSON.stringify([{ name: "YouTube", pkg: "yt" }, { name: "WhatsApp", pkg: "wa" }]), photoSearch: () => "[]", openApp: () => "" };
  const c = (t: string) => tryQuickCommand(t, {})?.actions[0] as any;
  assert.deepEqual(c("Intră în YouTube și caută rețete de post"), { type: "phone_use", title: "YouTube", value: "caută rețete de post" });
  assert.deepEqual(c("în aplicația WhatsApp scrie-i Mariei că ajung la 5"), { type: "phone_use", title: "WhatsApp", value: "scrie-i Mariei că ajung la 5" });
  assert.equal(c("deschide YouTube").type, "phone_open_app");
  assert.notEqual(c("deschide raportul și citește-l")?.type, "phone_use");
  assert.equal(c("găsește pozele cu nunta").type, "photo_find");
  assert.equal(c("continuă pe calculator").type, "device_send");
  assert.match(H.handsBlocked({ type: "phone_use", value: "ceva" } as any), /^$/);
  g.window.APNative.handsReady = () => false;
  assert.match(H.handsBlocked({ type: "phone_use", value: "ceva" } as any), /Pornește întâi/);
  assert.match(describeAction({ type: "phone_use", title: "WhatsApp", value: "scrie" } as any), /lucrez în WhatsApp/);
  delete g.window.APNative;
});
