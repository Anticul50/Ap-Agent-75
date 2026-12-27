/** Întrebările despre sport care au răspuns direct din date: scoruri, clasamente, meciurile unei echipe. */
import type { AgentAction } from "./agent-types";
import { apiFetch } from "./access-key";
import { foldText } from "./local-list";

const LEAGUE = "(liga 1|superliga|liga campionilor|champions league|europa league|conference league|premier league|la liga|serie a|bundesliga|ligue 1|nba|anglia|spania|italia|germania|franta)";

export function parseSportCommand(raw: string): AgentAction | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog |aura,? |spune-mi |zi-mi |arata-mi |vreau )/, "");
  const act = (value: string, query: string): AgentAction => ({ type: "sport_read", value, query: query.trim() });
  const table = new RegExp(`^(?:care e |cum arata )?clasament(?:ul)?(?: (?:la|in|din|pentru))? ${LEAGUE}$`).exec(t);
  if (table) return act("table", table[1]!);
  const scores = new RegExp(`^(?:ce )?(?:scoruri|scorurile|rezultate|rezultatele|meciuri|meciurile)(?: (?:sunt|au fost|de))*(?: (?:azi|astazi))?(?: (?:la|in|din|de))* ${LEAGUE}(?: (?:azi|astazi|de azi))?$`).exec(t);
  if (scores) return act("scores", scores[1]!);
  if (/^(?:ce )?(?:scoruri|scorurile|meciuri|meciurile)(?: (?:sunt|au fost))?(?: (?:de )?(?:fotbal))?(?: de)? (?:azi|astazi)(?: la fotbal)?$/.test(t)) return act("scores", "liga 1");
  const team = /^(?:cum a jucat|cand joaca|cu cine joaca|cand mai joaca|scorul la|ce scor a facut|urmatorul meci (?:al|a|la)) (.{2,30}?)(?: (?:azi|astazi|aseara|ieri|la fotbal|data viitoare))*$/.exec(t);
  return team && !/^(?:el|ea|ei|noi|copiii|la )\b/.test(team[1]!) ? act("team", team[1]!) : null;
}

export async function readSport(act: AgentAction): Promise<string> {
  const kind = act.value === "table" || act.value === "team" ? act.value : "scores";
  const r = await apiFetch(`/api/sport?kind=${kind}&q=${encodeURIComponent(String(act.query || act.title || ""))}`).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok || !d?.text) throw new Error(d?.error || "Nu pot citi rezultatele: verifică internetul.");
  return d.text;
}
