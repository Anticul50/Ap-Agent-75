/**
 * Locul comun al serverului pentru apelurile AI: plafonul de cost și routerul de modele.
 * Modulele cer un răspuns cu askAi(); ordinea modelelor o hotărăște routerul (Groq → GPT-6 Luna → Gemini Flash-Lite).
 */
import firebaseAppletConfig from "../../firebase-applet-config.json";
import type { HybridModelRouter } from "../sdk/hybrid-router";
import { defaultBudgetGuard } from "../sdk/security-cost-guard";
import type { LlmGenerateRequest, LlmGenerateResult } from "../sdk/types";
import { scheduleLedgerSave } from "./cost-ledger-admin.server";
import { FIRESTORE_DATABASE_ID } from "./firestore-database-id";

export class BudgetExceededError extends Error {
  budgetBlocked = true;
  constructor(reason?: string) {
    super(reason || "S-a atins limita de cost stabilită (AP Cost Guard). Folosesc variantele locale sau gratuite.");
  }
}

/** Verificarea ÎNAINTE de apel: la limită aruncă o eroare clară, iar apelantul cade pe varianta locală sau gratuită. */
export function assertAiBudget(estimatedEur: number, taskId: string): void {
  const check = defaultBudgetGuard.canSpend(estimatedEur, taskId);
  if (!check.allowed) throw new BudgetExceededError(check.reason);
}

export function saveSpend(): void {
  scheduleLedgerSave(defaultBudgetGuard, (firebaseAppletConfig as any).projectId, FIRESTORE_DATABASE_ID);
}

/** Contorizare: fiecare apel AI se înregistrează cu modelul și consumul real (sau estimat). */
export function trackAi(
  model: string,
  usage: { tokensIn?: number; tokensOut?: number; audioInSeconds?: number; audioOutSeconds?: number },
  taskId: string
): void {
  try {
    defaultBudgetGuard.recordUsage({ model, ...usage, taskId, agentId: "AP Agent" });
    saveSpend();
  } catch {
    // contorizarea nu are voie să oprească răspunsul
  }
}

let router: HybridModelRouter | null = null;
export function shareRouter(r: HybridModelRouter): void {
  router = r;
}

/** Un răspuns de la primul model disponibil. Aruncă o eroare clară când niciunul nu răspunde. */
export async function askAi(req: LlmGenerateRequest): Promise<LlmGenerateResult> {
  if (!router) throw new Error("Modelele AI nu sunt pornite încă. Încearcă din nou peste câteva secunde.");
  const out = await router.generate(req);
  if (out.degraded) throw new Error(`Niciun model AI nu a răspuns. ${out.warnings.join(" ")}`.trim());
  return out;
}

/** JSON-ul din răspuns, chiar dacă modelul l-a pus între marcaje de cod. Null când nu e JSON. */
export function parseJsonReply<T>(text: string): T | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
