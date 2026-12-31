/** Scoruri, clasamente și meciurile unei echipe. Date publice ESPN, fără cheie (interfață neoficială: dacă se schimbă, spunem că nu merge). */
import type { Request, Response } from "express";

const API = "https://site.api.espn.com/apis";
/** nume în română → [codul ESPN, numele afișat] */
export const LEAGUES: Record<string, [string, string]> = {
  "liga 1": ["soccer/rou.1", "Liga 1"],
  superliga: ["soccer/rou.1", "Superliga"],
  "liga campionilor": ["soccer/uefa.champions", "Liga Campionilor"],
  "champions league": ["soccer/uefa.champions", "Liga Campionilor"],
  "europa league": ["soccer/uefa.europa", "Europa League"],
  "conference league": ["soccer/uefa.europa.conf", "Conference League"],
  "premier league": ["soccer/eng.1", "Premier League"],
  anglia: ["soccer/eng.1", "Premier League"],
  "la liga": ["soccer/esp.1", "La Liga"],
  spania: ["soccer/esp.1", "La Liga"],
  "serie a": ["soccer/ita.1", "Serie A"],
  italia: ["soccer/ita.1", "Serie A"],
  bundesliga: ["soccer/ger.1", "Bundesliga"],
  germania: ["soccer/ger.1", "Bundesliga"],
  "ligue 1": ["soccer/fra.1", "Ligue 1"],
  franta: ["soccer/fra.1", "Ligue 1"],
  nba: ["basketball/nba", "NBA"],
};
const TEAM_IN = ["soccer/rou.1", "soccer/uefa.champions", "soccer/uefa.europa", "soccer/uefa.europa.conf", "soccer/eng.1", "soccer/esp.1", "soccer/ita.1", "soccer/ger.1", "soccer/fra.1", "soccer/uefa.nations", "soccer/fifa.worldq.uefa", "soccer/uefa.euroq", "soccer/fifa.friendly", "basketball/nba"];
/** Cum le zicem noi → cum le scrie sursa. */
const ALIAS: Record<string, string> = { steaua: "fcsb", craiova: "universitatea craiova", cfr: "cfr cluj", "u cluj": "universitatea cluj", nationala: "romania", "nationala romaniei": "romania", bayern: "bayern munich", "bayern munchen": "bayern munich", "inter milano": "internazionale", inter: "internazionale", psg: "paris saint-germain", barca: "barcelona", atletico: "atletico madrid", man: "manchester united", city: "manchester city" };
const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 -]/g, " ").replace(/\s+/g, " ").trim();

export type GetJson = (url: string) => Promise<any>;
const cache = new Map<string, { at: number; data: any }>();
const realGet: GetJson = async (url) => {
  const old = cache.get(url);
  if (old && Date.now() - old.at < 60_000) return old.data;
  const r = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  if (cache.size > 60) cache.clear();
  cache.set(url, { at: Date.now(), data });
  return data;
};

export interface Match {
  at: number;
  league: string;
  home: string;
  away: string;
  score: string;
  state: "pre" | "in" | "post";
  /** Amânat, anulat etc. */
  off: boolean;
  minute: string;
}
export function readMatches(data: any): Match[] {
  const league = String(data?.leagues?.[0]?.name || "");
  return (Array.isArray(data?.events) ? data.events : []).flatMap((e: any): Match[] => {
    const c = e?.competitions?.[0];
    const side = (w: string) => c?.competitors?.find((x: any) => x?.homeAway === w);
    const type = c?.status?.type || e?.status?.type || {};
    const [h, a] = [side("home"), side("away")];
    const at = Date.parse(e?.date);
    if (!h?.team?.displayName || !a?.team?.displayName || !Number.isFinite(at)) return [];
    return [{ at, league, home: h.team.displayName, away: a.team.displayName, score: `${h.score ?? ""}–${a.score ?? ""}`, state: type.state === "in" || type.state === "post" ? type.state : "pre", off: /POSTPONED|CANCEL|ABANDON|SUSPEND/i.test(String(type.name || "")), minute: String(type.shortDetail || "") }];
  });
}
const day = (ms: number) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long" }).format(ms);
const hour = (ms: number) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit" }).format(ms);
const ymd = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(ms).replace(/-/g, "");
const line = (m: Match) => (m.off ? `${m.home} – ${m.away}: amânat sau anulat` : m.state === "pre" ? `${m.home} – ${m.away}, la ${hour(m.at)}` : `${m.home} ${m.score} ${m.away}${m.state === "in" ? ` (se joacă, ${m.minute})` : ""}`);

