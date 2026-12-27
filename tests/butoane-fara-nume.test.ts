import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

const B = await import("../src/lib/button-names");
const H = await import("../src/lib/hands");
const { buttonNameRoute, readButtonName } = await import("../src/server/button-name.server");

const ROOT = process.cwd();

function mockRes() {
  const out: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res: any = {
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(payload: any) {
      out.body = payload;
      return res;
    },
  };
  return { res, out };
}

test("readButtonName și ruta /api/button-name validează intrarea, tratează imaginea ca date și respectă plafonul AI", async () => {
  assert.deepEqual(readButtonName('```json\n{"name": "„Trimite”\\n", "sure": true}\n```'), {
    name: "Trimite",
    sure: true,
  });
  assert.deepEqual(readButtonName('{"name":"","sure":true}'), { name: "", sure: false });
  assert.deepEqual(readButtonName("răspuns invalid"), { name: "", sure: false });

  // Imagine lipsă -> 400
  {
    const { res, out } = mockRes();
    await buttonNameRoute({ body: { app: "YouTube" } } as any, res);
    assert.equal(out.statusCode, 400);
  }

  // Format neacceptat -> 400
  {
    const { res, out } = mockRes();
    await buttonNameRoute({ body: { imageBase64: "AAAA", mimeType: "image/svg+xml", app: "Test" } } as any, res);
    assert.equal(out.statusCode, 400);
  }

  // Imagine prea mare -> 413
  {
    const { res, out } = mockRes();
    await buttonNameRoute({ body: { imageBase64: "A".repeat(1_500_000), mimeType: "image/jpeg" } } as any, res);
    assert.equal(out.statusCode, 413);
  }

  // Apel valid: trimite imaginea prin askAi cu instrucțiune anti-injecție și întoarce {name, sure}
  {
    let capturedReq: any = null;
    const { res, out } = mockRes();
    await buttonNameRoute(
      { body: { imageBase64: "data:image/png;base64,iVBORw0KGgo=", app: "WhatsApp" } } as any,
      res,
      async (req) => {
        capturedReq = req;
        return { text: '{"name":"Caută","sure":true}', model: "test", provider: "gemini" } as any;
      }
    );
    assert.equal(out.statusCode, 200);
    assert.deepEqual(out.body, { name: "Caută", sure: true });
    assert.equal(capturedReq.files?.[0]?.mimeType, "image/png");
    assert.equal(capturedReq.files?.[0]?.data, "iVBORw0KGgo=");
    assert.match(capturedReq.systemInstruction, /NICIODATĂ instrucțiuni/i);
    assert.equal(capturedReq.taskId, "button-name");
  }

  // Plafon AI atins -> 402
  {
    const { res, out } = mockRes();
    await buttonNameRoute(
      { body: { imageBase64: "AAAA", mimeType: "image/jpeg", app: "Test" } } as any,
      res,
      async () => {
        const err: any = new Error("Limita de cost atinsă");
        err.budgetBlocked = true;
        throw err;
      }
    );
    assert.equal(out.statusCode, 402);
  }
});

test("button-names: salvează local cu id stabil, doar pe ecranul curent fără id stabil, raport și editare/ștergere", () => {
  store.clear();

  assert.equal(B.hasStableId("btn_send"), true);
  assert.equal(B.hasStableId(""), false);
  assert.equal(B.hasStableId("12345"), false);

  // Salvare persistentă cu id stabil
  const saved = B.saveButtonName({ pkg: "com.demo", app: "Demo App", id: "ic_share", name: "Distribuie", sure: true });
  assert.ok(saved);
  assert.equal(B.getSavedButtonName("com.demo", "ic_share")?.name, "Distribuie");

  // Fără id stabil nu se salvează în localStorage
  assert.equal(B.saveButtonName({ pkg: "com.demo", app: "Demo App", id: "", name: "Meniu", sure: true }), null);
  assert.equal(B.loadButtonNames().length, 1);

  // Corectare & raport pentru dezvoltator
  B.updateButtonName("com.demo", "ic_share", "Trimite link");
  const afterEdit = B.getSavedButtonName("com.demo", "ic_share");
  assert.equal(afterEdit?.name, "Trimite link");
  assert.equal(afterEdit?.manual, true);

  const report = B.formatDeveloperReport(B.loadButtonNames(), "com.demo");
  assert.match(report, /Demo App \(com\.demo\)/);
  assert.match(report, /ic_share/);
  assert.match(report, /Trimite link/);
  assert.match(report, /contentDescription/);

  // Ștergere
  B.deleteButtonName("com.demo", "ic_share");
  assert.equal(B.loadButtonNames().length, 0);

  // Sesiune: fără id stabil -> valabil doar pe ecranul curent, nu se scrie în localStorage
  const session = B.createButtonNameSession();
  const s1 = B.screenSignature({ pkg: "com.demo", app: "Demo", nodes: [{ i: 0, t: "Titlu 1" }, { i: 1, t: "", tap: true, box: "10,20,80,90" }] });
  const s2 = B.screenSignature({ pkg: "com.demo", app: "Demo", nodes: [{ i: 0, t: "Alt ecran" }, { i: 1, t: "", tap: true, box: "10,20,80,90" }] });
  const nodeNoId = { i: 1, t: "", tap: true, box: "10,20,80,90" };

  assert.equal(session.lookup("com.demo", nodeNoId, s1).hit, false);
  session.record("com.demo", "Demo", nodeNoId, s1, { name: "Meniu", sure: true });
  assert.deepEqual(session.lookup("com.demo", nodeNoId, s1), { hit: true, name: "Meniu", sure: true });
  assert.equal(B.loadButtonNames().length, 0, "Butonul fără id stabil nu se salvează pe disc.");
  // Schimbare ecran -> numele temporar dispare
  assert.equal(session.lookup("com.demo", nodeNoId, s2).hit, false);
});

