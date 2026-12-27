/** Jocuri și glume, prin voce sau scris, fără model și fără internet: ghicește numărul, test, spânzurătoarea, X și 0. */
import { useSyncExternalStore } from "react";
import { foldText } from "./local-list";

export type Game =
  | { kind: "numar"; secret: number; tries: number }
  | { kind: "test"; left: number[]; q: Quiz; score: number; asked: number }
  | { kind: "cuvant"; word: string; hint: string; letters: string[]; wrong: number }
  | { kind: "xsi0"; board: string[]; over: boolean };
interface Quiz {
  text: string;
  options: string[];
  right: number;
}

/** Întrebare | răspunsul corect | trei greșite. Doar fapte care nu se schimbă. */
const QUIZ = `Care e cel mai lung râu din Europa?|Volga|Dunărea|Rinul|Nistrul
În ce mare se varsă Dunărea?|Marea Neagră|Marea Adriatică|Marea Caspică|Marea Baltică
Care e cel mai înalt vârf din România?|Moldoveanu|Omu|Negoiu|Parângul Mare
Câte județe are România, fără București?|41|38|42|45
Care planetă e cea mai mare din Sistemul Solar?|Jupiter|Saturn|Neptun|Pământ
Care planetă e cea mai apropiată de Soare?|Mercur|Venus|Marte|Pământ
Câte oase are, de obicei, un om adult?|206|186|226|250
Care e simbolul chimic al aurului?|Au|Ag|Ar|Or
Care e simbolul chimic al fierului?|Fe|Fi|Ir|F
Ce gaz iau plantele din aer pentru fotosinteză?|Dioxid de carbon|Oxigen|Azot|Heliu
Câte minute are o zi?|1440|1240|1400|2400
Cât face 7 ori 8?|56|54|63|48
Câte laturi are un hexagon?|Șase|Cinci|Șapte|Opt
Câte secunde are o oră?|3600|360|6000|1440
Cine a scris „Luceafărul”?|Mihai Eminescu|George Coșbuc|Vasile Alecsandri|Lucian Blaga
Cine a scris „Amintiri din copilărie”?|Ion Creangă|Ioan Slavici|Ion Luca Caragiale|Mihail Sadoveanu
Cine a scris „O scrisoare pierdută”?|Ion Luca Caragiale|Vasile Alecsandri|Camil Petrescu|Ion Creangă
Cine a sculptat „Coloana fără sfârșit”?|Constantin Brâncuși|Dimitrie Paciurea|Oscar Han|Ion Jalea
Cine a compus „Rapsodia română”?|George Enescu|Ciprian Porumbescu|Dinu Lipatti|Anton Pann
Cine a pictat „Mona Lisa”?|Leonardo da Vinci|Michelangelo|Rafael|Rembrandt
În ce an a avut loc Marea Unire?|1918|1859|1877|1945
În ce an a fost cucerit Constantinopolul de otomani?|1453|1389|1526|1204
În ce an a ajuns omul prima oară pe Lună?|1969|1959|1972|1961
Care e capitala Australiei?|Canberra|Sydney|Melbourne|Perth
Care e capitala Canadei?|Ottawa|Toronto|Montréal|Vancouver
Care e capitala Portugaliei?|Lisabona|Porto|Madrid|Braga
Care e cel mai mare ocean?|Pacific|Atlantic|Indian|Arctic
Pe ce continent se află Egiptul, în cea mai mare parte?|Africa|Asia|Europa|America
Ce țară are forma unei cizme?|Italia|Grecia|Spania|Croația
Care e cel mai mare mamifer?|Balena albastră|Elefantul african|Girafa|Cașalotul
Câte picioare are un păianjen?|Opt|Șase|Zece|Douăsprezece
Din ce animal se trage câinele?|Lupul|Vulpea|Șacalul|Ursul
Câte inimi are o caracatiță?|Trei|Una|Două|Patru
Câți jucători are pe teren o echipă de fotbal?|11|10|9|12
Câți jucători are pe teren o echipă de handbal, cu tot cu portar?|7|6|8|5
Câte clape are un pian obișnuit?|88|76|92|64
La câte grade Celsius fierbe apa, la nivelul mării?|100|90|110|120
Câte culori are, de obicei, curcubeul?|Șapte|Cinci|Șase|Opt
Ce instrument măsoară cutremurele?|Seismograful|Barometrul|Altimetrul|Anemometrul
Care limbă nu vine din latină?|Maghiara|Româna|Spaniola|Franceza`.split("\n").map((l) => l.split("|"));

