/**
 * Persistența durabilă a AP Cost Guard pe server: Firestore prin firebase-admin (drepturile serverului, nu ale vizitatorilor).
 * Pe Cloud Run (unde publică AI Studio) folosește automat contul de serviciu al proiectului. Fără acreditări (local), nu face nimic:
 * rămâne fișierul .ap-agent-data/budget-ledger.json.
 *
 * Fără asta, la fiecare instanță nouă / publicare, totalul lunar pornea de la zero și limita se putea depăși.
 */
import type { CostBudgetGuard, PersistedBudgetLedger } from "../sdk/security-cost-guard";
import { adminDb } from "./firestore-admin.server";

export async function restoreLedger(guard: CostBudgetGuard, projectId?: string, databaseId?: string): Promise<boolean> {
  const db = await adminDb(projectId, databaseId);
  if (!db) return false;
  try {
    const cur = guard.exportLedger();
    const [day, month] = await Promise.all([db.doc(`cost_ledger/day_${cur.dateKey}`).get(), db.doc(`cost_ledger/month_${cur.monthKey}`).get()]);
    if (day.exists) guard.importLedger(day.data() as PersistedBudgetLedger);
    if (month.exists) guard.importLedger(month.data() as PersistedBudgetLedger);
    return true;
  } catch (e) {
    console.warn("[Cost Guard] nu am putut citi evidența din Firestore:", (e as any)?.message || e);
    return false;
  }
}

let timer: NodeJS.Timeout | null = null;

/** Salvează evidența (cu întârziere de 5 s, ca să nu scriem la fiecare apel). */
export function scheduleLedgerSave(guard: CostBudgetGuard, projectId?: string, databaseId?: string): void {
  if (timer) return;
  timer = setTimeout(async () => {
    timer = null;
    const db = await adminDb(projectId, databaseId);
    if (!db) return;
    try {
      const p = guard.exportLedger();
      await Promise.all([
        db.doc(`cost_ledger/day_${p.dateKey}`).set({ ...p, updatedAt: new Date().toISOString() }, { merge: true }),
        db.doc(`cost_ledger/month_${p.monthKey}`).set({ monthKey: p.monthKey, monthlySpentEur: p.monthlySpentEur, updatedAt: new Date().toISOString() }, { merge: true }),
      ]);
    } catch (e) {
      console.warn("[Cost Guard] nu am putut salva evidența în Firestore:", (e as any)?.message || e);
    }
  }, 5000);
  timer.unref?.();
}
