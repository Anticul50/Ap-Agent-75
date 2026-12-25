import React, { useEffect, useState } from "react";
import {
  Megaphone,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Plus,
  Send,
  Loader2,
  ExternalLink,
  RefreshCw,
  FileText,
  Share2,
} from "lucide-react";

interface CampaignItem {
  id: string;
  title: string;
  platform: string;
  content: string;
  accessibilityChecks?: string[];
  status: string;
  createdAt: string;
  publishedAt?: string;
  publishedChannel?: string;
}

export function BusinessDisabilityMarketingPanel() {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [title, setTitle] = useState("Lansare Ediție Nouă - Business Disability Magazine");
  const [targetAudience, setTargetAudience] = useState("Companii, experți HR, antreprenori și comunitatea incluzivă din România");
  const [platform, setPlatform] = useState<"newsletter" | "social_media" | "press_release" | "partner_pitch">("newsletter");
  const [keyMessage, keySetMessage] = useState("Inovare, accesibilitate și bune practici în integrarea profesională a persoanelor cu dizabilități.");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [primaryColor, setPrimaryColor] = useState("#8b46ff");
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [contrastReport, setContrastReport] = useState<{
    foreground: string;
    background: string;
    ratio: number;
    aaNormal: boolean;
    aaLarge: boolean;
    aaaNormal: boolean;
    summary: string;
  } | null>(null);

  const checkContrast = async () => {
    setErrorMessage(null);
    try {
      const res = await fetch("/api/integrations/marketing/contrast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ foreground: primaryColor, background: backgroundColor }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Eroare calcul contrast.");
      setContrastReport(data.contrast);
    } catch (err: any) {
      setErrorMessage(err?.message || "Nu am putut calcula contrastul culorilor.");
    }
  };

  const fetchCampaigns = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/integrations/marketing/campaigns");
      const data = await res.json();
      if (data.ok) {
        setCampaigns(data.campaigns || []);
      }
    } catch {
      setErrorMessage("Nu s-au putut încărca campaniile de marketing.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchCampaigns();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !keyMessage.trim()) {
      setErrorMessage("Completați titlul și mesajul cheie.");
      return;
    }

    setGenerating(true);
    setErrorMessage(null);
    setSuccessNotice(null);

    try {
      const res = await fetch("/api/integrations/marketing/generate-campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          targetAudience: targetAudience.trim(),
          platform,
          keyMessage: keyMessage.trim(),
          primaryColor,
          backgroundColor,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Eroare la generarea campaniei.");
      }

      setSuccessNotice(data.message);
      setCampaigns((prev) => [data.campaign, ...prev]);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la generarea materialului de marketing.");
    } finally {
      setGenerating(false);
    }
  };

  const handlePublish = async (id: string, channel: "webhook" | "telegram" | "slack") => {
    setPublishingId(`${id}:${channel}`);
    setErrorMessage(null);
    setSuccessNotice(null);
    try {
      const res = await fetch(`/api/integrations/marketing/campaigns/${encodeURIComponent(id)}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Eroare la distribuția pe ${channel}.`);
      }
      setCampaigns((prev) => prev.map((c) => (c.id === id ? data.campaign : c)));
      setSuccessNotice(`Campania a fost publicată real pe canalul ${channel.toUpperCase()}.`);
    } catch (err: any) {
      setErrorMessage(err?.message || "Eroare la distribuția campaniei.");
    } finally {
      setPublishingId(null);
    }
  };

  return (
    <section
      aria-label="Business Disability Magazine & Marketing Automation"
      className="p-3 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>Pomelli &amp; Business Disability Marketing</span>
              <span className="text-xs uppercase font-mono px-2 py-0.5 rounded-full bg-purple-950 text-purple-200 border border-purple-800/50">
                Google Labs AI Agent
              </span>
            </h3>
            <p className="text-xs text-purple-100">
              Motor bazat pe Pomelli (Google Labs / DeepMind) cu audit WCAG, salvare persistentă și distribuție multi-canal.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchCampaigns}
          disabled={loading}
          className="min-h-[44px] px-3 rounded-xl border border-purple-800/50 bg-[#16122d] hover:bg-purple-950 text-xs text-purple-100 flex items-center gap-2 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Actualizează</span>
        </button>
      </div>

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

      {/* Calculator real de contrast WCAG 2.2 (Pomelli) */}
      <div className="p-4 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <span className="text-sm font-bold text-purple-200">
          Pomelli — Calculator real de contrast WCAG 2.2
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="flex flex-col gap-1">
            <label htmlFor="pomelli-fg" className="text-sm text-purple-200">Culoare text / brand</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Selector culoare text"
                value={/^#[0-9a-f]{6}$/i.test(primaryColor) ? primaryColor : "#8b46ff"}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-11 h-11 rounded-lg bg-transparent border border-purple-800"
              />
              <input
                id="pomelli-fg"
                type="text"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm font-mono text-white"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="pomelli-bg" className="text-sm text-purple-200">Culoare fundal</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Selector culoare fundal"
                value={/^#[0-9a-f]{6}$/i.test(backgroundColor) ? backgroundColor : "#ffffff"}
                onChange={(e) => setBackgroundColor(e.target.value)}
                className="w-11 h-11 rounded-lg bg-transparent border border-purple-800"
              />
              <input
                id="pomelli-bg"
                type="text"
                value={backgroundColor}
                onChange={(e) => setBackgroundColor(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 text-sm font-mono text-white"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void checkContrast()}
            className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold"
          >
            Calculează contrastul
          </button>
        </div>
        {contrastReport && (
          <div className="p-3 rounded-xl bg-[#0e0a1d] border border-purple-800/50 text-sm flex flex-col gap-1">
            <div className="font-bold text-white">
              Raport: {contrastReport.ratio}:1 — {contrastReport.summary}
            </div>
            <div className="text-purple-200/85">
              AA normal (≥4.5:1): {contrastReport.aaNormal ? "Trece" : "Nu trece"} · AA mare (≥3.0:1):{" "}
              {contrastReport.aaLarge ? "Trece" : "Nu trece"} · AAA normal (≥7.0:1):{" "}
              {contrastReport.aaaNormal ? "Trece" : "Nu trece"}
            </div>
          </div>
        )}
      </div>

      {/* Formular Generator Campanii */}
      <form onSubmit={handleGenerate} className="p-3.5 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-3">
        <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
          Generează Campanie / Articol / Newsletter nou
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="marketing-title" className="text-xs font-semibold text-purple-100">Titlu Campanie / Eveniment</label>
            <input
              id="marketing-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="marketing-platform" className="text-xs font-semibold text-purple-100">Canal / Platformă</label>
            <select
              id="marketing-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as any)}
              className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
            >
              <option value="newsletter">Newsletter BDM</option>
              <option value="social_media">Social Media (LinkedIn / Facebook)</option>
              <option value="press_release">Comunicat de Presă</option>
              <option value="partner_pitch">Pitch Parteneri / Sponsori</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="marketing-audience" className="text-xs font-semibold text-purple-100">Public Țintă</label>
          <input
            id="marketing-audience"
            type="text"
            value={targetAudience}
            onChange={(e) => setTargetAudience(e.target.value)}
            className="bg-[#1b1538] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="marketing-message" className="text-xs font-semibold text-purple-100">Mesaj Cheie &amp; Obiectiv</label>
          <textarea
            id="marketing-message"
            rows={2}
            value={keyMessage}
            onChange={(e) => keySetMessage(e.target.value)}
            className="bg-[#1b1538] border border-purple-900/60 rounded-xl p-3 text-xs sm:text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 resize-none"
            required
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={generating}
            className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-md flex items-center gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>Generează Material cu AP AI</span>
          </button>
        </div>
      </form>

      {/* Lista Campanii Generate */}
      <div className="flex flex-col gap-2 mt-1">
        <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
          Campanii &amp; Materiale Generate ({campaigns.length})
        </span>

        {campaigns.length === 0 ? (
          <div className="p-6 text-center text-xs text-purple-300/70 border border-dashed border-purple-900/40 rounded-xl">
            Niciun material generat încă. Folosește formularul de mai sus pentru a crea campanii pentru Business Disability Magazine.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {campaigns.map((c) => (
              <div
                key={c.id}
                className="p-4 bg-[#141029] border border-purple-900/40 rounded-xl flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-purple-400" />
                    <h4 className="text-sm font-bold text-white">{c.title}</h4>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs uppercase font-mono px-2 py-0.5 rounded-full bg-purple-950 text-purple-200 border border-purple-800/60">
                      {c.platform}
                    </span>
                    <span
                      className={`text-xs uppercase font-mono px-2 py-0.5 rounded-full border ${
                        c.status === "PUBLISHED"
                          ? "bg-emerald-950 text-emerald-200 border-emerald-500/40"
                          : "bg-slate-900 text-purple-200 border-purple-800/40"
                      }`}
                    >
                      {c.status === "PUBLISHED" && c.publishedChannel ? `PUBLICAT (${c.publishedChannel})` : c.status}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#0e0a1d] text-xs text-purple-100 font-sans whitespace-pre-wrap border border-purple-950">
                  {c.content}
                </div>
                {Array.isArray(c.accessibilityChecks) && c.accessibilityChecks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.accessibilityChecks.map((chk, idx) => (
                      <span
                        key={idx}
                        className="text-xs px-2 py-0.5 rounded-md bg-emerald-950/60 text-emerald-200 border border-emerald-700/40"
                      >
                        {chk}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-purple-900/30">
                  {(["webhook", "telegram", "slack"] as const).map((channel) => {
                    const busy = publishingId === `${c.id}:${channel}`;
                    return (
                      <button
                        key={channel}
                        type="button"
                        disabled={publishingId !== null}
                        onClick={() => handlePublish(c.id, channel)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#1b1538] hover:bg-purple-900/60 border border-purple-800/50 text-xs font-semibold text-purple-100 flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                      >
                        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3 text-pink-400" />}
                        <span>Distribuie {channel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
