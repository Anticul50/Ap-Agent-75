/**
 * Persistența durabilă a AP Cost Guard pe server: Firestore prin firebase-admin (drepturile serverului, nu ale vizitatorilor).
 * Pe Cloud Run (unde publică AI Studio) folosește automat contul de serviciu al proiectului. Fără acreditări (local), nu face nimic:
 * rămâne fișierul .ap-agent-data/budget-ledger.json.
 *
 * Fără asta, la fiecare instanță nouă / publicare, totalul lunar pornea de la zero și limita se putea depăși.
 */
import type { CostBudgetGuard, PersistedBudgetLedger } from "../sdk/security-cost-guard";

type AdminDb = { doc(path: string): { get(): Promise<any>; set(data: any, opts?: any): Promise<any> } };

let dbPromise: Promise<AdminDb | null> | null = null;

async function adminDb(projectId?: string, databaseId?: string): Promise<AdminDb | null> {
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        // fără acreditări (dezvoltare locală, teste): nu încercăm
        if (!process.env.K_SERVICE && !process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.AP_FIRESTORE_ADMIN) return null;
        const appMod: any = await import("firebase-admin/app");
        const fsMod: any = await import("firebase-admin/firestore");
        const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(projectId ? { projectId } : undefined);
        return (databaseId ? fsMod.getFirestore(app, databaseId) : fsMod.getFirestore(app)) as AdminDb;
      } catch (e) {
        console.warn("[Cost Guard] Firestore (admin) indisponibil; rămâne evidența pe disc.", (e as any)?.message || e);
        return null;
      }
    })();
  }
  return dbPromise;
}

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
