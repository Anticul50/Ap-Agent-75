import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
g.window = Object.assign(new EventTarget(), { localStorage: g.localStorage, location: { search: "", origin: "https://x.ro" } });

const U = await import("../src/lib/ui-prefs");
const T = await import("../src/lib/taught-tasks");
const D = await import("../src/lib/discussion");
const V = await import("../src/lib/video");
const VS = await import("../src/server/video-search.server");
const Q = await import("../src/sdk/quick-commands");
const { classifyAction } = await import("../src/sdk/action-policy");
const { createAuraActionGuard } = (await import("../src/lib/aura-google-tools")) as any;
beforeEach(() => {
  store.clear();
  T.endLesson(false);
});

const MENU = [{ view: "home", label: "Acasă" }, { view: "projects", label: "Proiecte" }, { view: "meetings", label: "Întâlniri" }, { view: "tenders", label: "Licitații" }, { view: "team", label: "Echipa AP" }];
const quick = (t: string) => Q.tryQuickCommand(t, {})?.actions[0];

test("aspectul se schimbă prin vorbă, cu limite și cu răspuns cinstit", () => {
  const c = (t: string) => { const a = U.parseUiCommand(t); return a && `${a.title}:${a.value}`; };
  for (const [t, want] of [["Fă textul mai mare!", "text:up"], ["micșorează scrisul", "text:down"], ["text la 150%", "text:150"], ["contrast mare", "contrast:on"], ["contrast normal", "contrast:off"], ["pune tema deschisă", "light:on"], ["modul întunecat", "light:off"], ["oprește animațiile", "calm:on"], ["butoane mai mari", "big:on"], ["ascunde Proiecte din meniu", "menu_hide:proiecte"], ["arată proiectele în meniu", "menu_show:proiectele"], ["pornește cu Întâlniri", "start:intalniri"], ["arată tot meniul", "menu_all:on"]] as const) assert.equal(c(t), want, t);
  for (const t of ["scrie un text mai mare despre contrast", "ce e un contrast mare?", "pornește cronometrul", "arată sarcinile"]) assert.equal(c(t), null, t);
  assert.equal(U.runUiAction({ type: "ui_set", title: "text", value: "up" }, MENU), "✓ Textul e la 120%");
  assert.equal(U.runUiAction({ type: "ui_set", title: "text", value: "900" }, MENU), "✓ Textul e la 200%");
  assert.match(U.runUiAction({ type: "ui_set", title: "text", value: "up" }, MENU), /^✗ .*limita/);
  assert.match(U.runUiAction({ type: "ui_set", title: "menu_hide", value: "proiectele" }, MENU), /^✓ Am ascuns Proiecte/);
  assert.deepEqual(U.readUi().hidden, ["projects"]);
  assert.match(U.runUiAction({ type: "ui_set", title: "menu_hide", value: "acasa" }, MENU), /^✗/);
  assert.match(U.runUiAction({ type: "ui_set", title: "menu_hide", value: "vremea" }, MENU), /^✗ Nu găsesc/);
  U.runUiAction({ type: "ui_set", title: "start", value: "intalniri" }, MENU);
  assert.equal(U.readUi().start, "meetings");
  U.runUiAction({ type: "ui_set", title: "reset", value: "on" }, MENU);
  assert.deepEqual([U.readUi().scale, U.readUi().hidden, U.readUi().start], [100, [], "home"]);
  assert.equal(quick("fă textul mai mare")?.type, "ui_set");
});

test("numele secțiunilor pentru aspect sunt cele din meniu", () => {
  const app = fs.readFileSync("src/App.tsx", "utf8");
  const rows = (from: string) => [...app.slice(app.indexOf(from), app.indexOf("];", app.indexOf(from))).matchAll(/view: "(\w+)", label: "([^"]+)"/g)].map((m) => `${m[1]}=${m[2]}`);
  assert.deepEqual(rows("const MENU_NAMES = ["), rows("const MENU: Array<"));
});

