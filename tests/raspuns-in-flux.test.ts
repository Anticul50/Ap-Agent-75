/** Răspunsul care apare pe măsură ce e scris: textul din JSON neterminat, fluxul prin router, întreruperi. */
import test from "node:test";
import assert from "node:assert/strict";
import { parseAgentReply, partialReply, readChatResponse, ReplyCutError, textEmitter } from "../src/sdk/reply-stream";
import { HybridModelRouter, OpenAiCompatibleAdapter } from "../src/sdk/hybrid-router";
import { CircuitRegistry } from "../src/sdk/recovery";
import { CostBudgetGuard } from "../src/sdk/security-cost-guard";

test("la orice punct s-ar tăia JSON-ul, pe ecran apare doar începutul răspunsului", () => {
  const reply = 'Bună, CJ! „Azi” ai "trei" lucruri:\n• unu 🙂\n• doi \\ trei';
  for (const raw of [JSON.stringify({ reply, actions: [{ type: "add_task", title: "x" }] }), "```json\n" + JSON.stringify({ reply, actions: [] }) + "\n```"]) {
    for (let i = 0; i <= raw.length; i++) assert.ok(reply.startsWith(partialReply(raw.slice(0, i))), `${i}: ${partialReply(raw.slice(0, i))}`);
    assert.equal(partialReply(raw), reply);
    assert.equal(parseAgentReply(raw).reply, reply);
  }
  assert.equal(partialReply('{"reply":"\\u0103\\u01'), "ă");
  assert.equal(partialReply("Text simplu"), "Text simplu");
});

test("un JSON tăiat sau înconjurat de text nu ajunge brut pe ecran", () => {
  assert.deepEqual(parseAgentReply('{"reply":"Am început să'), { reply: "Am început să", actions: [] });
  assert.deepEqual(parseAgentReply('Sigur!\n{"reply":"gata","actions":[{"type":"add_task"}]}'), { reply: "gata", actions: [{ type: "add_task" }] });
  assert.deepEqual(parseAgentReply("Doar text."), { reply: "Doar text.", actions: [] });
});

const ndjson = (lines: string[], cut = false) =>
  new Response(
    new ReadableStream({
      start(c) {
        // bucăți de 7 octeți: liniile și diacriticele vin rupte, ca în rețea
        const bytes = new TextEncoder().encode(lines.join("\n") + "\n");
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
        if (cut) c.error(new TypeError("network error"));
        else c.close();
      },
      }, new ByteLengthQueuingStrategy({ highWaterMark: 1e6 })),
    { headers: { "content-type": "application/x-ndjson; charset=utf-8" } }
  );

test("aplicația reface exact textul trimis, și când răspunsul e reluat de la capăt", async () => {
  const lines: string[] = [];
  const emit = textEmitter((e) => lines.push(JSON.stringify(e)), 0);
  for (const t of ["Îmi", "Îmi pare", "Îată", "Îată răspunsul"]) emit(t);
  lines.push(JSON.stringify({ type: "done", reply: "Îată răspunsul." }));
  const seen: string[] = [];
  const data = await readChatResponse(ndjson(lines), (t) => seen.push(t));
  assert.deepEqual(seen, ["Îmi", "Îmi pare", "Îată", "Îată răspunsul"]);
  assert.equal(data.reply, "Îată răspunsul.");
});

test("conexiune căzută: cu text pe ecran îl păstrăm; fără text e eroare de rețea", async () => {
  await assert.rejects(readChatResponse(ndjson(['{"type":"text","from":0,"text":"Am scris"}']), () => {}), (e: any) => e instanceof ReplyCutError && e.partial === "Am scris");
  await assert.rejects(readChatResponse(ndjson([]), () => {}), TypeError);
  assert.deepEqual(await readChatResponse(Response.json({ reply: "clasic" }), () => {}), { reply: "clasic" });
});

/** Răspuns în flux compatibil OpenAI; `breakAfter` rupe fluxul după atâtea bucăți. */
function sse(words: string[], breakAfter = Infinity) {
  let i = 0;
  return new Response(
    new ReadableStream({
      pull(c) {
        if (i === breakAfter) return c.error(new TypeError("rupt"));
        if (i === words.length) {
          c.enqueue(new TextEncoder().encode('data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":4}}\n\ndata: [DONE]\n\n'));
          return c.close();
        }
        c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ model: "m", choices: [{ delta: { content: words[i++] } }] })}\n\n`));
      },
    })
  );
}

const adapter = (id: string) => new OpenAiCompatibleAdapter({ id: id as any, label: id, isLocal: false, costPer1MTokensEur: 0, baseUrl: `https://${id}.test`, apiKey: "k", model: "m" });

async function withFetch(fake: (url: string, body: any) => Response, run: () => Promise<void>) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: any, init: any) => fake(String(u), JSON.parse(init.body))) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = real;
  }
}

const router = () => new HybridModelRouter({ adapters: [adapter("unu"), adapter("doi")], circuits: new CircuitRegistry(), budget: new CostBudgetGuard() });

test("fluxul trece prin router; dacă primul model se rupe la mijloc, al doilea ia de la capăt", () =>
  withFetch(
    (url, body) => {
      assert.equal(body.stream, true);
      return url.includes("unu") ? sse(["Greșit ", "de tot"], 1) : sse(["Bun ", "răspuns"]);
    },
    async () => {
      const seen: string[] = [];
      const out = await router().generate({ messages: [{ role: "user", content: "x" }], onText: (s) => void seen.push(s) });
      assert.equal(out.text, "Bun răspuns");
      assert.equal(out.provider, "doi");
      assert.equal(out.tokensOut, 4);
      assert.deepEqual(seen.slice(-2), ["Bun ", "Bun răspuns"]);
    }
  ));

test("Stop: modelul nu mai scrie restul și nu se trece la alt model", () =>
  withFetch(
    (url) => {
      assert.ok(url.includes("unu"));
      return sse(Array(1000).fill("cuvânt "));
    },
    async () => {
      let n = 0;
      const out = await router().generate({ messages: [{ role: "user", content: "x" }], onText: () => ++n < 3 });
      assert.equal(n, 3);
      assert.equal(out.provider, "unu");
    }
  ));

test("fără flux, cererea către model rămâne cea dinainte", () =>
  withFetch(
    (_url, body) => {
      assert.equal(body.stream, undefined);
      assert.deepEqual(body.response_format, { type: "json_object" });
      return Response.json({ choices: [{ message: { content: "{}" } }] });
    },
    async () => void (await router().generate({ messages: [{ role: "user", content: "x" }], responseFormat: "json" }))
  ));
