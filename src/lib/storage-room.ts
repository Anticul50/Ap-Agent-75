/** Salvarea pe dispozitiv, spusă cinstit: ce nu încape se întoarce, ca să afli. Întâi face loc din ce se poate reface singur. */

/** Copii temporare și urme vechi: se refac sau nu mai folosesc nimănui. */
const DISPOSABLE = /^(?:ap|aura)_\w*cache\w*$|^ap_photo_search_v1$|^ap_undo_v1$|^ap_self_heal_journal_v1$/;

const NAMES: Array<[RegExp, string]> = [
  [/reminder/, "mementourile"],
  [/task/, "sarcinile"],
  [/routine/, "rutinele"],
  [/calendar/, "calendarul"],
  [/chat|thread/, "conversația"],
  [/memor/, "memoria"],
  [/privacy|config|settings/, "setările"],
];

function makeRoom(): boolean {
  const drop: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && DISPOSABLE.test(k)) drop.push(k);
  }
  drop.forEach((k) => localStorage.removeItem(k));
  return drop.length > 0;
}

/** Scrie tot ce primește; întoarce cheile care NU s-au salvat. Datele mici și importante se scriu primele. */
export function saveAll(entries: Array<[string, string]>): string[] {
  const failed: string[] = [];
  let tried = false;
  for (const [key, value] of [...entries].sort((a, b) => a[1].length - b[1].length)) {
    try {
      localStorage.setItem(key, value);
    } catch {
      let ok = false;
      if (!tried) {
        tried = true;
        try {
          if (makeRoom()) {
            localStorage.setItem(key, value);
            ok = true;
          }
        } catch {
          /* tot nu încape */
        }
      }
      if (!ok) failed.push(key);
    }
  }
  return failed.sort();
}

export function unsavedText(keys: string[]): string {
  const what = [...new Set(keys.map((k) => NAMES.find(([re]) => re.test(k))?.[1] || "alte date"))];
  const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} și ${what.at(-1)}` : what[0];
  return `Memoria de pe dispozitiv e plină. Ultimele schimbări NU s-au salvat: ${list}. Nu închide aplicația; fă loc și încearcă din nou.`;
}
