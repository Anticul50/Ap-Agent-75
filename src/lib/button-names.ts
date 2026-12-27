/**
 * Memoria locală a butoanelor fără text din alte aplicații (pachet + id element + nume).
 * - Cu id stabil: se păstrează local în localStorage și se poate corecta/șterge în HandsPanel.
 * - Fără id stabil: numele e valabil doar pe ecranul curent, în memorie, și nu se salvează pe disc.
 * - Nu întrebăm de două ori pentru același buton.
 */

export const BUTTON_NAMES_KEY = "ap_button_names_v1";
const MAX_ENTRIES = 600;

export interface SavedButtonName {
  /** Cheie unică: `${pkg}::${id}` */
  key: string;
  pkg: string;
  app: string;
  id: string;
  name: string;
  sure: boolean;
  manual?: boolean;
  updatedAt: string;
}

export interface ButtonGroup {
  pkg: string;
  app: string;
  items: SavedButtonName[];
}

export interface NodeKeyLike {
  i: number;
  t: string;
  id?: string;
  box?: string;
  tap?: boolean;
  edit?: boolean;
}

export interface ScreenKeyLike {
  pkg: string;
  app: string;
  nodes: NodeKeyLike[];
}

export function cleanName(raw: string): string {
  return String(raw || "")
    .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Un id este stabil când există, are cel puțin 2 caractere și nu e un simplu număr generat. */
export function hasStableId(id?: string): boolean {
  const s = String(id || "").trim();
  return s.length >= 2 && !/^\d+$/.test(s);
}

export function buttonKey(pkg: string, id: string): string {
  return `${String(pkg || "").trim()}::${String(id || "").trim()}`;
}

export function screenSignature(screen: ScreenKeyLike): string {
  const parts = (screen.nodes || []).map(
    (n) => `${n.t || ""}|${n.id || ""}|${n.tap ? 1 : 0}${n.edit ? 1 : 0}`
  );
  return `${screen.pkg || ""}::${parts.join(";").slice(0, 1200)}`;
}

function ephemeralNodeKey(node: NodeKeyLike): string {
  return node.box ? `box:${node.box}` : `idx:${node.i}`;
}

function writeAll(items: SavedButtonName[]): SavedButtonName[] {
  const trimmed = items.slice(0, MAX_ENTRIES);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(BUTTON_NAMES_KEY, JSON.stringify(trimmed));
    }
  } catch {}
  return trimmed;
}

export function loadButtonNames(): SavedButtonName[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(BUTTON_NAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is SavedButtonName =>
        Boolean(x && typeof x === "object" && typeof x.pkg === "string" && hasStableId(x.id) && typeof x.name === "string" && x.name.trim())
    );
  } catch {
    return [];
  }
}

export function getSavedButtonName(pkg: string, id: string): SavedButtonName | undefined {
  if (!pkg || !hasStableId(id)) return undefined;
  const k = buttonKey(pkg, id);
  return loadButtonNames().find((x) => x.key === k || (x.pkg === pkg && x.id === id.trim()));
}

export function saveButtonName(input: {
  pkg: string;
  app: string;
  id: string;
  name: string;
  sure?: boolean;
  manual?: boolean;
}): SavedButtonName | null {
  const pkg = String(input.pkg || "").trim();
  const id = String(input.id || "").trim();
  const name = cleanName(input.name);
  if (!pkg || !hasStableId(id) || !name) return null;
  const app = cleanName(input.app) || pkg;
  const key = buttonKey(pkg, id);
  const all = loadButtonNames();
  const entry: SavedButtonName = {
    key,
    pkg,
    app,
    id,
    name,
    sure: Boolean(input.sure),
    manual: Boolean(input.manual),
    updatedAt: new Date().toISOString(),
  };
  const idx = all.findIndex((x) => x.key === key);
  if (idx >= 0) all[idx] = entry;
  else all.unshift(entry);
  writeAll(all);
  return entry;
}

export function updateButtonName(pkg: string, id: string, newName: string): SavedButtonName[] {
  const clean = cleanName(newName);
  const all = loadButtonNames();
  if (!clean) return all;
  const key = buttonKey(pkg, id);
  const next = all.map((x) =>
    x.key === key
      ? { ...x, name: clean, sure: true, manual: true, updatedAt: new Date().toISOString() }
      : x
  );
  return writeAll(next);
}

