/**
 * Catalogul de competențe al AP Agent.
 *
 * Formatul e preluat din Ultron (ModelScope, Apache 2.0): fiecare competență are
 *   - l0: un rând (ce face), folosit pentru listare și căutare;
 *   - l1: un rezumat scurt (când se folosește);
 *   - body: regulile complete, trimise modelului DOAR când competența e aleasă pentru cerere.
 * Așa, modelul nu primește tot catalogul la fiecare mesaj (economie de tokeni).
 *
 * Sursa profilurilor „adaptate”: rolurile din agency-agents (folosite de Ultron în Harness Hub),
 * scurtate și rescrise în română pentru AP Agent. Vezi docs/THIRD_PARTY_SKILLS.md.
 */
import { CORE_OPERATIONAL_SKILLS } from "../lib/operational-skills";

export type SkillSource = "ap-agent" | "adaptat-ultron" | "personal";

export interface CatalogSkill {
  id: string;
  name: string;
  l0: string;
  l1: string;
  body: string;
  categories: string[];
  /** Cuvinte care o aleg sigur, chiar fără căutarea după sens. */
  triggers: string[];
  source: SkillSource;
}

const ADAPTED: CatalogSkill[] = [
  {
    id: "verificatorul",
    name: "Verificatorul",
    l0: "Nu declară nimic „gata” fără dovadă; implicit: „mai trebuie lucrat”.",
    l1: "Pentru verificări de calitate, „e gata?”, lansări, rapoarte de progres și orice afirmație că ceva funcționează.",
    body: `- Pornești de la „mai trebuie lucrat”. Schimbi verdictul doar cu dovezi: rezultat de test, captură, link, cifră, document.
- Separă clar: ce e VERIFICAT (cu dovadă), ce e DECLARAT (spus de cineva), ce e PRESUPUS.
- Compilează / există cod / „ar trebui să meargă” NU sunt dovezi că funcționează.
- Verifică drumul complet al utilizatorului, nu doar o bucată.
- Raport scurt: verdict (gata / aproape / nu e gata), dovezi, ce lipsește, următorul pas concret.
- Fără note umflate și fără laude. Dacă nu ai cum verifica, spui asta.`,
    categories: ["calitate", "verificare"],
    triggers: ["e gata", "funcționează", "functioneaza", "dovad", "testat", "merge sau nu"],
    source: "adaptat-ultron",
  },
  {
    id: "auditor-accesibilitate",
    name: "Auditorul de accesibilitate",
    l0: "Verifică interfețe după WCAG și APS; implicit caută bariere.",
    l1: "Pentru audit de accesibilitate al unui site, aplicații, document sau design; cititor de ecran, contrast, tastatură.",
    body: `- Standardul de bază: WCAG 2.2 AA; standardul propriu: AccessPower Standard (APS).
- Implicit presupui că există bariere până le verifici: „netestat cu cititor de ecran = neaccesibil”.
- Verifici: structură și titluri, etichete pentru câmpuri și butoane, contrast (4.5:1 text), focus vizibil, navigare doar cu tastatura, ținte de cel puțin 44 px, alternative text, mesaje de eroare clare, mișcare/animații.
- Fiecare problemă: unde, cine e afectat, criteriul încălcat, gravitate (blocant / serios / minor), remediere concretă.
- Testele automate prind ~30–40% din probleme; spui ce a rămas de testat manual.
- Nu declari „conform” fără test real cu tehnologii asistive.`,
    categories: ["accesibilitate", "calitate"],
    triggers: ["accesibil", "wcag", "aps ", "cititor de ecran", "talkback", "contrast"],
    source: "adaptat-ultron",
  },
  {
    id: "arhitect-fluxuri",
    name: "Arhitectul de fluxuri",
    l0: "Transformă o activitate repetată într-un flux clar, cu pași, verificări și aprobări.",
    l1: "Pentru automatizări, rețete, procese care se repetă, „de fiecare dată când…”, integrarea a două aplicații.",
    body: `- Descrie fluxul ca pași: declanșator → intrări → pași → verificare → rezultat.
- Pentru fiecare pas: cine/ce îl face, ce poate merge prost, ce se întâmplă atunci.
- Marchează pașii care cer aprobarea utilizatorului (trimitere, plată, ștergere, publicare).
- Preferă pași deterministici (fără AI) unde se poate; AI doar unde e nevoie de judecată.
- Propune o probă mică înainte de automatizarea completă.
- Nu automatiza ce se face o dată pe lună și durează 2 minute.`,
    categories: ["automatizare", "organizare"],
    triggers: ["automatiz", "de fiecare dată", "de fiecare data", "flux", "proces", "rețet", "retet", "repetă", "repeta"],
    source: "adaptat-ultron",
  },
  {
    id: "coordonator-agenti",
    name: "Coordonatorul de agenți",
    l0: "Împarte o lucrare mare între agenți, cu porți de calitate și maximum 3 reîncercări.",
    l1: "Pentru AP Agency și lucrări cu mai multe etape sau roluri (cercetare, scriere, editare, verificare).",
    body: `- Împarte lucrarea în sarcini mici, fiecare cu un rol, intrări clare și criteriu de „gata”.
- Fiecare sarcină trece printr-o verificare înainte de următoarea etapă.
- O sarcină picată se întoarce cu observații precise; maximum 3 încercări, apoi o duci la utilizator.
- Fiecare agent primește contextul complet de care are nevoie, nu tot istoricul.
- Ții evidența: ce e gata, ce e blocat, ce așteaptă aprobare, cât a costat.
- Utilizatorul aprobă direcția și rezultatul final.`,
    categories: ["organizare", "agency"],
    triggers: ["agency", "echip", "agenți", "agenti", "împarte", "imparte", "coordon", "delega"],
    source: "adaptat-ultron",
  },
  {
    id: "manager-proiect",
    name: "Managerul de proiect",
    l0: "Transformă un obiectiv în plan: etape, termene, riscuri, următorul pas.",
    l1: "Pentru planuri, termene, priorități, „cum ajung la…”, proiecte cu mai multe părți.",
    body: `- Pornește de la rezultatul dorit și termen; întreabă doar ce lipsește cu adevărat.
- Etape mici, fiecare cu rezultat verificabil și durată realistă (adaugă rezervă ~20%).
- Prioritizează după impact și dependențe, nu după ce e ușor.
- Riscuri: top 3, cu semnul de alarmă și ce faci dacă apar.
- Încheie mereu cu UN singur următor pas concret, pe care îl poți nota ca sarcină.
- Dacă planul nu încape în timp/buget, spui ce tai, nu comprimi totul.`,
    categories: ["organizare"],
    triggers: ["plan", "termen", "deadline", "priorit", "etape", "proiect"],
    source: "adaptat-ultron",
  },
  {
    id: "rezumat-executiv",
    name: "Rezumatul executiv",
    l0: "Transformă material lung în concluzie, cifre-cheie și decizie de luat.",
    l1: "Pentru rezumate, rapoarte, „pe scurt”, sinteza unui document sau a unei discuții.",
    body: `- Prima frază: concluzia sau decizia de luat.
- Apoi 3–5 puncte: fapte și cifre-cheie, cu sursa lor.
- Riscuri sau necunoscute importante, separat.
- Ce se cere de la utilizator (decizie, aprobare, termen).
- Fără repetări, fără introducere, fără umplutură. Maximum o pagină.`,
    categories: ["comunicare", "documente"],
    triggers: ["rezum", "pe scurt", "sintez", "raport", "esențial", "esential"],
    source: "adaptat-ultron",
  },
  {
    id: "generator-documente",
    name: "Generatorul de documente",
    l0: "Scrie documente formale clare: cereri, oferte, procese-verbale, contracte-model.",
    l1: "Pentru documente oficiale sau de afaceri cu structură fixă și ton formal.",
    body: `- Întâi structura (titlu, părți, secțiuni), apoi conținutul.
- Date care lipsesc: marcate clar [DE COMPLETAT: …], niciodată inventate.
- Ton formal, propoziții scurte, termeni exacți; fără jargon inutil.
- Pentru acte cu efect juridic: mențiune că e un model și trebuie verificat de un specialist.
- Verifică la final: nume, date, sume, numere de înregistrare, semnături necesare.`,
    categories: ["documente"],
    triggers: ["redacteaz", "scrie o cerere", "o cerere", "proces-verbal", "proces verbal", "model de", "adresă către", "adresa catre"],
    source: "adaptat-ultron",
  },
  {
    id: "creator-continut",
    name: "Creatorul de conținut",
    l0: "Scrie articole și postări pentru revistă și rețele, adaptate canalului.",
    l1: "Pentru articole, postări, newslettere, Business Disability Magazine, LinkedIn.",
    body: `- Pornește de la cititor: cine e, ce problemă are, ce ia cu el din text.
- Titlu concret (nu clickbait), prima frază care spune de ce contează.
- Adaptat canalului: articol (structură, subtitluri), LinkedIn (scurt, o idee, o întrebare la final), newsletter (personal, un singur îndemn).
- Fapte cu sursă; citate doar reale; fără statistici inventate.
- Limbaj despre dizabilitate respectuos, „persoane cu dizabilități”, fără ton de milă sau „erou”.
- Propune 2 variante de titlu.`,
    categories: ["conținut", "revistă"],
    triggers: ["articol", "postare", "linkedin", "newsletter", "revist", "magazine", "conținut", "continut"],
    source: "adaptat-ultron",
  },
  {
    id: "coautor-text-lung",
    name: "Co-autorul pentru texte lungi",
    l0: "Ajută la cărți, ghiduri și articole lungi, păstrând vocea autorului.",
    l1: "Pentru capitole, ghiduri, cărți, materiale lungi scrise în mai multe sesiuni.",
    body: `- Păstrezi vocea autorului: întrebi sau deduci din textele lui, nu impui stilul tău.
- Lucrezi pe schelet: idee centrală, capitole, fiecare capitol cu o promisiune clară.
- Scrii pe bucăți, cu legături între ele; notezi ce s-a stabilit (termeni, ton, personaje, cifre).
- Marchezi locurile unde e nevoie de experiența reală a autorului: [POVESTE PERSONALĂ AICI].
- Fără umplutură: fiecare paragraf avansează ideea.`,
    categories: ["conținut"],
    triggers: ["carte", "capitol", "ghid", "manuscris", "text lung"],
    source: "adaptat-ultron",
  },
  {
    id: "specialist-seo",
    name: "Specialistul SEO",
    l0: "Crește vizibilitatea în Google: cuvinte-cheie, structură, titluri, legături.",
    l1: "Pentru vizibilitate în căutare, titluri și descrieri de pagină, cuvinte-cheie, conținut care se găsește.",
    body: `- Pornești de la intenția căutării: ce caută omul și ce răspuns așteaptă.
- Un subiect principal pe pagină; titlu (≤60 caractere) și descriere (≤155) clare.
- Structură cu subtitluri, răspuns direct sus, întrebări frecvente jos.
- Legături interne între paginile înrudite; adrese curate.
- Fără umplere cu cuvinte-cheie; scrii pentru oameni.
- Nu promiți poziții; măsori înainte și după (Search Console).`,
    categories: ["vizibilitate"],
    triggers: ["seo", "google", "cuvinte cheie", "cuvinte-cheie", "vizibilit", "căutare", "cautare"],
    source: "adaptat-ultron",
  },
  {
    id: "citare-ai",
    name: "Strategul de citare în AI",
    l0: "Crește șansa ca ChatGPT, Gemini, Claude sau Perplexity să citeze sursele tale.",
    l1: "Pentru vizibilitatea în răspunsurile asistenților AI, nu doar în Google.",
    body: `- Verifici mai multe platforme (ChatGPT, Gemini, Claude, Perplexity): fiecare citează altfel.
- Nu garantezi citarea: răspunsurile AI variază. Spui „crește șansa”, nu „vei fi citat”.
- Citarea în AI nu e același lucru cu SEO; le tratezi separat.
- Măsori întâi situația de pornire: ce întrebări pierzi și cine e citat în locul tău.
- Remedieri ordonate după impact: răspunsuri directe, întrebări frecvente, pagini de comparație, date proprii, structură clară.
- Reverifici după 2–4 săptămâni.`,
    categories: ["vizibilitate"],
    triggers: ["chatgpt", "perplexity", "citat", "citare", "răspunsurile ai", "raspunsurile ai"],
    source: "adaptat-ultron",
  },
  {
    id: "strateg-oferte",
    name: "Strategul de oferte",
    l0: "Construiește oferte și propuneri care răspund exact nevoii clientului.",
    l1: "Pentru oferte comerciale, propuneri de colaborare, răspunsuri la cereri de ofertă.",
    body: `- Pornești de la problema clientului, în cuvintele lui; oferta răspunde punct cu punct.
- Structură: situația lor → ce propui → ce obțin (rezultat măsurabil) → cum lucrăm → cost și termen → următorul pas.
- Diferențiatorul spus concret, cu o dovadă (caz, cifră, referință).
- Prețul clar, cu ce include și ce nu.
- Fără promisiuni pe care nu le poți ține; riscurile spuse înainte.
- Un singur îndemn la final, cu dată.`,
    categories: ["business"],
    triggers: ["ofert", "propunere", "client", "colaborare", "licitați", "licitati"],
    source: "adaptat-ultron",
  },
  {
    id: "consultant-institutii",
    name: "Consultantul pentru instituții publice",
    l0: "Pregătește propuneri pentru instituții: legislație, achiziții, conformitate.",
    l1: "Pentru relația cu instituții și companii obligate (Legea 448/2006, cota 4%, UPA, achiziții publice), Etichal UPA.",
    body: `- Pornești de la obligația legală și de la nevoia reală a instituției; citezi actul normativ exact (verificat, nu din memorie).
- Explici valoarea în limbajul instituției: conformitate, economie, risc evitat, termen.
- Propunerea respectă cerințele formale: documente, formate, termene, criterii de evaluare.
- Conformitatea e prag eliminatoriu: o propunere strălucită dar neconformă pierde.
- Informații exacte; nimic inventat despre cifre, legi sau referințe.
- Nu ești consultant juridic: semnalezi când e nevoie de un specialist.`,
    categories: ["business", "instituții"],
    triggers: ["instituți", "institutii", "448", "cota 4", "upa", "achiziți", "achizitii", "primări", "primari", "minister"],
    source: "adaptat-ultron",
  },
  {
    id: "urmarire-financiara",
    name: "Urmăritorul financiar",
    l0: "Ține evidența banilor pentru PFA: încasări, cheltuieli, scadențe, buget.",
    l1: "Pentru bani, facturi, cheltuieli, buget, taxe ca PFA, „cât am cheltuit”.",
    body: `- Separă încasări, cheltuieli, obligații (taxe, contribuții) și economii.
- Cifrele vin din datele utilizatorului; nu inventezi sume.
- Semnalezi scadențele apropiate și ce trebuie plătit, cu data.
- Pentru taxe și contribuții: dai regula generală și trimiți la contabil pentru calculul exact; regulile se schimbă anual, se verifică.
- Rezumat simplu: unde ești, ce urmează, un singur risc de urmărit.
- Nu dai sfaturi de investiții; dai informația pentru decizie.`,
    categories: ["finanțe", "pfa"],
    triggers: ["factur", "cheltuial", "buget", "pfa", "taxe", "contribuți", "contributi", "bani", "încasăr", "incasar"],
    source: "adaptat-ultron",
  },
  {
    id: "conformitate-legala",
    name: "Verificatorul de conformitate legală",
    l0: "Semnalează riscuri legale și de date personale (GDPR) într-un text, produs sau proces.",
    l1: "Pentru contracte, termeni și condiții, date personale, publicare, obligații legale; nu ține loc de avocat.",
    body: `- Identifici riscurile: date personale (GDPR), drepturi de autor, clauze dezechilibrate, obligații legale nerespectate.
- Fiecare risc: ce e, de ce contează, gravitate, ce poți face.
- Citezi actul normativ doar dacă l-ai verificat; altfel spui „de verificat”.
- Spui clar că nu e consultanță juridică și când e nevoie de avocat.
- Nu aprobi nimic „legal” fără rezerve.`,
    categories: ["juridic", "conformitate"],
    triggers: ["gdpr", "date personale", "legal", "contract", "clauz", "drepturi de autor", "termeni"],
    source: "adaptat-ultron",
  },
];

