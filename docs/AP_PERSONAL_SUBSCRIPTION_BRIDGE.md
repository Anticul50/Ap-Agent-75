# AP Personal Subscription Bridge — Strategie Tehnică și Fezabilitate (APS-PSB-v1.0)

**Standard:** Access Power Standard (APS) · **Buget suplimentar:** 0 EUR · **Mod:** Single-User / Local-First

---

## 1. Analiza Fezabilității și Constrângerile Termenilor de Serviciu (ToS)

Conform politicilor oficiale ale furnizorilor majori de inteligență artificială (OpenAI, Google, Anthropic):
- **Separarea Conturilor (Inference vs. Subscription):** Abonamentele consumer (ChatGPT Plus, Gemini Advanced, Claude Pro) sunt destinate interfețelor web și mobile oficiale ale furnizorilor. Accesul programatic (API) este facturat separat prin credite preplătite (pay-as-you-go).
- **Interdicția Extracției de Tokenuri / Cookie-uri:** Eludarea barierelor de autentificare (ex: extragerea automată a cookie-urilor de sesiune din browserul utilizatorului pentru a simula apeluri API private) încalcă termenii de utilizare și prezintă riscuri majore de securitate și banare a contului.
- **Rute Oficiale Autorizate:** 
  1. **OAuth 2.0 / Sign in with ChatGPT (OpenAI):** Utilizat pentru autentificare și identitate.
  2. **Model Context Protocol (MCP):** Standardul deschis pentru conectarea contextului local la unelte externe autorizate.
  3. **CLI / Bridge Local Oficial:** Utilizarea utilitarelor de linie de comandă sau a aplicațiilor desktop oficiale ale furnizorilor, acolo unde permit rularea locală pe baza autentificării deținute.
  4. **Deep-Linking / Context Transfer:** Deschiderea directă a interfeței oficiale a furnizorului cu preluarea promptului pregătit în AURA.

---

## 2. Arhitectura Modulului: `AP Personal Subscription Bridge`

Modulul este proiectat în mod modular și transparent în AP Agent (AURA), oferind 3 moduri de operare controlate:

### Modul A: Bridge Local prin CLI / Desktop oficial (Acolo unde este permis)
Dacă utilizatorul are instalat un utilitar CLI oficial sau o aplicație desktop a furnizorului care utilizează propria sesiune autentificată pe stația locală (ex. `openai`, `anthropic-cli` sau MCP local), AURA poate invoca în mod securizat subprocese locale izolate, fără stocare de credențiale în cloud.

### Modul B: Integrare prin Model Context Protocol (MCP)
Conectarea uneltelor AURA la servere MCP locale configurate de utilizator pentru a partaja contextul de memorie, documente și unelte cu mediul oficial al furnizorului.

### Modul C: Context Transfer & Deep-Linking (Fallback Oficial Sigur)
Pentru furnizorii care interzic orice inferență programatică externă pe abonamentul consumer, AURA pregătește contextul, rezumatul, documentele și promptul optimizat, permițând utilizatorului să lanseze instantaneu interfața oficială web/desktop a furnizorului printr-un singur click.

---

## 3. Matricea de Integrare pe Furnizor

| Furnizor | Tip Autentificare Oficială | Mecanism de Rulare în AURA | Status Fezabilitate APS |
|---|---|---|---|
| **OpenAI (ChatGPT Plus)** | OAuth / Sign in with ChatGPT / CLI local | Bridge local CLI / MCP sau Context Transfer | **VALIDAT** (prin CLI/Bridge local sau Deep-Link oficial) |
| **Google Gemini** | Google Workspace OAuth / Google AI SDK | Gestionare separată cheie liberă / Google Workspace | **VALIDAT** (prin Workspace 1P OAuth & API Gratuit) |
| **Anthropic Claude** | OAuth / Anthropic CLI / Claude Code | Bridge local CLI sau Context Transfer | **VALIDAT** (prin CLI local / Claude Code) |

---

## 4. Implementare SDK (`/src/sdk/personal-subscription-bridge.ts`)
Modulul oferă verificarea stării conexiunilor, generarea schemelor de context și gestionarea transferului sigur, respectând bugetul de 0 EUR suplimentari.