export async function sportAnswer(kind: string, asked: string, get: GetJson = realGet, now = Date.now()): Promise<string> {
  const q = flat(asked);
  if (kind === "table") {
    const [code, name] = LEAGUES[q] || LEAGUES["liga 1"]!;
    const d = await get(`${API}/v2/sports/${code}/standings`);
    const groups = (d?.children?.length ? d.children : [d]).filter((g: any) => g?.standings?.entries?.length);
    if (!groups.length) throw new Error("fără clasament");
    const stat = (e: any, n: string) => e?.stats?.find((s: any) => s?.name === n || s?.type === n)?.displayValue ?? "";
    const parts = groups.slice(0, 2).map((g: any) => {
      const rows = [...g.standings.entries].sort((a: any, b: any) => (Number(stat(a, "rank") || stat(a, "playoffSeed")) || 99) - (Number(stat(b, "rank") || stat(b, "playoffSeed")) || 99)).slice(0, 10);
      const pts = (e: any) => (stat(e, "points") ? `${stat(e, "points")} puncte` : `${stat(e, "wins")} victorii, ${stat(e, "losses")} înfrângeri`);
      return `${groups.length > 1 ? `${g.name || ""}\n` : ""}${rows.map((e: any, i: number) => `${i + 1}. ${e.team?.displayName}: ${pts(e)}`).join("\n")}`;
    });
    return `Clasament ${name}:\n${parts.join("\n\n")}`;
  }
  if (kind === "team") {
    const want = (ALIAS[q] || q).split(" ").filter((w) => w.length > 1 && !["fc", "cs", "ac", "de", "la"].includes(w));
    if (!want.length) return "Spune-mi ce echipă te interesează.";
    const dates = `${ymd(now - 21 * 864e5)}-${ymd(now + 21 * 864e5)}`;
    const got = await Promise.allSettled(TEAM_IN.map((c) => get(`${API}/site/v2/sports/${c}/scoreboard?dates=${dates}&limit=400`)));
    if (got.every((g) => g.status === "rejected")) throw new Error("sursa nu răspunde");
    const is = (name: string) => want.every((w) => flat(name).split(/[ -]/).some((x) => x === w || (w.length > 4 && x.startsWith(w))) || flat(name).includes(want.join(" ")));
    const all = got.flatMap((g) => (g.status === "fulfilled" ? readMatches(g.value) : [])).filter((m) => is(m.home) || is(m.away)).sort((a, b) => a.at - b.at);
    if (!all.length) return `Nu găsesc niciun meci pentru „${asked}” în ultimele și următoarele trei săptămâni, în competițiile pe care le urmăresc.`;
    const live = all.find((m) => m.state === "in");
    const last = [...all].reverse().find((m) => m.state === "post" && !m.off);
    const next = all.find((m) => m.state === "pre" && !m.off && m.at > now - 3600_000);
    return [live && `Acum: ${line(live)}, ${live.league}.`, last && `Ultimul meci, ${day(last.at)}: ${line(last)} (${last.league}).`, next ? `Urmează ${day(next.at)}: ${line(next)} (${next.league}).` : "Nu văd un meci programat în următoarele trei săptămâni."].filter(Boolean).join("\n");
  }
  const [code, name] = LEAGUES[q] || LEAGUES["liga 1"]!;
  const today = readMatches(await get(`${API}/site/v2/sports/${code}/scoreboard?dates=${ymd(now)}`));
  if (today.length) return `${name}, azi:\n${today.map(line).join("\n")}`;
  const near = readMatches(await get(`${API}/site/v2/sports/${code}/scoreboard?dates=${ymd(now - 10 * 864e5)}-${ymd(now + 14 * 864e5)}&limit=200`)).sort((a, b) => a.at - b.at);
  const lastDay = near.filter((m) => m.state === "post" && !m.off).slice(-6);
  const next = near.find((m) => m.state === "pre" && !m.off && m.at > now);
  if (!lastDay.length && !next) return `${name}: niciun meci azi și niciunul apropiat în program.`;
  return [`${name}: azi nu se joacă.`, lastDay.length && `Ultimele rezultate:\n${lastDay.map((m) => `${line(m)}, ${day(m.at)}`).join("\n")}`, next && `Primul meci care urmează: ${line(next)}, ${day(next.at)}.`].filter(Boolean).join("\n");
}

export async function sportRoute(req: Request, res: Response): Promise<void> {
  try {
    res.json({ text: `${await sportAnswer(String(req.query.kind || "scores"), String(req.query.q || "").slice(0, 80))}\nSursa: ESPN.` });
  } catch (e: any) {
    console.warn(`[sport] ${e?.message || e}`);
    res.status(502).json({ error: "Nu pot citi acum rezultatele sportive. Încearcă din nou puțin mai târziu." });
  }
}
