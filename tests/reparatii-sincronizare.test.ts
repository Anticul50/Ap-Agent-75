/** Păzește reparațiile din 22.12.2026, ca o sincronizare veche din AI Studio să nu le piardă pe tăcute. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sttOrder } from "../src/voice-hybrid/config";
import { makeSttProviders } from "../src/voice-hybrid/server/routes";
import { runTar } from "../src/voice-hybrid/server/model-download";
import { FIRESTORE_DATABASE_ID } from "../src/lib/firestore-database-id";

test("fiecare motor din ordinea auzului este conectat, inclusiv Whisper local", () => {
  const providers = makeSttProviders({ geminiTts: async () => null, geminiStt: async () => null }) as Record<string, unknown>;
  for (const id of sttOrder()) assert.equal(typeof providers[id], "function", `Motor neconectat: ${id}`);
});

test("arhivele .tar.bz2 se desfac și fără programul bzip2 (ca în AI Studio)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-bz2-"));
  try {
    // Arhivă fixă: a.txt cu textul „salut”.
    const archive = path.join(dir, "a.tar.bz2");
    fs.writeFileSync(archive, Buffer.from("QlpoOTFBWSZTWbZal6AAAHL7hMkAAEJAAX+AAAhgBJ5AAACACCAAdQ0FPUeiNDTQ02oJIiaAaGRoFvmxZ0IGgAkbzkT2wkaMkgdMPZ+YRBViBVXVZysaILcs7O5mOr134FwmfcYaDSX2I2mREH4u5IpwoSFstS9A", "base64"));
    await runTar(archive, dir, false);
    assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "salut");
    fs.writeFileSync(archive, "nu e o arhivă");
    await assert.rejects(runTar(archive, dir, false));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Cost Guard și interfața folosesc aceeași bază Firestore", () => {
  assert.match(FIRESTORE_DATABASE_ID, /^ai-studio-/);
  const server = fs.readFileSync("server.ts", "utf8") + fs.readFileSync("src/lib/ai.server.ts", "utf8");
  assert.equal(server.match(/projectId, FIRESTORE_DATABASE_ID\)/g)?.length, 3); // citire costuri, salvare costuri, datele serverului
});

test("webhook-ul WhatsApp respinge orice mesaj fără semnătură validă", () => {
  const server = fs.readFileSync("server.ts", "utf8");
  const start = server.indexOf('app.post("/webhooks/whatsapp"');
  const handler = server.slice(start, server.indexOf("ingestWebhookPayload(req.body)", start));
  assert.match(handler, /if \(!verifyWhatsappSignature\([^\n]+\) return res\.sendStatus\(401\);/);
});
