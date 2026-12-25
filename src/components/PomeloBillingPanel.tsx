import React, { useEffect, useState } from "react";
import {
  CreditCard,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Plus,
  Send,
  Loader2,
  ExternalLink,
  RefreshCw,
  DollarSign,
  ShieldCheck,
} from "lucide-react";

interface PomeloTransaction {
  id: string;
  amount: number;
  currency: string;
  reference: string;
  description: string;
  status: "PENDING" | "CONFIRMED" | "EXPIRED";
  paymentUrl: string;
  pomeloPaymentId?: string;
  recordLabel?: string;
  createdAt: string;
}

export function PomeloBillingPanel() {
  const [transactions, setTransactions] = useState<PomeloTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [amount, setAmount] = useState("150");
  const [currency, setCurrency] = useState("RON");
  const [reference, setReference] = useState("INV-2026-001");
  const [description, setDescription] = useState("Servicii de consultanță și dezvoltare");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [pomeloStatus, setPomeloStatus] = useState<{ status: string; summary: string } | null>(null);

  const fetchTransactions = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/integrations/pomelo/transactions");
      const data = await res.json();
      if (data.ok) {
        setTransactions(data.transactions || []);
      }
      const stRes = await fetch("/api/integrations/pomelo/status");
      const stData = await stRes.json();
      if (stData.ok && stData.pomelo) {
        setPomeloStatus({ status: stData.pomelo.status, summary: stData.pomelo.summary });
      }
    } catch {
      setErrorMessage("Nu s-au putut încărca tranzacțiile Pomelo Pay.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTransactions();
  }, []);

  const handleCreatePaymentLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      setErrorMessage("Introduceți o sumă validă.");
      return;
    }
    if (!reference.trim()) {
      setErrorMessage("Introduceți o referință / număr de factură.");
      return;
    }

    setCreating(true);
    setErrorMessage(null);
    setSuccessNotice(null);

    try {
      const res = await fetch("/api/integrations/pomelo/create-payment-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(amount),
          currency,
          reference: reference.trim(),
          description: description.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la crearea link-ului de plată.");
      }

      setSuccessNotice(data.message);
      setTransactions((prev) => [data.transaction, ...prev]);
      setReference(`INV-2026-${Math.floor(Math.random() * 900 + 100)}`);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la crearea plății Pomelo Pay.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <section
      aria-label="Pomelo Pay Billing & Payments"
      className="p-3 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>Pomelo Pay (Plăți &amp; Facturare)</span>
              <span className="text-xs uppercase font-mono px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-200 border border-emerald-800/50">
                Embedded Finance
              </span>
            </h3>
            <p className="text-xs text-purple-100">
              Generare automată de link-uri de plată, QR code-uri și reconciliere încasări (RON / EUR).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchTransactions}
          disabled={loading}
          className="min-h-[44px] px-3 rounded-xl border border-purple-800/50 bg-[#16122d] hover:bg-purple-950 text-xs text-purple-100 flex items-center gap-2 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Actualizează</span>
        </button>
      </div>

      {pomeloStatus?.status === "neconfigurat" && (
        <div role="status" className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-100 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-bold uppercase tracking-wider mr-1.5">neconfigurat</span>
            <span>{pomeloStatus.summary}</span>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successNotice && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Formular emitere plată Pomelo */}
      <form onSubmit={handleCreatePaymentLink} className="p-3.5 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
          Emite Link de Plată nou / Factură digitală
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pomelo-amount" className="text-xs font-semibold text-purple-100">Suma</label>
            <input
              id="pomelo-amount"
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pomelo-currency" className="text-xs font-semibold text-purple-100">Monedă</label>
            <select
              id="pomelo-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
            >
              <option value="RON">RON (Lei)</option>
              <option value="EUR">EUR (Euro)</option>
              <option value="GBP">GBP (Lire)</option>
              <option value="USD">USD (Dolari)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="pomelo-reference" className="text-xs font-semibold text-purple-100">Referință / Factură</label>
            <input
              id="pomelo-reference"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 font-mono"
              required
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="pomelo-description" className="text-xs font-semibold text-purple-100">Descriere / Detalii</label>
          <input
            id="pomelo-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={creating}
            className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-md flex items-center gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Generează Link Pomelo Pay</span>
          </button>
        </div>
      </form>

      {/* Lista Tranzacții Pomelo (2 sau 3 pe rând pe mobil) */}
      <div className="flex flex-col gap-2 mt-1">
        <span className="text-xs font-bold text-purple-200 uppercase tracking-wider">
          Tranzacții &amp; Link-uri Generate ({transactions.length})
        </span>

        {transactions.length === 0 ? (
          <div className="p-6 text-center text-xs text-purple-200 border border-dashed border-purple-900/40 rounded-xl">
            Niciun link de plată generat încă. Folosește formularul de mai sus pentru a emite o plată Pomelo.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="p-3.5 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-mono text-purple-200 font-semibold">{tx.reference}</span>
                    <h4 className="text-sm font-bold text-white truncate">{tx.description}</h4>
                    {!tx.paymentUrl && (
                      <p className="text-xs text-amber-200 mt-1">
                        {tx.recordLabel || "înregistrare internă, nu link de plată"}
                      </p>
                    )}
                    {tx.pomeloPaymentId && (
                      <p className="text-xs text-purple-200 font-mono mt-0.5 truncate">
                        ID Pomelo: {tx.pomeloPaymentId}
                      </p>
                    )}
                  </div>
                  <span className={`text-xs uppercase font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                    tx.status === "CONFIRMED"
                      ? "bg-emerald-950 text-emerald-200 border-emerald-500/30"
                      : "bg-amber-950 text-amber-200 border-amber-500/30"
                  }`}>
                    {tx.status}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-purple-900/30 flex-wrap">
                  <span className="text-base font-extrabold text-white">
                    {tx.amount.toFixed(2)} {tx.currency}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {tx.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const r = await fetch(`/api/integrations/pomelo/transactions/${tx.id}/confirm`, {
                              method: "POST",
                            });
                            const d = await r.json();
                            if (r.ok && d.ok) {
                              setTransactions((prev) =>
                                prev.map((item) => (item.id === tx.id ? d.transaction : item))
                              );
                            }
                          } catch {}
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                      >
                        Confirmă
                      </button>
                    )}
                    {tx.paymentUrl && (
                      <a
                        href={tx.paymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                      >
                        <span>Detalii</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
