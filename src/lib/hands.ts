/**
 * Aura lucrează în altă aplicație: se uită la ecran, alege UN pas, îl face, se uită din nou.
 * Ce cere „da” hotărăște codul de aici, nu modelul: trimiteri, plăți, ștergeri, publicări, apeluri, instalări.
 */
import type { Autonomy } from "./autonomy";
import type { AgentAction } from "./agent-types";
import { createButtonNameSession, screenSignature } from "./button-names";
import { vibrateHaptic } from "./haptics";
import { foldText } from "./local-list";
import { matchApp, type PhoneApp } from "./phone-controls";

export interface ScreenNode {
  i: number;
  t: string;
  tap?: boolean;
  edit?: boolean;
  scroll?: boolean;
  on?: boolean;
  off?: boolean;
  secret?: boolean;
  id?: string;
  /** Poziția pe ecran („l,t,r,b”) pentru butoane fără nume, ca să nu fie întrebate de două ori. */
  box?: string;
  /** Nume recunoscut din imagine (sau din memoria locală a butoanelor fără nume). */
  guessed?: string;
}
export interface Screen {
  pkg: string;
  app: string;
  nodes: ScreenNode[];
  forbidden?: boolean;
  error?: string;
}
export interface HandStep {
  do: "open" | "tap" | "type" | "enter" | "scroll" | "back" | "home" | "wait" | "done" | "fail";
  i?: number;
  text?: string;
  app?: string;
  dir?: "up" | "down";
  say?: string;
  risky?: boolean;
}
export const MAX_STEPS = 30;

/** Cuvinte de pe butoane care schimbă ceva în afara ecranului. Se caută la început de cuvânt, fără diacritice. */
const RISKY =
  /(?:^|[^a-z])(?:trimi|expedi|send|poste(?:aza|z|are)|public|distribu|share|tweet|raspund|reply|plat|achit|pay|cumpar|buy|comand|order|checkout|rezerv|book|finaliz|confirm|accept|semn(?:eaza|are)|sign(?! in)|sterg|delete|elimin|remove|goleste|clear|reset|format|renunt|cancel|anuleaz|abon|subscri|dezabon|unsubscri|urmareste|follow|apel(?:eaza)?(?![a-z])|suna(?![a-z])|call|transfer|deposit|retrage|instal|dezinstal|uninstall|update(?![a-z])|actualiz|permit|allow|activeaz|enable|dezactiveaz|disable|bloche|block|report(?![a-z])|raport(?:eaza)|deconect|log ?out|sign out|inchide contul|like(?![a-z])|apreciaz|invit)/;
/** „Post” e buton doar singur la început („Post”, nu „rețete de post”). */
const risky = (name: string, id: string) => RISKY.test(name) || /^post(?![a-z])/.test(name) || RISKY.test(id) || /(?:^| )post(?: |$)/.test(id);
const SETTINGS_APP = /settings|setari/i;