/** cuvânt|indiciu */
const WORDS = `calendar|îl folosești ca să nu uiți întâlnirile
telefon|îl ai aproape mereu la tine
bucătărie|acolo se gătește
fereastra|prin ea intră lumina
grădinar|are grijă de flori
bibliotecă|e plină de cărți
curcubeu|apare după ploaie
castravete|legumă verde
fluture|zboară și are aripi colorate
munte|mai înalt decât dealul
corabie|merge pe apă
ciocolată|dulce și se topește
umbrelă|o iei când plouă
factură|o trimiți clientului
elefant|animal cu trompă
prietenie|te leagă de oameni
trandafir|floare cu spini
călătorie|pleci, vezi locuri și te întorci
invenție|ceva ce nu exista înainte
primăvară|vine după iarnă
orchestră|mulți muzicieni la un loc
fotografie|păstrează o clipă
zăpadă|albă și rece
ceasornic|arată ora
portocală|fruct plin de suc`.split("\n").map((l) => l.split("|"));

const JOKES = [
  "De ce nu se ceartă niciodată calendarul cu ceasul? Pentru că unul are zile bune, iar celălalt n-are timp.",
  "Mi-am luat o agendă ca să fiu organizat. Acum știu exact ce n-am făcut și în ce zi.",
  "Doctore, uit tot! De când aveți problema? Ce problemă?",
  "Am vrut să mă apuc de sport de luni. N-a zis nimeni de care luni.",
  "Ce-i spune un zero unui opt? Frumoasă curea.",
  "Clientul: „E urgent!” Eu: „Când v-ați amintit?” Clientul: „Acum o lună.”",
  "De ce stă calculatorul la geam? Ca să vadă ce mai e pe la Windows.",
  "Ce face un pește care a terminat facultatea? Caută un post în mediu umed.",
  "Am rugat frigiderul să mă ajute cu dieta. S-a luminat tot când m-a văzut.",
  "Ospătar, e o muscă în supă! Mai încet, domnule, că vor toți.",
  "Cum se numește un urs fără dinți? Urs gumat.",
  "Mi-am pus parola „incorectă”. Când o uit, telefonul îmi spune: „Parola este incorectă”.",
  "De ce nu poți spune un secret în lan? Porumbul e numai urechi, iar vântul le duce mai departe.",
  "Șeful: „Ai întârziat iar!” Angajatul: „Da, dar uitați ce devreme plec.”",
  "Ce zice un perete altui perete? Ne vedem la colț.",
  "Am un scaun foarte sincer. De câte ori mă așez, scârțâie ce crede despre mine.",
  "Profesorul: „Cât fac doi și cu doi?” Elevul: „Depinde. Cumpărăm sau vindem?”",
  "Un melc se urcă în cireș în ianuarie. „N-are cireșe!”, îi zice vrabia. „Până ajung eu, are.”",
  "Am sunat la relații cu clienții. După patruzeci de minute, relația s-a răcit.",
  "De ce a mers bicicleta la culcare? Era pe două roți și obosită.",
  "Ce fel de muzică ascultă o factură neplătită? Restanțe.",
  "Am întrebat-o pe Aura dacă mă judecă. A zis că doar mă indexează.",
];

let game: Game | null = null;
const listeners = new Set<() => void>();
const put = (g: Game | null) => {
  game = g;
  listeners.forEach((f) => f());
};
export const readGame = () => game;
export const useGame = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), readGame);
export const quitGame = () => put(null);

const pick = (n: number) => Math.floor(Math.random() * n);
const shuffle = <T>(a: T[]): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
};
export const LETTERS = ["A", "B", "C", "D"];
const quizOf = (i: number): Quiz => {
  const [text, right, ...bad] = QUIZ[i]!;
  const options = shuffle([right!, ...bad]);
  return { text: text!, options, right: options.indexOf(right!) };
};
const askQuiz = (g: Extract<Game, { kind: "test" }>) => `Întrebarea ${g.asked}: ${g.q.text}\n${g.q.options.map((o, i) => `${LETTERS[i]}. ${o}`).join("\n")}`;
export const shownWord = (g: Extract<Game, { kind: "cuvant" }>) => [...g.word].map((c) => (g.letters.includes(foldText(c)) ? c : "_")).join(" ");
const missing = (g: Extract<Game, { kind: "cuvant" }>) => [...g.word].filter((c) => !g.letters.includes(foldText(c))).length;

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const won = (b: string[], p: string) => LINES.some((l) => l.every((i) => b[i] === p));
const free = (b: string[]) => b.flatMap((c, i) => (c ? [] : [i]));
/** Aura câștigă dacă poate, te blochează dacă trebuie; altfel mută la întâmplare, ca să ai și tu șanse. */
export function auraMove(b: string[]): number {
  for (const p of ["0", "X"]) for (const i of free(b)) if (won(b.map((c, k) => (k === i ? p : c)), p)) return i;
  const f = free(b);
  return f[pick(f.length)]!;
}
const PLACE = ["stânga sus", "sus la mijloc", "dreapta sus", "stânga la mijloc", "centru", "dreapta la mijloc", "stânga jos", "jos la mijloc", "dreapta jos"];
const PLACE_FLAT = PLACE.map(foldText);

