import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { durableFile, durableSettled, startDurableData, type DurableBackend, type Remote } from "../src/lib/durable-data.server";
import {
  createAuraActionGuard,
  isRepeatUtterance,
  REPEATED_ACTION_NOTICE,
} from "../src/lib/aura-google-tools";

test("1. Fișier înregistrat după startDurableData arată datele din Firebase la prima citire și prima salvare nu le înlocuiește", async () => {
  const uniqueName = `late-opt-test-${Date.now()}.json`;
  const id = uniqueName.replace(/\.json$/, "");
  const remoteMap = new Map<string, Remote>([
    [id, { rev: 3, text: JSON.stringify({ theme: "remote-saved", enabled: true }) }],
  ]);

  const backend: DurableBackend = {
    async read(key) {
      await new Promise((r) => setTimeout(r, 20));
      return remoteMap.get(key) ?? null;
    },
    async write(key, text, expectedRev) {
      const cur = remoteMap.get(key) ?? null;
      if ((cur?.rev ?? 0) !== expectedRev) return { ok: false, remote: cur };
      const next: Remote = { rev: expectedRev + 1, text };
      remoteMap.set(key, next);
      return { ok: true, rev: next.rev };
    },
  };

  await startDurableData(backend);

  let loaded: Record<string, unknown> = {};
  const lateStore = durableFile(uniqueName, {
    reload: () => {
      try {
        loaded = JSON.parse(fs.readFileSync(lateStore.path, "utf8"));
      } catch {
        loaded = {};
      }
    },
  });

  // Simulăm o salvare implicită la încărcarea modulului, înainte să se termine citirea din Firebase
  lateStore.write(JSON.stringify({ theme: "local-default", enabled: false }));

  const settled = await durableSettled(4000);
  assert.equal(settled, true);

  assert.equal(loaded.theme, "remote-saved");
  assert.equal(loaded.enabled, true);
  assert.equal(JSON.parse(remoteMap.get(id)!.text).theme, "remote-saved");

  // Curățăm fișierul temporar creat de test
  try {
    fs.unlinkSync(lateStore.path);
  } catch {}
  const syncStatePath = path.join(path.resolve(process.cwd(), ".ap-agent-data"), ".sync-state.json");
  try {
    const state = JSON.parse(fs.readFileSync(syncStatePath, "utf8"));
    delete state[uniqueName];
    fs.writeFileSync(syncStatePath, JSON.stringify(state));
  } catch {}
});

test("3. Acțiune repetată: mesaj standard, „din nou” o reia și Aura nu spune că a executat ce a fost sărit", () => {
  assert.equal(
    REPEATED_ACTION_NOTICE,
    "Am făcut asta acum câteva secunde. Spune «din nou» dacă vrei să repet."
  );
  assert.equal(isRepeatUtterance("din nou"), true);
  assert.equal(isRepeatUtterance("Din nou!"), true);
  assert.equal(isRepeatUtterance("repetă din nou"), true);
  assert.equal(isRepeatUtterance("fă altceva mâine"), false);

  const guard = createAuraActionGuard(30_000);
  const act = { type: "gtask_list" as const };
  const t0 = 1_000_000;

  assert.equal(guard.filterActions([act], { isVoice: true, nowMs: t0 }).allowed.length, 1);

  const dup = guard.filterActions([act], { isVoice: true, nowMs: t0 + 3_000 });
  assert.equal(dup.allowed.length, 0);
  assert.equal(dup.skippedDuplicate.length, 1);
  assert.equal(guard.hasSkippedActions(t0 + 3_500), true);

  const skipped = guard.consumeSkippedActions(t0 + 4_000);
  assert.equal(skipped.length, 1);
  assert.equal(guard.hasSkippedActions(t0 + 4_000), false);

  const forced = guard.filterActions(skipped, { isVoice: true, forceRepeat: true, nowMs: t0 + 4_000 });
  assert.equal(forced.allowed.length, 1);
  assert.equal(forced.skippedDuplicate.length, 0);
});
