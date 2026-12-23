/**
 * Firestore cu drepturile serverului (firebase-admin), nu ale vizitatorilor.
 * Pe Cloud Run (unde publică AI Studio) folosește automat contul de serviciu al proiectului.
 * Fără acreditări (dezvoltare locală, teste) întoarce null: datele rămân doar pe disc.
 *
 * Previzualizarea din AI Studio rulează tot pe Cloud Run, dar fără drepturi pe Firestore. De aceea, acolo unde nimeni n-a
 * cerut explicit Firebase, încercăm întâi o citire: dacă nu avem drepturi, rămânem pe disc și ținem minte motivul.
 * AP_FIRESTORE_ADMIN: "1" = mereu Firebase (erorile se văd), "0" = niciodată, lipsă = automat.
 */
import type { Firestore } from "firebase-admin/firestore";

let dbPromise: Promise<Firestore | null> | null = null;
let blocked = "";

/** De ce nu folosește serverul Firebase, când a încercat și n-a avut voie. */
export const firestoreBlocked = () => blocked;

/** Coduri gRPC: NOT_FOUND, PERMISSION_DENIED, UNAUTHENTICATED. O eroare de rețea nu e lipsă de drepturi: se reîncearcă la salvare. */
const NO_ACCESS = new Set([5, 7, 16]);

export async function adminDb(projectId?: string, databaseId?: string): Promise<Firestore | null> {
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        const wanted = process.env.AP_FIRESTORE_ADMIN;
        const explicit = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS) || wanted === "1";
        if (wanted === "0" || (!explicit && !process.env.K_SERVICE)) return null;
        const { getApps, initializeApp } = await import("firebase-admin/app");
        const { getFirestore } = await import("firebase-admin/firestore");
        const app = getApps()[0] || initializeApp(projectId ? { projectId } : undefined);
        const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
        if (!explicit) {
          const denied = await db.doc("server_state/_acces").get().then(() => null, (e) => (NO_ACCESS.has(e?.code) || /default credentials/i.test(e?.message) ? e : null));
          if (denied) {
            blocked = "Serverul nu are drepturi pe baza Firebase, de aceea datele lui stau doar pe disc și se pot pierde la repornire.";
            console.warn("[Firestore] " + blocked, denied.message);
            return null;
          }
        }
        return db;
      } catch (e) {
        console.warn("[Firestore] indisponibil pe server; datele rămân pe disc.", (e as any)?.message || e);
        return null;
      }
    })();
  }
  return dbPromise;
}
