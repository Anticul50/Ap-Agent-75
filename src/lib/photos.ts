/** Găsește poze după ce e în ele. Pozele se citesc pe telefon (PhotoIndex.java); aici doar traducem cererea în cuvinte de căutat. */
import type { AgentAction } from "./agent-types";
import { periodOf } from "./chat-history";
import { foldText, localList } from "./local-list";

export interface FoundPhoto {
  id: string;
  at: number;
  full: boolean;
  thumb: string;
}
export interface PhotoStatus {
  done: number;
  total: number;
  running: boolean;
}
export const photoSearch = localList<{ id: string; query: string; period: string; at: number }>("ap_photo_search_v1", 1, (x) => Boolean(x?.id));

/** Cuvinte românești (rădăcini) → etichetele recunoscute pe telefon. Restul se caută ca text scris în poză sau ca dosar. */
const WORDS: Record<string, string> = {
  caine: "dog", caini: "dog", catel: "dog", catei: "dog", pisic: "cat", animal: "dog cat pet bird horse cattle", pasar: "bird", cal: "horse", cai: "horse", vac: "cattle", pest: "fish", fluture: "butterfly", insect: "insect",
  floar: "flower petal bouquet", flori: "flower petal bouquet", plant: "plant houseplant leaf", copac: "forest branch plant", padur: "forest jungle", frunz: "leaf",
  plaj: "beach", mare: "beach sea ocean", marea: "beach sea ocean", lac: "lake", munt: "mountain", zapad: "snow winter skiing sled ice iceberg glacier", iarna: "snow winter skiing sled ice", apus: "sunset", cer: "sky", ploai: "rain", foc: "fire bonfire", cascad: "waterfall", rau: "river", parc: "park", gradin: "garden",
  mancar: "food cuisine meal dish", mance: "food cuisine meal dish", pizz: "pizza", tort: "cake dessert", prajitur: "cake dessert cookie", desert: "dessert cake", paine: "bread", fruct: "fruit", legum: "vegetable", cafea: "coffee cup", bere: "beer", vin: "wine", suc: "juice", masa: "table food tableware meal desk",
  masin: "car vehicle", auto: "car vehicle", biciclet: "bicycle", motociclet: "motorcycle", autobuz: "bus", camion: "truck", tren: "train", avion: "airplane aircraft", vapor: "boat ship", barc: "boat", tractor: "tractor", roat: "wheel", numarul: "license plate",
  casa: "house building home roof", case: "house building", cladir: "building skyscraper", bloc: "building skyscraper", biseric: "church temple cathedral", castel: "castle", pod: "bridge", strad: "road street", oras: "city skyscraper building", scar: "stairs", usa: "door", ferestr: "window",
  copil: "baby child", copii: "baby child", bebe: "baby", om: "person", oamen: "crowd person team", fata: "selfie", fete: "selfie", selfie: "selfie", zambet: "smile", nunt: "bride wedding", mireas: "bride", petrecer: "event party", concert: "concert", echip: "team", barb: "beard", ochelar: "glasses sunglasses goggles", palar: "hat",
  rochi: "dress gown", pantof: "shoe sneakers", haine: "dress jacket jeans clothing", geant: "bag handbag", ceas: "watch clock", bijuter: "jewellery", inel: "ring jewellery",
  telefon: "mobile phone", calculator: "computer laptop", laptop: "laptop computer", televizor: "television", ecran: "screenshot screen poster", captur: "screenshot", carte: "book", carti: "book", ziar: "newsprint", tabl: "whiteboard blackboard", harta: "map", poster: "poster", jucari: "toy", mobil: "couch chair table shelf cabinetry", canape: "couch", scaun: "chair", pat: "bed", bucatari: "kitchen countertop", bai: "bathroom", birou: "desk office", lamp: "lamp light",
  bon: "receipt total lei tva", bonur: "receipt total lei tva", factur: "factura invoice total", chitant: "chitanta receipt", contract: "contract", bulet: "buletin identitate", pasaport: "passport pasaport", document: "document paper", act: "document paper", retet: "reteta", meniu: "menu", parol: "password parola", wifi: "wifi wi fi",
  sport: "sports", fotbal: "soccer football", minge: "ball soccer", schi: "ski skiing", inot: "swimming", piscin: "swimming", muzic: "musical instrument", chitar: "guitar musical instrument", pian: "piano", dans: "dance",
};
const STOP = /^(?:poz\w*|fotografi\w*|imagin\w*|cu|la|de|din|pe|in|si|un|o|unui|unei|cea|cel|cele|cei|lui|mea|mele|meu|mei|care|este|e|sunt|ale|al|a|imi|mi|am|facut\w*|facute|unde|apare|apar|scrie|scris|textul|luna|anul|saptamana|trecut\w*|asta|aceasta|azi|ieri|alaltaieri|vara|iarna|primavara|toamna|ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie|20\d\d)$/;

