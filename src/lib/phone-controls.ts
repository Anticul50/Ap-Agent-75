/** „Deschide YouTube”, „aprinde lanterna”, „volum la jumătate”, „pauză la muzică”: comenzile telefonului, în aplicația Android. */
import type { AgentAction } from "./agent-types";
import { foldText } from "./local-list";

export type PhoneAction = "phone_open_app" | "phone_torch" | "phone_volume" | "phone_media";
export const isPhoneAction = (t: string): t is PhoneAction => /^phone_(?:open_app|torch|volume|media)$/.test(t);
export interface PhoneApp {
  name: string;
  pkg: string;
}

const COMMAND = /^(?:te rog )?/.source;
const PERCENT: Record<string, number> = { zero: 0, jumatate: 50, maxim: 100, maximum: 100, minim: 10 };

/** Comanda clară pentru telefon, altfel null. „Deschide X” e ales doar dacă X nu e o secțiune a aplicației. */
export function parsePhoneCommand(raw: string): AgentAction | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/ te rog$/, "");
  const m = (re: string) => new RegExp(COMMAND + re).exec(t);
  const torch = m("(aprinde|porneste|deschide|stinge|opreste|inchide)(?:-mi)? (?:lanterna|blitul)$");
  if (torch) return { type: "phone_torch", value: /aprinde|porneste|deschide/.test(torch[1]!) ? "on" : "off" };
  if (m("(?:da |pune |fa )?(?:volumul |sunetul |muzica )?mai tare$") || m("(?:creste|mareste|ridica) (?:volumul|sunetul)$")) return { type: "phone_volume", value: "up" };
  if (m("(?:da |pune |fa )?(?:volumul |sunetul |muzica )?mai incet$") || m("(?:scade|micsoreaza|coboara) (?:volumul|sunetul)$")) return { type: "phone_volume", value: "down" };
  const vol = m("(?:(?:pune|seteaza|da|fa) )?(?:volumul|volum|sunetul) (?:la|pe) (\\d{1,3}|zero|jumatate|maxim|maximum|minim)(?: ?%| la suta)?$");
  if (vol) return { type: "phone_volume", value: String(PERCENT[vol[1]!] ?? Math.min(100, Number(vol[1]))) };
  if (m("(?:pune |da )?(?:pauza (?:la )?muzic\\w*|muzica pe pauza)$") || m("opreste (?:muzica|melodia|piesa)$")) return { type: "phone_media", value: "pause" };
  if (m("(?:da drumul la|porneste|continua|reia) (?:muzica|melodia|piesa)$")) return { type: "phone_media", value: "play" };
  if (m("(?:(?:pune|da|treci la) )?(?:melodia|piesa) urmatoare$") || m("urmatoarea (?:melodie|piesa)$")) return { type: "phone_media", value: "next" };
  if (m("(?:(?:pune|da|treci la) )?(?:melodia|piesa) (?:anterioara|dinainte)$")) return { type: "phone_media", value: "previous" };
  const app = m("(?:deschide|porneste|intra (?:in|pe))(?:-mi)? (?:aplicatia )?(.{2,40})$");
  if (app && typeof window !== "undefined" && window.APNative?.listApps) {
    // „Deschide harta” pornește o aplicație doar dacă ea chiar există; altfel cererea merge mai departe.
    const hit = matchApp(app[1]!, readApps());
    if (hit.length === 1 && /aplicatia/.test(app[0]!) === false && SECTION.test(app[1]!)) return null;
    if (hit.length === 1 || /aplicatia/.test(app[0]!)) return { type: "phone_open_app", title: hit[0]?.name || app[1]! };
  }
  return null;
}
const SECTION = /^(?:sectiunea |meniul |modulul )?(?:sarcini(?:le)?|taskuri(?:le)?|rutine(?:le)?|memento\S*|hunter|chat(?:ul)?|istoric(?:ul)?|memori[ae]|bibliotec[ae]|comenzi(?:le)?|intalniri(?:le)?|de urmarit|setari(?:le)?|oferte(?:le)?|licitatii(?:le)?|instrumente(?:le)?|integrari(?:le)?|proiecte(?:le)?|echipa.*|studio|academy|agency|hub|etichal.*)$/;

function readApps(): PhoneApp[] {
  try {
    const v = JSON.parse(window.APNative?.listApps?.() || "[]");
    return Array.isArray(v) ? v.filter((a) => a?.name && a?.pkg) : [];
  } catch {
    return [];
  }
}

const key = (s: string) => foldText(s).replace(/[^a-z0-9]+/g, "");
const ALIAS: Record<string, string> = { harti: "maps", hartile: "maps", harta: "maps", telefonul: "telefon", mesajele: "mesaje", pozele: "galerie", galeria: "galerie", muzica: "music", calculatorul: "calculator", magazinplay: "playstore", ceasul: "ceas", setariletelefonului: "setari", camera: "camera" };

/** Întâi numele exact, apoi începutul numelui, apoi numele care îl conține. */
export function matchApp(asked: string, apps: PhoneApp[]): PhoneApp[] {
  const all = [key(asked), ALIAS[key(asked)] || ""].filter((x) => x.length >= 2);
  for (const test of [(n: string, q: string) => n === q, (n: string, q: string) => q.length >= 3 && n.startsWith(q), (n: string, q: string) => q.length >= 4 && n.includes(q)]) {
    const hit = apps.filter((a) => all.some((q) => test(key(a.name), q)));
    if (hit.length) return hit;
  }
  return [];
}

/** Execută și spune ce s-a întâmplat, cu ✓ sau ✗. */
export function runPhoneAction(act: AgentAction): string {
  const n = typeof window === "undefined" ? undefined : window.APNative;
  if (!n?.phoneTorch || !n.phoneVolume || !n.phoneMedia || !n.openApp) return n ? "✗ Pentru comenzile telefonului instalează versiunea nouă a aplicației Android" : "✗ Comenzile telefonului merg doar în aplicația Android";
  const v = String(act.value || "").trim().toLowerCase();
  if (act.type === "phone_torch") {
    const on = !/^(?:off|sting|oprit|0|false)/.test(v);
    const e = n.phoneTorch(on);
    return e ? `✗ ${e}` : `✓ Lanterna e ${on ? "aprinsă" : "stinsă"}`;
  }
  if (act.type === "phone_volume") {
    const level = v === "up" ? -2 : v === "down" ? -1 : v === "mute" ? 0 : Number(v.replace("%", ""));
    if (!v || !Number.isFinite(level)) return "✗ Spune-mi volumul, de exemplu 50";
    const r = n.phoneVolume(level);
    return /^\d+$/.test(r) ? `✓ Volumul e la ${r}%` : `✗ ${r}`;
  }
  if (act.type === "phone_media") {
    const e = n.phoneMedia(v);
    return e ? `✗ ${e}` : `✓ ${{ play: "Am pornit muzica", pause: "Am pus pauză", next: "Melodia următoare", previous: "Melodia dinainte" }[v] || "Gata"}`;
  }
  const asked = String(act.title || act.value || "").trim();
  const hit = matchApp(asked, readApps());
  if (hit.length !== 1) return hit.length ? `✗ Găsesc mai multe: ${hit.slice(0, 5).map((a) => a.name).join(", ")}. Spune-mi care` : `✗ Nu găsesc aplicația „${asked}” pe telefon`;
  const e = n.openApp(hit[0]!.pkg);
  return e ? `✗ ${e}` : `✓ Am deschis ${hit[0]!.name}`;
}
