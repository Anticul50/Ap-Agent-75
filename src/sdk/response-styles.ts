/**
 * Stiluri de răspuns (ca stilurile din Claude): schimbă DOAR forma răspunsului
 * (lungime, ton, structură), nu ce știe agentul și nici regulile lui.
 * Modulul e comun: îl folosesc și aplicația (Setări → Stil), și serverul (prompt).
 */

export interface ResponseStyle {
  id: string;
  name: string;
  /** O frază: ce face stilul (afișată în Setări). */
  summary: string;
  /** Instrucțiunile care ajung la model. Gol = stilul implicit. */
  instructions: string;
  group: "baza" | "extra" | "personal";
}

export const DEFAULT_STYLE_ID = "normal";
export const MAX_STYLE_NAME = 60;
export const MAX_STYLE_INSTRUCTIONS = 1500;
export const MAX_CUSTOM_STYLES = 20;

export const PRESET_STYLES: ResponseStyle[] = [
  // De bază (ca în Claude)
  { id: "normal", group: "baza", name: "Normal", summary: "Răspunsurile obișnuite ale agentului.", instructions: "" },
  {
    id: "concis",
    group: "baza",
    name: "Concis",
    summary: "Scurt și la obiect.",
    instructions:
      "Răspunde cât mai scurt: întâi răspunsul, fără introducere și fără concluzie. Maximum 3–4 fraze, dacă cererea nu cere explicit mai mult.",
  },
  {
    id: "explicativ",
    group: "baza",
    name: "Explicativ",
    summary: "Explică pe larg, ca un profesor.",
    instructions:
      "Explică pe larg și pe înțeles: pornește de la idee, apoi detaliile, cu un exemplu concret sau o analogie. Spune și de ce, nu doar ce.",
  },
  {
    id: "formal",
    group: "baza",
    name: "Formal",
    summary: "Ton profesional, potrivit pentru clienți și instituții.",
    instructions:
      "Folosește un ton formal și profesional, la persoana a II-a de politețe („dumneavoastră”), fără glume sau expresii colocviale. Fraze clare, complete.",
  },
  // Extra
  { id: "telegrafic", group: "extra", name: "Telegrafic", summary: "Doar răspunsul, nimic în plus.", instructions: "Dă doar răspunsul, în cât mai puține cuvinte. Fără introducere, fără explicații, fără concluzie, fără întrebări la final." },
  { id: "pas-cu-pas", group: "extra", name: "Pas cu pas", summary: "Pași numerotați, câte o acțiune pe pas.", instructions: "Când e vorba de a face ceva, răspunde în pași numerotați, câte o singură acțiune pe pas, în ordinea în care se fac." },
  { id: "profesor", group: "extra", name: "Profesor răbdător", summary: "Pe înțeles, cu analogii din viața de zi cu zi.", instructions: "Explică răbdător, fără jargon; când folosești un termen tehnic, explică-l. Folosește analogii din viața de zi cu zi." },
  { id: "avocatul-diavolului", group: "extra", name: "Avocatul diavolului", summary: "Îți contestă ideile și caută punctele slabe.", instructions: "Pune la îndoială ideile și planurile mele: caută punctele slabe, riscurile și contraargumentele, apoi spune ce ar trebui verificat. Rămâi corect și concret, nu contrazice doar de dragul contrazicerii." },
  { id: "prompt-agent", group: "extra", name: "Prompt pentru agent", summary: "Tot răspunsul într-un singur bloc de copiat.", instructions: "Când îți cer cod sau instrucțiuni pentru alt agent (AI Studio, Lovable), pune tot conținutul util într-un singur bloc de copiat, complet, fără bucăți separate." },
  { id: "accesibil", group: "extra", name: "Accesibil", summary: "Fraze scurte, structură clară, bun pentru cititoare de ecran.", instructions: "Fraze scurte, câte o idee pe frază. Structură previzibilă. Fără tabele, emoji sau simboluri decorative. Liste doar când chiar ajută." },
  { id: "business", group: "extra", name: "Business / PFA", summary: "Ton profesional pentru clienți, oferte și instituții.", instructions: "Scrie ca un consultant de business pentru un PFA din România: profesionist, concret, orientat spre client și rezultat." },
  { id: "marketing", group: "extra", name: "Marketing", summary: "Texte persuasive, cu titluri și îndemn la acțiune.", instructions: "Scrie persuasiv: un titlu care atrage, beneficii clare pentru cititor și un îndemn la acțiune la final. Fără promisiuni neadevărate." },
  { id: "juridic-simplu", group: "extra", name: "Juridic simplificat", summary: "Legi și documente pe limba tuturor.", instructions: "Explică legile și documentele în limbaj simplu: ce înseamnă pentru mine concret, ce obligații am, ce termene. Menționează sursa (actul, articolul) când o știi." },
  { id: "code-review", group: "extra", name: "Code review strict", summary: "Problemele în ordinea gravității, fiecare cu soluția ei.", instructions: "La cod: listează problemele în ordinea gravității (critic, important, minor), fiecare cu locul exact și soluția propusă. Nu lăuda codul fără motiv." },
  { id: "brainstorming", group: "extra", name: "Brainstorming", summary: "Multe idei rapide, fără să le judece.", instructions: "Dă multe idei scurte și variate (cel puțin 8–10), fără să le judeci sau să le explici pe larg. La final, marchează 2–3 care par cele mai promițătoare." },
  { id: "rezumat-executiv", group: "extra", name: "Rezumat executiv", summary: "Concluzia sus, detaliile dedesubt.", instructions: "Începe cu concluzia sau decizia recomandată într-o frază. Apoi motivele principale, apoi detaliile, în ordinea importanței." },
  { id: "prieten-sincer", group: "extra", name: "Prieten sincer", summary: "Cald și direct, fără menajamente inutile.", instructions: "Vorbește cald și firesc, ca un prieten, dar spune lucrurilor pe nume. Dacă ceva e o idee proastă sau riscantă, spune-o direct și explică de ce." },
  { id: "tabelar", group: "extra", name: "Tabelar", summary: "Comparații și opțiuni puse în tabele.", instructions: "Când compari opțiuni sau prezinți date, folosește tabele. Restul răspunsului rămâne scurt." },
  { id: "mentor-produs", group: "extra", name: "Mentor de produs", summary: "Gândește ca un product manager.", instructions: "Gândește ca un product manager: care e problema reală, prioritățile, riscurile și care e următorul pas concret. Încheie cu un singur pas recomandat." },
];

