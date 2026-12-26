import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { classifyAction, describeAction } from "../src/sdk/action-policy";
import { READ_COMPUTE_ACTION_TYPES, createAuraActionGuard } from "../src/lib/aura-google-tools";
import {
  prepareStage2ConfirmAction,
  runConfirmedStage2WriteAction,
  runStage2ReadAction,
  STAGE2_CONFIRM_ACTION_TYPES,
  STAGE2_SAFE_ACTION_TYPES,
  type Stage2FetchJson,
  type StoredJulesPreview,
} from "../src/lib/aura-stage2-tools";
import type { AgentAction } from "../src/lib/agent-types";

const ROOT = process.cwd();

const SAFE_ACTIONS: AgentAction["type"][] = [
  "photo_describe",
  "document_scan",
  "photo_pick",
  "decision_check",
  "protein_find",
  "briefing_read",
  "report_make",
  "campaign_draft",
  "efactura_list",
  "jules_preview",
];

const CONFIRM_ACTIONS: AgentAction["type"][] = [
  "report_send",
  "campaign_publish",
  "flow_run",
  "scene_run",
  "jules_apply",
  "jules_rollback",
];

test("Etapa 2: cele 10 acțiuni sigure sunt safe și în READ_COMPUTE_ACTION_TYPES; cele 6 cu confirmare sunt confirm", () => {
  for (const type of SAFE_ACTIONS) {
    assert.equal(classifyAction({ type }), "safe", `${type} trebuie să fie safe`);
    assert.equal(READ_COMPUTE_ACTION_TYPES.has(type), true, `${type} trebuie să fie în READ_COMPUTE_ACTION_TYPES`);
    assert.equal(STAGE2_SAFE_ACTION_TYPES.has(type), true, `${type} trebuie să fie în STAGE2_SAFE_ACTION_TYPES`);
  }
  for (const type of CONFIRM_ACTIONS) {
    assert.equal(classifyAction({ type }), "confirm", `${type} trebuie să ceară confirmare`);
    assert.equal(STAGE2_CONFIRM_ACTION_TYPES.has(type), true, `${type} trebuie să fie în STAGE2_CONFIRM_ACTION_TYPES`);
  }
});

test("Etapa 2: garda de buclă blochează cele 10 acțiuni sigure după mesaj intern cu date", () => {
  const guard = createAuraActionGuard(30_000);
  const actions: AgentAction[] = SAFE_ACTIONS.map((type) => ({ type }));
  const res = guard.filterActions(actions, { fromInternalData: true, isVoice: false });
  assert.equal(res.allowed.length, 0);
});

test("Etapa 2: photo_describe și document_scan NU pornesc analiza fără poză atașată", async () => {
  let called = 0;
  const fetchJson: Stage2FetchJson = async () => {
    called++;
    return { ok: true, status: 200, data: { ok: true } };
  };
  const r1 = await runStage2ReadAction({ type: "photo_describe" }, { fetchJson, lastPhoto: null });
  const r2 = await runStage2ReadAction({ type: "document_scan" }, { fetchJson, lastPhoto: null });
  assert.equal(called, 0);
  assert.equal(r1.kind, "missing_input");
  assert.equal(r2.kind, "missing_input");
});

test("Etapa 2: photo_pick returnează butonul „Alege poza” fără să deschidă fereastra automat", async () => {
  let called = 0;
  const fetchJson: Stage2FetchJson = async () => {
    called++;
    return { ok: true, status: 200, data: {} };
  };
  const res = await runStage2ReadAction({ type: "photo_pick" }, { fetchJson });
  assert.equal(called, 0);
  assert.equal(res.kind, "button");
  if (res.kind === "button") {
    assert.equal(res.button.label, "Alege poza");
    assert.equal(res.button.kind, "photo_pick");
  }
});

test("Etapa 2: eșecurile serverului nu apar niciodată ca „Făcut” și păstrează motivul / cheia lipsă", async () => {
  const failingFetch: Stage2FetchJson = async () => ({
    ok: false,
    status: 503,
    data: { error: "Lipsește cheia TELEGRAM_BOT_TOKEN pentru trimitere." },
  });
  const activePreview: StoredJulesPreview = {
    previewId: "prev-1",
    filePath: "src/foo.ts",
    before: "a",
    after: "b",
  };
  const cases: AgentAction[] = [
    { type: "report_send", reportId: "r1", title: "Raport Q1", channel: "telegram", recipient: "echipa" },
    { type: "campaign_publish", campaignId: "c1", title: "Campanie", channel: "slack" },
    { type: "flow_run", flowId: "f1", title: "Sincronizare" },
    { type: "scene_run", sceneId: "s1", title: "Seară" },
    { type: "jules_apply", previewId: "prev-1", filePath: "src/foo.ts" },
    { type: "jules_rollback", previewId: "prev-1", filePath: "src/foo.ts" },
  ];
  for (const act of cases) {
    const exec = runConfirmedStage2WriteAction(act, { fetchJson: failingFetch, activePreview });
    await assert.rejects(
      () => exec.work,
      (err: any) => {
        const msg = String(err?.message || "");
        assert.equal(msg.includes("Făcut"), false);
        assert.match(msg, /TELEGRAM_BOT_TOKEN|lipsește/i);
        return true;
      }
    );
  }
});