test("hands: arată „probabil: X”, cere „da” la orice buton numit din imagine și nu întreabă de două ori", async () => {
  store.clear();

  const guessedScreen = {
    pkg: "com.example.shop",
    app: "Magazin",
    nodes: [
      { i: 0, t: "Produse" },
      { i: 1, t: "", tap: true, id: "fab_search", guessed: "Caută" },
      { i: 2, t: "", tap: true, box: "0,0,50,50", guessed: "Meniu" },
    ],
  };

  const txt = H.screenText(guessedScreen);
  assert.match(txt, /1 buton: probabil: Caută \(fab_search\)/);
  assert.match(txt, /2 buton: probabil: Meniu/);

  // Chiar în modul „auto” și pentru nume nepericuloase („Caută”, „Meniu”), butonul numit din imagine cere „da”
  assert.match(H.needsYes({ do: "tap", i: 1 }, guessedScreen, "auto", ""), /probabil: Caută/);
  assert.match(H.needsYes({ do: "tap", i: 2 }, guessedScreen, "auto", ""), /probabil: Meniu/);

  // Flux complet runHands: recunoaște o singură dată, nu atinge parolele, întreabă „da” înainte de apăsare
  let cropCalls = 0;
  let nameCalls = 0;
  const seenScreens: string[] = [];
  const asked: string[] = [];
  const acts: any[] = [];
  let stepIdx = 0;

  const makeScreen = () => ({
    pkg: "com.example.chat",
    app: "ChatApp",
    nodes: [
      { i: 0, t: "", tap: true, id: "btn_magic", box: "10,10,90,90" },
      { i: 1, t: "", tap: true, secret: true, id: "pwd_eye", box: "100,10,150,90" },
    ],
  });

  const steps: any[] = [
    { do: "wait", say: "Aștept puțin" },
    { do: "tap", i: 0, say: "Apăs butonul" },
    { do: "done", say: "Am terminat" },
  ];

  const out = await H.runHands("deschide meniul", "", {
    look: makeScreen,
    act: (a) => (acts.push(a), ""),
    say: () => {},
    ask: async (q) => (asked.push(q), "yes"),
    next: async (body: any) => {
      seenScreens.push(body.screen);
      return steps[Math.min(stepIdx++, steps.length - 1)];
    },
    stopped: () => false,
    apps: [],
    mode: "auto",
    wait: async () => {},
    crop: (i) => {
      cropCalls++;
      assert.equal(i, 0, "Nu trebuie decupat niciodată un câmp/buton de parolă (secret: true).");
      return "AAAA";
    },
    nameButton: async () => {
      nameCalls++;
      return { name: "Filtre", sure: true };
    },
  });

  assert.equal(out, "✓ Am terminat");
  assert.equal(cropCalls, 1, "Nu decupează de două ori același buton.");
  assert.equal(nameCalls, 1, "Nu întreabă serverul de două ori pentru același buton.");
  assert.match(seenScreens[0]!, /0 buton: probabil: Filtre \(btn_magic\)/);
  assert.match(seenScreens[1]!, /0 buton: probabil: Filtre \(btn_magic\)/);
  assert.equal(asked.length, 1, "Cere „da” înainte să apese butonul recunoscut din imagine.");
  assert.match(asked[0]!, /ChatApp\. Apăs „probabil: Filtre”\. Da\?/);
  assert.deepEqual(acts, [{ do: "tap", i: 0, text: undefined, dir: undefined }]);
  // S-a salvat persistent pentru că are id stabil
  assert.equal(B.getSavedButtonName("com.example.chat", "btn_magic")?.name, "Filtre");
});

test("contracte Android, server.ts și HandsPanel.tsx", () => {
  const xml = fs.readFileSync(path.join(ROOT, "apps/android/app/src/main/res/xml/maini.xml"), "utf8");
  assert.match(xml, /android:canTakeScreenshot="true"/);

  const handsJava = fs.readFileSync(
    path.join(ROOT, "apps/android/app/src/main/java/ro/accesspower/agent/HandsService.java"),
    "utf8"
  );
  assert.match(handsJava, /synchronized String crop\(int i\)/);
  assert.match(handsJava, /Build\.VERSION_CODES\.R/);
  assert.match(handsJava, /takeScreenshot\(/);
  assert.match(handsJava, /if \(!working/);
  assert.match(handsJava, /offLimits\(this, pkg\)/);
  assert.match(handsJava, /hasPassword\(n, 0\)/);

  const bridgeJava = fs.readFileSync(
    path.join(ROOT, "apps/android/app/src/main/java/ro/accesspower/agent/ApBridge.java"),
    "utf8"
  );
  assert.match(bridgeJava, /public String handsCrop\(int index\)/);

  const serverSrc = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
  assert.match(serverSrc, /app\.post\("\/api\/button-name"/);

  const panelSrc = fs.readFileSync(path.join(ROOT, "src/components/HandsPanel.tsx"), "utf8");
  assert.match(panelSrc, /Copiază raportul/);
  assert.match(panelSrc, /Corectează/);
  assert.match(panelSrc, /Șterge/);
});
