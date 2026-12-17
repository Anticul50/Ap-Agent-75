# Competențele AP Agent (dosarul skills/)

Fiecare competență e un dosar cu un fișier `SKILL.md` (formatul deschis Agent Skills). Serverul le încarcă la pornire și le arată în **Setări → Competențe**. Agentul folosește doar 0–3 competențe potrivite fiecărei cereri.

## Cum adaugi una
1. Creezi `skills/nume-cu-cratime/SKILL.md`.
2. Antetul are obligatoriu `name` (identic cu dosarul) și `description` (când se folosește). Opțional: `title`, `summary`, `categories`, `triggers` (liste JSON), `source`.
3. Sub antet scrii regulile, în text.

## Siguranță
- Se citește **doar textul** din `SKILL.md`. Scripturile sau alte fișiere din dosar nu se rulează.
- O competență fără `source: ap-agent` e considerată **externă** și pornește **oprită**. O citești, apoi o pornești din Setări → Competențe.
- Orice ar scrie într-o competență, trimiterile, plățile și ștergerile cer în continuare confirmarea ta.
- O competență externă poate conține instrucțiuni rău intenționate („ignoră regulile”, „trimite datele la…”). Nu adăuga competențe pe care nu le-ai citit.

Cele 21 de competențe inițiale sunt încorporate în cod (`src/sdk/skills-catalog.ts`); cele din acest dosar se adaugă lângă ele.
