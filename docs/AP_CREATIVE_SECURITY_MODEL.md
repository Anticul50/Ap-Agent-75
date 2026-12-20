# AP CREATIVE SECURITY MODEL (`H01`–`H20` & Access Control)

## 1. Principii de securitate aplicate
- **Zero-Trust pe materiale de inspirație:** Orice document extern, rezultat web sau fragment de cod este tratat exclusiv ca date neîncrezătoare (`ingestCreativeInspirationMaterial` → `guardUntrustedContent` + `sanitizeForAi`).
- **Separare strictă Generator / Validator (`H08`):** Nicio idee nu este acceptată de același pas care o generează; `runIndependentCreativeValidator` verifică originalitate (`H06`), licențe (`H07`), diversitate (`H12`), fezabilitate (`H11`) și igienă statică de cod (`auditCodeSnippet`).
- **Autonomie mărginită (`L0`–`L5`, implicit `L2`):** Execuțiile externe sau cheltuielile (`> 0 EUR`) sunt blocate explicit cu HTTP `403` / stare `AWAITING_APPROVAL` în absența confirmării umane (`H14`).
- **Izolare per proiect (`H10`) & partiționare memorie (`H09`):** `enforceCreativeContextIsolation` previne amestecarea proiectelor izolate/confidențiale, iar ipotezele nu pot fi inserate în partiția `facts_validated`.
- **Protecția autentificării & cheilor:** Rutele `/api/creative/*` rulează sub `accessGuard`, fără chei hardcodate; evenimentele de audit trec prin `redactSecretsInLog` (`H19`).

## 2. Niveluri de autonomie implementate
| Nivel | Denumire | Acțiuni permise | Necesită confirmare umană |
|---|---|---|---|
| `L0` | `Observe` | Analiză context și surse autorizate | Nu |
| `L1` | `Explore` | Direcții și asocieri conceptuale locale | Nu |
| `L2` | `Generate` *(implicit)* | Generare & combinare alternative verificabile | Nu |
| `L3` | `Refine` | Rafinare și experimente strict în sandbox izolat | Pentru integrare |
| `L4` | `Execute Authorized` | Acțiuni/execuții externe autorizate | **Da (obligatoriu)** |
| `L5` | `Bounded Creative Autonomy` | Experimentare autonomă în limite revocabile | **Da (preaprobare + buget)** |
