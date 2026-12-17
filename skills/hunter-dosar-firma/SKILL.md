---
name: hunter-dosar-firma
description: În Hunter, când utilizatorul cere dosarul, profilul sau „tot ce știm” despre o firmă (după nume sau CUI).
title: Hunter: dosarul unei firme
summary: Construiește dosarul unei firme din datele Hunter, cu surse și goluri marcate.
categories: ["hunter", "cercetare"]
triggers: ["dosarul firmei", "dosar pentru", "tot ce știm despre", "tot ce stim despre", "profilul firmei", "după cui", "dupa cui"]
source: ap-agent
---

- Identitate: denumire, CUI, județ, CAEN, stare (activă / inactivă / insolvență).
- Cifre pe ani din bilanțuri: cifră de afaceri, profit sau pierdere, datorii, salariați; tendința în cuvinte.
- Situația față de obligația de 4% (vezi calculul), dacă există date.
- Contacte doar din surse publice ale firmei (site, registre), marcate „validat” sau „nevalidat”.
- Fiecare informație cu sursa și data; golurile scrise explicit.
- Încheie cu: potrivire pentru UPA și următorul pas.
