/**
 * Firestore cu drepturile serverului (firebase-admin), nu ale vizitatorilor.
 * Pe Cloud Run (unde publică AI Studio) folosește automat contul de serviciu al proiectului.
 * Fără acreditări (dezvoltare locală, teste) întoarce null: datele rămân doar pe disc.
 */
import type { Firestore } from "firebase-admin/firestore";

let dbPromise: Promise<Firestore | null> | null = null;

export async function adminDb(projectId?: string, databaseId?: string): Promise<Firestore | null> {
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        if (!process.env.K_SERVICE && !process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.AP_FIRESTORE_ADMIN) return null;
        const { getApps, initializeApp } = await import("firebase-admin/app");
        const { getFirestore } = await import("firebase-admin/firestore");
        const app = getApps()[0] || initializeApp(projectId ? { projectId } : undefined);
        return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
      } catch (e) {
        console.warn("[Firestore] indisponibil pe server; datele rămân pe disc.", (e as any)?.message || e);
        return null;
      }
    })();
  }
  return dbPromise;
}
