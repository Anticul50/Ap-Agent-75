import { useEffect, useState } from "react";
import { addMcpServer, refreshMcpServers, removeMcpServer, useMcpServers } from "../lib/mcp-tools";

const field = "min-h-[44px] px-3 rounded-xl bg-[#0b0914] border border-purple-500/70 text-white text-base w-full";
const btn = "min-h-[44px] px-4 rounded-xl text-sm font-semibold disabled:opacity-60";

/** Unelte externe: legi un server MCP, iar Aura îi folosește uneltele din conversație. */
export function McpClientPanel() {
  const servers = useMcpServers();
  const [f, setF] = useState({ name: "", url: "", key: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => void refreshMcpServers().catch((e) => setMsg(e.message)), []);
  const attempt = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      setMsg(ok);
      return true;
    } catch (e: any) {
      setMsg(e?.message || "Nu a mers.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="mcp-client" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3">
      <h3 id="mcp-client" className="text-base font-bold text-white">Unelte externe (MCP)</h3>
      <p className="text-sm text-purple-200/90">
        Leagă un server MCP (de exemplu al unui program pe care îl folosești), iar Aura îi folosește uneltele când îi ceri. Ce doar citește merge direct; orice altceva cere „da”-ul tău.
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await attempt(() => addMcpServer(f), "Legat. Uneltele lui sunt mai jos.")) setF({ name: "", url: "", key: "" });
        }}
      >
        <label className="text-sm text-purple-100 flex flex-col gap-1">
          Adresa serverului
          <input type="url" required placeholder="https://…/mcp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} className={field} />
        </label>
        <label className="text-sm text-purple-100 flex flex-col gap-1">
          Nume (opțional)
          <input value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} />
        </label>
        <label className="text-sm text-purple-100 flex flex-col gap-1">
          Cheia lui, dacă cere una
          <input type="password" autoComplete="off" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} className={field} />
        </label>
        <button type="submit" disabled={busy} className={`${btn} bg-purple-600 text-white self-start`}>{busy ? "Verific…" : "Leagă serverul"}</button>
      </form>
      <p role="status" className="text-sm text-amber-100 empty:hidden">{msg}</p>
      {servers.map((s) => (
        <article key={s.id} aria-label={s.name} className="border border-purple-900/50 rounded-xl p-3 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm text-purple-100 min-w-0 break-all"><strong className="text-white">{s.name}</strong><br />{s.url}</p>
            <button type="button" disabled={busy} aria-label={`Dezleagă ${s.name}`} onClick={() => attempt(() => removeMcpServer(s.id), "Legătura e ștearsă.")} className={`${btn} border border-purple-700/60 text-purple-100 shrink-0`}>Dezleagă</button>
          </div>
          <ul className="text-sm text-purple-100 list-disc pl-5 flex flex-col gap-1">
            {s.tools.map((t) => <li key={t.name}><strong>{t.name}</strong>{t.readOnly ? "" : " (cere „da”)"}{t.description ? `: ${t.description}` : ""}</li>)}
          </ul>
        </article>
      ))}
    </section>
  );
}
