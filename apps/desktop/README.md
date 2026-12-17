# AP Agent pentru Windows

Același AP Agent (aceeași interfață, același server), într-o aplicație de Windows.

## Ce face
- Deschide aplicația AP Agent publicată (adresa se cere la prima pornire și se poate schimba din tavă).
- **Tavă de sistem:** închiderea ferestrei o ascunde; agentul rămâne pornit. Ieșirea se face din tavă.
- **Ctrl+Shift+Space**, de oriunde din Windows: aduce agentul în față și pornește ascultarea („Vorbește”).
- **Ascultare „Agent…” în fundal:** aceeași opțiune din Setări → Voce; continuă și cu fereastra ascunsă. Are nevoie de `GROQ_API_KEY` pe server.
- **Pornire odată cu Windows** (opțional, din tavă), ascuns în tavă.
- Siguranță: pagina are acces doar la microfon și doar pe adresa aplicației; linkurile externe se deschid în browser; pagina nu are acces la fișiere sau la Node.

## Construire (doar când ceri)
GitHub → Actions → „Desktop Windows” → Run workflow. Instalatorul (.exe) apare la final ca artefact de descărcat. Nu e semnat digital, așa că Windows poate afișa „Windows a protejat PC-ul”: „Mai multe informații” → „Executare oricum”.

Local, pe un PC cu Node.js: `cd apps/desktop && npm install && npm start`.

## Stare
Cod scris; **nu a fost construit și nu a rulat pe Windows.** S-a verificat doar sintaxa.