test("treaba învățată păstrează acțiunile repetabile și întrebarea pentru rest", () => {
  assert.deepEqual(quick("Învață o treabă: raportul de dimineață"), { type: "teach_start", title: "raportul de dimineață" });
  assert.equal(quick("gata"), undefined);
  T.startLesson("raportul de dimineață");
  T.noteMessage("mărește volumul");
  T.noteActions([{ type: "phone_volume", value: "60" }], "schimb volumul");
  T.noteMessage("caută în Drive contractul"); // citire: se ține minte întrebarea
  T.noteActions([{ type: "drive_find" as any, query: "contract" }], "caut în Drive");
  T.noteMessage("amintește-mi mâine la 9 de facturi"); // dată fixă: ținem minte vorbele
  T.noteActions([{ type: "add_reminder", title: "facturi", remindAt: "2026-12-28T09:00" } as any], "memento");
  T.noteView("tools", "Instrumente");
  T.noteView("team", "Echipa AP");
  assert.deepEqual(quick("Gata."), { type: "teach_stop", value: "save" });
  assert.match(T.endLesson(true), /^✓ Am învățat „raportul de dimineață” \(4 pași\)/);
  assert.deepEqual(T.taughtTasks.get()[0]!.steps.map((s) => s.kind), ["do", "say", "say", "view"]);
  assert.deepEqual(quick("Fă raportul de dimineață"), { type: "teach_run", title: "raportul de dimineață" });
  assert.deepEqual(quick("raportul de dimineață"), { type: "teach_run", title: "raportul de dimineață" });
  assert.notEqual(quick("fă raportul de seară")?.type, "teach_run");
  T.startLesson("goală");
  assert.match(T.endLesson(true), /^✗ Nu am văzut niciun pas/);
});

test("Aura răspunde doar când e chemată pe nume", () => {
  for (const [t, want] of [
    ["Aura, cât costă o rampă?", "cât costă o rampă?"],
    ["Bine. Aura, notează să sun la Ion.", "notează să sun la Ion."],
    ["Hei Aura ce zici", "ce zici"],
    ["Deci mergem marți. Ce zici, Aura?", "Ce zici?"],
    ["Aura?", ""],
    ["Avea o aură de mister.", null],
    ["Ne vedem mâine la birou.", null],
    ["Șapte țări și Aura e plecată", null],
  ] as const) assert.equal(D.calledWith(t), want, t);
  const long = Array.from({ length: 100 }, (_, i) => ({ at: i, text: `replica ${i} ${"x".repeat(100)}` }));
  const c = D.discussionContext(long, 1000);
  assert.ok(c.length <= 1000 && c.endsWith(long[99]!.text) && !c.includes("replica 5 "));
  assert.equal(D.parseDiscussionCommand("Ascultă discuția"), "start");
  assert.equal(D.parseDiscussionCommand("oprește ascultarea"), "stop");
  assert.equal(D.parseDiscussionCommand("ascultă muzica"), null);
});

test("datele citite din afară nu pot porni ascultarea și nici o treabă învățată", () => {
  const guard = createAuraActionGuard();
  const out = guard.filterActions([{ type: "discussion", value: "start" }, { type: "teach_run", title: "x" }, { type: "add_task", title: "ok" }], { fromInternalData: true, isVoice: false, forceRepeat: false });
  assert.deepEqual(out.allowed.map((a: any) => a.type), ["add_task"]);
  assert.equal(classifyAction({ type: "video_play" }), "safe");
});

test("videouri: comanda, linkul și căutarea fără cheie, doar cu videouri care există", async () => {
  assert.deepEqual(quick("Pune un video cu rețete de pâine"), { type: "video_play", query: "retete de paine" });
  assert.equal(quick("https://www.youtube.com/watch?app=x&v=dQw4w9WgXcQ")?.query, "https://youtu.be/dQw4w9WgXcQ");
  assert.equal(V.parseVideoCommand("pune o sarcină nouă"), null);
  assert.equal(V.parseVideoCommand("închide videoul"), null); // nu e niciunul deschis
  assert.match(V.videoCommand("pause"), /^✗/);
  const meta = async (id: string) => {
    if (id === "bbbbbbbbbbb") throw new Error("privat");
    return { videoId: id, title: `T ${id[0]}`, authorName: "Canal" } as any;
  };
  const deps = { api: async () => ({ configured: false, items: [] }), web: async () => [{ url: "https://www.youtube.com/watch?v=aaaaaaaaaaa" }, { url: "https://youtu.be/bbbbbbbbbbb" }, { url: "https://alt.ro/x" }, { url: "https://www.youtube.com/watch?v=aaaaaaaaaaa&t=3" }], meta };
  assert.deepEqual(await VS.searchVideos("pâine", deps as any), [{ id: "aaaaaaaaaaa", title: "T a", channel: "Canal" }]);
  await assert.rejects(VS.searchVideos("https://youtu.be/bbbbbbbbbbb", deps as any), /nu e public/);
});
