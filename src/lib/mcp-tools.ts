/** Uneltele externe (MCP) legate de utilizator: lista lor, ținută pe dispozitiv, și folosirea lor prin server. */
import { useSyncExternalStore } from "react";
import { apiFetch } from "./access-key";
import { foldText, localList } from "./local-list";

export interface McpServerView {
  id: string;
  name: string;
  url: string;
  hasKey: boolean;
  tools: Array<{ name: string; description: string; readOnly: boolean; fields: string[] }>;
}

export const mcpServers = localList<McpServerView>("ap_mcp_servers_v1", 12, (s) => typeof s?.id === "string" && Array.isArray(s.tools));
export const useMcpServers = () => useSyncExternalStore(mcpServers.subscribe, mcpServers.get);

async function call(path: string, method = "GET", body?: object): Promise<any> {
  const res = await apiFetch(`/api/mcp-client${path}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || "Serverul AP Agent nu a răspuns. Încearcă din nou.");
  if (Array.isArray(data.servers)) mcpServers.set(data.servers);
  return data;
}

export const refreshMcpServers = () => call("/servers");
export const addMcpServer = (s: { name: string; url: string; key: string }) => call("/servers", "POST", s);
export const removeMcpServer = (id: string) => call(`/servers/${encodeURIComponent(id)}`, "DELETE");

export function findMcpTool(tool: string, server = "") {
  const t = foldText(tool);
  const s = mcpServers.get().find((x) => (!server || foldText(x.name) === foldText(server) || x.id === server) && x.tools.some((y) => foldText(y.name) === t));
  const found = s?.tools.find((y) => foldText(y.name) === t);
  return s && found ? { server: s, tool: found } : null;
}

/** Datele cerute de unealtă, ca obiect. Textul simplu merge în singurul câmp al uneltei. */
export function toolArgs(input: unknown, fields: string[]): Record<string, unknown> {
  if (input && typeof input === "object" && !Array.isArray(input)) return input as Record<string, unknown>;
  const raw = String(input ?? "").trim();
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {
    /* text simplu */
  }
  const need = fields.filter((f) => f.endsWith("*"));
  const one = (need.length === 1 ? need[0] : fields.length === 1 ? fields[0] : "")?.replace("*", "");
  if (!one) throw new Error(`Unealta cere: ${fields.join(", ").replace(/\*/g, " (obligatoriu)")}.`);
  return { [one]: raw };
}

export async function callMcpTool(tool: string, server: string, input: unknown, confirmed: boolean): Promise<{ name: string; text: string }> {
  const hit = findMcpTool(tool, server);
  if (!hit) throw new Error(`Nu am unealta „${tool}” la serverele legate.`);
  const out = await call("/call", "POST", { server: hit.server.id, tool: hit.tool.name, args: toolArgs(input, hit.tool.fields), confirmed });
  return { name: `${hit.tool.name} (${hit.server.name})`, text: String(out.text || "") };
}