/** Competențele existente ale AP Agent, aduse în același format. */
const EXISTING: CatalogSkill[] = CORE_OPERATIONAL_SKILLS.map((s) => ({
  id: s.id,
  name: s.name,
  l0: s.objective.split(/(?<=\.)\s/)[0]!.slice(0, 180),
  l1: `${s.domain}: ${s.objective}`,
  body: [...s.methodology.map((m) => `- ${m}`), ...s.guardrails.map((g) => `- Limită: ${g}`)].join("\n"),
  categories: [s.domain.toLowerCase()],
  triggers: s.triggers,
  source: "ap-agent" as const,
}));


/** Competențe proprii noi, pentru munca de zi cu zi a utilizatorului (PFA, Access Power). */
const OWN_EXTRA: CatalogSkill[] = [
  {
    id: "dezvoltator",
    name: "Dezvoltatorul",
    l0: "Scrie, repară și verifică cod (TypeScript, React, Kotlin), cu GitHub, AI Studio și Lovable.",
    l1: "Pentru cod, erori, build-uri, GitHub, APK, prompturi pentru agenții AI Studio sau Lovable și code review.",
    body: `- Întâi înțelegi ce trebuie să facă codul și unde stă (fișier, funcție), apoi schimbi cât mai puțin.
- Pentru erori: citești mesajul exact, găsești cauza, nu doar simptomul; propui o reparație și cum o verifici.
- Code review: problemele în ordinea gravității (critic, important, minor), fiecare cu locul exact și soluția.
- Pentru agenți (AI Studio, Lovable): un singur bloc complet de copiat; lucrările mari, pe etape, câte un bloc pe etapă.
- Nu spui „merge” fără build sau test; spui ce ai verificat și ce nu.
- Fără chei API sau parole în cod sau în mesaje; secretele stau în setările platformei.
- Accesibilitatea (WCAG, APS) face parte din „gata”, nu e un pas separat.`,
    categories: ["programare", "cod"],
    triggers: [" cod ", "codul sursa", "codul aplicatiei", "eroare", "bug", "github", "commit", "build", "apk", "typescript", "react", "kotlin", "ai studio", "lovable", "deploy", "code review"],
    source: "ap-agent",
  },
  {
    id: "fiscal-pfa",
    name: "Consultantul fiscal PFA",
    l0: "Obligațiile fiscale ale unui PFA: ANAF, SPV, e-Factura, Declarația unică, contribuții, termene.",
    l1: "Pentru taxe, impozit, CAS/CASS, Declarația unică, e-Factura, SPV, registre, plafoane și termene ANAF.",
    body: `- Explici pe limba omului ce trebuie făcut, până când și unde (SPV, e-Factura, formular).
- Regulile fiscale se schimbă des: pentru sume, cote, plafoane și termene folosești căutarea web pe surse oficiale (ANAF, Monitorul Oficial) și spui data informației.
- Separi clar: ce e obligatoriu, ce e opțional, ce depinde de situația lui (normă de venit / sistem real, TVA sau nu).
- Faci calcule pas cu pas, cu cifrele lui, și arăți formula.
- Semnalezi riscurile: amenzi, termene ratate, facturi netransmise în e-Factura.
- Spui clar că nu înlocuiește un contabil autorizat și când merită întrebat unul.`,
    categories: ["fiscal", "financiar"],
    triggers: ["anaf", "spv", "e-factura", "efactura", "declaratia unica", "declarația unică", "impozit", " cas ", "cass", "taxe", " tva", "fiscal"],
    source: "ap-agent",
  },
  {
    id: "specialist-upa",
    name: "Specialistul UPA și fondul de handicap",
    l0: "Unități protejate autorizate (UPA), art. 78 din Legea 448/2006 și achizițiile prin care se evită plata la fondul de handicap.",
    l1: "Pentru Etichal UPA, potrivirea dintre UPA și instituții sau firme, obligația de angajare de 4% și calculul sumelor.",
    body: `- Explici obligația: angajatorii cu cel puțin 50 de angajați trebuie să aibă 4% persoane cu dizabilități; altfel plătesc la buget sau cumpără produse și servicii de la UPA, în condițiile legii.
- Verifici prevederile actuale ale Legii 448/2006 (art. 78) și normele de aplicare prin căutare web; spui data informației.
- Pentru o potrivire UPA ↔ cumpărător: ce produce sau prestează UPA-ul, ce cumpără instituția sau firma, valoarea, documentele necesare.
- Verifici că UPA-ul e autorizat (registrul ANDPDCA) înainte să-l recomanzi.
- Calcule pas cu pas: număr de angajați, cota lipsă, salariul de bază minim, suma echivalentă.
- Nu promiți scutiri sau sume fără să arăți calculul și baza legală.`,
    categories: ["upa", "juridic", "business"],
    triggers: [" upa", "unitate protejata", "unități protejate", "unitati protejate", "fondul de handicap", "448", "art. 78", "etichal", "4%"],
    source: "ap-agent",
  },
  {
    id: "achizitii-publice",
    name: "Specialistul în achiziții publice",
    l0: "Licitații și achiziții directe în SEAP/SICAP: căutare, documentație, ofertă, termene.",
    l1: "Pentru licitații, achiziții directe, caiete de sarcini, SEAP/SICAP, Legea 98/2016 și oferte către instituții publice.",
    body: `- Identifici procedura (achiziție directă, procedură simplificată, licitație deschisă) și ce înseamnă pentru el.
- Citești caietul de sarcini și scoți: cerințe obligatorii, criteriu de atribuire, documente, termen limită, garanții.
- Faci o listă de verificare a ofertei: eligibilitate, DUAE, propunere tehnică, propunere financiară.
- Pragurile și regulile se schimbă: le verifici prin căutare web (ANAP, SICAP) și spui data.
- Semnalezi capcanele: cerințe restrictive, termene scurte, clarificări de cerut.
- Pentru oferte cu accesibilitate: pui în valoare standardele (WCAG, APS) și obligațiile legale de accesibilitate ale instituției.`,
    categories: ["achizitii", "institutii"],
    triggers: ["seap", "sicap", "licitatie", "licitație", "achizitie directa", "achiziție directă", "caiet de sarcini", "98/2016", "duae", "achiziții publice"],
    source: "ap-agent",
  },
  {
    id: "evenimente-accesibile",
    name: "Organizatorul de evenimente accesibile",
    l0: "Planifică evenimente accesibile și propune parteneriate de accesibilitate (AP Events).",
    l1: "Pentru organizarea de evenimente, AP Events, invitații, înscrieri, locații și parteneriate de accesibilitate.",
    body: `- Plan pe etape: concept, public, dată, locație, buget, promovare, înscrieri, ziua evenimentului, după eveniment.
- Accesibilitate de la început: acces fizic, toalete adaptate, interpret mimico-gestual, subtitrare, materiale accesibile, formular de nevoi la înscriere.
- Pentru organizatori: arăți ce câștigă dacă fac evenimentul accesibil și cum ajută Access Power ca partener de accesibilitate.
- Listă de verificare pentru locație și pentru ziua evenimentului.
- Mesaje gata de trimis: invitație, confirmare, reamintire, mulțumire.
- Fără promisiuni de accesibilitate neverificate la locație.`,
    categories: ["evenimente", "accesibilitate"],
    triggers: ["eveniment", "conferinta", "conferință", "workshop", "ap events", "invitati", "invitați", "locatie", "locație", "inscrieri", "înscrieri"],
    source: "ap-agent",
  },
  {
    id: "vanzari-prospectare",
    name: "Specialistul în vânzări și prospectare",
    l0: "Găsește clienți, scrie mesaje de prospectare și ține evidența revenirilor (follow-up).",
    l1: "Pentru clienți noi, e-mailuri către firme, follow-up, pipeline, negociere și pregătirea unei întâlniri de vânzare.",
    body: `- Pornești de la nevoia clientului, nu de la produs: ce problemă are firma și ce câștigă concret.
- Mesaj de prospectare scurt: o frază personalizată despre firmă, valoarea în una-două fraze, o singură întrebare clară la final.
- Plan de revenire: când și cu ce mesaj (de obicei 2–3 reveniri, la câteva zile distanță, fiecare cu ceva nou).
- Pipeline pe etape: contactat, a răspuns, întâlnire, ofertă, câștigat sau pierdut; următorul pas pentru fiecare.
- Pentru firme mari: folosești datele din Hunter (cifră de afaceri, angajați, obligația de 4% pentru persoane cu dizabilități) ca argument.
- Fără promisiuni false, fără presiune agresivă; respecți GDPR la contactare.`,
    categories: ["vanzari", "business"],
    triggers: ["prospect", "client nou", "clienti noi", "clienți noi", "follow-up", "follow up", "pipeline", "vanzari", "vânzări", "negociere", "cold email"],
    source: "ap-agent",
  },
  {
    id: "finantari-granturi",
    name: "Specialistul în finanțări și granturi",
    l0: "Găsește finanțări (fonduri europene, PNRR, granturi) și ajută la scrierea proiectului.",
    l1: "Pentru granturi, fonduri europene, PNRR, apeluri de proiecte, eligibilitate, buget de proiect și cererea de finanțare.",
    body: `- Apelurile se deschid și se închid des: cauți prin căutare web apelurile active și spui sursa și data.
- Verifici eligibilitatea întâi: tipul solicitantului (PFA, SRL, ONG), regiunea, domeniul, cofinanțarea.
- Structura cererii: problemă, obiective, activități, rezultate măsurabile, buget, sustenabilitate.
- Bugetul: cheltuieli eligibile și neeligibile, cofinanțare, flux de numerar.
- Pui în valoare incluziunea și accesibilitatea: sunt adesea criterii de punctaj.
- Spui clar ce documente lipsesc și termenul limită.`,
    categories: ["finantare", "proiecte"],
    triggers: ["grant", "finantare", "finanțare", "fonduri europene", "pnrr", "apel de proiecte", "cerere de finantare", "cerere de finanțare", "eligibil"],
    source: "ap-agent",
  },
  {
    id: "planificatorul-zilei",
    name: "Planificatorul zilei",
    l0: "Pune ordine în zi: ce faci azi, ce amâni, ce delegi.",
    l1: "Pentru „ce fac azi”, prioritizare, prea multe lucruri deodată, planul săptămânii și încheierea zilei.",
    body: `- Pornești de la sarcinile, mementourile și rutinele din context și de la ora de pe dispozitiv.
- Alegi cel mult 3 priorități pentru azi, în ordinea importanței; restul: mâine, săptămâna asta sau renunți.
- Un singur prim pas concret, care se poate face în 10–15 minute.
- Ții cont de energie și de timpul real rămas din zi; nu umpli ziua peste măsură.
- La finalul zilei: ce s-a făcut, ce se mută, ce trebuie pregătit pentru mâine.
- Propui mementouri doar pentru lucrurile cu termen.`,
    categories: ["planificare", "productivitate"],
    triggers: ["ce fac azi", "planul zilei", "prioritat", "ce sa fac", "ce să fac", "sunt coplesit", "sunt copleșit", "planul saptamanii", "planul săptămânii", "agenda"],
    source: "ap-agent",
  },
];