/** Mutarea ta la X și 0 (0–8). O folosește și tabla de pe ecran. */
export function playX(i: number): string {
  if (game?.kind !== "xsi0" || game.over) return "Nu e nicio partidă începută.";
  if (game.board[i]) return `Locul ${i + 1} e ocupat. Alege altul.`;
  const b = game.board.map((c, k) => (k === i ? "X" : c));
  if (won(b, "X")) return put({ kind: "xsi0", board: b, over: true }), "Ai câștigat! Bravo. Zi „încă o dată” pentru revanșă.";
  if (!free(b).length) return put({ kind: "xsi0", board: b, over: true }), "Remiză. Zi „încă o dată” dacă mai vrei.";
  const a = auraMove(b);
  b[a] = "0";
  if (won(b, "0")) return put({ kind: "xsi0", board: b, over: true }), `Eu pun 0 ${where(a)} și câștig. Zi „încă o dată” pentru revanșă.`;
  const end = !free(b).length;
  put({ kind: "xsi0", board: b, over: end });
  return end ? "Remiză. Zi „încă o dată” dacă mai vrei." : `Eu pun 0 ${where(a)}. Rândul tău.`;
}
const where = (i: number) => (i === 4 ? "în centru" : PLACE[i]!);

function begin(kind: Game["kind"]): string {
  if (kind === "numar") {
    put({ kind, secret: 1 + pick(100), tries: 0 });
    return "M-am gândit la un număr de la 1 la 100. Care crezi că e?";
  }
  if (kind === "test") {
    const order = shuffle(QUIZ.map((_, i) => i));
    const g: Game = { kind, left: order.slice(1, 10), q: quizOf(order[0]!), score: 0, asked: 1 };
    put(g);
    return `Zece întrebări. Răspunde cu litera sau cu răspunsul.\n${askQuiz(g)}`;
  }
  if (kind === "cuvant") {
    const [word, hint] = WORDS[pick(WORDS.length)]!;
    put({ kind, word: word!, hint: hint!, letters: [], wrong: 0 });
    return `Cuvântul are ${word!.length} litere. Indiciu: ${hint}. Spune o literă sau tot cuvântul. Ai voie 7 greșeli.`;
  }
  put({ kind, board: Array(9).fill(""), over: false });
  return "Tu ești X și începi. Locurile sunt numerotate de la 1 la 9, de la stânga sus la dreapta jos. Unde pui?";
}

