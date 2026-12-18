import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { auth, db, handleFirestoreError, OperationType } from "./firebase-client";
import {
  aeadDecrypt,
  aeadEncrypt,
  type AeadEncryptedEnvelope,
} from "./aead-crypto";
import type { MemoryItem, MemoryType, Task } from "./agent-types";

// Validation Synchronicity helpers matching firebase-blueprint.json & firestore.rules
function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = String(raw || "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 120);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ""): string {
  const s = typeof val === "string" ? val.trim() : "";
  if (!s) return fallback.slice(0, maxLen);
  return s.slice(0, maxLen);
}

const VALID_CATEGORIES = new Set(["Muncă", "Personal", "Sănătate", "Sistem"]);
const VALID_PRIORITIES = new Set(["ridicată", "medie", "scăzută"]);

export interface SyncedHunterRecord {
  searchId: string;
  cui: string;
  companyName: string;
  county: string;
  employees: number;
  turnover: number;
  maxUpaAnnualSpend: number;
  notes: string;
}

export async function ensureUserSyncProfile(
  user: User,
  encryptedSyncEnabled: boolean,
  deviceLabel = "Web / Samsung Galaxy A34"
): Promise<void> {
  const uid = sanitizeId(user.uid, "user");
  const path = `users/${uid}`;
  const ref = doc(db, "users", uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: clampStr(user.displayName, 120, "Utilizator AP"),
        email: clampStr(user.email, 180, ""),
        encryptedSyncEnabled: Boolean(encryptedSyncEnabled),
        deviceLabel: clampStr(deviceLabel, 80, "Dispozitiv Web"),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampStr(user.displayName, 120, "Utilizator AP"),
        email: clampStr(user.email, 180, ""),
        encryptedSyncEnabled: Boolean(encryptedSyncEnabled),
        deviceLabel: clampStr(deviceLabel, 80, "Dispozitiv Web"),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMemoriesToCloud(
  items: MemoryItem[],
  useAeadEncryption: boolean,
  aeadPassphrase: string
): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google înainte de sincronizare.");

  const uid = sanitizeId(user.uid, "user");
  await ensureUserSyncProfile(user, useAeadEncryption);

  if (useAeadEncryption && (!aeadPassphrase || aeadPassphrase.length < 4)) {
    throw new Error("Introdu o parolă AEAD de cel puțin 4 caractere.");
  }

  const activeItems = items.filter((m) => !m.validTo).slice(0, 40);
  let syncedCount = 0;

  for (const item of activeItems) {
    const memoryId = sanitizeId(item.id, "mem");
    const docPath = `users/${uid}/memories/${memoryId}`;
    const docRef = doc(db, "users", uid, "memories", memoryId);

    const safeKey = clampStr(item.key, 200, "Memorie");
    const safeType = clampStr(item.memoryType, 40, "semantica");
    const safeSource = clampStr(item.source, 100, "AP Agent");
    const safePriority = item.priority === 1 || item.priority === 2 || item.priority === 3 ? item.priority : 2;

    let safeValue = clampStr(item.value, 4000, "-");
    let aeadEnvelope: AeadEncryptedEnvelope | undefined;

    if (useAeadEncryption) {
      aeadEnvelope = await aeadEncrypt(safeValue, aeadPassphrase, `ap-sync:${uid}:${memoryId}`);
      safeValue = "[AEAD_ENCRYPTED]";
    }

    try {
      const existingSnap = await getDoc(docRef);
      const basePayload: Record<string, any> = {
        key: safeKey,
        value: safeValue,
        memoryType: safeType,
        priority: safePriority,
        source: safeSource,
        encrypted: Boolean(useAeadEncryption),
        updatedAt: serverTimestamp(),
      };
      if (aeadEnvelope) {
        // Firestore schema currently stores the encrypted envelope under this existing field key
        basePayload.tinkEnvelope = aeadEnvelope;
      }

      if (!existingSnap.exists()) {
        await setDoc(docRef, {
          ownerId: uid,
          memoryId,
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(docRef, basePayload);
      }
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  }

  return syncedCount;
}

export async function pullMemoriesFromCloud(
  aeadPassphrase?: string
): Promise<{ items: MemoryItem[]; encryptedSkipped: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google pentru a descărca amintirile.");

  const uid = sanitizeId(user.uid, "user");
  const colPath = `users/${uid}/memories`;

  try {
    const q = query(
      collection(db, "users", uid, "memories"),
      where("ownerId", "==", uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const loaded: MemoryItem[] = [];
    let encryptedSkipped = 0;

    for (const d of snap.docs) {
      const data = d.data();
      let resolvedValue = String(data.value || "");

      const storedEnvelope = data.tinkEnvelope;
      if (data.encrypted && storedEnvelope) {
        if (!aeadPassphrase || aeadPassphrase.length < 4) {
          encryptedSkipped++;
          continue;
        }
        try {
          resolvedValue = await aeadDecrypt(
            storedEnvelope as AeadEncryptedEnvelope,
            aeadPassphrase,
            `ap-sync:${uid}:${data.memoryId}`
          );
        } catch {
          encryptedSkipped++;
          continue;
        }
      }

      const nowIso = new Date().toISOString();
      loaded.push({
        id: String(data.memoryId || d.id),
        key: String(data.key || "Memorie"),
        value: resolvedValue,
        memoryType: (data.memoryType as MemoryType) || "semantica",
        priority: (data.priority === 1 || data.priority === 2 || data.priority === 3 ? data.priority : 2) as 1 | 2 | 3,
        confidence: 0.95,
        source: String(data.source || "Cloud Sync"),
        createdAt: nowIso,
        updatedAt: nowIso,
        validFrom: nowIso,
        sharedWith: ["AP Agent"],
      });
    }

    return { items: loaded, encryptedSkipped };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function syncTasksToCloud(tasks: Task[]): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google înainte de sincronizare.");

  const uid = sanitizeId(user.uid, "user");
  await ensureUserSyncProfile(user, false);

  let count = 0;
  for (const t of tasks.slice(0, 40)) {
    const taskId = sanitizeId(t.id, "task");
    const docPath = `users/${uid}/tasks/${taskId}`;
    const docRef = doc(db, "users", uid, "tasks", taskId);

    const safePayload = {
      title: clampStr(t.title, 300, "Task"),
      category: VALID_CATEGORIES.has(t.category) ? t.category : "Muncă",
      priority: VALID_PRIORITIES.has(t.priority) ? t.priority : "medie",
      status: clampStr(t.status, 40, t.completed ? "Verificată" : "Planificată"),
      completed: Boolean(t.completed),
      dueDate: clampStr(t.dueDate, 60, "Astăzi"),
      updatedAt: serverTimestamp(),
    };

    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        await setDoc(docRef, {
          ownerId: uid,
          taskId,
          ...safePayload,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(docRef, safePayload);
      }
      count++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  }
  return count;
}

export async function pullTasksFromCloud(): Promise<Task[]> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google.");

  const uid = sanitizeId(user.uid, "user");
  const colPath = `users/${uid}/tasks`;

  try {
    const q = query(
      collection(db, "users", uid, "tasks"),
      where("ownerId", "==", uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.taskId || d.id),
        title: String(data.title || "Task"),
        category: VALID_CATEGORIES.has(data.category) ? data.category : "Muncă",
        priority: VALID_PRIORITIES.has(data.priority) ? data.priority : "medie",
        status: String(data.status || "Planificată"),
        completed: Boolean(data.completed),
        dueDate: String(data.dueDate || "Astăzi"),
      } as Task;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveHunterCompanyToCloud(
  company: {
    cui?: string;
    name?: string;
    county?: string;
    balances?: Array<{ employees?: number | null; turnover?: number | null }>;
  },
  maxUpaAnnualSpend = 0,
  notes = ""
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google pentru a salva compania în cloud.");

  const uid = sanitizeId(user.uid, "user");
  await ensureUserSyncProfile(user, false);

  const cuiDigits = String(company.cui || "").replace(/\D/g, "").slice(0, 15);
  if (cuiDigits.length < 2) {
    throw new Error("Compania nu are un CUI numeric valid.");
  }

  const searchId = sanitizeId(`cui_${cuiDigits}`, "cui");
  const docPath = `users/${uid}/hunterSearches/${searchId}`;
  const docRef = doc(db, "users", uid, "hunterSearches", searchId);
  const latestBalance = company.balances?.[0];

  const payload = {
    cui: cuiDigits,
    companyName: clampStr(company.name, 250, `Firma CUI ${cuiDigits}`),
    county: clampStr(company.county, 80, "România"),
    employees: Math.max(0, Number(latestBalance?.employees ?? 0) || 0),
    turnover: Math.max(0, Number(latestBalance?.turnover ?? 0) || 0),
    maxUpaAnnualSpend: Math.max(0, Number(maxUpaAnnualSpend) || 0),
    notes: clampStr(notes, 1000, "Analizat în AP Hunter"),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await setDoc(docRef, {
        ownerId: uid,
        searchId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function pullHunterCompaniesFromCloud(): Promise<SyncedHunterRecord[]> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google.");

  const uid = sanitizeId(user.uid, "user");
  const colPath = `users/${uid}/hunterSearches`;

  try {
    const q = query(
      collection(db, "users", uid, "hunterSearches"),
      where("ownerId", "==", uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        searchId: String(data.searchId || d.id),
        cui: String(data.cui || ""),
        companyName: String(data.companyName || ""),
        county: String(data.county || ""),
        employees: Number(data.employees || 0),
        turnover: Number(data.turnover || 0),
        maxUpaAnnualSpend: Number(data.maxUpaAnnualSpend || 0),
        notes: String(data.notes || ""),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}
