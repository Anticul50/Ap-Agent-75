import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Mediu minimal pentru modulele client care accesează localStorage
const memStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
  setItem: (k: string, v: string) => void memStore.set(k, String(v)),
  removeItem: (k: string) => void memStore.delete(k),
  clear: () => memStore.clear(),
};

import { classifyAction, describeAction } from "../src/sdk/action-policy";
import { validateChartInput } from "../src/lib/google-charts";
import {
  MAPS_CONVERSATION_DAILY_LIMIT,
  resetMapsConversationQuotaForTest,
} from "../src/lib/google-maps-shared";
import {
  runAuraReadTool,
  runConfirmedGoogleWriteAction,
  validateExplicitMonteCarloOptions,
} from "../src/lib/aura-google-tools";
import { WorkspaceApiError } from "../src/lib/google-workspace-suite";
import { runAlphaGoMonteCarlo } from "../src/server/alpha-systems-engine.server";
import type { AgentAction } from "../src/lib/agent-types";

const ROOT = process.cwd();

const READ_ACTIONS: AgentAction[] = [
  { type: "contact_find", query: "Ion" },
  { type: "gtask_list" },
  { type: "maps_weather", location: "Cluj-Napoca" },
  { type: "maps_route", origin: "București", destination: "Brașov", travelMode: "DRIVING" },
  { type: "maps_place", query: "Gara de Nord" },
  {
    type: "options_compare",
    options: [
      { label: "A", winProbability: 60, winPayoff: 1000, lossPayoff: -200 },
      { label: "B", winProbability: 40, winPayoff: 2000, lossPayoff: -500 },
    ],
  },
  { type: "plan_improve", title: "Lansare produs", value: "Plan lansare în 30 de zile" },
  {
    type: "chart_show",
    title: "Vânzări Q1",
    chartType: "ColumnChart",
    columns: ["Lună", "Lei"],
    rows: [
      ["Ianuarie", 1200],
      ["Februarie", 1500],
    ],
  },
];

const WRITE_ACTIONS: AgentAction[] = [
  { type: "meet_create", title: "Ședință echipă" },
  { type: "gtask_add", title: "Sună furnizorul" },
  { type: "contact_add", title: "Maria Ionescu", email: "maria@exemplu.ro" },
  { type: "sheet_add_row", spreadsheetId: "sheet-123", range: "A1", values: ["2026-12-25", "100"] },
  { type: "doc_create", title: "Proces verbal", value: "Conținut real" },
];

test("Etapa 1 — action-policy: 8 acțiuni safe, 5 acțiuni cu confirmare, descrieri în română", () => {
  for (const act of READ_ACTIONS) {
    assert.equal(classifyAction(act), "safe", `${act.type} trebuie să fie fără confirmare (safe)`);
    const desc = describeAction(act);
    assert.ok(desc.length > 5 && !/necunoscută/i.test(desc), `Descriere validă pentru ${act.type}: ${desc}`);
  }
  for (const act of WRITE_ACTIONS) {
    assert.equal(classifyAction(act), "confirm", `${act.type} trebuie să ceară confirmare (confirm)`);
    const desc = describeAction(act);
    assert.ok(desc.length > 5 && !/necunoscută/i.test(desc), `Descriere validă pentru ${act.type}: ${desc}`);
  }
});

test("Etapa 1 — ce eșuează nu apare ca Făcut și raportează exact lipsa contului sau a permisiunii", async () => {
  // 1. Lipsă cont Google activ -> respinge, niciodată „Făcut”
  const meetNoAccount = runConfirmedGoogleWriteAction(
    { type: "meet_create", title: "Sync" },
    { hasGoogleToken: () => false }
  );
  await assert.rejects(meetNoAccount.work, /Lipsește contul Google activ/i);

  // 2. contact_add primește { ok: false } sau 403 insufficient scope -> respinge cu motiv exact
  const contactScopeErr = runConfirmedGoogleWriteAction(
    { type: "contact_add", title: "Ion Popescu", email: "ion@exemplu.ro" },
    {
      hasGoogleToken: () => true,
      createContact: async () => ({
        ok: false,
        error: "Google API error 403: ACCESS_TOKEN_SCOPE_INSUFFICIENT",
      }),
    }
  );
  await assert.rejects(
    contactScopeErr.work,
    /Lipsește permisiunea necesară.*https:\/\/www\.googleapis\.com\/auth\/contacts/i
  );

  // 3. Doar când Google confirmă apare „Făcut”
  const docOk = runConfirmedGoogleWriteAction(
    { type: "doc_create", title: "Notă" },
    {
      hasGoogleToken: () => true,
      createDoc: async (title) => ({
        documentId: "doc-abc",
        title,
        url: "https://docs.google.com/document/d/doc-abc/edit",
      }),
    }
  );
  const doneMsg = await docOk.work;
  assert.match(doneMsg, /^Făcut:/);
  assert.match(doneMsg, /docs\.google\.com\/document\/d\/doc-abc/);
});

