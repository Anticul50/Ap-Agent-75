/** Din auditul unui site în ofertă pentru client: ce e greșit pe înțelesul lui, ce repari, câte ore și cât costă. Fără model AI. */
import type { WcagSeverity } from "../modules/ap-open-ecosystem/contracts";
import type { BusinessProfile } from "./business-profile";
import { localList } from "./local-list";

export interface SiteFinding {
  id: string;
  title: string;
  criterion: string;
  severity: Exclude<WcagSeverity, "pass">;
  /** Câte probleme, adunate din toate paginile. */
  count: number;
  /** Câte pagini au problema. */
  pages: number;
  samples: string[];
}
export interface SiteAudit {
  url: string;
  host: string;
  title: string;
  at: string;
  pages: string[];
  failedPages: string[];
  findings: SiteFinding[];
  passed: string[];
  /** Pagina se construiește în browser, deci verificarea automată a văzut puțin din ea. */
  thin: boolean;
}
export interface OfferLine {
  id: string;
  label: string;
  hours: number;
  on: boolean;
}
export interface SiteOffer {
  id: string;
  client: string;
  audit: SiteAudit;
  lines: OfferLine[];
  days: number;
  notes: string;
  updatedAt: string;
}

/** Ce înseamnă pentru om fiecare problemă și ce se repară. `base` + `each` pe problemă, cel mult `cap` ore. */
const TEXT: Record<string, { problem: string; fix: string; base: number; each: number; cap: number }> = {
  html_lang: { problem: "Site-ul nu spune în ce limbă e scris. Cititoarele de ecran îl pot pronunța greșit, ca pe un text străin.", fix: "Declararea limbii pe toate paginile", base: 0.5, each: 0, cap: 0.5 },
  document_title: { problem: "Unele pagini nu au un titlu clar. Cine nu vede ecranul nu știe pe ce pagină se află.", fix: "Titluri clare pentru pagini", base: 0.5, each: 0.25, cap: 3 },
  viewport_zoom: { problem: "Site-ul blochează mărirea textului pe telefon. Cine vede slab nu îl poate citi.", fix: "Deblocarea măririi pe telefon", base: 0.5, each: 0, cap: 0.5 },
  img_alt: { problem: "Unele imagini nu au descriere. Pentru o persoană nevăzătoare, ele nu există.", fix: "Descrieri pentru imagini", base: 0.5, each: 0.1, cap: 12 },
  heading_hierarchy: { problem: "Titlurile din pagină nu sunt în ordine. Cine navighează din titlu în titlu se pierde.", fix: "Ordonarea titlurilor", base: 1, each: 0.25, cap: 6 },
  landmarks: { problem: "Zona principală a paginii nu e marcată, așa că nu se poate ajunge direct la conținut.", fix: "Marcarea zonelor paginii", base: 1, each: 0, cap: 1 },
  skip_link: { problem: "Lipsește legătura „Sari la conținut”. Cine folosește doar tastatura trece prin tot meniul la fiecare pagină.", fix: "Legătura „Sari la conținut”", base: 1, each: 0, cap: 1 },
  form_labels: { problem: "Unele câmpuri de formular nu au etichetă. O persoană nevăzătoare nu știe ce trebuie să scrie în ele.", fix: "Etichete pentru câmpurile de formular", base: 0.5, each: 0.25, cap: 8 },
  interactive_names: { problem: "Unele butoane și linkuri sunt doar pictograme. Cititorul de ecran spune numai „buton”, fără să spună la ce folosește.", fix: "Nume pentru butoane și linkuri", base: 0.5, each: 0.2, cap: 8 },
  positive_tabindex: { problem: "Ordinea în care te muți cu tasta Tab sare haotic prin pagină.", fix: "Ordine firească la tastatură", base: 0.5, each: 0.1, cap: 4 },
  inline_contrast: { problem: "Unele texte au culori prea apropiate de fundal și se citesc greu.", fix: "Contrast mai bun pentru texte", base: 1, each: 0.25, cap: 6 },
};
const half = (h: number) => Math.max(0.5, Math.round(h * 2) / 2);

export const problemText = (f: SiteFinding) => TEXT[f.id]?.problem || f.title;

