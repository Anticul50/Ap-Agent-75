# Access Power Standard (APS) — versiunea 1.0

Standardul de accesibilitate și independență după care se construiesc și se verifică proiectele Access Power
(AP Agent / Aura, AP Voice, Business Disability Magazine, AP Events, Etichal UPA).

APS = **WCAG 2.2 nivel AA** + regulile AP de mai jos. Când o regulă AP e mai strictă decât WCAG, se aplică regula AP.

## 1. Percepție

| Cod | Regula | Cum se verifică |
|---|---|---|
| APS-1.1 | Contrast text ≥ 4,5:1 (text mare ≥ 3:1); componente și focus ≥ 3:1. Fără text gri-pe-violet sub prag, nici „decorativ”. | axe `color-contrast` |
| APS-1.2 | Orice informație dată prin culoare are și text sau pictogramă cu nume. | manual |
| APS-1.3 | Textul se poate mări la 200% fără pierdere de conținut; reflow la 320 px lățime. | manual |
| APS-1.4 | Imaginile care transmit informație au text alternativ; cele decorative `aria-hidden`. | axe `image-alt` |
| APS-1.5 | Mișcarea respectă „mișcare redusă” din sistem. | manual |

## 2. Operare

| Cod | Regula | Cum se verifică |
|---|---|---|
| APS-2.1 | Ținte de atingere ≥ **44×44 px**, cu spațiu între ele. | revizuire cod (`min-h-[44px]`) + manual |
| APS-2.2 | Tot ce se face cu degetul se face și cu **tastatura** (ordine logică, focus vizibil, fără capcane). | manual |
| APS-2.3 | Tot ce e important se face și **doar cu vocea** (comenzi în română, confirmare vocală „da/nu”). | teste vocale + manual |
| APS-2.4 | Regiunile derulabile sunt accesibile din tastatură. | axe `scrollable-region-focusable` |
| APS-2.5 | Fără limite de timp ascunse; operațiile lungi rulează în fundal și anunță rezultatul. | revizuire |

## 3. Înțelegere

| Cod | Regula | Cum se verifică |
|---|---|---|
| APS-3.1 | Interfața, erorile și anunțurile sunt în **română** (diacritice corecte), cu `lang="ro"`. | axe `html-has-lang` + revizuire |
| APS-3.2 | Fiecare câmp are o **etichetă** (vizibilă sau `aria-label`); listele de selecție la fel. | axe `label`, `select-name` |
| APS-3.3 | Numele accesibil al unui buton conține textul lui vizibil. | axe `label-content-name-mismatch` |
| APS-3.4 | Mesajele de eroare spun **ce s-a întâmplat și ce faci mai departe**, fără coduri brute („fetch failed”). | revizuire + teste |
| APS-3.5 | Acțiunile ireversibile (trimitere, plată, ștergere) cer confirmare explicită și spun exact ce se va face. | teste politica de acțiuni |

## 4. Robustețe

| Cod | Regula | Cum se verifică |
|---|---|---|
| APS-4.1 | Fiecare ecran are un titlu de nivel 1 și titluri în ordine. | axe `page-has-heading-one`, `heading-order` |
| APS-4.2 | Stările care se schimbă (se descarcă, lucrează, gata, eroare) sunt anunțate cu `aria-live` / `role="status"`. | revizuire |
| APS-4.3 | Funcționează cu cititoare de ecran: TalkBack (Android), NVDA (Windows). | manual |
| APS-4.4 | Pornirea nu lasă niciodată ecran alb: orice eroare de pornire e afișată. | test cu stocarea blocată |

## 5. Independență și hibrid (reguli AP)

| Cod | Regula |
|---|---|
| APS-5.1 | Funcțiile de bază (conversație cu modelul local, memorie, permisiuni, task-uri, mementouri, financiar, echipa locală) merg **fără internet, fără server, fără chei**. |
| APS-5.2 | Niciun modul de bază nu depinde de un singur furnizor; fiecare dependență critică are alternativă documentată. |
| APS-5.3 | Utilizatorul vede mereu **ce model a răspuns** (local / cloud, numele lui). |
| APS-5.4 | Costurile AI sunt limitate de **AP Cost Guard** înainte de fiecare apel plătit. |
| APS-5.5 | Datele personale rămân pe dispozitiv dacă nu e nevoie de altceva; ce pleacă e documentat. |

## Verificarea automată

```bash
npm run build && PORT=3000 npx tsx server.ts &
npm i --no-save axe-core puppeteer
node scripts/a11y-check.mjs http://localhost:3000 --out a11y-report.json --fail-on serious
```

Pragul CI: **zero** probleme `critical` sau `serious`. Cele `moderate` / `minor` se listează în raport.

## Verificarea manuală (la fiecare versiune)

1. TalkBack: prima pornire, chat, Setări → Asistent (descărcarea modelului), Echipa, o confirmare „da”.
2. Tastatură (desktop): Tab prin Acasă, Setări, Financiar; focus vizibil; Esc închide dialogurile.
3. Zoom 200% și text mare: nimic tăiat.
4. Doar voce: „adaugă un task…”, „ce am mâine?”, „da” / „nu”.