test("Etapa 1 — contact_find: mai multe contacte întreabă care, nu ghicește", async () => {
  const ambiguous = await runAuraReadTool(
    { type: "contact_find", query: "Ion" },
    {
      hasGoogleToken: () => true,
      searchContacts: async () => [
        { resourceName: "people/1", name: "Ion Popescu", email: "ion.p@exemplu.ro" },
        { resourceName: "people/2", name: "Ion Ionescu", phone: "+40722000111" },
      ],
    }
  );
  assert.equal(ambiguous.kind, "ambiguous");
  assert.match(ambiguous.directMessage || "", /Ion Popescu/);
  assert.match(ambiguous.directMessage || "", /Ion Ionescu/);
  assert.match(ambiguous.directMessage || "", /Care dintre ele/i);

  const single = await runAuraReadTool(
    { type: "contact_find", query: "Ion Popescu" },
    {
      hasGoogleToken: () => true,
      searchContacts: async () => [
        { resourceName: "people/1", name: "Ion Popescu", email: "ion.p@exemplu.ro" },
      ],
    }
  );
  assert.equal(single.kind, "data");
  assert.match(single.dataText || "", /Ion Popescu/);
});

test("Etapa 1 — gtask_list citește sarcinile și raportează lipsa permisiunii 403", async () => {
  const ok = await runAuraReadTool(
    { type: "gtask_list" },
    {
      hasGoogleToken: () => true,
      listTasks: async () => [{ id: "t1", title: "Trimite contractul", status: "needsAction" }],
    }
  );
  assert.equal(ok.kind, "data");
  assert.match(ok.dataText || "", /Trimite contractul/);

  const forbidden = await runAuraReadTool(
    { type: "gtask_list" },
    {
      hasGoogleToken: () => true,
      listTasks: async () => {
        throw new WorkspaceApiError("ACCESS_TOKEN_SCOPE_INSUFFICIENT", 403);
      },
    }
  );
  assert.equal(forbidden.kind, "error");
  assert.match(forbidden.summary, /Lipsește permisiunea necesară/);
});

test("Etapa 1 — Maps: lipsă cheie, modul comun și limita de 50 apeluri/zi din conversație", async () => {
  resetMapsConversationQuotaForTest();

  const missingKey = await runAuraReadTool(
    { type: "maps_weather", location: "București" },
    { mapsApiKey: "" }
  );
  assert.equal(missingKey.kind, "error");
  assert.match(missingKey.summary, /VITE_GOOGLE_MAPS_API_KEY/);

  // 50 apeluri permise, al 51-lea blocat
  for (let i = 1; i <= MAPS_CONVERSATION_DAILY_LIMIT; i++) {
    const ok = await runAuraReadTool(
      { type: "maps_place", query: `Loc ${i}` },
      {
        mapsApiKey: "test-maps-key",
        searchPlaces: async () => [
          {
            id: `p-${i}`,
            name: `Locație ${i}`,
            address: "București",
            location: { lat: 44.4, lng: 26.1 },
          },
        ],
      }
    );
    assert.equal(ok.kind, "data", `Apelul #${i} trebuie permis`);
  }

  const blocked51 = await runAuraReadTool(
    { type: "maps_route", origin: "București", destination: "Sibiu" },
    {
      mapsApiKey: "test-maps-key",
      computeRoute: async () => {
        throw new Error("Nu trebuia apelat peste limită");
      },
    }
  );
  assert.equal(blocked51.kind, "error");
  assert.match(blocked51.summary, /limita de 50 de apeluri/i);

  resetMapsConversationQuotaForTest();

  // Panelul și orchestratorul folosesc modulul comun google-maps-shared
  const panelSrc = fs.readFileSync(path.join(ROOT, "src/components/GoogleMapsPlatformPanel.tsx"), "utf8");
  const toolsSrc = fs.readFileSync(path.join(ROOT, "src/lib/aura-google-tools.ts"), "utf8");
  assert.match(panelSrc, /from "\.\.\/lib\/google-maps-shared"/);
  assert.match(toolsSrc, /from "\.\/google-maps-shared"/);
});