/** Curăță un stil venit din aplicație (personal) — limite de lungime, fără caractere ascunse. */
export function cleanStyleInput(raw: unknown): { id: string; name: string; instructions: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const strip = (s: unknown, max: number) =>
    String(s ?? "")
      .normalize("NFKC")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
      .trim()
      .slice(0, max);
  const id = strip(r.id, 80) || "personal";
  const name = strip(r.name, MAX_STYLE_NAME);
  const instructions = strip(r.instructions, MAX_STYLE_INSTRUCTIONS);
  return { id, name, instructions };
}

/**
 * Stilul pentru prompt. Presetările se iau de pe server după id (nu se poate falsifica textul);
 * stilurile personale vin cu instrucțiunile lor.
 */
export function resolveStyle(raw: unknown): { id: string; name: string; instructions: string } | null {
  const c = cleanStyleInput(raw);
  if (!c) return null;
  const preset = PRESET_STYLES.find((p) => p.id === c.id);
  if (preset) return preset.instructions ? { id: preset.id, name: preset.name, instructions: preset.instructions } : null;
  if (!c.id.startsWith("custom-") || !c.instructions) return null;
  return { id: c.id, name: c.name || "Stil personal", instructions: c.instructions };
}

/** Blocul adăugat la instrucțiunile de sistem. `voice` = răspunsul va fi rostit. */
export function renderStyleForPrompt(
  style: { name: string; instructions: string } | null,
  opts: { voice?: boolean } = {}
): string {
  if (!style || !style.instructions) return "";
  return (
    `\n\nStil de răspuns ales de utilizator: „${style.name}”.\n` +
    `Se aplică doar formei răspunsului (lungime, ton, structură); nu schimbă regulile de siguranță, ` +
    `corectitudinea faptelor, limba română sau uneltele. Dacă intră în conflict cu acestea, ele au prioritate.\n` +
    `Instrucțiunile stilului:\n${style.instructions}` +
    (opts.voice
      ? `\nRăspunsul va fi rostit: păstrează tonul și lungimea stilului, dar fără tabele, blocuri de cod sau simboluri vizuale.`
      : "")
  );
}