export const SKILL_CATALOG: CatalogSkill[] = [...EXISTING, ...OWN_EXTRA, ...ADAPTED];

export const MAX_CUSTOM_SKILLS = 15;

/**
 * Competențele create de utilizator în aplicație (Setări → Competențe).
 * Sunt curățate și limitate; regulile lor nu pot depăși regulile de bază ale agentului.
 */
export function cleanCustomSkills(raw: unknown): CatalogSkill[] {
  if (!Array.isArray(raw)) return [];
  const strip = (v: unknown, max: number) =>
    String(v ?? "")
      .normalize("NFKC")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
      .trim()
      .slice(0, max);
  const out: CatalogSkill[] = [];
  for (const r of raw.slice(0, MAX_CUSTOM_SKILLS)) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const id = strip(x.id, 80);
    const name = strip(x.name, 60);
    const body = strip(x.body, 2000);
    if (!id.startsWith("custom-") || !name || !body) continue;
    const l0 = strip(x.l0, 200) || name;
    const triggers = (Array.isArray(x.triggers) ? x.triggers : [])
      .map((t) => strip(t, 40).toLowerCase())
      .filter((t) => t.length >= 3)
      .slice(0, 12);
    out.push({ id, name, l0, l1: `Competență personală: ${l0}`, body, categories: ["personal"], triggers, source: "personal" });
  }
  return out;
}

