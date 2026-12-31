/**
 * FEATURE #5: Encrypted Backup & Safe Restore Panel (1-Click Export / Verify / Restore)
 *
 * Encrypts Cloud Business Archive (Firestore), Knowledge Workspace (Yjs CRDT),
 * AP Automation Flows, Tender Keywords, and allowlisted local preferences using
 * client-side AES-256-GCM + PBKDF2-SHA256 with integrity verification before restore.
 */

import React, { useEffect, useState } from "react";
import { loadThings, restoreThings } from "../../lib/things";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { auth } from "../../lib/firebase-client";
import {
  listBusinessArchiveRecords,
  saveBusinessArchiveRecord,
} from "./business-archive-firestore";
import {
  BACKUP_FORMAT_TAG,
  applyAllowedLocalPreferences,
  collectAllowedLocalPreferences,
  collectHistory,
  restoreHistory,
  decryptAndVerifyBackup,
  encryptBackupPayload,
  triggerEncryptedBackupDownload,
  type AuraBackupPayload,
  type EncryptedBackupEnvelope,
} from "./encrypted-backup";

const API_BASE = "/api/integrations/google-expansion";

export function APEncryptedBackupPanel() {
  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [mode, setMode] = useState<"export" | "restore">("export");

  // Export state
  const [exportPass, setExportPass] = useState("");
  const [exportConfirm, setExportConfirm] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

  // Restore state
  const [restorePass, setRestorePass] = useState("");
  const [rawBackupText, setRawBackupText] = useState("");
  const [backupFileName, setBackupFileName] = useState("");
  const [verifiedData, setVerifiedData] = useState<{
    payload: AuraBackupPayload;
    envelope: EncryptedBackupEnvelope;
  } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setFbUser(u));
    return () => unsub();
  }, []);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice("");
    setErrorMsg("");

    if (exportPass.length < 8) {
      setErrorMsg("Parola de criptare trebuie să aibă cel puțin 8 caractere.");
      return;
    }
    if (exportPass !== exportConfirm) {
      setErrorMsg("Parolele introduse nu coincid.");
      return;
    }

    setExportBusy(true);
    try {
      const serverResp = await fetch(`${API_BASE}/backup/export`, { cache: "no-store" });
      const serverJson = await serverResp.json();
      if (!serverResp.ok || !serverJson?.snapshot) {
        throw new Error(serverJson?.error || "Nu am putut colecta datele de pe server.");
      }

      let cloudArchive: AuraBackupPayload["cloudArchive"] = [];
      if (auth.currentUser) {
        try {
          cloudArchive = await listBusinessArchiveRecords("all");
        } catch {
          cloudArchive = [];
        }
      }

      const payload: AuraBackupPayload = {
        format: BACKUP_FORMAT_TAG,
        createdAt: new Date().toISOString(),
        server: serverJson.snapshot,
        cloudArchive,
        localPreferences: collectAllowedLocalPreferences(),
        history: await collectHistory(),
        things: await loadThings(),
      };

      const envelope = await encryptBackupPayload(payload, exportPass);
      triggerEncryptedBackupDownload(envelope);

      setNotice(
        `Backup criptat descărcat. Are tot ce ține Aura pe acest dispozitiv (${envelope.summary.localKeys} secțiuni: memorie, sarcini, mementouri, finanțe, setări) și ${payload.history?.length || 0} mesaje din discuții, plus de pe server: ${envelope.summary.workspaceDocs} documente Workspace, ${envelope.summary.automationFlows} fluxuri automate, ${envelope.summary.cloudRecords} înregistrări Arhivă Cloud și ${envelope.summary.tenderKeywords} cuvinte cheie licitații.`
      );
      setExportPass("");
      setExportConfirm("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Generarea backup-ului criptat a eșuat.");
    } finally {
      setExportBusy(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setVerifiedData(null);
    setNotice("");
    setErrorMsg("");
    if (!file) return;
    if (file.size > 12_000_000) {
      setErrorMsg("Fișierul depășește limita de siguranță de 12 MB.");
      return;
    }
    try {
      const text = await file.text();
      setRawBackupText(text);
      setBackupFileName(file.name);
    } catch {
      setErrorMsg("Nu am putut citi fișierul selectat.");
    }
  };

  const handleVerifyBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice("");
    setErrorMsg("");
    setVerifiedData(null);

    if (!rawBackupText) {
      setErrorMsg("Selectează mai întâi fișierul .aura.json.");
      return;
    }
    setRestoreBusy(true);
    try {
      const res = await decryptAndVerifyBackup(rawBackupText, restorePass);
      setVerifiedData({ payload: res.payload, envelope: res.envelope });
      setNotice("Integritate confirmată (AES-256-GCM + SHA-256). Verifică rezumatul și apasă „Confirmă Restaurarea”.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut decripta arhiva.");
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!verifiedData) return;
    setRestoreBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const { payload } = verifiedData;
      const parts: string[] = [];

      // 1. Safe non-destructive server merge restore
      if (payload.server) {
        const resp = await fetch(`${API_BASE}/backup/restore`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ snapshot: payload.server }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data?.error || "Restaurarea datelor serverului a eșuat.");
        const r = data.result;
        if (r?.workspaceMerged) parts.push("Workspace unit");
        parts.push(`${r?.flowsCreated ?? 0} fluxuri noi restaurate`);
        if (r?.keywordsUpdated) parts.push(`${r.keywordsUpdated} cuvinte cheie licitații`);
      }

      // 2. Restore Cloud Business Archive records (only if signed in)
      let cloudRestored = 0;
      if (Array.isArray(payload.cloudArchive) && payload.cloudArchive.length > 0 && auth.currentUser) {
        const existing = await listBusinessArchiveRecords("all").catch(() => []);
        const existingKeys = new Set(existing.map((x) => `${x.category}|${x.title.toLowerCase()}`));
        for (const rec of payload.cloudArchive.slice(0, 100)) {
          const k = `${rec.category}|${String(rec.title || "").toLowerCase()}`;
          if (existingKeys.has(k) || !rec.title || !rec.summary) continue;
          try {
            await saveBusinessArchiveRecord({
              category: rec.category,
              title: rec.title,
              summary: rec.summary,
              sourceUrl: rec.sourceUrl,
              tags: rec.tags,
              score: rec.score,
              amountEur: rec.amountEur,
            });
            existingKeys.add(k);
            cloudRestored++;
          } catch {}
        }
        parts.push(`${cloudRestored} înregistrări Arhivă Cloud adăugate`);
      } else if (Array.isArray(payload.cloudArchive) && payload.cloudArchive.length > 0 && !auth.currentUser) {
        parts.push("Arhiva Cloud va putea fi importată după conectarea cu Google");
      }

      // 3. Restore allowlisted local preferences
      const oldTalks = await restoreHistory(payload.history);
      await loadThings();
      const oldThings = await restoreThings(payload.things);
      (window as any).__apRestoring = true; // aplicația deschisă nu mai scrie peste datele puse la loc
      const localCount = applyAllowedLocalPreferences(payload.localPreferences || {});
      parts.push(`${localCount} secțiuni de pe dispozitiv`, `${oldTalks} mesaje din discuții`, `${oldThings} lucruri`);
      if (localCount > 0) setTimeout(() => window.location.reload(), 2500);

      setNotice(`Am pus la loc, fără să șterg nimic: ${parts.join(", ")}. Repornesc aplicația…`);
      setVerifiedData(null);
      setRestorePass("");
      setRawBackupText("");
      setBackupFileName("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Restaurarea nu a putut fi finalizată.");
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <section
      aria-label="Backup Complet Criptat"
      className="bg-[#120f24] border border-purple-900/50 rounded-2xl p-5 flex flex-col gap-4"
    >
      <header className="flex items-start justify-between gap-3 flex-wrap border-b border-purple-900/40 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-950/60 border border-emerald-700/40 flex items-center justify-center text-emerald-300 shrink-0">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Backup Complet Criptat (Export / Restore)</h3>
            <p className="text-xs text-purple-200/80 mt-0.5">
              Criptare direct în browser (AES-256-GCM + verificare integritate). Parola nu părăsește niciodată dispozitivul tău.
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-500/30">
          Cost: 0 €
        </span>
      </header>

      <div role="tablist" aria-label="Mod backup" className="flex gap-2 flex-wrap">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "export"}
          onClick={() => {
            setMode("export");
            setErrorMsg("");
            setNotice("");
          }}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border inline-flex items-center gap-2 ${
            mode === "export"
              ? "bg-purple-600 border-purple-400 text-white"
              : "bg-[#181330] border-purple-900/60 text-purple-100 hover:bg-purple-950/60"
          }`}
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Exportă Backup</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "restore"}
          onClick={() => {
            setMode("restore");
            setErrorMsg("");
            setNotice("");
          }}
          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border inline-flex items-center gap-2 ${
            mode === "restore"
              ? "bg-purple-600 border-purple-400 text-white"
              : "bg-[#181330] border-purple-900/60 text-purple-100 hover:bg-purple-950/60"
          }`}
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>Restaurează din Backup</span>
        </button>
      </div>

      {notice && (
        <div role="status" aria-live="polite" className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
          {errorMsg}
        </div>
      )}

      {mode === "export" ? (
        <form onSubmit={handleExport} className="flex flex-col gap-3">
          <p className="text-xs text-purple-200/80">
            Arhiva include tot ce ține Aura pe acest dispozitiv (memoria, sarcinile, mementourile, finanțele, setările, discuțiile), Knowledge Workspace, fluxurile automate și cuvintele cheie pentru licitații, fără chei și parole
            {fbUser ? " și Arhiva Cloud din contul Google conectat." : " (conectează-te cu Google pentru a include și Arhiva Cloud)."}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="bk-export-pass" className="text-xs font-semibold text-purple-100">
                Parolă criptare (minim 8 caractere)
              </label>
              <input
                id="bk-export-pass"
                type="password"
                autoComplete="new-password"
                value={exportPass}
                onChange={(e) => setExportPass(e.target.value)}
                required
                minLength={8}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-sm text-white"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="bk-export-confirm" className="text-xs font-semibold text-purple-100">
                Confirmă parola
              </label>
              <input
                id="bk-export-confirm"
                type="password"
                autoComplete="new-password"
                value={exportConfirm}
                onChange={(e) => setExportConfirm(e.target.value)}
                required
                minLength={8}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-sm text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={exportBusy}
            className="min-h-[44px] self-start px-5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            {exportBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
            <span>{exportBusy ? "Criptez și descarc..." : "Descarcă Backup Criptat (.aura.json)"}</span>
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <form onSubmit={handleVerifyBackup} className="flex flex-col gap-3">
            <label className="min-h-[48px] px-4 rounded-xl border border-dashed border-purple-700/70 bg-[#181330] text-xs text-purple-100 flex items-center justify-center cursor-pointer hover:bg-purple-950/50">
              <span>{backupFileName ? `Fișier ales: ${backupFileName}` : "Alege fișierul de backup (.aura.json)"}</span>
              <input
                type="file"
                accept=".json,.aura.json,application/json"
                onChange={handleSelectBackupFile}
                className="sr-only"
              />
            </label>
            <div className="flex flex-col gap-1">
              <label htmlFor="bk-restore-pass" className="text-xs font-semibold text-purple-100">
                Parola de decriptare
              </label>
              <input
                id="bk-restore-pass"
                type="password"
                autoComplete="current-password"
                value={restorePass}
                onChange={(e) => setRestorePass(e.target.value)}
                required
                minLength={8}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={restoreBusy}
              className="min-h-[44px] self-start px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              {restoreBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="w-4 h-4" aria-hidden="true" />}
              <span>1. Verifică Integritatea</span>
            </button>
          </form>

          {verifiedData && (
            <div className="p-4 rounded-xl bg-[#181330] border border-emerald-500/40 flex flex-col gap-3">
              <h4 className="text-sm font-bold text-emerald-300">
                Arhivă verificată (creată la {new Date(verifiedData.envelope.createdAt).toLocaleString("ro-RO")})
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-purple-100 tabular-nums">
                <div className="p-2.5 rounded-lg bg-[#120f24]">Documente Workspace: <strong>{verifiedData.envelope.summary.workspaceDocs}</strong></div>
                <div className="p-2.5 rounded-lg bg-[#120f24]">Sarcini Workspace: <strong>{verifiedData.envelope.summary.workspaceTasks}</strong></div>
                <div className="p-2.5 rounded-lg bg-[#120f24]">Fluxuri automate: <strong>{verifiedData.envelope.summary.automationFlows}</strong></div>
                <div className="p-2.5 rounded-lg bg-[#120f24]">Arhivă Cloud: <strong>{verifiedData.envelope.summary.cloudRecords}</strong></div>
                <div className="p-2.5 rounded-lg bg-[#120f24]">Cuvinte cheie licitații: <strong>{verifiedData.envelope.summary.tenderKeywords}</strong></div>
                <div className="p-2.5 rounded-lg bg-[#120f24]">Date de pe dispozitiv: <strong>{verifiedData.envelope.summary.localKeys}</strong></div>
              </div>
              <p className="text-xs text-purple-300/80">
                Restaurarea unește datele fără să șteargă înregistrările existente.
              </p>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={handleConfirmRestore}
                className="min-h-[44px] self-start px-5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {restoreBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Upload className="w-4 h-4" aria-hidden="true" />}
                <span>2. Confirmă Restaurarea</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
