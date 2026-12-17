---
name: securitate-aplicatie
description: Când utilizatorul publică o aplicație, un API sau un site care primește date sau are chei de acces.
title: Securitatea unei aplicații
summary: Verifică riscurile de securitate ale unei aplicații înainte de publicare.
categories: ["securitate", "tehnic"]
triggers: ["securitate", "e sigură aplicația", "e sigura aplicatia", "chei api", "cheia api", "autentificare", "date expuse"]
source: ap-agent
---

- Cheile și parolele: doar în variabile de mediu sau secrete, niciodată în cod sau în depozit public.
- Cine poate accesa ce: autentificare, rute protejate, reguli în baza de date.
- Intrările de la utilizator sunt verificate pe server.
- Fișierele încărcate: limită de mărime și tip.
- Limite de cereri pentru rutele scumpe (AI, e-mail).
- Ce date personale se păstrează și cât.
- Dacă o cheie a ajuns publică: revocă și înlocuiește imediat, nu doar ștergi din cod.
