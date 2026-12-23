/**
 * ITEM #6: Arhivă Business în Cloud (Firebase Firestore)
 *
 * Reuses the singleton `db`, `auth`, and `handleFirestoreError` from `/src/lib/firebase-client.ts`.
 * Strictly enforces:
 * - Verified Google Sign-In user isolation (`/users/{uid}/businessArchive/{recordId}`)
 * - Parent profile bootstrap (`/users/{uid}`) before first archive write
 * - Bounded `limit(50)` + `where("ownerId", "==", uid)` queries matching Firestore security rules
 * - Server-generated `serverTimestamp()` for immutable `createdAt` and `updatedAt`
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from "../../lib/firebase-client";
import type { BusinessArchiveCategory, BusinessArchiveRecord } from "./contracts";

function requireSignedInUser(): User {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Conectează-te cu contul Google pentru a accesa Arhiva Business în Cloud.");
  }
  return user;
}

/**
 * Ensures `/users/{uid}` exists so `hasValidParentUser(userId)` passes on first write.
 */
async function ensureParentUserProfile(user: User): Promise<void> {
  const userRef = doc(db, "users", user.uid);
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: (user.displayName || "Utilizator AURA").slice(0, 120),
        email: (user.email || "user@aura.local").slice(0, 180),
        encryptedSyncEnabled: false,
        deviceLabel: "AURA Web",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function listBusinessArchiveRecords(
  categoryFilter?: BusinessArchiveCategory | "all"
): Promise<BusinessArchiveRecord[]> {
  const user = requireSignedInUser();
  const colPath = `users/${user.uid}/businessArchive`;

  try {
    const colRef = collection(db, "users", user.uid, "businessArchive");
    const q = query(
      colRef,
      where("ownerId", "==", user.uid),
      orderBy("updatedAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    const records: BusinessArchiveRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        ownerId: String(data.ownerId || user.uid),
        recordId: String(data.recordId || d.id),
        category: (data.category || "general") as BusinessArchiveCategory,
        title: String(data.title || ""),
        summary: String(data.summary || ""),
        sourceUrl: String(data.sourceUrl || ""),
        tags: Array.isArray(data.tags) ? data.tags.map((t: unknown) => String(t)).slice(0, 8) : [],
        score: typeof data.score === "number" ? data.score : 0,
        amountEur: typeof data.amountEur === "number" ? data.amountEur : 0,
        createdAtIso: timestampToIso(data.createdAt),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });

    if (categoryFilter && categoryFilter !== "all") {
      return records.filter((r) => r.category === categoryFilter);
    }
    return records;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }
}

export async function saveBusinessArchiveRecord(input: {
  category: BusinessArchiveCategory;
  title: string;
  summary: string;
  sourceUrl?: string;
  tags?: string[];
  score?: number;
  amountEur?: number;
}): Promise<BusinessArchiveRecord> {
  const user = requireSignedInUser();
  await ensureParentUserProfile(user);

  const recordId = `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const docPath = `users/${user.uid}/businessArchive/${recordId}`;

  const cleanTitle = (input.title || "").trim().slice(0, 240);
  const cleanSummary = (input.summary || "").trim().slice(0, 4000);
  if (!cleanTitle || !cleanSummary) {
    throw new Error("Titlul și rezumatul sunt obligatorii pentru salvarea în Arhiva Business.");
  }

  const cleanUrl = (input.sourceUrl || "").trim().slice(0, 500);
  const cleanTags = (Array.isArray(input.tags) ? input.tags : [])
    .map((t) => String(t).trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  const cleanScore = Math.max(0, Math.min(100, Number(input.score || 0) || 0));
  const cleanAmount = Math.max(0, Math.min(100_000_000, Number(input.amountEur || 0) || 0));

  const payload = {
    ownerId: user.uid,
    recordId,
    category: input.category,
    title: cleanTitle,
    summary: cleanSummary,
    sourceUrl: cleanUrl,
    tags: cleanTags,
    score: cleanScore,
    amountEur: cleanAmount,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "users", user.uid, "businessArchive", recordId), payload);
    const nowIso = new Date().toISOString();
    return {
      ownerId: user.uid,
      recordId,
      category: input.category,
      title: cleanTitle,
      summary: cleanSummary,
      sourceUrl: cleanUrl,
      tags: cleanTags,
      score: cleanScore,
      amountEur: cleanAmount,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function deleteBusinessArchiveRecord(recordId: string): Promise<void> {
  const user = requireSignedInUser();
  const safeId = recordId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(safeId)) {
    throw new Error("ID înregistrare invalid.");
  }
  const docPath = `users/${user.uid}/businessArchive/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", user.uid, "businessArchive", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export function exportBusinessArchiveToCsv(records: BusinessArchiveRecord[]): string {
  const header = ["ID", "Categorie", "Titlu", "Rezumat", "URL Sursa", "Scor", "Suma EUR", "Etichete", "Actualizat"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = records.map((r) =>
    [
      r.recordId,
      r.category,
      r.title,
      r.summary,
      r.sourceUrl,
      r.score,
      r.amountEur,
      r.tags.join("; "),
      r.updatedAtIso || "",
    ]
      .map(esc)
      .join(",")
  );
  return [header.map(esc).join(","), ...rows].join("\n");
}
