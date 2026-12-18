# Analiza strategică (AP Strategic Intelligence)

Modul intern al AP Agent pentru întrebări de tipul „e realist să…”, „merită să…”, „ce șanse am să…”.

**Cum îl folosești:** spui vocal sau scrii, de exemplu: „Analizează dacă e realist să ajung la 100 de clienți pentru AP Widget până în martie 2027”.
Agentul pornește analiza în fundal (acțiunea `start_strategy`); rezultatul apare în „Lucru în fundal” și în chat, exportabil Word/PDF.

## Pașii (src/sdk/strategy.ts)
1. **Plan** — 3–5 căutări pentru fapte și cifre.
2. **Cercetare** — căutări cu surse (Gemini + Google Search).
3. **Dovezi** — fiecare afirmație: sursă, dată, tip (fapt / estimare / ipoteză), încredere. Fără sursă validă nu poate fi „fapt”.
4. **Model** — 3–8 ipoteze numerice (pesimist / realist / optimist) + o formulă; validat (formulă sigură, fără cod arbitrar), refăcut o dată dacă e invalid.
5. **Calcule în cod** — scenarii, simulare Monte Carlo (5.000 de variante, reproductibilă), șansa de a atinge ținta, sensibilitate (ce ipoteză contează cel mai mult).
6. **Red team** — atacă concluzia: puncte slabe, date lipsă, alte explicații, semnale de oprire.
7. **Verdict și recomandare** — cu nivel de încredere; doar cifrele calculate.

## Monitorizare
Analizele pornite sunt urmărite (`src/lib/strategies.ts`, sincronizate). „Analistul strategic” din echipă le reevaluează **luni la 11:30**
(cel mult 2 o dată) și spune ce s-a schimbat față de data trecută.

## Limite
- Cere server cu cheie Gemini (cercetarea pe internet); costul e sub AP Cost Guard (~0,05–0,15 € / analiză).
- Calitatea depinde de ipoteze: tabelul arată pentru fiecare dacă are dovadă sau e presupunere.
- Bibliotecile statistice (DoWhy, EconML, SALib…) au sens abia când există date reale (vânzări, clienți); atunci, un serviciu opțional.
