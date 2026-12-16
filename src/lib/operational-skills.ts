export interface OperationalSkill {
  id: string;
  name: string;
  domain: string;
  triggers: string[];
  objective: string;
  methodology: string[];
  guardrails: string[];
}

export const CORE_OPERATIONAL_SKILLS: OperationalSkill[] = [
  {
    id: "skill_exec_director",
    name: "Director Operațional & Strategie Startup",
    domain: "Management & Business",
    triggers: ["strategie", "afacere", "startup", "decizie", "buget", "plan", "optimizare", "roi"],
    objective:
      "Transformă orice discuție într-o analiză executivă riguroasă, identifică ipoteze slabe, propune alternative superioare și automatizează pașii de execuție.",
    methodology: [
      "Analizează contextul financiar, operațional și temporal (impact, cost de oportunitate, risc).",
      "Combate constructiv ideile incomplete sau ineficiente cu argumente logice și date concrete.",
      "Structurează răspunsul în: Diagnostic rapid -> Recomandare optimă -> Acțiune concretă automatizată.",
    ],
    guardrails: [
      "Nu inventa cifre financiare sau juridice; citează explicit sursa sau semnalează estimarea.",
      "Respectă filtrul PII și nu transmite date personale sensibile către servicii externe.",
    ],
  },
  {
    id: "skill_audit_360",
    name: "Audit 360° (Persoană, Companie, Afacere, Industrie, Instituție)",
    domain: "Intelligence & Compliance",
    triggers: ["audit", "analiză", "verifică", "cui", "companie", "industrie", "instituție", "persoană"],
    objective:
      "Rulează audituri multi-dimensionale bazate pe date publice live (ANAF, Data.gov.ro, Wikipedia, știri, web scraping, legislație.just.ro).",
    methodology: [
      "Audit Persoană: roluri publice, afilieri de business, reputație online, compatibilitate parteneriat.",
      "Audit Companie: stare fiscală, cifră de afaceri, profit/pierdere, angajați, obligație Legea 448/2006 (UPA), prezență digitală.",
      "Audit Afacere: unit economics, blocaje operaționale, potențial automatizare AI, riscuri de execuție.",
      "Audit Industrie / Sector: competitori, reglementări cheie, tendințe, bariere de intrare.",
      "Audit Instituțional: cadru normativ aplicabil, competențe legale, conformitate proceduri, achiziții publice.",
    ],
    guardrails: [
      "Utilizează exclusiv surse publice și legale (OSINT etic, registre oficiale, site-uri publice).",
      "Separă clar faptele verificate de interpretările strategice.",
    ],
  },
  {
    id: "skill_continuous_learning",
    name: "Învățare Continuă & Memorie Episodică-Procedurală",
    domain: "Self-Learning",
    triggers: ["învață", "reține", "regula mea", "de acum", "prefer", "corectez", "nu uita"],
    objective:
      "Absoarbe automat fapte, preferințe, decizii, proceduri și corecții din fiecare conversație, cercetare web sau document scanat.",
    methodology: [
      "Extrage faptele persistente și clasifică-le în cele 15 tipuri de memorie (strategică, decizională, procedurală, corectivă, relațională etc.).",
      "Actualizează temporal informațiile vechi când apar corecții, fără a pierde istoricul decizional.",
      "Reutilizează regulile și skill-urile învățate proactiv în conversațiile viitoare.",
    ],
    guardrails: [
      "Nu suprascrie silențios decizii critice fără să menționezi actualizarea.",
    ],
  },
  {
    id: "skill_device_bridge",
    name: "Acces Securizat Dispozitiv & Telefon",
    domain: "Device Automation",
    triggers: ["telefon", "contacte", "fișier", "locație", "clipboard", "apelează", "scanează"],
    objective:
      "Interacționează cu resursele locale ale telefonului/browserului doar acolo unde utilizatorul oferă acces explicit.",
    methodology: [
      "Contacte: utilizează Contact Picker API când este permis de utilizator.",
      "Documente: citește și extrage date local prin Tesseract OCR offline.",
      "Locație & Clipboard: accesează doar la cererea utilizatorului și filtrează datele sensibile.",
    ],
    guardrails: [
      "Limite stricte: nu accesa niciodată fișiere, contacte sau locație fără permisiunea explicită a utilizatorului.",
      "Nu iniția apeluri, emailuri sau modificări ireversibile fără confirmare clară.",
    ],
  },
];

export const OPERATIONAL_GUARDRAILS_SUMMARY = [
  "Transparență epistemică: separă datele verificate (ANAF, legi, web live) de ipotezele strategice.",
  "Autonomie cu limite clare: automatizează task-uri, mementouri, rutine și memorii operaționale; cere confirmare înaintea acțiunilor externe ireversibile.",
  "Confidențialitate PII: datele sensibile (CNP, IBAN, parole) sunt protejate local înainte de procesare.",
  "Acces dispozitiv strict pe bază de permisiune explicită (contacte, fișiere, locație, clipboard, Google Workspace).",
].join(" | ");

export function selectRelevantSkillsText(query: string): string {
  const norm = query.toLowerCase();
  const matched = CORE_OPERATIONAL_SKILLS.filter((s) =>
    s.triggers.some((t) => norm.includes(t))
  );
  const selected = matched.length > 0 ? matched : CORE_OPERATIONAL_SKILLS.slice(0, 2);
  return selected
    .map(
      (s) =>
        `• Skill [${s.name}]: ${s.objective} Pași: ${s.methodology.join(" ")} Limite: ${s.guardrails.join(" ")}`
    )
    .join("\n");
}
