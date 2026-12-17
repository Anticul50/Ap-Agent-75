import React, { useEffect, useState } from "react";
import {
  Cloud,
  CloudUpload,
  CloudDownload,
  Lock,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Search,
  RefreshCw,
} from "lucide-react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth, signInWithGoogle, signOutFirebase } from "../lib/firebase-client";
import { isAutoSyncOn, setAutoSync, setSessionPassphrase, syncNow } from "../lib/state-sync";
import {
  pullHunterCompaniesFromCloud,
  pullMemoriesFromCloud,
  pullTasksFromCloud,
  syncMemoriesToCloud,
  syncTasksToCloud,
  type SyncedHunterRecord,
} from "../lib/firebase-sync";
import type { MemoryItem, Task } from "../lib/agent-types";

interface FirebaseSyncPanelProps {
  memories: MemoryItem[];
  tasks: Task[];
  onMergeMemories: (incoming: MemoryItem[]) => void;
  onMergeTasks: (incoming: Task[]) => void;
  onOpenCuiInHunter?: (cui: string) => void;
  onLogJournal?: (actionType: string, outcome: string) => void;
}

export function FirebaseSyncPanel({
  memories,
  tasks,
  onMergeMemories,
  onMergeTasks,
  onOpenCuiInHunter,
  onLogJournal,
}: FirebaseSyncPanelProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [useAeadEncryption, setUseAeadEncryption] = useState(true);
  const [aeadPassphrase, setAeadPassphraseState] = useState("");
  const setAeadPassphrase = (v: string) => {
    setAeadPassphraseState(v);
    setSessionPassphrase(useAeadEncryption ? v : "");
  };
  const [autoSync, setAutoSyncState] = useState(isAutoSyncOn());
  const stateSyncSummary = async (): Promise<string> => {
    if (useAeadEncryption && aeadPassphrase.length < 4) {
      return " Hunter, reguli, exemple și competențe nu s-au sincronizat: ai ales criptarea, scrie parola.";
    }
    setSessionPassphrase(useAeadEncryption ? aeadPassphrase : "");
    const r = await syncNow();
    if (!r) return "";
    return ` Hunter, reguli, exemple și competențe: sincronizate${r.needsPassphrase ? " (unele sunt criptate în cloud: pune parola)" : ""}.`;
  };
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [cloudHunters, setCloudHunters] = useState<SyncedHunterRecord[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const parseFriendlyError = (err: any): string => {
    const raw = String(err?.message || err || "Eroare necunoscută");
    if (raw.includes("Quota exceeded") || raw.includes("RESOURCE_EXHAUSTED")) {
      return "Cota zilnică gratuită Firestore a fost atinsă (se resetează la miezul nopții Pacific).";
    }
    if (raw.includes("popup-closed-by-user")) {
      return "Fereastra de autentificare Google a fost închisă.";
    }
    if (raw.includes("Missing or insufficient permissions")) {
      return "Acces refuzat de regulile Firestore. Verifică autentificarea cu cont Google verificat.";
    }
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error) return parsed.error;
    } catch {}
    return raw;
  };

  const handleSignIn = async () => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const u = await signInWithGoogle();
      setStatusMsg(`Conectat ca ${u.email || u.displayName}.`);
      onLogJournal?.("firebase_auth_login", u.email || u.uid);
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    }
  };

  const handleSignOut = async () => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await signOutFirebase();
      setCloudHunters([]);
      setStatusMsg("Deconectat de la sincronizarea cloud.");
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    }
  };

  const handlePushAll = async () => {
    setSyncing(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const memCount = await syncMemoriesToCloud(
        memories,
        useAeadEncryption,
        aeadPassphrase
      );
      const taskCount = await syncTasksToCloud(tasks);
      const msg = `Sincronizat în cloud: ${memCount} amintiri${
        useAeadEncryption ? " (criptate AEAD AES-256-GCM)" : ""
      } și ${taskCount} task-uri.` + (await stateSyncSummary());
      setStatusMsg(msg);
      onLogJournal?.("firebase_sync_push", msg);
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSyncing(false);
    }
  };

  const handlePullAll = async () => {
    setSyncing(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const { items: cloudMemories, encryptedSkipped } = await pullMemoriesFromCloud(
        useAeadEncryption ? aeadPassphrase : undefined
      );
      const cloudTasks = await pullTasksFromCloud();
      const hunters = await pullHunterCompaniesFromCloud();

      if (cloudMemories.length > 0) onMergeMemories(cloudMemories);
      if (cloudTasks.length > 0) onMergeTasks(cloudTasks);
      setCloudHunters(hunters);

      let msg = `Descărcat din cloud: ${cloudMemories.length} amintiri, ${cloudTasks.length} task-uri, ${hunters.length} firme Hunter.` + (await stateSyncSummary());
      if (encryptedSkipped > 0) {
        msg += ` (${encryptedSkipped} amintiri criptate AEAD necesită parola corectă.)`;
      }
      setStatusMsg(msg);
      onLogJournal?.("firebase_sync_pull", msg);
    } catch (err) {
      setErrorMsg(parseFriendlyError(err));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="bg-[#120f24] border border-purple-900/40 p-6 rounded-2xl flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-white text-sm">
              Sincronizare Cross-Device (Firebase + AEAD AES-256-GCM)
            </h3>
            <p className="text-xs text-purple-300/70">
              Sincronizează amintirile, task-urile și firmele Hunter între Samsung Galaxy A34 și Web.
            </p>
          </div>
        </div>

        <span
          className={`text-xs px-2.5 py-1 rounded-full border ${
            user
              ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
              : "bg-purple-950/60 text-purple-300 border-purple-800/40"
          }`}
        >
          {!authReady ? "Inițializare..." : user ? "Conectat" : "Neconectat"}
        </span>
      </div>

      {!user ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#181433] border border-purple-900/50 p-4 rounded-xl">
          <p className="text-xs text-purple-200 leading-relaxed">
            Conectează-te cu contul tău Google pentru sincronizare securizată și izolată pe dispozitive.
          </p>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={!authReady}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 shadow-md"
          >
            <LogIn className="w-4 h-4" />
            <span>Conectare cu Google</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between bg-[#181433] border border-purple-900/50 px-4 py-3 rounded-xl">
            <div className="text-xs">
              <p className="font-semibold text-white">{user.displayName || "Utilizator Google"}</p>
              <p className="text-purple-300/70">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/30 text-rose-300 hover:text-white text-xs flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Deconectare</span>
            </button>
          </div>

          {/* AEAD AES-256-GCM Zero-Knowledge Encryption option */}
          <div className="bg-[#181433] border border-purple-900/50 p-3.5 rounded-xl flex flex-col gap-2.5">
            <label className="flex items-center justify-between text-xs font-semibold text-purple-100 cursor-pointer">
              <span className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400" />
                <span>Criptare End-to-End AEAD (Web Crypto) înainte de urcare</span>
              </span>
              <input
                type="checkbox"
                checked={useAeadEncryption}
                onChange={(e) => setUseAeadEncryption(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
            </label>
            {useAeadEncryption && (
              <input
                type="password"
                value={aeadPassphrase}
                onChange={(e) => setAeadPassphrase(e.target.value)}
                placeholder="Parolă cheie AEAD (min. 4 caractere, reținută doar de tine)..."
                className="bg-[#120f24] border border-purple-800/60 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-hidden"
              />
            )}
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-200 min-h-[44px]">
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => {
                setAutoSync(e.target.checked);
                setAutoSyncState(e.target.checked);
                if (e.target.checked) void stateSyncSummary().then((m) => m && setStatusMsg(m.trim()));
              }}
              className="accent-purple-600 w-5 h-5 mt-0.5"
            />
            <span>
              Sincronizare automată între telefon, desktop și web (prospecți Hunter, reguli, exemple, competențe): la pornire, la 5 minute și când închizi aplicația.
              {useAeadEncryption ? " Criptată doar după ce scrii parola în sesiunea curentă; fără parolă, datele criptate din cloud nu se ating." : " Fără criptare: datele stau în contul tău Firebase, vizibile doar ție."}
            </span>
          </label>

          {/* Sync Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handlePushAll}
              disabled={syncing}
              className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md"
            >
              {syncing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
              <span>Trimite în Cloud (Upload)</span>
            </button>

            <button
              type="button"
              onClick={handlePullAll}
              disabled={syncing}
              className="py-2.5 px-4 rounded-xl bg-[#1a1533] hover:bg-purple-950/60 border border-purple-700/60 disabled:opacity-50 text-purple-100 text-xs font-bold flex items-center justify-center gap-2"
            >
              {syncing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
              <span>Descarcă din Cloud (Sync)</span>
            </button>
          </div>

          {cloudHunters.length > 0 && (
            <div className="bg-[#181433] border border-purple-900/50 p-3.5 rounded-xl flex flex-col gap-2">
              <span className="text-xs font-bold text-purple-200">
                Firme AP Hunter sincronizate ({cloudHunters.length})
              </span>
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                {cloudHunters.map((h) => (
                  <div
                    key={h.searchId}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{h.companyName}</p>
                      <p className="text-[11px] text-purple-300/70">
                        CUI {h.cui} · {h.employees} angajați · {h.county}
                      </p>
                    </div>
                    {onOpenCuiInHunter && (
                      <button
                        type="button"
                        onClick={() => onOpenCuiInHunter(h.cui)}
                        className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
                      >
                        <Search className="w-3 h-3" />
                        <span>Deschide</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