test("Etapa 1 — options_compare / chart_show: numerele lipsă nu sunt inventate", async () => {
  // options_compare fără probabilitate / sume nu inventează 0
  const missingOpt = validateExplicitMonteCarloOptions([
    { label: "Varianta A", winProbability: 60, winPayoff: 1000 }, // lipsește lossPayoff
    { label: "Varianta B", winProbability: 40, winPayoff: 2000, lossPayoff: -500 },
  ]);
  assert.equal(missingOpt.ok, false);
  if (!missingOpt.ok) {
    assert.match(missingOpt.missingMessage, /pierderea\/costul în caz de eșec/i);
  }

  const askOutcome = await runAuraReadTool({
    type: "options_compare",
    options: [{ label: "Doar A", winProbability: 50, winPayoff: 100, lossPayoff: -50 }],
  });
  assert.equal(askOutcome.kind, "missing_input");

  // Motorul de server AlphaGo refuză explicit valorile lipsă (nu face Number(null) === 0)
  assert.throws(
    () =>
      runAlphaGoMonteCarlo(
        [
          { label: "X", winProbability: 0.5, winPayoff: 100, lossPayoff: undefined as unknown as number },
          { label: "Y", winProbability: 0.5, winPayoff: 200, lossPayoff: -50 },
        ],
        200
      ),
    /lipsesc cifre/i
  );

  // Când cifrele sunt date explicit, simularea rulează corect
  const validMc = runAlphaGoMonteCarlo(
    [
      { label: "Conservator", winProbability: 0.8, winPayoff: 1000, lossPayoff: -200 },
      { label: "Agresiv", winProbability: 0.5, winPayoff: 3000, lossPayoff: -1000 },
    ],
    500
  );
  assert.equal(validMc.engine, "AlphaGo");
  assert.equal(validMc.monteCarlo?.options.length, 2);

  // chart_show refuză cifre lipsă sau aproximative („~100”)
  const badChart = validateChartInput({
    title: "Test",
    chartType: "BarChart",
    columns: ["Categorie", "Valoare"],
    rows: [["A", "~100"]],
  });
  assert.equal(badChart.ok, false);

  const goodChart = validateChartInput({
    title: "Vânzări",
    chartType: "ColumnChart",
    columns: ["Lună", "Lei"],
    rows: [
      ["Ian", 1000],
      ["Feb", "1500.5"],
    ],
  });
  assert.equal(goodChart.ok, true);
  if (goodChart.ok) {
    assert.deepEqual(goodChart.chart.rows, [
      ["Ian", 1000],
      ["Feb", 1500.5],
    ]);
  }
});

test("Etapa 1 — plan_improve raportează plafonul AI (429)", async () => {
  const capped = await runAuraReadTool(
    { type: "plan_improve", title: "Extindere", value: "Plan extindere regională" },
    {
      fetchJson: async () => ({
        ok: false,
        status: 429,
        data: { ok: false, error: "Plafonul de cost AI pentru azi a fost atins.", budgetBlocked: true },
      }),
    }
  );
  assert.equal(capped.kind, "error");
  assert.match(capped.summary, /plafonul de cost ai/i);
});

test("Etapa 1 — Accesibilitate Google Charts (<table semantic) și „Actualizat la” (text-xs text-purple-200)", () => {
  const chartSrc = fs.readFileSync(path.join(ROOT, "src/components/ChatGoogleChart.tsx"), "utf8");
  assert.match(chartSrc, /<table[\s\S]*<caption[\s\S]*<th[^>]*scope="col"[\s\S]*<th[^>]*scope="row"/);

  const workspacePanelSrc = fs.readFileSync(
    path.join(ROOT, "src/components/ProactiveIntelligencePanel.tsx"),
    "utf8"
  );
  assert.match(workspacePanelSrc, /Actualizat la/);
  assert.doesNotMatch(workspacePanelSrc, /text-\[10px\][^"\n]*text-purple-300\/60[^>]*>[\s\S]{0,60}Actualizat la/);
  assert.match(workspacePanelSrc, /text-xs text-purple-200[^>]*>[\s\S]{0,60}Actualizat la/);
});

test("Etapa 1 — toate cele 13 acțiuni sunt legate în server.ts și App.tsx", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
  const appSrc = fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
  const all13 = [
    "contact_find",
    "gtask_list",
    "maps_weather",
    "maps_route",
    "maps_place",
    "options_compare",
    "plan_improve",
    "chart_show",
    "meet_create",
    "gtask_add",
    "contact_add",
    "sheet_add_row",
    "doc_create",
  ];
  for (const name of all13) {
    assert.ok(serverSrc.includes(name), `${name} trebuie să existe în server.ts`);
    assert.ok(appSrc.includes(name), `${name} trebuie să existe în src/App.tsx`);
  }
});
