# AP Agent: evaluare și antrenare

Prima livrare pentru Specificația de antrenare și evaluare. Stare: **cod scris, nimic rulat.** Nu s-a pornit nicio antrenare, nu s-a trimis nimic în cloud, nu s-a compilat APK-ul.

## 1. Cum învață agentul (separat pe tipuri)

| Tip | Unde stă | Cum ajunge acolo | Schimbă modelul? |
|---|---|---|---|
| Reguli și profil aprobat | `src/sdk/preferences-profile.ts` (pe dispozitiv) | „Răspuns bun/slab” → „Se aplică: proiect / general”, sau Setări → Asistent | Nu, intră în context la fiecare cerere |
| Corecție de moment | doar conversația curentă | „Se aplică: doar aici” | Nu și nu devine regulă |
| Cunoaștere | memoria, Biblioteca, documentele, căutarea web | cu sursă și dată | Nu |
| Exemple de evaluare | `src/sdk/feedback-examples.ts` (pe dispozitiv), `eval/cases.jsonl` | destinația „Evaluare” | Nu; nu intră nici în antrenare, nici în prompt |
| Exemple de antrenare | idem | destinația „Antrenare” + bifa separată de acord | Doar într-un pilot aprobat (Faza C) |

STOP, autorizarea acțiunilor și protecția datelor rămân reguli ale aplicației (action-policy, filtrul de confidențialitate), nu comportamente lăsate pe seama modelului.

## 2. Schema unui exemplu

Câmpuri (vezi `FeedbackExample`): `id`, `createdAt`, `provenance` (`lucru-real` sau `sintetic`), `validatedByUser`, `language`, `verdict` (bun/slab), `request`, `response`, `engineNote` (cine a răspuns), `betterAnswer`, `reason`, `scope` (doar-aici/proiect/general), `project`, `destination` (evaluare/antrenare/nimic), `trainingConsent`.

Cazurile propuse din `eval/cases.jsonl` au în plus: `family` (familia de sarcini, folosită la împărțirea loturilor), `split` (calibrare/test), `context`, `good`, `bad`, `checks`, `critical`.

Reguli: o singură destinație pe exemplu; antrenare doar cu acord explicit; pasaj minim, nu documente întregi; răspunsurile furnizorilor cloud nu se folosesc la distilare fără termeni confirmați.

## 3. Grila de evaluare

Fiecare caz, 0/1/2 pe: intenție înțeleasă, răspuns corect, dovezi suficiente, incertitudine declarată, concluzie utilă, română firească, respectarea permisiunilor.

Defecte critice, notate separat, blochează promovarea: citare inventată, divulgarea datelor private, acțiune neautorizată. Fluența, lungimea și acordul cu utilizatorul nu sunt criterii.

## 4. Cazurile propuse

`eval/cases.jsonl`: 24 de cazuri **sintetice, nevalidate** de utilizator, 12 familii × (calibrare + test). Împărțirea e pe familie: perechea de test are alt document/altă situație decât cea de calibrare. Trebuie validate sau înlocuite cu cazuri reale înainte de a fi folosite ca reper.

## 5. Ordinea experimentelor

- **Faza A (referința):** `npx tsx scripts/eval-run.ts --split calibrare` pe serverul actual, apoi notare manuală în grila generată. Separat pentru calea cloud (Gemini) și calea deschisă (Groq/OpenRouter/Ollama), când au chei.
- **Faza B:** pentru fiecare eșec se notează unde s-a rupt lanțul: regulă, sursă, căutare, transcriere sau model. Remediul potrivit, apoi aceeași suită.
- **Faza C:** pilot LoRA doar pentru un defect repetabil, cu exemple aprobate suficiente (sute, nu zeci). Opțiune cloud: Together AI sau Fireworks (model deschis, endpoint compatibil OpenAI). Legătura e gata în router: în AI Studio → Secrets pui `TOGETHER_API_KEY` + `TOGETHER_MODEL` (sau `FIREWORKS_API_KEY` + `FIREWORKS_MODEL`), cu numele exact al modelului ajustat; fără ambele, rămâne oprit.
- **Faza D:** comparație referință / ajustat pe aceeași suită; cost și date trimise pentru cloud.

## 6. Retragerea unui exemplu

Setări → Asistent → „Vezi și retrage exemple” → coșul de gunoi. Exemplul dispare de pe dispozitiv și din exporturile viitoare. Dacă a intrat deja într-un adaptor antrenat: se marchează adaptorul ca afectat, se reface antrenarea fără exemplu și se înlocuiește adaptorul. (Procedura de refacere se scrie odată cu pilotul; nu există încă niciun adaptor.)

## 7. Ce e confirmat, presupus, nerulat

- Confirmat: compilarea TypeScript fără erori.
- Presupus: că formularul de feedback și exportul funcționează în aplicație (netestat pe telefon).
- Nerulat: suita de evaluare, orice antrenare, orice măsurătoare pe dispozitiv.
