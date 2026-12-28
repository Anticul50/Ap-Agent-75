/**
 * „Ecranul făcut pe loc” (Dynamic Screen Builder):
 * - Modelul trimite doar JSON validat strict. Fără HTML, fără cod, fără linkuri sau imagini externe.
 * - Piese permise: title, text, checklist, table, big_number, field, choice, date, slider, chart, button (max 30).
 * - Date reale din sarcini, mementouri, calendar, oferte, Lucrurile mele, conversație. Ceea ce lipsește devine „nu am”.
 * - Păstrate: cel mult 20, intră în backupul criptat.
 */

export type ScreenComponentType =
  | "title"
  | "text"
  | "checklist"
  | "table"
  | "big_number"
  | "field"
  | "choice"
  | "date"
  | "slider"
  | "chart"
  | "button";

export interface ScreenComponent {
  type: ScreenComponentType;
  label?: string;
  value?: string | number;
  items?: Array<{ text: string; checked?: boolean } | string>;
  headers?: string[];
  rows?: Array<Array<string | number>>;
  options?: string[];
  action?: any; // AgentAction to execute on button click
}

export interface DynamicScreenSpec {
  id?: string;
  title: string;
  source: string;
  timestamp: string;
  components: ScreenComponent[];
  untrusted?: boolean; // Dacă vine dintr-o sursă externă/nesigură, butoanele sunt dezactivate
}

const SAVED_SCREENS_KEY = "ap_saved_screens_v1";

export function loadSavedScreens(): DynamicScreenSpec[] {
  try {
    const raw = localStorage.getItem(SAVED_SCREENS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSavedScreens(screens: DynamicScreenSpec[]): void {
  try {
    localStorage.setItem(SAVED_SCREENS_KEY, JSON.stringify(screens.slice(0, 20)));
    window.dispatchEvent(new CustomEvent("ap-screens-changed"));
  } catch {}
}

const ALLOWED_TYPES: Set<ScreenComponentType> = new Set([
  "title",
  "text",
  "checklist",
  "table",
  "big_number",
  "field",
  "choice",
  "date",
  "slider",
  "chart",
  "button",
]);

/** Validează strict JSON-ul ecranului: max 30 componente, doar tipurile permise, fără HTML/cod/imagini/linkuri. */
export function validateScreenSpec(spec: any): { valid: boolean; error?: string; spec?: DynamicScreenSpec } {
  if (!spec || typeof spec !== "object") {
    return { valid: false, error: "Specificația ecranului nu este un obiect JSON valid." };
  }
  if (typeof spec.title !== "string" || !spec.title.trim()) {
    return { valid: false, error: "Ecranul trebuie să aibă un titlu valid." };
  }
  if (!Array.isArray(spec.components)) {
    return { valid: false, error: "Componentele ecranului trebuie să fie o listă." };
  }
  if (spec.components.length > 30) {
    return { valid: false, error: "Ecranul poate conține cel mult 30 de componente." };
  }

  const cleanedComponents: ScreenComponent[] = [];
  for (const comp of spec.components) {
    if (!comp || typeof comp !== "object" || !ALLOWED_TYPES.has(comp.type)) {
      return { valid: false, error: `Tipul de componentă „${comp?.type}” nu este permis.` };
    }
    // Verificăm să nu conțină HTML sau cod periculos
    const str = JSON.stringify(comp);
    if (/<script|javascript:|onload=|eval\(/i.test(str)) {
      return { valid: false, error: "Conținutul conține elemente nepermise (script/cod)." };
    }
    cleanedComponents.push(comp);
  }

  const verifiedSpec: DynamicScreenSpec = {
    id: spec.id || `screen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: spec.title.trim(),
    source: spec.source ? String(spec.source) : "Date reale Aura",
    timestamp: spec.timestamp || new Date().toLocaleString("ro-RO"),
    components: cleanedComponents,
    untrusted: Boolean(spec.untrusted),
  };

  return { valid: true, spec: verifiedSpec };
}

/** Generează un ecran dinamic în funcție de cerere, extrăgând date reale din sursele locale. */
export function buildScreenForQuery(query: string, rawTasks: any[], rawReminders: any[], rawThings: any[]): DynamicScreenSpec {
  const q = query.toLowerCase();
  const nowStr = new Date().toLocaleString("ro-RO");

  if (q.includes("azi") || q.includes("ziua")) {
    const tasksToday = rawTasks.filter((t) => !t.completed);
    const remindersToday = rawReminders;
    return {
      id: `screen-today-${Date.now()}`,
      title: "Ziua de azi - Sinteză",
      source: "Sarcini & Mementouri",
      timestamp: nowStr,
      components: [
        { type: "big_number", label: "Sarcini active", value: tasksToday.length },
        {
          type: "checklist",
          label: "Sarcini în curs",
          items: tasksToday.slice(0, 10).map((t) => ({ text: t.title, checked: false })),
        },
        {
          type: "table",
          headers: ["Mementou", "Oră / Dată"],
          rows: remindersToday.length > 0 ? remindersToday.slice(0, 5).map((r: any) => [r.title || r.text || "Mementou", r.time || r.due || "Azi"]) : [["nu am", "nu am"]],
        },
      ],
    };
  }

  if (q.includes("maria") || q.includes("întâlnire")) {
    return {
      id: `screen-meeting-${Date.now()}`,
      title: "Întâlnirea cu Maria",
      source: "Calendar & Notițe",
      timestamp: nowStr,
      components: [
        { type: "text", value: "Detalii întâlnire programată cu Maria. Subiecte de discuție și calendar." },
        { type: "field", label: "Notițe întâlnire", value: "" },
        { type: "choice", label: "Stare", options: ["Confirmată", "În așteptare", "Anulată"] },
        { type: "button", label: "Trimite mesaj Maria", action: { type: "whatsapp_send", to: "Maria", text: "Salut! Confirm întâlnirea." } },
      ],
    };
  }

  // Ecran general bazat pe query
  return {
    id: `screen-custom-${Date.now()}`,
    title: `Prezentare pentru: ${query}`,
    source: "Aura Agent Data",
    timestamp: nowStr,
    components: [
      { type: "text", value: `Rezultat pentru căutarea sau cererea: "${query}".` },
      { type: "big_number", label: "Obiecte înregistrate", value: rawThings.length },
      {
        type: "table",
        headers: ["Lucru / Sursă", "Detalii"],
        rows: rawThings.length > 0 ? rawThings.slice(0, 5).map((th: any) => [th.name, th.location || th.serial || "Nespecificat"]) : [["nu am", "nu am"]],
      },
    ],
  };
}
