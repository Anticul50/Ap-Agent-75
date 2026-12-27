/** Cum arată aplicația, schimbat din Setări → Aspect sau prin vorbă: mărimea textului, contrast, temă, mișcare, meniu. */
import { useSyncExternalStore } from "react";
import type { AgentAction } from "./agent-types";
import { foldText, localList } from "./local-list";

export interface UiPrefs {
  id: "ui";
  /** Mărimea textului, în procente. */
  scale: number;
  contrast: boolean;
  light: boolean;
  calm: boolean;
  big: boolean;
  spacing: boolean;
  /** Chipul Aurei în locul microfonului de pe Acasă. */
  avatar: boolean;
  /** Secțiunile scoase din meniu (rămân accesibile prin vorbă). */
  hidden: string[];
  /** Secțiunea cu care pornește aplicația. */
  start: string;
  updatedAt: string;
}
export const DEFAULT_UI: UiPrefs = { id: "ui", scale: 100, contrast: false, light: false, calm: false, big: false, spacing: false, avatar: false, hidden: [], start: "home", updatedAt: "" };
export const uiPrefs = localList<UiPrefs>("ap_ui_prefs_v1", 1, (p) => p?.id === "ui" && Number.isFinite(p.scale));
let last: UiPrefs[] | null = null;
let whole = DEFAULT_UI;
export const readUi = (): UiPrefs => {
  const list = uiPrefs.get();
  if (list !== last) {
    last = list;
    whole = list[0] ? { ...DEFAULT_UI, ...list[0], hidden: Array.isArray(list[0].hidden) ? list[0].hidden : [] } : DEFAULT_UI;
  }
  return whole;
};
export const useUi = () => useSyncExternalStore(uiPrefs.subscribe, readUi);
const clamp = (n: number) => Math.min(200, Math.max(80, Math.round(n / 10) * 10));
export const saveUi = (p: Partial<UiPrefs>) => uiPrefs.set([{ ...readUi(), ...p, id: "ui", updatedAt: new Date().toISOString() }]);

/** Pune alegerile pe pagină. Se cheamă înainte de primul desen, ca ecranul să nu clipească. */
export function applyUi(): void {
  const p = readUi();
  const el = document.documentElement;
  el.style.fontSize = p.scale === 100 ? "" : `${clamp(p.scale)}%`;
  for (const [name, on] of [["ap-scaled", p.scale !== 100], ["ap-huge", p.scale >= 150], ["ap-contrast", p.contrast], ["ap-light", p.light], ["ap-calm", p.calm], ["ap-big", p.big], ["ap-spacing", p.spacing]] as const) el.classList.toggle(name, on);
}
export function startUi(): void {
  applyUi();
  uiPrefs.subscribe(applyUi);
}

export interface MenuName {
  view: string;
  label: string;
}

/** Cererea clară despre aspect, altfel null. */
export function parseUiCommand(raw: string): AgentAction | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog |aura,? )/, "").replace(/ te rog$/, "");
  const set = (title: string, value: string): AgentAction => ({ type: "ui_set", title, value });
  const text = "(?:text(?:ul|ele)?|scris(?:ul)?|liter(?:a|ele)|fontul)";
  const pct = new RegExp(`^(?:pune |fa |seteaza )?${text} (?:la|pe) (\\d{2,3})(?: ?%| la suta)?$`).exec(t);
  if (pct) return set("text", pct[1]!);
  if (new RegExp(`^(?:(?:mareste|creste) ${text}|(?:fa |pune |vreau )?${text} mai mar(?:e|i))$`).test(t)) return set("text", "up");
  if (new RegExp(`^(?:(?:micsoreaza|scade) ${text}|(?:fa |pune |vreau )?${text} mai mic[aie]?)$`).test(t)) return set("text", "down");
  if (new RegExp(`^(?:fa |pune )?${text} normal(?:a|e)?$`).test(t)) return set("text", "100");
  if (/^(?:mareste contrastul|(?:pune |activeaza |porneste )?contrast(?:ul)? (?:mare|ridicat|puternic))$/.test(t)) return set("contrast", "on");
  if (/^(?:scade contrastul|(?:pune )?contrast(?:ul)? normal|opreste contrastul(?: mare)?)$/.test(t)) return set("contrast", "off");
  if (/^(?:(?:pune |schimba (?:pe |la )?|treci (?:pe |la )?|activeaza )?(?:tema|modul|ecranul|fundalul) (?:deschisa|deschis|alba|alb|luminoasa|luminos|de zi)|fa (?:ecranul|fundalul|interfata) (?:alb|alba|deschis|deschisa))$/.test(t)) return set("light", "on");
  if (/^(?:(?:pune |schimba (?:pe |la )?|treci (?:pe |la )?|activeaza )?(?:tema|modul|ecranul|fundalul) (?:inchisa|inchis|neagra|negru|intunecata|intunecat|de noapte)|fa (?:ecranul|fundalul|interfata) (?:negru|neagra|inchis|inchisa))$/.test(t)) return set("light", "off");
  if (/^(?:opreste|scoate|dezactiveaza|fara) (?:animatiile|animatii|miscarea|miscarile)$/.test(t)) return set("calm", "on");
  if (/^(?:porneste|pune|activeaza) (?:animatiile|miscarea|miscarile)$/.test(t)) return set("calm", "off");
  if (/^(?:mareste butoanele|(?:fa |pune |vreau )?butoane(?:le)? mai mari)$/.test(t)) return set("big", "on");
  if (/^(?:(?:fa |pune )?butoane(?:le)? (?:normale|mai mici)|micsoreaza butoanele)$/.test(t)) return set("big", "off");
  if (/^(?:arata(?:-ti)?|pune|porneste|activeaza|vreau) (?:avatarul|chipul(?: tau| aurei)?|fata(?: ta)?)$|^arata-te$/.test(t)) return set("avatar", "on");
  if (/^(?:ascunde|scoate|opreste|dezactiveaza) (?:avatarul|chipul(?: tau| aurei)?)$|^ascunde-te$/.test(t)) return set("avatar", "off");
  if (/^(?:spatiaza textul|(?:pune |fa |vreau )?(?:text(?:ul)? mai rar|mai mult spatiu intre randuri|randuri(?:le)? mai rare))$/.test(t)) return set("spacing", "on");
  if (/^(?:(?:pune )?(?:spatiere|randuri(?:le)?) normal[ae]|(?:fa )?(?:textul|randurile) mai (?:des|dese))$/.test(t)) return set("spacing", "off");
  if (/^(?:arata|pune|adu) (?:tot meniul|toate sectiunile(?: in meniu)?)$/.test(t)) return set("menu_all", "on");
  const hide = /^(?:ascunde|scoate) (.{2,40}?) din meniu$/.exec(t);
  if (hide) return set("menu_hide", hide[1]!);
  const show = /^(?:arata|pune|adu)(?: inapoi)? (.{2,40}?)(?: inapoi)? in meniu$/.exec(t);
  if (show) return set("menu_show", show[1]!);
  const start = /^(?:aplicatia )?(?:porneste|deschide-te|sa pornesti|sa porneasca) (?:aplicatia )?(?:cu|direct in) (?:sectiunea )?(.{2,40})$/.exec(t);
  if (start) return set("start", start[1]!);
  if (/^(?:revino la|pune|readu) (?:aspectul|interfata) (?:normal[a]?|de la inceput|initial[a]?)$/.test(t)) return set("reset", "on");
  return null;
}

