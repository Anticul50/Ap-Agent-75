/**
 * Sincronizarea între dispozitive (telefon, desktop, web) pentru datele care stau pe dispozitiv:
 * prospecții Hunter, regulile aprobate, exemplele de feedback, competențele pornite/oprite, proiectul activ.
 *
 * Firestore: users/{uid}/appState/{stateKey}. Fiecare cheie e un document cu tot conținutul ei
 * (opțional criptat cu parola ta, AES-256-GCM). Îmbinarea e pe elemente: la același element câștigă
 * varianta mai nouă; ștergerile (tombstones) nu sunt readuse de pe alt dispozitiv.
 */
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase-client";
import { aeadDecrypt, aeadEncrypt } from "./aead-crypto";
import { getStamp, loadTombstones, saveTombstones, type Tombstones } from "./sync-tombstones";
import { ensureUserSyncProfile } from "./firebase-sync";

type ListSpec = { kind: "list"; storageKey: string; id: (x: any) => string; time: (x: any) => string; max: number };
type ValueSpec = { kind: "value"; storageKeys: string[] };

export const SYNC_SPECS: Record<string, ListSpec | ValueSpec> = {
  hunterProspects: { kind: "list", storageKey: "ap_hunter_prospects_v1", id: (x) => String(x?.key || ""), time: (x) => String(x?.updatedAt || ""), max: 1000 },
  preferences: { kind: "list", storageKey: "ap_preferences_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.createdAt || ""), max: 300 },
  feedback: { kind: "list", storageKey: "ap_feedback_examples_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.createdAt || ""), max: 500 },
  modules: { kind: "list", storageKey: "ap_modules_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 50 },
  skills: { kind: "value", storageKeys: ["ap_disabled_skills_v1", "ap_enabled_skills_v1"] },
  activeProject: { kind: "value", storageKeys: ["ap_active_project_v1"] },
  briefing: { kind: "value", storageKeys: ["ap_briefing_auto_v1"] },
  constitution: { kind: "value", storageKeys: ["ap_constitution_amendments_v1"] },
  style: { kind: "value", storageKeys: ["ap_response_style_v1", "ap_custom_styles_v1"] },
  // Memoria agentului (faptele reținute) și permisiunile date: aceleași pe telefon, web și calculator.
  memories: { kind: "list", storageKey: "ap_agent_memory_items", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || x?.createdAt || ""), max: 3000 },
  grants: { kind: "value", storageKeys: ["ap_device_grants_v1"] },
  finance: { kind: "list", storageKey: "ap_finance_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 5000 },
  team: { kind: "value", storageKeys: ["ap_team_v1"] },
  ownSkills: { kind: "list", storageKey: "ap_own_skills_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 40 },
  taughtTasks: { kind: "list", storageKey: "ap_taught_tasks_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 40 },
  businessProfile: { kind: "list", storageKey: "ap_business_profile_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 1 },
  siteOffers: { kind: "list", storageKey: "ap_site_offers_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 30 },
  tenderDossiers: { kind: "list", storageKey: "ap_dossiers_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.at || ""), max: 20 },
  customAgents: { kind: "list", storageKey: "ap_custom_agents_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 20 },
  watches: { kind: "list", storageKey: "ap_watches_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 40 },
  strategies: { kind: "list", storageKey: "ap_strategies_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || ""), max: 30 },
  // Motoarele 02–05: fire conversaționale, context transversal, memorie universală și bază de cunoaștere.
  conversationThreads: { kind: "list", storageKey: "ap_conv_threads_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || x?.createdAt || ""), max: 30 },
  conversationFeedback: { kind: "list", storageKey: "ap_conv_feedback_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.createdAt || ""), max: 100 },
  conversationMeta: { kind: "value", storageKeys: ["ap_conv_recovery_v1", "ap_conv_active_thread_v1"] },
  contextGraph: { kind: "value", storageKeys: ["ap_context_graph_v1", "ap_context_revoked_modules_v1"] },
  universalMemories: { kind: "list", storageKey: "ap_memory_intel_v1", id: (x) => String(x?.id || ""), time: (x) => String(x?.updatedAt || x?.createdAt || ""), max: 600 },
  knowledgeStore: {
    kind: "list",
    storageKey: "ap_knowledge_intel_v1",
    id: (x) => String(x?.id || ""),
    time: (x) => String(x?.transformationHistory?.at?.(-1)?.at || x?.validatedAt || x?.createdAt || ""),
    max: 600,
  },
  knowledgeDomains: { kind: "value", storageKeys: ["ap_knowledge_domains_v1"] },
  // Motorul 06: AP Research Intelligence V2.0 (obiecte și registru surse).
  researchObjects: {
    kind: "list",
    storageKey: "ap_research_objects_v2",
    id: (x) => String(x?.research_id || ""),
    time: (x) => String(x?.updated_at || x?.created_at || ""),
    max: 30,
  },
  researchSources: {
    kind: "list",
    storageKey: "ap_research_sources_v2",
    id: (x) => String(x?.source_id || ""),
    time: (x) => String(x?.reliability_history?.at?.(-1)?.at || ""),
    max: 250,
  },
  // Motorul 08: AP Creative Intelligence V2.0 (rezultate creative + memorie partiționată).
  creativeOutcomes: {
    kind: "list",
    storageKey: "ap_creative_outcomes_v2",
    id: (x) => String(x?.outcome_id || ""),
    time: (x) => String(x?.updated_at || x?.created_at || ""),
    max: 30,
  },
  creativeMemory: {
    kind: "list",
    storageKey: "ap_creative_memory_v2",
    id: (x) => String(x?.record_id || ""),
    time: (x) => String(x?.updated_at || x?.created_at || ""),
    max: 120,
  },
};

export const SYNC_KEYS = Object.keys(SYNC_SPECS);

export interface SyncBundle {
  /** Pentru liste: elementele; pentru valori: { [storageKey]: string|null }. */
  data: any;
  /** Pentru valori: momentul ultimei schimbări. */
  stamp?: string;
  tombstones?: Record<string, string>;
}

/** Îmbinarea a două liste (funcție pură, testabilă). */
export function mergeLists(spec: ListSpec, local: any[], remote: any[], tombs: Record<string, string>): any[] {
  const byId = new Map<string, any>();
  for (const x of [...remote, ...local]) {
    const id = spec.id(x);
    if (!id) continue;
    const prev = byId.get(id);
    if (!prev || spec.time(x) >= spec.time(prev)) byId.set(id, x);
  }
  const out = [...byId.values()].filter((x) => {
    const deletedAt = tombs[spec.id(x)];
    return !deletedAt || spec.time(x) > deletedAt; // readăugat după ștergere: rămâne
  });
  out.sort((a, b) => (spec.time(b) > spec.time(a) ? 1 : spec.time(b) < spec.time(a) ? -1 : 0));
  return out.slice(0, spec.max);
}

export function mergeTombstones(a: Record<string, string> = {}, b: Record<string, string> = {}): Record<string, string> {
  const out = { ...a };
  for (const [id, at] of Object.entries(b)) if (!out[id] || at > out[id]) out[id] = at;
  return out;
}

function readLocal(key: string): SyncBundle {
  const spec = SYNC_SPECS[key]!;
  const tombs = loadTombstones()[key] || {};
  if (spec.kind === "list") {
    let data: any[] = [];
    try {
      const v = JSON.parse(localStorage.getItem(spec.storageKey) || "[]");
      data = Array.isArray(v) ? v : [];
    } catch {
      data = [];
    }
    return { data, tombstones: tombs };
  }
  const data: Record<string, string | null> = {};
  for (const k of spec.storageKeys) data[k] = localStorage.getItem(k);
  return { data, stamp: getStamp(key) };
}

function writeLocal(key: string, bundle: SyncBundle, allTombs: Tombstones): void {
  const spec = SYNC_SPECS[key]!;
  if (spec.kind === "list") {
    localStorage.setItem(spec.storageKey, JSON.stringify(bundle.data));
    allTombs[key] = bundle.tombstones || {};
  } else {
    for (const k of spec.storageKeys) {
      const v = bundle.data?.[k];
      if (typeof v === "string") localStorage.setItem(k, v);
      else localStorage.removeItem(k);
    }
    if (bundle.stamp) localStorage.setItem(`ap_sync_stamp_${key}`, bundle.stamp);
  }
}

/** Îmbinarea locală + la distanță pentru o cheie (pură). */
export function mergeBundle(key: string, local: SyncBundle, remote: SyncBundle | null): SyncBundle {
  const spec = SYNC_SPECS[key]!;
  if (!remote) return local;
  if (spec.kind === "list") {
    const tombs = mergeTombstones(local.tombstones, remote.tombstones);
    return { data: mergeLists(spec, local.data || [], remote.data || [], tombs), tombstones: tombs };
  }
  return (remote.stamp || "") > (local.stamp || "") ? remote : local;
}

export interface SyncResult {
  keys: number;
  details: string[];
  needsPassphrase: boolean;
}

const MAX_PAYLOAD = 900_000;

/**
 * Sincronizare completă: citește din cloud, îmbină cu ce e pe dispozitiv, salvează local și trimite înapoi.
 * Cu parolă: conținutul pleacă criptat; fără parola corectă, documentele criptate nu pot fi citite.
 */
export async function syncAppState(passphrase?: string, deviceLabel = "AP Agent"): Promise<SyncResult> {
  const user = auth.currentUser;
  if (!user) throw new Error("Autentifică-te cu Google înainte de sincronizare.");
  const uid = user.uid.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  const encrypt = Boolean(passphrase && passphrase.length >= 4);
  await ensureUserSyncProfile(user, encrypt, deviceLabel); // regulile cer documentul users/{uid}
  const allTombs = loadTombstones();
  const details: string[] = [];
  let needsPassphrase = false;

  for (const key of SYNC_KEYS) {
    const ref = doc(db, "users", uid, "appState", key);
    const local = readLocal(key);
    let remote: SyncBundle | null = null;
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data() as any;
      try {
        if (d.encrypted) {
          if (!encrypt) {
            needsPassphrase = true;
            details.push(`${key}: criptat în cloud, trebuie parola`);
            continue; // nu suprascriem datele criptate cu unele necriptate
          }
          remote = JSON.parse(await aeadDecrypt(d.envelope, passphrase!, `ap-state:${uid}:${key}`));
        } else {
          remote = JSON.parse(String(d.payload || "null"));
        }
      } catch {
        needsPassphrase = needsPassphrase || Boolean(d.encrypted);
        details.push(`${key}: nu pot citi varianta din cloud${d.encrypted ? " (parolă greșită?)" : ""}`);
        continue;
      }
    }
    const merged = mergeBundle(key, local, remote);
    writeLocal(key, merged, allTombs);
    const json = JSON.stringify(merged);
    if (json.length > MAX_PAYLOAD) {
      details.push(`${key}: prea mare pentru sincronizare`);
      continue;
    }
    const base = { ownerId: uid, stateKey: key, deviceLabel: deviceLabel.slice(0, 80), updatedAt: serverTimestamp() };
    if (encrypt) {
      const envelope = await aeadEncrypt(json, passphrase!, `ap-state:${uid}:${key}`);
      await setDoc(ref, { ...base, encrypted: true, payload: "[AEAD]", envelope });
    } else {
      await setDoc(ref, { ...base, encrypted: false, payload: json });
    }
    const n = SYNC_SPECS[key]!.kind === "list" ? `${(merged.data || []).length}` : "ok";
    details.push(`${key}: ${n}`);
  }
  saveTombstones(allTombs);
  return { keys: SYNC_KEYS.length, details, needsPassphrase };
}

// ── Sincronizare automată (opțională) ──

const AUTO_KEY = "ap_auto_sync_v1";
let sessionPassphrase = ""; // doar în memorie, niciodată salvată
let running: Promise<SyncResult> | null = null;

export function setSessionPassphrase(p: string): void {
  sessionPassphrase = p || "";
}

export function isAutoSyncOn(): boolean {
  try {
    // Implicit pornită: memoria și permisiunile trebuie să rămână între sesiuni și dispozitive.
    return localStorage.getItem(AUTO_KEY) !== "0";
  } catch {
    return false;
  }
}

export function setAutoSync(on: boolean): void {
  try {
    localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  } catch {
    /* ignorăm */
  }
}

/** Rulează o sincronizare dacă nu e deja una în curs; anunță interfața să recitească datele. */
export async function syncNow(deviceLabel?: string): Promise<SyncResult | null> {
  if (!auth.currentUser) return null;
  if (running) return running;
  running = syncAppState(sessionPassphrase || undefined, deviceLabel)
    .then((r) => {
      try {
        window.dispatchEvent(new CustomEvent("ap-state-synced", { detail: r }));
      } catch {
        /* fără fereastră */
      }
      return r;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Pornește sincronizarea automată: la pornire, la 5 minute și când aplicația trece în fundal. */
export function startAutoSync(deviceLabel: string): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  const tick = () => {
    if (isAutoSyncOn()) void syncNow(deviceLabel).catch(() => {});
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") tick();
  };
  const unsub = auth.onAuthStateChanged((u) => {
    if (u) tick();
  });
  timer = setInterval(tick, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", onHide);
  return () => {
    unsub();
    if (timer) clearInterval(timer);
    document.removeEventListener("visibilitychange", onHide);
  };
}
