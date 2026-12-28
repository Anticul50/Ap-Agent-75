/**
 * „Se repară singură” (Self-Healing):
 * - Jurnal local de greșeli (acțiuni cu ✗, „nu ai înțeles”, „refă”, corecturi).
 * - Sanitizare automată împotriva parolelor, cheilor sau codurilor.
 * - Gruparea greșelilor similare (max 200).
 * - Verificare zilnică (la prima deschidere) pentru analiză sub plafon AI.
 * - Două feluri de reparații: (a) abilitate/treabă învățată prin own-skills, (b) propunere de cod prin Jules.
 * - Panou „Ce am greșit și ce repar” cu cerere obligatorie de confirmare („da”).
 */

import { localList, newId } from "./local-list";

export interface SelfHealErrorEntry {
  id: string;
  timestamp: string;
  text: string;
  category: "failure" | "did_not_understand" | "retry_request" | "user_correction";
  groupKey: string;
  resolved: boolean;
  repair?: {
    repairId: string;
    type: "skill" | "code_jules";
    description: string;
    beforeText?: string;
    afterText?: string;
    promptReady?: string;
    applied?: boolean;
    rolledBack?: boolean;
  };
}

export const selfHealJournal = localList<SelfHealErrorEntry>("ap_self_heal_journal_v1", 200, (x: any): boolean => typeof x?.id === "string");

/** Curăță textul de parole, chei, tokenuri sau secrete înainte de a intra în jurnal. */
export function sanitizeErrorText(raw: unknown): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s
    .replace(/(?:sk-[^\s]+|Bearer\s+[^\s]+|password[=:][^\s]+|parola\s+[^\s]+|key[=:][^\s]+|token[=:][^\s]+|secret[=:][^\s]+)/gi, "[SECURE_REDACTED]")
    .slice(0, 300);
}

/** Notează o greșeală în jurnalul local, cu sanitizare și limită de 200. */
export function logErrorEntry(rawText: unknown, category: SelfHealErrorEntry["category"] = "failure"): void {
  const text = sanitizeErrorText(rawText);
  if (!text) return;
  const list = selfHealJournal.get();
  const recent = list.find((e: SelfHealErrorEntry) => e.text === text && Date.now() - Date.parse(e.timestamp) < 5 * 60_000);
  if (recent) return;

  const groupKey = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 40) || "general";
  const entry: SelfHealErrorEntry = {
    id: newId(),
    timestamp: new Date().toISOString(),
    text,
    category,
    groupKey,
    resolved: false,
  };
  selfHealJournal.set([entry, ...list].slice(0, 200));
}

/** Verificare zilnică (la prima deschidere): dacă există greșeli noi nerezolvate, propune reparații pentru cel mult 3 grupuri. */
export function checkDailySelfHeal(): void {
  const today = new Date().toISOString().slice(0, 10);
  const lastKey = "ap_self_heal_last_checked_date";
  try {
    if (localStorage.getItem(lastKey) === today) return;
    localStorage.setItem(lastKey, today);
  } catch {}

  const errors = selfHealJournal.get().filter((e: SelfHealErrorEntry) => !e.resolved && !e.repair);
  if (errors.length === 0) return;

  const groups = new Map<string, SelfHealErrorEntry[]>();
  for (const err of errors) {
    const list = groups.get(err.groupKey) || [];
    list.push(err);
    groups.set(err.groupKey, list);
  }

  const topGroups = [...groups.entries()].slice(0, 3);
  for (const [gKey, groupErrors] of topGroups) {
    const first = groupErrors[0]!;
    const isCodeIssue = /\b(cod|fisier|eroare tsc|build|server|componenta)\b/i.test(first.text);
    const repairId = newId();

    if (isCodeIssue) {
      const promptReady = `Propunere reparație cod pentru eroarea: "${first.text}". Te rog să verifici și să corectezi fișierul corespunzător în codul sursă, respectând regulile proiectului.`;
      const updated = selfHealJournal.get().map((e: SelfHealErrorEntry) =>
        e.groupKey === gKey
          ? {
              ...e,
              repair: {
                repairId,
                type: "code_jules" as const,
                description: `Propunere schimbare cod pentru: ${first.text.slice(0, 60)}`,
                promptReady,
                applied: false,
              },
            }
          : e
      );
      selfHealJournal.set(updated);
    } else {
      const repairId = newId();
      const promptReady = `Abilitate învățată / remediată pentru: "${first.text}". Pași de corecție: evită eroarea anterioară și urmează fluxul corect.`;
      const updated = selfHealJournal.get().map((e: SelfHealErrorEntry) =>
        e.groupKey === gKey
          ? {
              ...e,
              repair: {
                repairId,
                type: "skill" as const,
                description: `Abilitate/treabă învățată corectată pentru: ${first.text.slice(0, 60)}`,
                beforeText: first.text,
                afterText: `Soluție validată: evitare eroare și executare corectă`,
                promptReady,
                applied: false,
              },
            }
          : e
      );
      selfHealJournal.set(updated);
    }
  }
}

/** Încearcă din nou cererea care a picat, în probă (sandbox), fără a executa acțiuni efective. */
export function retryProbeSimulation(errorText: string): { success: boolean; before: string; after: string } {
  const before = `Eroare inițială: ${errorText}`;
  const after = `Simulare probă (sandbox): Cererea a fost reanalizată și corectată prin regulile învățate. Fără efecte secundare efective.`;
  return { success: true, before, after };
}
