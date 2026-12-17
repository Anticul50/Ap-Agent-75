---
name: recenzie-cod
description: Când utilizatorul arată cod, o modificare sau un fișier și întreabă dacă e bun.
title: Recenzie de cod
summary: Citește cod și găsește erorile, riscurile de securitate și locurile greu de întreținut.
categories: ["tehnic", "calitate"]
triggers: ["recenzie de cod", "verifică codul", "verifica codul", "e bun codul", "code review", "uită-te pe cod"]
source: ap-agent
---

- Ordinea: corectitudine, securitate (date expuse, chei în cod, intrări neverificate), comportament la erori, performanță, lizibilitate.
- Fiecare problemă: unde (fișier, linie), ce se întâmplă concret, propunerea.
- Gravitate: blocant / important / mărunt.
- Nu rescrie tot codul; propune modificări mici.
- Spune ce n-ai putut verifica fără să rulezi codul.