export function deleteButtonName(pkg: string, id: string): SavedButtonName[] {
  const key = buttonKey(pkg, id);
  const next = loadButtonNames().filter((x) => x.key !== key);
  return writeAll(next);
}

export function groupButtonNamesByApp(entries: SavedButtonName[] = loadButtonNames()): ButtonGroup[] {
  const byPkg = new Map<string, ButtonGroup>();
  for (const item of entries) {
    let g = byPkg.get(item.pkg);
    if (!g) {
      g = { pkg: item.pkg, app: item.app || item.pkg, items: [] };
      byPkg.set(item.pkg, g);
    }
    g.items.push(item);
  }
  return Array.from(byPkg.values()).sort((a, b) => a.app.localeCompare(b.app, "ro"));
}

/** Raport pregătit pentru dezvoltatorii aplicației (butoane fără etichetă de accesibilitate). */
export function formatDeveloperReport(entries: SavedButtonName[], pkgFilter?: string): string {
  const filtered = pkgFilter ? entries.filter((x) => x.pkg === pkgFilter) : entries;
  if (!filtered.length) return "";
  const groups = groupButtonNamesByApp(filtered);
  const dateStr = new Date().toLocaleDateString("ro-RO");
  const lines: string[] = [
    `Raport de accesibilitate — butoane fără etichetă (${dateStr})`,
    "Aceste butoane nu au text sau descriere (contentDescription) pentru cititoarele de ecran (TalkBack).",
    "",
  ];
  for (const g of groups) {
    lines.push(`Aplicație: ${g.app} (${g.pkg})`);
    for (const item of g.items) {
      const origin = item.manual ? "confirmat de utilizator" : item.sure ? "recunoscut din pictogramă" : "probabil din pictogramă";
      lines.push(`- ID element: ${item.id} — funcție: „${item.name}” (${origin})`);
    }
    lines.push("");
  }
  lines.push("Recomandare: adăugați atributul android:contentDescription în română pentru fiecare buton de mai sus, astfel încât utilizatorii de TalkBack să îl poată folosi direct.");
  return lines.join("\n").trim();
}

export interface ButtonNameLookup {
  hit: boolean;
  name: string;
  sure: boolean;
}

export interface ButtonNameSession {
  /** Caută un buton fără nume (persistent dacă are id stabil, altfel doar pe ecranul curent). */
  lookup: (pkg: string, node: NodeKeyLike, screenSig: string) => ButtonNameLookup;
  /** Reține rezultatul recunoașterii ca să nu întrebăm de două ori același buton. */
  record: (pkg: string, app: string, node: NodeKeyLike, screenSig: string, result: { name: string; sure: boolean }) => void;
}

export function createButtonNameSession(): ButtonNameSession {
  const askedStable = new Map<string, { name: string; sure: boolean }>();
  let currentScreen = "";
  let ephemeral = new Map<string, { name: string; sure: boolean }>();

  const syncScreen = (screenSig: string) => {
    if (screenSig !== currentScreen) {
      currentScreen = screenSig;
      ephemeral = new Map();
    }
  };

  return {
    lookup(pkg, node, screenSig) {
      syncScreen(screenSig);
      if (hasStableId(node.id)) {
        const saved = getSavedButtonName(pkg, node.id!);
        if (saved) return { hit: true, name: saved.name, sure: saved.sure };
        const key = buttonKey(pkg, node.id!);
        const prev = askedStable.get(key);
        if (prev) return { hit: true, name: prev.name, sure: prev.sure };
        return { hit: false, name: "", sure: false };
      }
      const prev = ephemeral.get(ephemeralNodeKey(node));
      if (prev) return { hit: true, name: prev.name, sure: prev.sure };
      return { hit: false, name: "", sure: false };
    },
    record(pkg, app, node, screenSig, result) {
      syncScreen(screenSig);
      const name = cleanName(result.name);
      const sure = Boolean(name && result.sure);
      if (hasStableId(node.id)) {
        askedStable.set(buttonKey(pkg, node.id!), { name, sure });
        if (name) {
          saveButtonName({ pkg, app, id: node.id!, name, sure, manual: false });
        }
        return;
      }
      ephemeral.set(ephemeralNodeKey(node), { name, sure });
    },
  };
}
