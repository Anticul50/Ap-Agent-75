import React, { useState } from "react";
import {
  Building2,
  FileDown,
  Bookmark,
  CheckCircle2,
  AlertTriangle,
  Globe,
  ExternalLink,
  Volume2,
  Calculator,
  FileText,
} from "lucide-react";
import {
  calculateLaw448Obligation,
  formatRon,
  type CompanyProfile,
} from "../lib/company-search";
import { downloadCompanyDossierPdf } from "../lib/company-dossier";
import { openUpaMemorandumPrintView } from "../lib/upa-report-generator";

interface AgentCompanyResultsProps {
  company: CompanyProfile;
  onSaveSearch?: (company: CompanyProfile) => void;
  onSpeak?: (text: string) => void;
  onOpenCalculatorWithEmployees?: (employees: number) => void;
}

export function AgentCompanyResults({
  company,
  onSaveSearch,
  onSpeak,
  onOpenCalculatorWithEmployees,
}: AgentCompanyResultsProps) {
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const latestBalance = company.balances[0] ?? null;
  const law448 =
    latestBalance?.employees !== null && latestBalance?.employees !== undefined
      ? calculateLaw448Obligation(latestBalance.employees, 0)
      : null;

  const handleDownloadPdf = () => {
    const file = downloadCompanyDossierPdf(company);
    setDownloadedFile(file);
  };

  const buildSpokenSummary = () => {
    const parts = [
      `${company.name}${company.cui ? `, CUI ${company.cui}` : ""}.`,
      company.isInactive
        ? "Atenție, compania figurează inactivă fiscal."
        : "Compania este activă fiscal.",
      company.isVatPayer ? "Este plătitoare de TVA." : "Nu este plătitoare de TVA.",
    ];
    if (latestBalance) {
      parts.push(
        `În ${latestBalance.year}, cifra de afaceri a fost ${formatRon(
          latestBalance.turnover
        )}, iar numărul mediu de salariați ${latestBalance.employees ?? "nespecificat"}.`
      );
    }
    if (law448?.applicable) {
      parts.push(
        `Conform Legii 448, cota de 4% înseamnă ${law448.requiredQuota} poziții, cu un buget anual eligibil pentru achiziții UPA de aproximativ ${formatRon(
          law448.maxUpaAnnualSpend
        )}.`
      );
    }
    return parts.join(" ");
  };

  return (
    <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-5">
      {/* Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#1a1533] border border-purple-800/50 flex items-center justify-center text-purple-300 shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white leading-snug">{company.name}</h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-purple-300/80 mt-1 tabular-nums">
              {company.cui && <span className="font-mono font-semibold text-purple-200">CUI {company.cui}</span>}
              {company.regCom && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{company.regCom}</span>
                </>
              )}
              {company.caenCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>CAEN {company.caenCode}</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
              <span className={`inline-flex items-center gap-1 font-medium ${company.isInactive ? "text-rose-300" : "text-emerald-300"}`}>
                {company.isInactive ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {company.isInactive ? "Inactiv fiscal" : "Activ fiscal"}
              </span>
              <span className="text-purple-400/50" aria-hidden="true">·</span>
              <span className={company.isVatPayer ? "text-purple-200 font-medium" : "text-purple-400/75"}>
                {company.isVatPayer ? `Plătitor TVA${company.vatSince ? ` (${company.vatSince})` : ""}` : "Neplătitor TVA"}
              </span>
              <span className="text-purple-400/50" aria-hidden="true">·</span>
              <span className={company.isEFactura ? "text-indigo-300 font-medium" : "text-purple-400/75"}>
                {company.isEFactura ? "RO e-Factura activ" : "RO e-Factura inactiv"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onSpeak && (
            <button
              type="button"
              onClick={() => onSpeak(buildSpokenSummary())}
              className="px-3.5 py-2.5 rounded-xl bg-[#1a1533] border border-purple-800/50 hover:border-purple-500 text-purple-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Ascultă</span>
            </button>
          )}
          {onSaveSearch && (
            <button
              type="button"
              onClick={() => onSaveSearch(company)}
              className="px-3.5 py-2.5 rounded-xl bg-[#1a1533] border border-purple-800/50 hover:border-purple-500 text-purple-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Salvează</span>
            </button>
          )}
          {law448?.applicable && (
            <button
              type="button"
              onClick={() => openUpaMemorandumPrintView(company, law448)}
              className="px-4 py-2.5 rounded-xl bg-purple-900/60 hover:bg-purple-800/80 border border-purple-500/50 text-purple-100 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm"
              title="Generează Memorandum Oficial UPA conform art. 78 Legea 448/2006"
            >
              <FileText className="w-4 h-4 text-purple-300" />
              <span>Memorandum UPA (Legea 448)</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center gap-2 shadow-lg shadow-purple-600/25 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" />
            <span>Descarcă Dosar PDF</span>
          </button>
        </div>
      </div>

      {downloadedFile && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between gap-2">
          <span>Dosar generat și descărcat: {downloadedFile}</span>
          <button
            type="button"
            onClick={() => setDownloadedFile(null)}
            className="text-emerald-300 hover:text-white underline"
          >
            Închide
          </button>
        </div>
      )}

      {company.warnings.length > 0 && (
        <div className="px-4 py-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs flex flex-col gap-1">
          {company.warnings.map((w, idx) => (
            <p key={idx}>{w}</p>
          ))}
        </div>
      )}

      {/* Identification Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-xl bg-[#1a1533] border border-purple-900/40 flex flex-col gap-1">
          <span className="text-purple-400/80 font-medium">Sediu social</span>
          <span className="text-slate-100">{company.address || "Nespecificat"}</span>
        </div>
        <div className="p-3.5 rounded-xl bg-[#1a1533] border border-purple-900/40 flex flex-col gap-1">
          <span className="text-purple-400/80 font-medium">Date contact & Administrare</span>
          <span className="text-slate-100">
            {[company.phone ? `Tel: ${company.phone}` : null, company.fiscalAuthority || null]
              .filter(Boolean)
              .join(" · ") || "Nespecificat"}
          </span>
        </div>
      </div>

      {/* ANAF Financial Balances (Last 2 years) */}
      {company.balances.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-white">Bilanț Financiar ANAF (Ultimii {company.balances.length} ani)</h4>
            {company.caenDescription && (
              <span className="text-xs text-purple-300/75 truncate max-w-xs">{company.caenDescription}</span>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-purple-900/40">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#1a1533] text-purple-300 border-b border-purple-900/40">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">An</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Cifră de afaceri</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Profit net / Pierdere</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Active totale</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Datorii</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Salariați</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-900/30">
                {company.balances.map((b) => {
                  const totalAssets =
                    b.fixedAssets !== null || b.currentAssets !== null
                      ? (b.fixedAssets || 0) + (b.currentAssets || 0)
                      : null;
                  const isLoss = (b.netLoss ?? 0) > 0;
                  return (
                    <tr key={b.year} className="hover:bg-purple-950/20">
                      <td className="py-2.5 px-3 font-bold text-white">{b.year}</td>
                      <td className="py-2.5 px-3 text-right text-slate-100">{formatRon(b.turnover)}</td>
                      <td className={`py-2.5 px-3 text-right font-semibold ${isLoss ? "text-rose-300" : "text-emerald-300"}`}>
                        {isLoss ? `-${formatRon(b.netLoss)}` : formatRon(b.netProfit)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-purple-200">{formatRon(totalAssets)}</td>
                      <td className="py-2.5 px-3 text-right text-purple-200">{formatRon(b.debts)}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-white">
                        {b.employees !== null ? b.employees : "N/A"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Law 448 Opportunity Banner */}
      {law448 && (
        <div className="p-4 rounded-xl bg-[#1a1533] border border-purple-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-purple-200 flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5 text-purple-400" />
              Analiză Legea 448/2006 (Art. 78) — {law448.employees} salariați
            </span>
            {law448.applicable ? (
              <p className="text-xs text-purple-300/80 tabular-nums">
                Cotă 4%: <strong className="text-white">{law448.requiredQuota}</strong> poziții · Contribuție lunară estimată:{" "}
                <strong className="text-white">{formatRon(law448.monthlyBudgetContribution)}</strong> · Buget eligibil UPA (50%):{" "}
                <strong className="text-emerald-300">{formatRon(law448.maxUpaAnnualSpend)}/an</strong>
              </p>
            ) : (
              <p className="text-xs text-purple-300/75">
                Compania are sub 50 de salariați și nu are obligația cotei de 4% din Legea 448/2006.
              </p>
            )}
          </div>
          {onOpenCalculatorWithEmployees && (
            <button
              type="button"
              onClick={() => onOpenCalculatorWithEmployees(law448.employees)}
              className="px-3.5 py-2 rounded-xl border border-purple-700/60 text-xs font-medium text-purple-200 hover:text-white hover:border-purple-500 whitespace-nowrap shrink-0"
            >
              Deschide calculator
            </button>
          )}
        </div>
      )}

      {/* GLEIF & Wikipedia */}
      {(company.gleif.length > 0 || company.wikipedia) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          {company.gleif.length > 0 && (
            <div className="p-4 rounded-xl bg-[#1a1533] border border-purple-900/40 flex flex-col gap-2">
              <span className="text-xs font-semibold text-purple-200 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-indigo-400" />
                GLEIF Global LEI Registry
              </span>
              <div className="flex flex-col gap-2 text-xs">
                {company.gleif.map((g) => (
                  <div key={g.lei} className="border-t border-purple-900/30 pt-2 first:border-t-0 first:pt-0">
                    <p className="font-semibold text-white">{g.legalName}</p>
                    <p className="font-mono text-[11px] text-purple-300/80">
                      LEI {g.lei} · {[g.city, g.country, g.status].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {company.wikipedia && (
            <div className="p-4 rounded-xl bg-[#1a1533] border border-purple-900/40 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-purple-200">
                  Wikipedia · {company.wikipedia.title}
                </span>
                <a
                  href={company.wikipedia.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-purple-300 hover:text-white inline-flex items-center gap-1"
                >
                  <span>Articol</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="text-xs text-purple-100/85 leading-relaxed line-clamp-5">
                {company.wikipedia.extract}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Sources Metadata */}
      <div className="text-[11px] text-purple-400/70 border-t border-purple-900/30 pt-3 flex flex-wrap items-center justify-between gap-2 tabular-nums">
        <span>Surse: {company.sourcesChecked.join(" · ")}</span>
        <span>Actualizat: {new Date(company.fetchedAt).toLocaleString("ro-RO")}</span>
      </div>
    </div>
  );
}