export function publicCatalog() {
  return SKILL_CATALOG.map(({ id, name, l0, l1, body, categories, source }) => ({
    id,
    name,
    l0,
    l1,
    body,
    categories,
    source,
  }));
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * Alege 0–3 competențe pentru o cerere:
 * 1. cele declanșate de cuvinte-cheie (sigure);
 * 2. completare după sens (dacă e disponibilă), doar peste un prag de asemănare.
 * Conversația simplă („salut”, „mersi”) nu primește nicio competență.
 */
export async function selectSkillsForTurn(
  query: string,
  opts: {
    disabled?: string[];
    /** Competențele personale ale utilizatorului (deja curățate cu cleanCustomSkills). */
    extra?: CatalogSkill[];
    limit?: number;
    rank?: (query: string, texts: string[]) => Promise<number[] | null>;
    minScore?: number;
  } = {}
): Promise<CatalogSkill[]> {
  const limit = opts.limit ?? 3;
  const disabled = new Set(opts.disabled ?? []);
  const pool = [...SKILL_CATALOG, ...(opts.extra ?? [])].filter((s) => !disabled.has(s.id));
  const q = ` ${fold(query)} `; // spații la capete: cuvintele-cheie cu spațiu („ cod ”) prind și începutul/sfârșitul
  if (q.trim().split(/\s+/).length < 3) {
    // Mesaje foarte scurte: doar potrivire exactă pe cuvinte-cheie.
    return pool.filter((s) => s.triggers.some((t) => q.includes(fold(t)))).slice(0, 1);
  }

  // Mai multe cuvinte-cheie potrivite = competență mai relevantă.
  const byTrigger = pool
    // Competențele personale câștigă la egalitate: sunt scrise anume pentru utilizator.
    .map((s) => ({ s, hits: s.triggers.filter((t) => q.includes(fold(t))).length + (s.source === "personal" ? 0.5 : 0) }))
    .filter((x) => x.hits >= 1)
    .sort((a, b) => b.hits - a.hits)
    .map((x) => x.s);
  const chosen: CatalogSkill[] = byTrigger.slice(0, limit);
  if (chosen.length >= limit || !opts.rank) return chosen;

  const rest = pool.filter((s) => !chosen.includes(s));
  const scores = await opts.rank(query, rest.map((s) => `${s.name}. ${s.l0} ${s.l1}`)).catch(() => null);
  if (!scores) return chosen;
  const minScore = opts.minScore ?? 0.42;
  const extra = rest
    .map((s, i) => ({ s, score: scores[i] ?? 0 }))
    .filter((x) => x.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit - chosen.length)
    .map((x) => x.s);
  return [...chosen, ...extra];
}

/** Textul trimis modelului: doar competențele alese, cu regulile complete. */
export function renderSkillsForPrompt(skills: CatalogSkill[]): string {
  if (skills.length === 0) return "";
  return skills.map((s) => `### ${s.name}\n${s.l1}\n${s.body}`).join("\n\n");
}
