import firebaseConfig from "../../firebase-applet-config.json";

/**
 * Baza Firestore a aplicației, aceeași pentru interfață și server (evidența Cost Guard).
 * Rezerva acoperă cazul în care AI Studio rescrie firebase-applet-config.json fără firestoreDatabaseId.
 */
export const FIRESTORE_DATABASE_ID: string =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  "ai-studio-auraasistentpers-2bf88f6c-6225-49af-9cae-592d504cc922";