/** Un răspuns la jocul început; null = mesajul nu e pentru joc. */
function answer(t: string): string | null {
  const g = game;
  if (!g) return null;
  if (g.kind === "numar") {
    const m = /^(?:e |este |cred ca e |numarul |poate )?(\d{1,3})$/.exec(t);
    if (!m) return null;
    const n = Number(m[1]);
    const tries = g.tries + 1;
    if (n === g.secret) return put(null), `Da, ${n}! Ai ghicit din ${tries === 1 ? "prima" : `${tries} încercări`}.`;
    put({ ...g, tries });
    return n < g.secret ? `Mai mare decât ${n}.` : `Mai mic decât ${n}.`;
  }
  if (g.kind === "test") {
    const say = t.replace(/^(?:varianta|raspunsul|litera|e|este) /, "");
    const letter = /^(?:varianta |raspunsul |litera )?([abcd])$/.exec(say)?.[1];
    const i = letter ? "abcd".indexOf(letter) : g.q.options.findIndex((o) => foldText(o) === say);
    if (i < 0) return null;
    const ok = i === g.q.right;
    const score = g.score + (ok ? 1 : 0);
    const said = ok ? "Corect!" : `Nu. Răspunsul e ${g.q.options[g.q.right]}.`;
    if (!g.left.length) return put(null), `${said}\nAm terminat: ${score} din ${g.asked}.${score >= 8 ? " Foarte bine!" : ""}`;
    const next: Game = { kind: "test", q: quizOf(g.left[0]!), left: g.left.slice(1), score, asked: g.asked + 1 };
    put(next);
    return `${said}\n${askQuiz(next)}`;
  }
  if (g.kind === "cuvant") {
    const c = /^(?:litera )?([a-z])(?: de la .+)?$/.exec(t)?.[1];
    if (!c) {
      if (t === foldText(g.word)) return put(null), `Da! Cuvântul era „${g.word}”.`;
      if (/^[a-z]+$/.test(t) && t.length === g.word.length) return miss(g, `Nu e „${t}”.`);
      return null;
    }
    if (g.letters.includes(c)) return `Ai mai spus litera ${c.toUpperCase()}. ${shownWord(g)}`;
    const next = { ...g, letters: [...g.letters, c] };
    if (!foldText(g.word).includes(c)) return miss(next, `${c.toUpperCase()} nu e în cuvânt.`);
    if (!missing(next)) return put(null), `Ai ghicit! Cuvântul era „${g.word}”.`;
    put(next);
    return `Da, ${c.toUpperCase()} e în cuvânt: ${shownWord(next)}`;
  }
  const s = t.replace(/^(?:pun |x |pune |locul |in |la |pozitia )+/, "");
  const at = /^[1-9]$/.test(s) ? Number(s) - 1 : s === "mijloc" ? 4 : PLACE_FLAT.findIndex((p) => p === s || p === s.replace(/^(sus|jos) (stanga|dreapta)$/, "$2 $1"));
  return at >= 0 && !g.over ? playX(at) : null;
}
function miss(g: Extract<Game, { kind: "cuvant" }>, why: string): string {
  const wrong = g.wrong + 1;
  if (wrong >= 7) return put(null), `${why} Ai pierdut, cuvântul era „${g.word}”. Zi „spânzurătoarea” ca să mai încerci.`;
  put({ ...g, wrong });
  return `${why} Mai ai ${7 - wrong} ${7 - wrong === 1 ? "greșeală" : "greșeli"}. ${shownWord(g)}`;
}

let told: number[] = [];
const joke = () => {
  if (told.length >= JOKES.length) told = told.slice(-1);
  const left = JOKES.map((_, i) => i).filter((i) => !told.includes(i));
  const i = left[pick(left.length)]!;
  told.push(i);
  return JOKES[i]!;
};
let lastKind: Game["kind"] | null = null;
let lastWasJoke = false;

/** Răspunsul jocului sau gluma; null când mesajul e despre altceva. */
export function playGame(raw: string): string | null {
  const t = foldText(raw).replace(/[.!?]+$/, "").replace(/^(?:te rog |aura,? |hai )/, "").trim();
  if (/^(?:(?:spune|zi)(?:-mi| -mi| mi)? (?:o gluma|un banc|ceva amuzant)|o gluma|un banc|fa-ma sa rad)$/.test(t) || (lastWasJoke && /^(?:inca una|mai (?:spune|zi)(?:-mi)? una|alta)$/.test(t))) {
    lastWasJoke = true;
    return joke();
  }
  lastWasJoke = false;
  if (game && /^(?:opreste jocul|gata jocul|nu mai jucam|nu mai joc|renunt|inchide jocul)$/.test(t)) {
    const g = game;
    put(null);
    return `Am oprit jocul.${g.kind === "numar" ? ` Numărul era ${g.secret}.` : g.kind === "cuvant" ? ` Cuvântul era „${g.word}”.` : g.kind === "test" ? ` Ai ${g.score} răspunsuri bune.` : ""}`;
  }
  const again = /^(?:inca o data|inca o partida|revansa|din nou)$/.test(t) && lastKind && (!game || (game.kind === "xsi0" && game.over));
  const want = t.replace(/^(?:sa )?(?:jucam|joaca|vreau sa jucam|porneste|incepe|joc(?:ul)?) (?:jocul |un |o |la )?/, "");
  const kind: Game["kind"] | null = again ? lastKind : /^ghiceste numarul$/.test(want) ? "numar" : /^(?:test(?:ul)? de cultura generala|quiz|intrebari de cultura generala)$/.test(want) ? "test" : /^(?:spanzuratoarea|ghiceste cuvantul)$/.test(want) ? "cuvant" : /^x si (?:0|o|zero)$/.test(want) ? "xsi0" : null;
  if (kind) {
    lastKind = kind;
    return begin(kind);
  }
  if (/^(?:(?:ce|la ce) jocuri (?:stii|ai|putem juca)|(?:sa )?jucam (?:un joc|ceva)|vreau sa ma joc|vreau un joc)$/.test(t)) return "Știu patru: „ghicește numărul”, „test de cultură generală”, „spânzurătoarea” și „X și 0”. Pe care îl vrei?";
  return answer(t);
}
