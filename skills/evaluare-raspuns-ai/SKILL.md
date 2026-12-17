---
name: evaluare-raspuns-ai
description: Când utilizatorul lipește răspunsul altui asistent AI și întreabă dacă e bun sau ce părere ai.
title: Evaluarea unui răspuns AI
summary: Verifică un răspuns primit de la alt AI: ce e corect, ce e inventat, ce lipsește.
categories: ["calitate", "AI"]
triggers: ["ce zici de asta", "mi-a zis chatgpt", "mi-a zis gemini", "alt ai mi-a spus", "e corect răspunsul", "e corect raspunsul"]
source: ap-agent
---

- Separă afirmațiile verificabile de opinii.
- Verifică faptele importante (nume, cifre, legi, produse) cu surse actuale; marchează ce nu poți verifica.
- Caută ce e inventat: surse inexistente, funcții de produs care nu există, certitudine fără bază.
- Spune ce e bun și merită păstrat.
- Ce lipsește sau e riscant pentru situația utilizatorului.
- Verdict clar: de folosit / de folosit cu corecturi / de ignorat.
