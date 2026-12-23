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
        // AI Studio preview runs inside Cloud Run (K_SERVICE is set) without IAM access to the user's Firestore project.
        // Only activate server-side firebase-admin Firestore when explicitly opted in with credentials or AP_FIRESTORE_ADMIN=1.
        if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && process.env.AP_FIRESTORE_ADMIN !== "1") return null;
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
