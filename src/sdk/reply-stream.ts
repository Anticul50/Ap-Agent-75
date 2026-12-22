/**
 * Răspunsul care apare pe măsură ce e scris.
 * Modelele scriu un JSON {"reply": "...", "actions": [...]}; de aici se scoate textul din „reply” cât timp JSON-ul e neterminat.
 * Evenimente către aplicație, câte unul pe linie: {type:"text", from, text} (de la poziția `from` textul devine `text`),
 * apoi {type:"done", ...răspunsul complet} sau {type:"error", error}.
 */

/** Primește tot textul scris până acum. `false` = oprește scrisul (omul a apăsat Stop). */
export type OnText = (soFar: string) => boolean | void;

const withoutFence = (raw: string) => raw.trimStart().replace(/^```(?:json)?\s*/i, "");

/** Textul de arătat din ce a scris modelul până acum. */
export function partialReply(raw: string): string {
  if ("```json".startsWith(raw.trim().toLowerCase())) return "";
  const t = withoutFence(raw);
  if (!t.startsWith("{")) return t;
  const start = /"reply"\s*:\s*"/.exec(t);
  if (!start) return "";
  let body = "";
  for (let i = start.index + start[0].length; i < t.length; i++) {
    const c = t[i]!;
    if (c === '"') break;
    if (c !== "\\") {
      body += c === "\n" ? "\\n" : c === "\r" ? "" : c === "\t" ? "\\t" : c;
      continue;
    }
    const len = t[i + 1] === "u" ? 6 : 2;
    if (i + len > t.length) break; // secvență neterminată: vine cu bucata următoare
    body += t.slice(i, i + len);
    i += len - 1;
  }
  try {
    return (JSON.parse(`"${body}"`) as string).replace(/[\uD800-\uDBFF]$/, "");
  } catch {
    return "";
  }
}

/** Răspunsul complet. Dacă JSON-ul e tăiat sau lipsește, rămâne textul, niciodată JSON brut pe ecran. */
export function parseAgentReply(raw: string): { reply: string; actions: any[] } {
  const t = withoutFence(raw).replace(/```\s*$/, "").trim();
  for (const candidate of [t, t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)]) {
    try {
      const p = JSON.parse(candidate);
      if (p && typeof p === "object") return { reply: String(p.reply || ""), actions: Array.isArray(p.actions) ? p.actions : [] };
    } catch {
      // încercăm varianta următoare
    }
  }
  return { reply: partialReply(raw).trim(), actions: [] };
}

/** Citește un răspuns HTTP linie cu linie. */
export async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      rest += decoder.decode(value, { stream: !done });
      const lines = rest.split("\n");
      rest = done ? "" : lines.pop()!;
      for (const l of lines) if (l.trim()) yield l.trim();
      if (done) return;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

/** Trimite doar ce s-a schimbat față de textul trimis înainte. */
export function textEmitter(send: (event: { type: "text"; from: number; text: string }) => void, minGapMs = 50) {
  let sent = "";
  let last = 0;
  return (next: string) => {
    if (next === sent || Date.now() - last < minGapMs) return;
    let from = 0;
    while (from < sent.length && from < next.length && sent[from] === next[from]) from++;
    send({ type: "text", from, text: next.slice(from) });
    sent = next;
    last = Date.now();
  };
}

/** Răspuns întrerupt după ce o parte a ajuns deja pe ecran. */
export class ReplyCutError extends Error {
  constructor(public readonly partial: string, cause: unknown) {
    super("Răspunsul s-a întrerupt.", { cause });
  }
}

/** În aplicație: citește răspunsul de la /api/chat, cu sau fără flux. */
export async function readChatResponse(res: Response, onText: (text: string) => void): Promise<any> {
  if (!res.body || !(res.headers.get("content-type") || "").includes("ndjson")) return res.json();
  let text = "";
  try {
    for await (const line of readLines(res.body)) {
      const e = JSON.parse(line);
      if (e.type === "text") onText((text = text.slice(0, e.from) + e.text));
      else return e; // done sau error
    }
    throw new TypeError("Failed to fetch"); // închis înainte de final: ca o cădere de rețea
  } catch (err) {
    if (text) throw new ReplyCutError(text, err);
    throw err;
  }
}