/** De ce cere pasul „da” ("" = nu cere). `typed` = a scris deja ceva în aplicația aceasta. */
export function needsYes(step: HandStep, screen: Screen, mode: Autonomy, typed: string): string {
  if (step.do !== "tap" && step.do !== "enter" && step.do !== "type") return "";
  const n = screen.nodes.find((x) => x.i === step.i);
  const guessed = Boolean(n && !n.t && n.guessed);
  const name = n?.t || (guessed ? `probabil: ${n!.guessed}` : n?.id || "");
  const what = step.do === "type" ? `Scriu „${step.text || ""}”${name ? ` în „${name}”` : ""}` : step.do === "enter" ? "Apăs tasta de trimis de pe tastatură" : name ? `Apăs „${name.slice(0, 120)}”` : "Apăs un buton fără nume";
  const withText = step.do !== "type" && typed ? `. Textul scris: „${typed.slice(0, 400)}”` : "";
  if (mode === "careful") return what + withText;
  if (step.do === "type") return "";
  if (step.do === "enter") {
    // Căutarea nu trimite nimic nimănui; o adresă lungă scrisă în bară ar putea duce date afară.
    const search = /caut|search|find|gases/.test(foldText(`${n?.t || ""} ${n?.id || ""}`)) || /caut|search/.test(foldText(n?.id || ""));
    return search && typed.length < 80 && !/[/?=@]/.test(typed) ? "" : what + withText;
  }
  // Un buton numit din imagine cere mereu „da” înainte de apăsare.
  if (guessed) return what + withText;
  // Rândurile lungi (o conversație, o știre) nu sunt butoane: ne uităm la începutul lor.
  if (step.risky || SETTINGS_APP.test(screen.pkg) || risky(foldText((n?.t || "").slice(0, 45)), foldText((n?.id || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ")))) return what + withText;
  return !name && typed ? what + withText : "";
}

/** Ecranul, ca text scurt pentru model. */
export const screenText = (s: Screen): string =>
  s.nodes
    .map((n) => {
      const label = n.t
        ? n.t
        : n.guessed
          ? n.id
            ? `probabil: ${n.guessed} (${n.id})`
            : `probabil: ${n.guessed}`
          : n.id
            ? `(fără nume, ${n.id})`
            : "(fără nume)";
      return `${n.i} ${[n.edit ? "câmp" : n.tap ? "buton" : "text", n.scroll && "derulabil", n.on === true && "bifat", n.on === false && "nebifat", n.off && "inactiv", n.secret && "parolă"].filter(Boolean).join(" ")}: ${label}`;
    })
    .join("\n")
    .slice(0, 14_000);

export interface NameButtonRequest {
  imageBase64: string;
  mimeType: string;
  app: string;
  pkg: string;
}

export interface HandsDeps {
  look: () => Screen;
  act: (step: object) => string;
  say: (text: string) => void;
  ask: (text: string) => Promise<"yes" | "no" | "stop">;
  next: (body: object) => Promise<HandStep>;
  stopped: () => boolean;
  apps: PhoneApp[];
  mode: Autonomy;
  wait?: (ms: number) => Promise<void>;
  /** Decupează imaginea mică (JPEG base64) a unui buton fără nume (Android 11+). */
  crop?: (i: number) => string;
  /** Cere serverului numele butonului din imagine. */
  nameButton?: (body: NameButtonRequest) => Promise<{ name: string; sure: boolean }>;
}

const MAX_BUTTON_LOOKUPS_PER_STEP = 6;

/** Rezultatul începe cu ✓ sau ✗. La final semnalează și prin vibrație (dacă e pornită). */
export async function runHands(goal: string, startApp: string, d: HandsDeps): Promise<string> {
  const res = await runHandsInner(goal, startApp, d);
  if (res.startsWith("✓")) vibrateHaptic("done");
  else if (res !== "✗ M-ai oprit") vibrateHaptic("no");
  return res;
}

async function runHandsInner(goal: string, startApp: string, d: HandsDeps): Promise<string> {
  const wait = d.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const btnMemory = createButtonNameSession();
  const past: string[] = [];
  const refused = new Set<string>();
  let typed = "";
  let same = 0;
  let lastKey = "";
  if (startApp) {
    const hit = matchApp(startApp, d.apps);
    if (hit.length !== 1) return hit.length ? `✗ Găsesc mai multe aplicații: ${hit.slice(0, 5).map((a) => a.name).join(", ")}. Spune-mi care` : `✗ Nu găsesc aplicația „${startApp}” pe telefon`;
    const e = d.act({ do: "open", pkg: hit[0]!.pkg });
    if (e) return `✗ ${e}`;
    past.push(`am deschis ${hit[0]!.name}`);
    await wait(900);
  }
  for (let k = 0; k < MAX_STEPS; k++) {
    if (d.stopped()) return "✗ M-ai oprit";
    const s = d.look();
    if (d.stopped()) return "✗ M-ai oprit";
    if (s.error) return `✗ ${s.error}`;
    if (s.forbidden) return `✗ Am ajuns în ${s.app || "altă aplicație"}. Aici lucrezi doar tu; m-am oprit`;

    // Recunoaștem butoanele fără text (întâi din memoria locală, apoi din imagine o singură dată per buton).
    const sig = screenSignature(s);
    const unnamed: ScreenNode[] = [];
    for (const n of s.nodes) {
      if (!n.tap || n.t || n.secret) continue;
      const found = btnMemory.lookup(s.pkg, n, sig);
      if (found.hit) {
        if (found.name) n.guessed = found.name;
      } else if (!n.off) {
        unnamed.push(n);
      }
    }
    if (unnamed.length && d.crop && d.nameButton) {
      let askedCount = 0;
      for (const n of unnamed) {
        if (askedCount >= MAX_BUTTON_LOOKUPS_PER_STEP) break;
        if (d.stopped()) return "✗ M-ai oprit";
        const img = d.crop(n.i);
        if (!img) {
          btnMemory.record(s.pkg, s.app, n, sig, { name: "", sure: false });
          continue;
        }
        askedCount++;
        try {
          const res = await d.nameButton({ imageBase64: img, mimeType: "image/jpeg", app: s.app, pkg: s.pkg });
          btnMemory.record(s.pkg, s.app, n, sig, res);
          if (res.name) n.guessed = res.name;
        } catch {
          btnMemory.record(s.pkg, s.app, n, sig, { name: "", sure: false });
          break;
        }
      }
    }
    if (d.stopped()) return "✗ M-ai oprit";

    let step: HandStep;
    try {
      step = await d.next({ goal, app: s.app, screen: screenText(s), past: past.slice(-14), apps: k === 0 && !startApp ? d.apps.map((a) => a.name).slice(0, 150) : undefined, left: MAX_STEPS - k });
    } catch (e: any) {
      return `✗ ${e?.message || "Nu am mai primit răspuns"}`;
    }
    if (d.stopped()) return "✗ M-ai oprit";
    if (step.do === "done") return `✓ ${step.say || "Am terminat"}`;
    if (step.do === "fail") return `✗ ${step.say || "Nu am reușit"}`;
    const node = s.nodes.find((n) => n.i === step.i);
    if ((step.do === "tap" || step.do === "type" || step.do === "enter") && (!node || node.secret)) {
      if (node?.secret) return "✗ Aici trebuie parola. O scrii doar tu";
      past.push("am ales un element care nu e pe ecran");
      if (++same >= 3) return "✗ Nu găsesc pe ecran ce caut";
      continue;
    }
    const labelOf = (x?: ScreenNode) => x?.t || (x?.guessed ? `probabil: ${x.guessed}` : x?.id || "");
    const key = `${step.do}|${labelOf(node) || step.i || ""}|${step.text || step.app || step.dir || ""}`;
    same = key === lastKey && step.do !== "scroll" && step.do !== "wait" ? same + 1 : 0;
    lastKey = key;
    if (same >= 3) return "✗ Am încercat de mai multe ori același lucru și nu merge";
    const why = needsYes(step, s, d.mode, typed);
    if (why) {
      if (refused.has(key)) return "✗ Ai spus nu, așa că m-am oprit";
      vibrateHaptic("confirm");
      const a = await d.ask(`${s.app}. ${why}. Da?`);
      if (a === "stop") return "✗ M-ai oprit";
      if (a === "no") {
        refused.add(key);
        past.push(`utilizatorul a spus NU la: ${why}. Nu mai propune asta; dacă fără asta nu se poate, răspunde done și spune ce a rămas`);
        continue;
      }
    } else if (step.say) d.say(step.say);
    let e = "";
    if (step.do === "wait") await wait(1500);
    else if (step.do === "open") {
      const hit = matchApp(step.app || "", d.apps);
      e = hit.length === 1 ? d.act({ do: "open", pkg: hit[0]!.pkg }) : `nu găsesc aplicația ${step.app}`;
      typed = "";
      await wait(700);
    } else {
      e = d.act({ do: step.do, i: step.i, text: step.text, dir: step.dir });
      if (step.do === "type" && !e) typed = step.text || "";
      if (why && !e) typed = "";
    }
    if (e === "Oprită de tine.") return "✗ M-ai oprit";
    past.push(`${step.do}${node ? ` „${labelOf(node).slice(0, 60)}”` : ""}${step.text ? ` cu „${step.text.slice(0, 120)}”` : ""}${step.app ? ` ${step.app}` : ""}: ${e || "făcut"}`);
  }
  return `✗ M-am oprit după ${MAX_STEPS} de pași. Spune-mi mai exact ce vrei sau împarte treaba`;
}

let running = false;
export const handsBusy = () => running;

/** Pornește lucrul pe telefon. `post` cheamă serverul pentru pasul următor. */
export async function startHands(
  act: AgentAction,
  mode: Autonomy,
  post: (body: object) => Promise<HandStep>,
  listen: (cb: (op: "yes" | "no" | "stop") => void) => () => void,
  nameButton?: (body: NameButtonRequest) => Promise<{ name: string; sure: boolean }>
): Promise<string> {
  const n = window.APNative!;
  const goal = String(act.value || act.query || "").trim();
  running = true;
  let stop = false;
  let answer: ((a: "yes" | "no" | "stop") => void) | null = null;
  const off = listen((op) => {
    if (op === "stop") stop = true;
    answer?.(op);
  });
  let result = "✗ Nu am reușit";
  try {
    const e = n.handsBegin!(`Aura: ${goal}`.slice(0, 200));
    if (e) return (result = `✗ ${e}`);
    const parse = <T,>(s: string, bad: T): T => {
      try {
        return JSON.parse(s);
      } catch {
        return bad;
      }
    };
    const defaultNameButton = async (body: NameButtonRequest): Promise<{ name: string; sure: boolean }> => {
      const r = await fetch("/api/button-name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error || "Nu am putut recunoaște butonul");
      return { name: typeof d?.name === "string" ? d.name : "", sure: Boolean(d?.sure) };
    };
    result = await runHands(goal, String(act.title || ""), {
      look: () => parse<Screen>(n.handsLook!(), { pkg: "", app: "", nodes: [], error: "Nu pot citi ecranul acesta" }),
      act: (s) => n.handsAct!(JSON.stringify(s)),
      say: (t) => n.handsSay!(t.slice(0, 200)),
      // Fără răspuns în două minute = nu.
      ask: (t) =>
        new Promise((resolve) => {
          const t0 = setTimeout(() => done("no"), 120_000);
          const done = (a: "yes" | "no" | "stop") => {
            clearTimeout(t0);
            answer = null;
            resolve(a);
          };
          answer = done;
          n.handsAsk!(t.slice(0, 700));
        }),
      next: post,
      stopped: () => stop,
      apps: parse<PhoneApp[]>(n.listApps?.() || "[]", []),
      mode,
      crop: n.handsCrop ? (i) => n.handsCrop!(i) : undefined,
      nameButton: nameButton || defaultNameButton,
    });
    return result;
  } finally {
    off();
    running = false;
    n.handsEnd?.(stop ? "" : result.slice(2, 300));
  }
}

/** De ce nu poate începe ("" = poate). */
export function handsBlocked(act: AgentAction): string {
  const n = typeof window === "undefined" ? undefined : window.APNative;
  if (!n) return "Lucrez în alte aplicații doar pe telefon, în aplicația Android";
  if (!n.handsReady) return "Pentru asta instalează versiunea nouă a aplicației Android";
  if (!String(act.value || act.query || "").trim()) return "Spune-mi ce să fac în aplicație";
  if (!n.handsReady()) return "Pornește întâi „Aura lucrează în aplicații”: Instrumente → Aura folosește alte aplicații";
  return running ? "Lucrez deja la ceva pe telefon" : "";
}

/** „În WhatsApp scrie-i Mariei că ajung la 5”, „folosește YouTube și caută rețete”. */
export function parseHandsCommand(raw: string): AgentAction | null {
  if (typeof window === "undefined" || !window.APNative?.handsReady) return null;
  const m = /^\s*(?:te rog\s+|aura,?\s+)?(?:(?:folose[sș]te|intr[aă]\s+(?:[iî]n|pe)|deschide|mergi\s+(?:[iî]n|pe))\s+(?:aplica[tț]ia\s+)?(.{2,30}?)\s*(?:,|\s[sș]i)\s+|(?:[iî]n|pe)\s+aplica[tț]ia\s+(.{2,30}?)\s*,?\s+)(\S[\s\S]{4,})$/i.exec(raw);
  if (!m) return null;
  let apps: PhoneApp[] = [];
  try {
    apps = JSON.parse(window.APNative.listApps?.() || "[]");
  } catch {
    /* fără listă: hotărăște modelul */
  }
  const app = matchApp((m[1] || m[2])!, apps);
  return app.length === 1 ? { type: "phone_use", title: app[0]!.name, value: m[3]!.trim() } : null;
}
