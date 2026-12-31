import assert from "node:assert/strict";
import test from "node:test";

const store = new Map<string, string>();
let room = Infinity;
const used = () => [...store].reduce((n, [k, v]) => n + k.length + v.length, 0);
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (used() - (store.get(k)?.length || 0) + v.length > room) throw new Error("QuotaExceededError");
    store.set(k, v);
  },
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
const { saveAll, unsavedText } = await import("../src/lib/storage-room");
const { accessGuard } = await import("../src/lib/access-guard.server");

test("memoria plină: ce nu s-a salvat se spune, iar locul se face doar din ce se reface singur", () => {
  store.set("ap_umplutura", "x".repeat(900));
  store.set("ap_vreme_cache", "y".repeat(60));
  room = 1000;
  assert.deepEqual(saveAll([["ap_agent_reminders", "r".repeat(40)], ["ap_agent_chat_messages", "c".repeat(500)]]), ["ap_agent_chat_messages"]);
  assert.equal(store.get("ap_agent_reminders")!.length, 40, "mementoul a intrat după ce s-a golit copia temporară");
  assert.ok(store.has("ap_umplutura") && !store.has("ap_vreme_cache"));
  assert.match(unsavedText(["ap_agent_reminders", "ap_agent_tasks"]), /NU s-au salvat: mementourile și sarcinile\./);
  room = Infinity;
  assert.deepEqual(saveAll([["ap_agent_chat_messages", "c".repeat(500)]]), []);
});

const visit = (path: string, method = "GET", key?: string) => {
  let out: number | "trece" = "trece";
  const res: any = { status(s: number) { out = s; return this; }, json() {} };
  accessGuard({ path, method, headers: {}, socket: {}, get: () => key } as any, res, () => {});
  return out;
};
test("fără cheie, datele și trimiterile sunt închise; conversația merge", () => {
  const old = process.env.AP_ACCESS_KEY;
  delete process.env.AP_ACCESS_KEY;
  for (const p of ["/api/whatsapp/inbox", "/API/WhatsApp/Send", "/api/whatsapp/advanced/send", "/api/integrations/efactura/export/csv", "/api/integrations/telegram/send", "/api/integrations/knowledge-workspace/x", "/api/tenders", "/api/work", "/api/meetings/x", "/api/mcp-client/servers", "/api/tender-dossier/x"]) assert.equal(visit(p), 503, p);
  for (const p of ["/api/chat", "/api/health", "/api/whatsapp/webhook", "/api/integrations/public/x", "/api/library/manifest"]) assert.equal(visit(p), "trece", p);
  process.env.AP_ACCESS_KEY = "parola";
  assert.equal(visit("/api/whatsapp/inbox"), 401);
  assert.equal(visit("/api/whatsapp/inbox", "GET", "parola"), "trece");
  if (old === undefined) delete process.env.AP_ACCESS_KEY;
  else process.env.AP_ACCESS_KEY = old;
});