const bare = (s: string) => foldText(s).replace(/^(?:sectiunea|meniul) /, "").replace(/[^a-z0-9 ]/g, "").replace(/(?:ele|ile|le|ul|a|e|i)$/, "");
export function findMenu(asked: string, menu: MenuName[]): MenuName | undefined {
  const q = bare(asked);
  return q.length < 2 ? undefined : menu.find((m) => bare(m.label) === q) || menu.find((m) => m.view === foldText(asked)) || (q.length >= 4 ? menu.find((m) => bare(m.label).startsWith(q)) : undefined);
}

const BOOL: Record<string, [keyof UiPrefs, string, string]> = {
  contrast: ["contrast", "Contrast mare pornit", "Contrast normal"],
  light: ["light", "Tema deschisă e pornită", "Tema închisă e pornită"],
  calm: ["calm", "Am oprit animațiile", "Am pornit animațiile"],
  big: ["big", "Butoanele sunt mai mari", "Butoanele au mărimea obișnuită"],
  avatar: ["avatar", "Ți-am arătat chipul meu", "Am ascuns chipul și a revenit microfonul"],
  spacing: ["spacing", "Textul e mai rar", "Textul are spațierea obișnuită"],
};

/** Execută și spune ce s-a schimbat, cu ✓ sau ✗. */
export function runUiAction(act: AgentAction, menu: MenuName[]): string {
  const key = foldText(String(act.title || ""));
  const value = String(act.value ?? "").trim();
  const now = readUi();
  try {
    if (key === "text") {
      const n = value === "up" ? now.scale + 20 : value === "down" ? now.scale - 20 : Number(value.replace("%", ""));
      if (!Number.isFinite(n) || !n) return "✗ Spune-mi mărimea textului, de exemplu 150";
      const scale = clamp(n);
      if (scale === now.scale) return `✗ Textul e deja la ${scale}%${scale === 200 || scale === 80 ? ", limita" : ""}`;
      saveUi({ scale });
      return `✓ Textul e la ${scale}%`;
    }
    const b = BOOL[key];
    if (b) {
      const on = !/^(?:off|nu|false|0|oprit|normal)$/i.test(value);
      saveUi({ [b[0]]: on });
      return `✓ ${on ? b[1] : b[2]}`;
    }
    if (key === "menu_all") {
      saveUi({ hidden: [] });
      return "✓ Meniul e din nou întreg";
    }
    if (key === "reset") {
      saveUi({ ...DEFAULT_UI });
      return "✓ Aspectul e cel de la început";
    }
    if (key === "menu_hide" || key === "menu_show" || key === "start") {
      const m = findMenu(value, menu);
      if (!m) return `✗ Nu găsesc secțiunea „${value}” în meniu`;
      if (key === "start") {
        saveUi({ start: m.view });
        return `✓ Aplicația pornește cu ${m.label}`;
      }
      if (key === "menu_hide" && m.view === "home") return "✗ „Acasă” rămâne mereu în meniu";
      saveUi({ hidden: key === "menu_hide" ? [...new Set([...now.hidden, m.view])] : now.hidden.filter((v) => v !== m.view) });
      return key === "menu_hide" ? `✓ Am ascuns ${m.label} din meniu. O deschizi oricând prin vorbă` : `✓ ${m.label} e din nou în meniu`;
    }
    return "✗ Nu știu să schimb asta la aspect";
  } catch (e: any) {
    return `✗ ${e?.message || "Nu am putut salva"}`;
  }
}