/** Fiecare cuvânt cerut, cu variantele lui. */
export function wordGroups(query: string): string[][] {
  const out: string[][] = [];
  for (const w of foldText(query).split(/[^a-z0-9]+/)) {
    if (w.length < 2 || (STOP.test(w) && !(w === "iarna" && /^iarna$/.test(foldText(query).trim())))) continue;
    // Rădăcina cea mai lungă care se potrivește; cele scurte (≤ 3 litere) doar ca întreg sau cu articol.
    const root = Object.keys(WORDS).filter((k) => (k.length > 3 ? w.startsWith(k) : new RegExp(`^${k}(?:ul|a|ele|i|ii|urile|uri|e)?$`).test(w))).sort((a, b) => b.length - a.length)[0];
    const stem = w.length > 5 ? w.replace(/(?:urile|ului|elor|ilor|ele|ile|ul|le|ei|a|e|i)$/, "") : w;
    // Etichetele telefonului sunt cuvinte simple: „mobile phone” intră întreg, restul separat.
    const labels = root ? (WORDS[root]!.includes("mobile phone") ? ["mobile phone"] : WORDS[root]!.includes("license plate") ? ["license plate", "vehicle registration"] : WORDS[root]!.split(" ")) : [];
    out.push([...new Set([w, stem, ...labels])].filter((x) => x.length > 1));
  }
  return out.slice(0, 6);
}

/** „Anul trecut”, „vara asta”, „în 2024”, pe lângă perioadele din discuții. */
export function photoPeriod(text: string, now = new Date()): { from: number; to: number } | null {
  const known = periodOf(text, now);
  if (known) return known;
  const t = foldText(text);
  const y = now.getFullYear();
  const at = (year: number, month: number) => new Date(year, month, 1).getTime();
  const last = /\btrecut[aei]?\b/.test(t);
  const year = Number(/\b(20\d\d)\b/.exec(t)?.[1]) || (/\banul\b/.test(t) ? y - (last ? 1 : 0) : 0);
  const from = /\bvara\b/.test(t) ? 5 : /\btoamna\b/.test(t) ? 8 : /\bprimavara\b/.test(t) ? 2 : -1;
  // „Vara trecută” e ultima vară încheiată.
  if (from >= 0 && (year || last)) {
    const of = year || (now.getTime() >= at(y, from + 3) ? y : y - 1);
    return { from: at(of, from), to: at(of, from + 3) };
  }
  return year ? { from: at(year, 0), to: at(year + 1, 0) } : null;
}

export const photosReady = () => Boolean(window.APNative?.photoSearch);
export function findPhotos(query: string, periodText = ""): FoundPhoto[] {
  const p = photoPeriod(periodText || query);
  try {
    const v = JSON.parse(window.APNative?.photoSearch?.(JSON.stringify({ groups: wordGroups(query), ...(p ? { from: p.from, to: p.to } : {}) })) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function photoStatus(): PhotoStatus | null {
  try {
    const s = JSON.parse(window.APNative?.photoIndexStatus?.() || "null");
    return s && typeof s.total === "number" ? s : null;
  } catch {
    return null;
  }
}

/** Pornește căutarea și deschide panoul cu pozele. */
export function runPhotoFind(act: AgentAction): string {
  if (!photosReady()) return window.APNative ? "✗ Pentru căutarea pozelor instalează versiunea nouă a aplicației Android" : "✗ Pozele de pe telefon se caută doar în aplicația Android";
  const query = String(act.query || act.title || "").trim();
  const period = String(act.value || "").trim();
  if (!wordGroups(query).length && !photoPeriod(period || query)) return "✗ Spune-mi ce e în poză, de exemplu „câine la mare”";
  const s = photoStatus();
  if (!s || (!s.done && !s.total)) return "✗ Dă-mi întâi voie să văd pozele: Instrumente → Caută în poze";
  if (!s.done) return "✗ Nu am citit încă pozele. Pornește citirea din Instrumente → Caută în poze";
  const n = findPhotos(query, period).length;
  photoSearch.set([{ id: "acum", query, period, at: Date.now() }]);
  const part = s.done < s.total ? ` Am citit ${s.done} din ${s.total}${s.total >= 20 ? " de" : ""} poze` : "";
  return n ? `✓ Am găsit ${n === 24 ? "cel puțin 24 de poze" : n === 1 ? "o poză" : `${n} ${n >= 20 ? "de " : ""}poze`}.${part}` : `✗ Nu găsesc poze cu „${query}”.${part}`;
}

export function parsePhotoCommand(raw: string): AgentAction | null {
  if (typeof window === "undefined" || !photosReady()) return null; // în browser, „arată-mi poze cu…” rămâne o căutare pe net
  const t = foldText(raw).replace(/[.!?]+$/, "");
  const m = /^(?:te rog |aura,? )?(?:gaseste|cauta|arata|vreau|unde (?:e|sunt|este))(?:-mi)? (?:toate )?(?:poza|pozele|poze|fotografia|fotografiile|fotografii|captura|capturile)(?: (?:mele|mea))? ((?:cu|de|din|in|unde|la|care) .{2,120}|\S.{2,120})$/.exec(t);
  if (!m || /pe (?:google|internet|net|instagram|facebook)|google (?:foto|photos)|\b(?:ultima|atasat)/.test(t)) return null;
  return { type: "photo_find", query: m[1]!.trim() };
}