test("Etapa 2: jules_apply și jules_rollback refuză fără previzualizare activă", async () => {
  let called = 0;
  const fetchJson: Stage2FetchJson = async () => {
    called++;
    return { ok: true, status: 200, data: { ok: true } };
  };
  const prepApply = await prepareStage2ConfirmAction({ type: "jules_apply" }, { fetchJson, activePreview: null });
  const prepRollback = await prepareStage2ConfirmAction({ type: "jules_rollback" }, { fetchJson, activePreview: null });
  assert.equal(prepApply.status, "missing_input");
  assert.equal(prepRollback.status, "missing_input");

  const execApply = runConfirmedStage2WriteAction({ type: "jules_apply", previewId: "x" }, { fetchJson, activePreview: null });
  await assert.rejects(() => execApply.work, /previzualizare/i);
  const execRollback = runConfirmedStage2WriteAction({ type: "jules_rollback", previewId: "x" }, { fetchJson, activePreview: null });
  await assert.rejects(() => execRollback.work, /previzualizare/i);
  assert.equal(called, 0);
});

test("Etapa 2: jules_apply în producție folosește /api/integrations/jules/github-pr", async () => {
  const calls: Array<{ url: string; body?: string }> = [];
  const fetchJson: Stage2FetchJson = async (url, init) => {
    calls.push({ url, body: init?.body });
    return { ok: true, status: 200, data: { ok: true, url: "https://github.com/org/repo/pull/1" } };
  };
  const activePreview: StoredJulesPreview = {
    previewId: "prev-42",
    filePath: "src/app.ts",
    before: "old",
    after: "new",
    repo: "org/repo",
  };
  const exec = runConfirmedStage2WriteAction(
    { type: "jules_apply", previewId: "prev-42", filePath: "src/app.ts", repo: "org/repo" },
    { fetchJson, activePreview, isProduction: true }
  );
  const msg = await exec.work;
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "/api/integrations/jules/github-pr");
  assert.match(String(msg), /Făcut:.*Pull Request/i);
});

test("Etapa 2: mai multe potriviri la raport/campanie/flux/scenă întreabă care, nu ghicește", async () => {
  const fetchJson: Stage2FetchJson = async (url) => {
    if (url.includes("/executive/reports")) {
      return { ok: true, status: 200, data: { ok: true, reports: [{ id: "1", title: "Raport lunar A" }, { id: "2", title: "Raport lunar B" }] } };
    }
    if (url.includes("/marketing/campaigns")) {
      return { ok: true, status: 200, data: { ok: true, campaigns: [{ id: "1", title: "Campanie vară 1" }, { id: "2", title: "Campanie vară 2" }] } };
    }
    if (url.includes("/automation-flows/status")) {
      return { ok: true, status: 200, data: { ok: true, flows: [{ id: "1", name: "Flux sync A" }, { id: "2", name: "Flux sync B" }] } };
    }
    return { ok: true, status: 200, data: { ok: true, scenes: [{ id: "1", name: "Scenă lumină A" }, { id: "2", name: "Scenă lumină B" }] } };
  };
  const r = await prepareStage2ConfirmAction({ type: "report_send", title: "Raport lunar", channel: "slack" }, { fetchJson });
  const c = await prepareStage2ConfirmAction({ type: "campaign_publish", title: "Campanie vară", channel: "slack" }, { fetchJson });
  const f = await prepareStage2ConfirmAction({ type: "flow_run", title: "Flux sync" }, { fetchJson });
  const s = await prepareStage2ConfirmAction({ type: "scene_run", title: "Scenă lumină" }, { fetchJson });
  assert.equal(r.status, "ambiguous");
  assert.equal(c.status, "ambiguous");
  assert.equal(f.status, "ambiguous");
  assert.equal(s.status, "ambiguous");
});

test("Etapa 2: descrierile de confirmare includ detaliile cerute", () => {
  assert.match(describeAction({ type: "report_send", title: "R1", channel: "telegram", recipient: "Ion" }), /telegram.*Ion/i);
  assert.match(describeAction({ type: "campaign_publish", title: "C1", channel: "slack" }), /C1.*slack/i);
  assert.match(describeAction({ type: "flow_run", title: "F1", flowSummary: "sincronizează facturi" }), /F1.*sincronizează facturi/i);
  assert.match(describeAction({ type: "scene_run", title: "S1", sceneDevices: "light.living" }), /S1.*light\.living/i);
});

test("Etapa 2: toate cele 16 acțiuni apar în server.ts (chat și voce)", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
  for (const type of [...SAFE_ACTIONS, ...CONFIRM_ACTIONS]) {
    const count = serverSrc.split(type).length - 1;
    assert.ok(count >= 3, `${type} trebuie să apară în ROUTER_JSON_FORMAT, AGENT_RESPONSE_SCHEMA și lista vocală din server.ts (găsit: ${count})`);
  }
});