export function offerLines(audit: SiteAudit): OfferLine[] {
  return [
    ...audit.findings.map((f) => {
      const t = TEXT[f.id];
      return { id: f.id, label: t?.fix || f.title, hours: half(t ? Math.min(t.cap, t.base + t.each * f.count) : 1), on: true };
    }),
    { id: "manual", label: "Verificare manuală cu tastatura și cu cititorul de ecran", hours: 4, on: true },
    { id: "final", label: "Verificare după reparații și raport final", hours: 2, on: true },
  ];
}

export function offerTotals(o: SiteOffer, rate: number) {
  const hours = o.lines.filter((l) => l.on).reduce((s, l) => s + (Number.isFinite(l.hours) ? l.hours : 0), 0);
  return { hours, price: rate > 0 ? Math.round(hours * rate) : 0 };
}

const lei = (n: number) => `${n.toLocaleString("ro-RO")} lei`;
const ore = (h: number) => (h === 0.5 ? "o jumătate de oră" : h === 1 ? "o oră" : `${h.toLocaleString("ro-RO")} ${Number.isInteger(h) && (h % 100 >= 20 || h % 100 === 0) && h > 0 ? "de ore" : "ore"}`);
const pagini = (n: number) => (n === 1 ? "o pagină" : `${n} pagini`);

export function offerMarkdown(o: SiteOffer, p: BusinessProfile): string {
  const a = o.audit;
  const t = offerTotals(o, p.rate);
  const SEV = { critical: "Blochează folosirea", serious: "Îngreunează mult", moderate: "Îngreunează" } as const;
  return [
    `Către: ${o.client || "[numele clientului]"}`,
    `De la: ${p.name || "[numele firmei tale]"}${p.contact ? `, ${p.contact}` : ""}`,
    `Data: ${new Date(o.updatedAt).toLocaleDateString("ro-RO", { day: "numeric", month: "long", year: "numeric" })}`,
    "",
    "## Pe scurt",
    a.findings.length
      ? `Am verificat ${a.host} și am găsit ${a.findings.length === 1 ? "un tip de problemă care ține" : `${a.findings.length} tipuri de probleme care țin`} la distanță o parte dintre vizitatori: persoane care nu văd sau văd slab, care nu pot folosi mausul sau care sunt pe telefon.`
      : `Am verificat ${a.host}, iar controlul automat nu a găsit probleme. Verificarea manuală arată și ce nu poate vedea un program.`,
    "",
    ...(a.findings.length ? ["## Ce am găsit", ...a.findings.map((f) => `- **${SEV[f.severity]}:** ${problemText(f)} (${f.count === 1 ? "un caz" : `${f.count} cazuri`}, ${pagini(f.pages)}; ${f.criterion})`), ""] : []),
    "## Ce propun",
    ...o.lines.filter((l) => l.on).map((l) => `- ${l.label}: ${ore(l.hours)}${p.rate > 0 ? `, ${lei(Math.round(l.hours * p.rate))}` : ""}`),
    "",
    `**Total: ${ore(t.hours)}${t.price ? `, ${lei(t.price)}` : ""}**`,
    ...(t.price ? [] : ["Preț: [de completat]"]),
    `Termen: ${o.days > 0 ? `${o.days} zile lucrătoare de la acceptarea ofertei` : "[de completat]"}`,
    "",
    "## Ce a acoperit verificarea",
    `Am verificat automat ${pagini(a.pages.length)}: ${a.pages.join(", ")}. Un program găsește doar o parte dintre probleme, de aceea oferta cuprinde și verificarea făcută de om. Orele sunt estimate și se confirmă după acces la site.`,
    ...(a.thin ? ["Site-ul se construiește în browser, deci controlul automat a văzut puțin din el."] : []),
    ...(o.notes.trim() ? ["", "## Mențiuni", o.notes.trim()] : []),
  ].join("\n");
}

export const offerTitle = (o: SiteOffer) => `Ofertă de accesibilitate pentru ${o.client || o.audit.host}`;
export const siteOffers = localList<SiteOffer>("ap_site_offers_v1", 30, (o) => typeof o?.id === "string" && Array.isArray(o.lines) && Array.isArray(o.audit?.findings));
