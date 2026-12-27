import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { clock, meetingTranscript, normalizeNotes, notesToMarkdown, splitText, type Meeting } from "../src/lib/meeting-notes";
import { toWav } from "../src/lib/meeting-recorder";
import { createMeetingRouter, summarizeMeeting, type MeetingDeps } from "../src/server/meeting-notes.server";

const notes = (over: object = {}) => JSON.stringify({ title: "Plan", summary: "Am vorbit despre plan.", decisions: ["Pornim luni"], tasks: [{ title: "Trimite oferta", owner: "Ion", due: "vineri" }], questions: [], ...over });

async function withServer(deps: MeetingDeps, fn: (base: string) => Promise<void>) {
  const app = express();
  app.use(express.json({ limit: "35mb" }));
  app.use("/api/meetings", createMeetingRouter(deps));
  const srv = app.listen(0);
  try {
    await fn(`http://127.0.0.1:${(srv.address() as any).port}/api/meetings`);
  } finally {
    srv.close();
  }
}

test("notițele: sarcinile dublate și goale dispar, iar fără rezumat nu există notițe", () => {
  const n = normalizeNotes({ summary: "x", tasks: [{ title: "Sună clientul" }, "sună clientul", { title: " " }, { title: "Plătește", owner: "", due: 3 }], decisions: "nu e listă" })!;
  assert.deepEqual(n.tasks, [{ title: "Sună clientul", owner: undefined, due: undefined }, { title: "Plătește", owner: undefined, due: undefined }]);
  assert.deepEqual(n.decisions, []);
  assert.equal(normalizeNotes({ tasks: [{ title: "a" }] }), null);
  assert.equal(normalizeNotes(null), null);
});

test("textul întâlnirii păstrează ordinea și arată ce lipsește", () => {
  const m: Meeting = {
    id: "a", title: "T", startedAt: "2026-12-27T08:00:00Z", seconds: 600, status: "pending",
    segments: [{ n: 2, seconds: 60, state: "done", text: "final" }, { n: 0, seconds: 180, state: "done", text: "început" }, { n: 1, seconds: 180, state: "failed" }, { n: 3, seconds: 5, state: "silent" }],
  };
  assert.equal(meetingTranscript(m), "început\n\n[lipsește textul pentru minutele 3:00–6:00]\n\nfinal");
  assert.match(notesToMarkdown({ ...m, notes: normalizeNotes(JSON.parse(notes()))! }), /## De făcut\n\n- Trimite oferta \(Ion\) — vineri/);
  assert.equal(clock(3725), "1:02:05");
});

test("textul lung se taie la capăt de propoziție, fără să piardă nimic", () => {
  const all = Array.from({ length: 900 }, (_, i) => `Propoziția numărul ${i}.`).join(" ");
  const parts = splitText(all, 2000);
  assert.ok(parts.length > 5 && parts.every((p) => p.length <= 2000 && p.endsWith(".")));
  assert.equal(parts.join(" "), all);
  assert.equal(splitText("a".repeat(5001), 2000).join(""), "a".repeat(5001));
});

test("o întâlnire lungă: se rezumă pe părți, iar sarcinile din fiecare parte rămân", async () => {
  let calls = 0;
  const long = "Discutăm despre buget și termene. ".repeat(1600); // peste 50.000 de caractere
  const n = await summarizeMeeting(long, "azi", "t", async (_s, p) => {
    calls++;
    return p.startsWith("Rezumatele") ? notes({ title: "Tot", tasks: [], decisions: [] }) : notes({ tasks: [{ title: `Sarcina ${calls}` }], decisions: ["Pornim luni"] });
  });
  assert.equal(calls, 4);
  assert.equal(n.title, "Tot");
  assert.deepEqual(n.tasks.map((t) => t.title), ["Sarcina 1", "Sarcina 2", "Sarcina 3"]);
  assert.deepEqual(n.decisions, ["Pornim luni"]);
});

test("serverul: transcrie, rezumă și spune clar când e atins plafonul de cost", async () => {
  let seen: any;
  let limit = false;
  await withServer(
    {
      transcribe: async (a, mime, sec, id) => {
        seen = { bytes: a.length, mime, sec, id };
        if (limit) throw Object.assign(new Error("Plafon atins."), { budgetBlocked: true });
        return " Bună ziua. ";
      },
      ask: async (_s, p) => (p.includes("strică") ? "nu e JSON" : `\`\`\`json\n${notes()}\n\`\`\``),
    },
    async (base) => {
      const audio = (type = "audio/webm") => fetch(`${base}/transcribe?id=m1&seconds=95`, { method: "POST", headers: { "Content-Type": type }, body: new Uint8Array(500) });
      const ok = await audio();
      assert.deepEqual([ok.status, await ok.json()], [200, { text: "Bună ziua." }]);
      assert.deepEqual(seen, { bytes: 500, mime: "audio/webm", sec: 95, id: "intalnire:m1" });
      assert.equal((await audio("text/plain")).status, 400);
      limit = true;
      const blocked = await audio();
      const body = (await blocked.json()) as any;
      assert.equal(blocked.status, 402);
      assert.ok(body.limit && /rămâne pe telefon/.test(body.error));
      const sum = (transcript: string) => fetch(`${base}/summarize`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "m1", transcript, date: "azi" }) });
      assert.equal(((await (await sum("Am stabilit că Ion trimite oferta vineri.")).json()) as any).notes.tasks[0].owner, "Ion");
      assert.equal((await sum("scurt")).status, 400);
      const bad = await sum("Textul acesta strică răspunsul modelului.");
      assert.equal(bad.status, 502);
      assert.match(((await bad.json()) as any).error, /Textul întâlnirii e păstrat/);
    }
  );
});

test("fișierul ales devine WAV mono corect, cu nivelul măsurat", () => {
  const tone = Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 5) * 0.5);
  const { wav, peak } = toWav([tone, tone], 0, 16000, 16000);
  const v = new DataView(wav);
  assert.equal(wav.byteLength, 44 + 32000);
  assert.deepEqual([v.getUint32(24, true), v.getUint16(22, true), v.getUint32(40, true)], [16000, 1, 32000]);
  assert.ok(peak > 0.3 && peak < 0.4);
  assert.equal(toWav([new Float32Array(16000)], 0, 16000, 16000).peak, 0);
});
