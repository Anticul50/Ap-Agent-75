import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Receipt,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import type { ParsedEfacturaRecord } from "./contracts";
import { getSharedKnowledgeWorkspaceStore } from "../ap-knowledge-workspace/crdt-workspace-store";

export function APEfacturaPanel() {
  const [records, setRecords] = useState<ParsedEfacturaRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [verifyVies, setVerifyVies] = useState(true);
  const [convertBnr, setConvertBnr] = useState(true);
  const [pasteText, setPasteText] = useState("");
  const [pasteName, setPasteName] = useState("contract-sau-xml");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/efactura/status");
      const data = await res.json();
      if (res.ok && data.ok) {
        const list = (data.records || []) as ParsedEfacturaRecord[];
        setRecords(list);
        if (!selectedId && list[0]) {
          setSelectedId(list[0].id);
        }
      } else {
        setError(data.error || "Nu s-a putut încărca modulul AP e-Factura.");
      }
    } catch {
      setError("Serverul local AP e-Factura nu a răspuns.");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const activeRecord = records.find((r) => r.id === selectedId) || records[0] || null;

  const pullWorkspaceUpdates = async () => {
    try {
      const res = await fetch("/api/integrations/knowledge-workspace/sync/snapshot");
      const data = await res.json();
      if (res.ok && data.ok && data.stateBase64) {
        getSharedKnowledgeWorkspaceStore().applyCrdtUpdateBase64(data.stateBase64);
      }
    } catch {
      // Non-blocking
    }
  };

  const handleFileUpload = async (file: File) => {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("verifyVies", String(verifyVies));
      form.append("convertBnr", String(convertBnr));

      const res = await fetch("/api/integrations/efactura/upload", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Fișierul nu a putut fi analizat.");
      }
      setSelectedId(data.record.id);
      await loadStatus();
      setNotice(
        `Analizat: ${data.record.invoiceNumber} (${data.record.supplier.name}) — ${data.record.payableAmount} ${data.record.currency}.`
      );
    } catch (err: any) {
      setError(err?.message || "Eroare la încărcarea fișierului.");
    } finally {
      setBusy(false);
    }
  };

  const handleParseText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/integrations/efactura/parse-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: pasteText,
          filename: pasteName.trim() || "document-analizat",
          verifyVies,
          convertBnr,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Analiza textului a eșuat.");
      }
      setPasteText("");
      setSelectedId(data.record.id);
      await loadStatus();
      setNotice(`Document analizat: ${data.record.invoiceNumber} (${data.record.supplier.name}).`);
    } catch (err: any) {
      setError(err?.message || "Eroare la analiză.");
    } finally {
      setBusy(false);
    }
  };

  const handleParseSample = async () => {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/integrations/efactura/parse-sample", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la procesarea eșantionului.");
      }
      setSelectedId(data.record.id);
      await loadStatus();
      setNotice(
        `Eșantion RO_CIUS UBL 2.1 procesat cu verificare live VIES și conversie BNR (${data.record.payableAmount} ${data.record.currency}).`
      );
    } catch (err: any) {
      setError(err?.message || "Eroare la testul cu eșantion.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToWorkspace = async (record: ParsedEfacturaRecord) => {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch(
        `/api/integrations/efactura/records/${encodeURIComponent(record.id)}/save-workspace`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Salvarea în Knowledge Workspace a eșuat.");
      }
      await pullWorkspaceUpdates();
      await loadStatus();
      setNotice(
        `Factura ${record.invoiceNumber} și sarcina de plată scadentă la ${record.dueDate} au fost salvate în AP Personal Knowledge Workspace.`
      );
    } catch (err: any) {
      setError(err?.message || "Nu s-a putut salva în Knowledge Workspace.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRecord = async (record: ParsedEfacturaRecord) => {
    try {
      const res = await fetch(`/api/integrations/efactura/records/${encodeURIComponent(record.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (selectedId === record.id) setSelectedId("");
        await loadStatus();
        setNotice(`Înregistrarea ${record.invoiceNumber} a fost ștearsă din seiful local.`);
      }
    } catch {
      setError("Nu s-a putut șterge înregistrarea.");
    }
  };

  return (
    <section
      aria-label="AP e-Factura și Document Intelligence"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-5 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-purple-900/35 pb-4">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Receipt className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <span>AP e-Factura &amp; Document Intelligence (RO_CIUS UBL 2.1)</span>
          </h3>
          <p className="text-xs text-purple-200/75 mt-1 tabular-nums">
            <span>Procesare locală XML / SPV ZIP / PDF / Contracte RO</span>
            <span aria-hidden="true"> · </span>
            <span>0 chei API</span>
            <span aria-hidden="true"> · </span>
            <span>Verificare live VIES &amp; BNR</span>
            <span aria-hidden="true"> · </span>
            <span>{records.length} documente în registru</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/integrations/efactura/export/csv"
            download
            className="min-h-[40px] px-3.5 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs font-medium text-purple-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV Contabil</span>
          </a>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="min-h-[40px] px-3.5 rounded-lg border border-purple-800/60 hover:bg-purple-950/60 text-xs text-purple-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Actualizează</span>
          </button>
        </div>
      </div>

      {/* Accessible Live Feedback */}
      {(notice || error) && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            error
              ? "bg-rose-950/40 border-rose-500/40 text-rose-100"
              : "bg-emerald-950/35 border-emerald-500/35 text-emerald-100"
          }`}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setNotice("");
              setError("");
            }}
            className="underline shrink-0"
          >
            Închide
          </button>
        </div>
      )}

      {/* Upload & Paste Analyzer Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-[#0b0917] border border-purple-900/45 flex flex-col gap-3">
          <h4 className="text-xs font-semibold text-white">
            Încarcă fișier e-Factura (.xml / .zip SPV ANAF) sau contract (.pdf / .txt)
          </h4>

          <div className="flex flex-wrap items-center gap-4 text-xs text-purple-200/80">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={verifyVies}
                onChange={(e) => setVerifyVies(e.target.checked)}
                className="accent-purple-500"
              />
              <span>Verifică TVA live (VIES UE)</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={convertBnr}
                onChange={(e) => setConvertBnr(e.target.checked)}
                className="accent-purple-500"
              />
              <span>Conversie RON la curs oficial BNR</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="min-h-[44px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{busy ? "Procesează..." : "Selectează XML / ZIP / PDF"}</span>
              <input
                type="file"
                accept=".xml,.zip,.pdf,.txt"
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = "";
                }}
              />
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={handleParseSample}
              className="min-h-[44px] px-3.5 rounded-lg border border-purple-700/60 hover:bg-purple-950/60 disabled:opacity-50 text-xs font-medium text-purple-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Testează cu eșantion RO_CIUS UBL 2.1</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleParseText}
          className="p-4 rounded-xl bg-[#0b0917] border border-purple-900/45 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="efac-paste" className="text-xs font-semibold text-white">
              Sau lipește XML e-Factura / text contract RO
            </label>
            <input
              type="text"
              aria-label="Nume document"
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
              className="w-36 min-h-[30px] px-2 rounded bg-[#120f24] border border-purple-900/50 text-[11px] text-white"
            />
          </div>
          <textarea
            id="efac-paste"
            rows={3}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Lipește conținutul XML <Invoice>...</Invoice> sau clauzele unui contract cu CUI, IBAN și valori..."
            className="w-full px-3 py-2 rounded-lg bg-[#120f24] border border-purple-900/50 text-xs text-white resize-y"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !pasteText.trim()}
              className="min-h-[40px] px-4 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-semibold text-white whitespace-nowrap"
            >
              Analizează documentul
            </button>
          </div>
        </form>
      </div>

      {/* Vault List + Selected Record Inspector */}
      {records.length === 0 && !loading ? (
        <p className="text-xs text-purple-300/70 py-8 text-center border border-purple-900/35 rounded-xl bg-[#0b0917]">
          Nicio factură sau contract analizat încă. Încarcă un fișier XML/ZIP din SPV ANAF sau apasă „Testează cu eșantion RO_CIUS UBL 2.1”.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 items-start">
          {/* Records List */}
          <div className="rounded-xl border border-purple-900/40 bg-[#0b0917] p-3 flex flex-col gap-1 max-h-[460px] overflow-y-auto">
            {records.map((rec) => {
              const selected = activeRecord?.id === rec.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => setSelectedId(rec.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                    selected
                      ? "bg-purple-950/75 border-purple-500/60 text-white"
                      : "bg-transparent border-transparent hover:bg-purple-950/35 text-purple-100/85"
                  }`}
                >
                  <div className="text-xs font-semibold truncate">
                    {rec.invoiceNumber} · {rec.supplier.name}
                  </div>
                  <div className="text-[11px] text-purple-300/70 mt-0.5 tabular-nums font-mono">
                    {rec.payableAmount.toFixed(2)} {rec.currency} · scad. {rec.dueDate}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Record Detailed View */}
          {activeRecord && (
            <div className="rounded-xl border border-purple-900/40 bg-[#0b0917] p-5 flex flex-col gap-4 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-purple-900/35 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-white">
                    {activeRecord.invoiceNumber} — {activeRecord.supplier.name}
                  </h4>
                  <p className="text-xs text-purple-300/75 mt-0.5 tabular-nums">
                    <span>Sursă: {activeRecord.sourceFilename}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Emisă: {activeRecord.issueDate}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Scadență: {activeRecord.dueDate}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSaveToWorkspace(activeRecord)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {activeRecord.savedWorkspaceDocId
                        ? "Salvat în Workspace"
                        : "Salvează în Knowledge Workspace"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRecord(activeRecord)}
                    aria-label={`Șterge ${activeRecord.invoiceNumber}`}
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-rose-900/50 text-rose-300 hover:bg-rose-950/40 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Financial Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/35">
                  <span className="text-purple-300/70 block">Bază impozabilă</span>
                  <span className="text-sm font-bold font-mono text-white">
                    {activeRecord.netTotal.toFixed(2)} {activeRecord.currency}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/35">
                  <span className="text-purple-300/70 block">TVA total</span>
                  <span className="text-sm font-bold font-mono text-white">
                    {activeRecord.vatTotal.toFixed(2)} {activeRecord.currency}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/35">
                  <span className="text-purple-300/70 block">Total de plată</span>
                  <span className="text-sm font-bold font-mono text-emerald-300">
                    {activeRecord.payableAmount.toFixed(2)} {activeRecord.currency}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[#120f24] border border-purple-900/35">
                  <span className="text-purple-300/70 block">Echivalent RON (BNR)</span>
                  <span className="text-sm font-bold font-mono text-purple-200">
                    {activeRecord.ronEquivalent
                      ? `${activeRecord.ronEquivalent.payableRon.toFixed(2)} RON`
                      : activeRecord.currency === "RON"
                      ? `${activeRecord.payableAmount.toFixed(2)} RON`
                      : "Indisponibil"}
                  </span>
                </div>
              </div>

              {/* Parties & Live VIES */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs border-t border-purple-900/30 pt-3">
                <div>
                  <p className="font-semibold text-white">Furnizor</p>
                  <p className="text-purple-200/85 mt-0.5">{activeRecord.supplier.name}</p>
                  <p className="text-purple-300/70 font-mono tabular-nums">
                    CUI: {activeRecord.supplier.cui || "nedetectat"}
                    {activeRecord.supplier.iban ? ` · IBAN: ${activeRecord.supplier.iban}` : ""}
                  </p>
                  <p className="text-purple-300/65">{activeRecord.supplier.address}</p>
                  {activeRecord.supplierVatCheck && (
                    <p
                      className={`mt-1 font-medium ${
                        activeRecord.supplierVatCheck.valid === true
                          ? "text-emerald-400"
                          : activeRecord.supplierVatCheck.valid === false
                          ? "text-amber-300"
                          : "text-purple-300/75"
                      }`}
                    >
                      VIES UE ({activeRecord.supplierVatCheck.countryCode}
                      {activeRecord.supplierVatCheck.cui}):{" "}
                      {activeRecord.supplierVatCheck.valid === true
                        ? `VALID${activeRecord.supplierVatCheck.viesName ? ` — ${activeRecord.supplierVatCheck.viesName}` : ""}`
                        : activeRecord.supplierVatCheck.valid === false
                        ? "Neînregistrat / invalid TVA intracomunitar"
                        : activeRecord.supplierVatCheck.error || "Indisponibil"}
                    </p>
                  )}
                </div>

                <div>
                  <p className="font-semibold text-white">Client / Beneficiar</p>
                  <p className="text-purple-200/85 mt-0.5">{activeRecord.customer.name}</p>
                  <p className="text-purple-300/70 font-mono tabular-nums">
                    CUI: {activeRecord.customer.cui || "nedetectat"}
                  </p>
                  <p className="text-purple-300/65">{activeRecord.customer.address}</p>
                  {activeRecord.ronEquivalent && (
                    <p className="text-purple-300/75 mt-1 tabular-nums">
                      Curs oficial BNR ({activeRecord.ronEquivalent.rateDate}): 1 {activeRecord.currency} ={" "}
                      <span className="font-mono">{activeRecord.ronEquivalent.rate} RON</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Lines Table */}
              {activeRecord.lines.length > 0 && (
                <div className="overflow-x-auto border-t border-purple-900/30 pt-3">
                  <table className="w-full text-xs border-collapse tabular-nums">
                    <thead>
                      <tr className="border-b border-purple-900/40 text-purple-300/80 text-left">
                        <th className="py-1.5 pr-3">Descriere poziție</th>
                        <th className="py-1.5 px-2 text-right">Cant.</th>
                        <th className="py-1.5 px-2 text-right">Preț unit.</th>
                        <th className="py-1.5 px-2 text-right">TVA</th>
                        <th className="py-1.5 pl-2 text-right">Valoare netă</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-900/25">
                      {activeRecord.lines.map((line) => (
                        <tr key={line.lineId}>
                          <td className="py-2 pr-3 text-white">{line.name}</td>
                          <td className="py-2 px-2 text-right font-mono text-purple-200">
                            {line.quantity} {line.unitCode}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-purple-200">
                            {line.unitPrice.toFixed(2)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-purple-200">
                            {line.vatPercent}%
                          </td>
                          <td className="py-2 pl-2 text-right font-mono text-white font-semibold">
                            {line.lineTotal.toFixed(2)} {activeRecord.currency}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Detected Contract Clauses */}
              {activeRecord.contractClauses && activeRecord.contractClauses.length > 0 && (
                <div className="border-t border-purple-900/30 pt-3 text-xs">
                  <p className="font-semibold text-white mb-1 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                    <span>Clauze juridice detectate</span>
                  </p>
                  <p className="text-purple-200/85">{activeRecord.contractClauses.join(" · ")}</p>
                </div>
              )}

              {/* RO_CIUS Compliance Audit */}
              <div className="border-t border-purple-900/30 pt-3 flex flex-col gap-1.5 text-xs">
                <p className="font-semibold text-white">Verificări automate RO_CIUS &amp; Aritmetică</p>
                {activeRecord.complianceChecks.map((chk, idx) => (
                  <div key={`${chk.code}-${idx}`} className="flex items-start gap-2">
                    {chk.severity === "ok" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle
                        className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                          chk.severity === "error" ? "text-rose-400" : "text-amber-400"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-purple-200/85">{chk.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
