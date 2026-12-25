import React, { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  AudioLines,
  BookmarkPlus,
  Cloud,
  Download,
  ExternalLink,
  FileAudio,
  FileDown,
  FileText,
  Gauge,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Play,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Youtube,
} from "lucide-react";
import { auth, signInWithGoogle, signOutFirebase } from "../../lib/firebase-client";
import type {
  AccessibleTtsResult,
  AccessibleVisualCardResult,
  AudioTranscriptionResult,
  BusinessArchiveCategory,
  BusinessArchiveRecord,
  GroundedResearchResult,
  ImageAltTextResult,
  PageSpeedAuditResult,
  YoutubeAnalysisResult,
  YoutubeSearchItem,
} from "./contracts";
import {
  deleteBusinessArchiveRecord,
  exportBusinessArchiveToCsv,
  listBusinessArchiveRecords,
  saveBusinessArchiveRecord,
} from "./business-archive-firestore";
import {
  downloadAccessibleReportHtml,
  printAccessibleReportPdf,
} from "./accessible-report-export";

type TabId = "research" | "youtube" | "studio" | "web_vitals" | "archive" | "master";

const API_BASE = "/api/integrations/google-expansion";
const MASTER_API_BASE = "/api/integrations/google-master";

const CATEGORY_LABELS: Record<BusinessArchiveCategory, string> = {
  factura: "Factură",
  audit_wcag: "Audit WCAG",
  licitatie: "Licitație",
  cercetare: "Cercetare Google",
  youtube: "YouTube",
  web_vitals: "Core Web Vitals",
  general: "General",
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Nu am putut citi fișierul selectat."));
    reader.readAsDataURL(file);
  });
}

function triggerDownload(filename: string, content: string | Blob, mimeType?: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function APGoogleExpansionPanel() {
  const [activeTab, setActiveTab] = useState<TabId>("research");
  const [notice, setNotice] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Firebase Auth & #6 Cloud Business Archive state
  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [archiveRecords, setArchiveRecords] = useState<BusinessArchiveRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveFilter, setArchiveFilter] = useState<BusinessArchiveCategory | "all">("all");
  const [newArcCategory, setNewArcCategory] = useState<BusinessArchiveCategory>("cercetare");
  const [newArcTitle, setNewArcTitle] = useState("");
  const [newArcSummary, setNewArcSummary] = useState("");
  const [newArcUrl, setNewArcUrl] = useState("");
  const [newArcAmount, setNewArcAmount] = useState("0");
  const [newArcScore, setNewArcScore] = useState("0");

  // #2 Grounded Research & URL Context state
  const [researchMode, setResearchMode] = useState<"google_search" | "url_context">("google_search");
  const [researchQuery, setResearchQuery] = useState("");
  const [researchDepth, setResearchDepth] = useState<"concis" | "detaliat" | "executiv">("detaliat");
  const [researchUrlsInput, setResearchUrlsInput] = useState("");
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchResult, setResearchResult] = useState<GroundedResearchResult | null>(null);

  // #3 YouTube Intelligence state
  const [ytUrl, setYtUrl] = useState("");
  const [ytFocus, setYtFocus] = useState("");
  const [ytLoading, setYtLoading] = useState(false);
  const [ytResult, setYtResult] = useState<YoutubeAnalysisResult | null>(null);
  const [ytChannelId, setYtChannelId] = useState("UC_x5XG1OV2P6uZZ5FSM9Ttw");
  const [ytFeedItems, setYtFeedItems] = useState<YoutubeSearchItem[]>([]);
  const [ytFeedLoading, setYtFeedLoading] = useState(false);
  const [ytSearchQ, setYtSearchQ] = useState("");
  const [ytSearchNote, setYtSearchNote] = useState("");

  // #4 Studio Multimodal Accesibil state
  const [ttsText, setTtsText] = useState(
    "Bun venit în AURA Studio Accesibil. Acest mesaj audio este generat gratuit în format WAV de înaltă claritate."
  );
  const [ttsVoice, setTtsVoice] = useState("Kore");
  const [ttsLang, setTtsLang] = useState("ro-RO");
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsResult, setTtsResult] = useState<AccessibleTtsResult | null>(null);

  const [transcribeLoading, setTranscribeLoading] = useState(false);
  const [transcribeResult, setTranscribeResult] = useState<AudioTranscriptionResult | null>(null);

  const [altContext, setAltContext] = useState("");
  const [altLoading, setAltLoading] = useState(false);
  const [altResult, setAltResult] = useState<ImageAltTextResult | null>(null);

  const [cardTopic, setCardTopic] = useState("Accesibilitate digitală WCAG 2.2 AA pentru IMM-uri din România");
  const [cardAudience, setCardAudience] = useState("Antreprenori și echipe digitale");
  const [cardTheme, setCardTheme] = useState<"obsidian_gold" | "deep_slate_emerald" | "ivory_navy">("obsidian_gold");
  const [cardLoading, setCardLoading] = useState(false);
  const [cardResult, setCardResult] = useState<AccessibleVisualCardResult | null>(null);

  // #5 PageSpeed Core Web Vitals + Search Console / GA4 state
  const [psiUrl, setPsiUrl] = useState("https://example.com");
  const [psiStrategy, setPsiStrategy] = useState<"mobile" | "desktop">("mobile");
  const [psiIncludeWcag, setPsiIncludeWcag] = useState(true);
  const [psiLoading, setPsiLoading] = useState(false);
  const [psiReport, setPsiReport] = useState<PageSpeedAuditResult | null>(null);
  const [gscSummary, setGscSummary] = useState<any>(null);
  const [ga4Summary, setGa4Summary] = useState<any>(null);

  // #7 Google Master 4-in-1 (Document AI, Cloud Vision, Address Validation, Custom Search)
  const [masterStatus, setMasterStatus] = useState<Record<string, any> | null>(null);
  const [docAiText, setDocAiText] = useState("");
  const [docAiHint, setDocAiHint] = useState("Extrage entitățile principale, sumele, datele și rezumatul structurat.");
  const [docAiLoading, setDocAiLoading] = useState(false);
  const [docAiResult, setDocAiResult] = useState<{
    provider: string;
    documentType: string;
    pagesCount: number;
    tablesCount: number;
    summary: string;
    text: string;
    entities: Array<{ type: string; mentionText: string; confidence: number | null }>;
    modelUsed?: string;
    confidenceAvailable?: boolean;
    tablesSummary: string;
  } | null>(null);

  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<{ text: string; labels: string[] } | null>(null);

  const [addrInput, setAddrInput] = useState("");
  const [addrLoading, setAddrLoading] = useState(false);
  const [addrResult, setAddrResult] = useState<{ valid: boolean; formattedAddress: string; verdict: Record<string, any> } | null>(null);

  const [csQuery, setCsQuery] = useState("");
  const [csLoading, setCsLoading] = useState(false);
  const [csItems, setCsItems] = useState<Array<{ title: string; link: string; snippet: string }>>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
    });
    return () => unsub();
  }, []);

  const loadArchive = async (cat: BusinessArchiveCategory | "all" = archiveFilter) => {
    if (!auth.currentUser) return;
    setArchiveLoading(true);
    setErrorMsg("");
    try {
      const items = await listBusinessArchiveRecords(cat);
      setArchiveRecords(items);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut încărca Arhiva Business din Cloud.");
    } finally {
      setArchiveLoading(false);
    }
  };

  useEffect(() => {
    if (fbUser && activeTab === "archive") {
      void loadArchive(archiveFilter);
    }
  }, [fbUser, activeTab, archiveFilter]);

  useEffect(() => {
    if (activeTab === "master" && !masterStatus) {
      fetch(`${MASTER_API_BASE}/status`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.services) setMasterStatus(d.services);
        })
        .catch(() => {});
    }
  }, [activeTab, masterStatus]);

  const ttsAudioDataUrl = useMemo(() => {
    if (!ttsResult?.audioBase64) return "";
    return `data:audio/wav;base64,${ttsResult.audioBase64}`;
  }, [ttsResult]);

  const cardPreviewDataUrl = useMemo(() => {
    if (!cardResult?.svgMarkup) return "";
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardResult.svgMarkup)}`;
  }, [cardResult]);

  const flashNotice = (msg: string) => {
    setErrorMsg("");
    setNotice(msg);
  };

  const saveToWorkspace = async (payload: {
    title: string;
    heading?: string;
    summary: string;
    details: string;
    tags: string[];
    createTaskTitle?: string;
  }) => {
    setErrorMsg("");
    try {
      const resp = await fetch(`${API_BASE}/save-workspace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Salvarea în Knowledge Workspace a eșuat.");
      flashNotice(`Salvat în Knowledge Workspace: „${payload.title}”.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la salvarea în Knowledge Workspace.");
    }
  };

  const quickSaveToCloudArchive = async (input: {
    category: BusinessArchiveCategory;
    title: string;
    summary: string;
    sourceUrl?: string;
    tags?: string[];
    score?: number;
    amountEur?: number;
  }) => {
    setErrorMsg("");
    if (!auth.currentUser) {
      setErrorMsg("Conectează-te mai întâi cu Google în tabul „6. Arhivă Cloud” pentru a salva în baza cloud.");
      return;
    }
    try {
      const saved = await saveBusinessArchiveRecord(input);
      setArchiveRecords((prev) => [saved, ...prev.filter((r) => r.recordId !== saved.recordId)]);
      flashNotice(`Arhivat în Cloud Firestore: „${saved.title}”.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut salva în Arhiva Cloud.");
    }
  };

  // ───────── #2 Handlers ─────────
  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setNotice("");
    setResearchLoading(true);
    try {
      const endpoint =
        researchMode === "google_search"
          ? `${API_BASE}/research/grounded`
          : `${API_BASE}/research/url-context`;
      const body =
        researchMode === "google_search"
          ? { query: researchQuery, depth: researchDepth }
          : {
              urls: researchUrlsInput
                .split(/[\n,]+/)
                .map((s) => s.trim())
                .filter(Boolean),
              question: researchQuery,
            };
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Cercetarea a eșuat.");
      setResearchResult(data.result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la cercetarea Google.");
    } finally {
      setResearchLoading(false);
    }
  };

  // ───────── #3 Handlers ─────────
  const handleAnalyzeYoutube = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setNotice("");
    setYtLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/youtube/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: ytUrl, focusQuestion: ytFocus }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Analiza YouTube a eșuat.");
      setYtResult(data.result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut analiza videoclipul YouTube.");
    } finally {
      setYtLoading(false);
    }
  };

  const handleLoadYoutubeRss = async () => {
    setErrorMsg("");
    setYtSearchNote("");
    setYtFeedLoading(true);
    try {
      const resp = await fetch(
        `${API_BASE}/youtube/channel-rss?channelId=${encodeURIComponent(ytChannelId.trim())}`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Nu am putut citi feed-ul canalului.");
      setYtFeedItems(data.items || []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la încărcarea feed-ului YouTube RSS.");
    } finally {
      setYtFeedLoading(false);
    }
  };

  const handleSearchYoutubeApi = async () => {
    setErrorMsg("");
    setYtSearchNote("");
    setYtFeedLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/youtube/search?q=${encodeURIComponent(ytSearchQ.trim())}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Căutarea YouTube a eșuat.");
      if (!data.configured) {
        setYtSearchNote(data.note || "YOUTUBE_API_KEY nu este configurată pe server.");
      } else {
        setYtFeedItems(data.items || []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la căutarea YouTube API.");
    } finally {
      setYtFeedLoading(false);
    }
  };

  // ───────── #4 Handlers ─────────
  const handleGenerateTts = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setTtsLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/media/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: ttsText, voice: ttsVoice, language: ttsLang }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Generarea audio a eșuat.");
      setTtsResult(data.result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la sinteza vocală TTS.");
    } finally {
      setTtsLoading(false);
    }
  };

  const handleTranscribeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setTranscribeLoading(true);
    try {
      const base64Audio = await readFileAsBase64(file);
      const resp = await fetch(`${API_BASE}/media/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Audio,
          mimeType: file.type || "audio/wav",
          languageHint: "ro-RO",
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Transcrierea audio a eșuat.");
      setTranscribeResult(data.result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut transcrie fișierul audio.");
    } finally {
      setTranscribeLoading(false);
    }
  };

  const handleImageAltUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setAltLoading(true);
    try {
      const base64Image = await readFileAsBase64(file);
      const resp = await fetch(`${API_BASE}/media/alt-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Image,
          mimeType: file.type || "image/png",
          contextHint: altContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Analiza imaginii a eșuat.");
      setAltResult(data.result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut genera descrierea accesibilă.");
    } finally {
      setAltLoading(false);
    }
  };

  const handleGenerateVisualCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setCardLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/media/visual-card`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: cardTopic, audience: cardAudience, theme: cardTheme }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Generarea cardului vizual a eșuat.");
      setCardResult(data.result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut genera cardul accesibil.");
    } finally {
      setCardLoading(false);
    }
  };

  // ───────── #5 Handlers ─────────
  const handleRunPageSpeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setPsiLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/web-vitals/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: psiUrl,
          strategy: psiStrategy,
          includeWcagCorrelation: psiIncludeWcag,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Auditul PageSpeed Insights a eșuat.");
      setPsiReport(data.report);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la auditul Core Web Vitals.");
    } finally {
      setPsiLoading(false);
    }
  };

  const handleLoadOptionalAnalytics = async () => {
    setErrorMsg("");
    try {
      const [gscResp, ga4Resp] = await Promise.all([
        fetch(`${API_BASE}/web-vitals/search-console`).then((r) => r.json()),
        fetch(`${API_BASE}/web-vitals/ga4`).then((r) => r.json()),
      ]);
      setGscSummary(gscResp);
      setGa4Summary(ga4Resp);
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut verifica Search Console / GA4.");
    }
  };

  // ───────── #6 Handlers ─────────
  const handleAddArchiveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      const saved = await saveBusinessArchiveRecord({
        category: newArcCategory,
        title: newArcTitle,
        summary: newArcSummary,
        sourceUrl: newArcUrl,
        score: Number(newArcScore) || 0,
        amountEur: Number(newArcAmount) || 0,
        tags: [newArcCategory, "aura-cloud"],
      });
      setArchiveRecords((prev) => [saved, ...prev]);
      setNewArcTitle("");
      setNewArcSummary("");
      setNewArcUrl("");
      setNewArcAmount("0");
      setNewArcScore("0");
      flashNotice(`Înregistrarea „${saved.title}” a fost salvată în Arhiva Business Cloud.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Salvarea în Arhiva Cloud a eșuat.");
    }
  };

  const handleDeleteArchive = async (recordId: string) => {
    setErrorMsg("");
    try {
      await deleteBusinessArchiveRecord(recordId);
      setArchiveRecords((prev) => prev.filter((r) => r.recordId !== recordId));
      flashNotice("Înregistrarea a fost ștearsă din Arhiva Cloud.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Ștergerea a eșuat.");
    }
  };

  // ───────── #7 Google Master 4-in-1 Handlers ─────────
  const runDocumentAi = async (payload: { base64Content?: string; mimeType?: string; text?: string; hint?: string }) => {
    setErrorMsg("");
    setDocAiLoading(true);
    try {
      const resp = await fetch(`${MASTER_API_BASE}/document-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Procesarea Document AI a eșuat.");
      setDocAiResult(data);
      flashNotice(`Document procesat prin ${data.provider || "Document AI"}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la procesarea Document AI.");
    } finally {
      setDocAiLoading(false);
    }
  };

  const handleDocumentAiFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64Content = await readFileAsBase64(file);
      await runDocumentAi({
        base64Content,
        mimeType: file.type || "application/pdf",
        hint: docAiHint,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Nu am putut citi fișierul pentru Document AI.");
    } finally {
      e.target.value = "";
    }
  };

  const handleCloudVisionFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setVisionLoading(true);
    try {
      const image = await readFileAsBase64(file);
      const resp = await fetch(`${MASTER_API_BASE}/cloud-vision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Cloud Vision API a eșuat.");
      setVisionResult({ text: String(data.text || ""), labels: Array.isArray(data.labels) ? data.labels : [] });
      flashNotice("Analiză Google Cloud Vision finalizată.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la Cloud Vision API.");
    } finally {
      setVisionLoading(false);
      e.target.value = "";
    }
  };

  const handleValidateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setAddrLoading(true);
    try {
      const resp = await fetch(`${MASTER_API_BASE}/address-validation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: addrInput }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Validarea adresei a eșuat.");
      setAddrResult(data);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la Address Validation API.");
    } finally {
      setAddrLoading(false);
    }
  };

  const handleCustomSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setCsLoading(true);
    try {
      const resp = await fetch(`${MASTER_API_BASE}/custom-search?q=${encodeURIComponent(csQuery)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Căutarea Custom Search a eșuat.");
      setCsItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Eroare la Google Custom Search API.");
    } finally {
      setCsLoading(false);
    }
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "research", label: "2. Cercetare Google", icon: <Search className="w-4 h-4" aria-hidden="true" /> },
    { id: "youtube", label: "3. YouTube", icon: <Youtube className="w-4 h-4" aria-hidden="true" /> },
    { id: "studio", label: "4. Studio Accesibil", icon: <AudioLines className="w-4 h-4" aria-hidden="true" /> },
    { id: "web_vitals", label: "5. Web Vitals & SEO", icon: <Gauge className="w-4 h-4" aria-hidden="true" /> },
    { id: "archive", label: "6. Arhivă Cloud", icon: <Cloud className="w-4 h-4" aria-hidden="true" /> },
    { id: "master", label: "7. Cloud Master 4-în-1", icon: <Layers className="w-4 h-4" aria-hidden="true" /> },
  ];

  return (
    <section
      aria-label="Extensie Google 2-6"
      className="bg-[#120f24] border border-purple-900/50 rounded-2xl p-5 flex flex-col gap-5"
    >
      <header className="flex flex-col gap-1 border-b border-purple-900/40 pb-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
            <h3 className="text-base font-bold text-white">
              Suita Google Expansion (Integrările 2 – 6)
            </h3>
          </div>
          <span className="text-xs font-medium text-emerald-300 tabular-nums">
            Costul AI intră în plafonul tău · AccessPower WCAG 2.2 AA
          </span>
        </div>
        <p className="text-xs text-purple-200/80">
          Cercetare Google cu surse verificabile, analiză YouTube, studio audio și vizual accesibil, audit live Core Web Vitals și Arhivă Business sincronizată în Cloud.
        </p>
      </header>

      {/* Accessible tablist */}
      <div role="tablist" aria-label="Module Google Expansion" className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setActiveTab(tab.id);
                setErrorMsg("");
              }}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                selected
                  ? "bg-purple-600 border-purple-400 text-white"
                  : "bg-[#181330] border-purple-900/60 text-purple-100 hover:bg-purple-950/60"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs"
        >
          {notice}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs"
        >
          {errorMsg}
        </div>
      )}

      {/* ═══════════════ TAB 2: GROUNDED RESEARCH & URL CONTEXT ═══════════════ */}
      {activeTab === "research" && (
        <div role="tabpanel" className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setResearchMode("google_search")}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border ${
                researchMode === "google_search"
                  ? "bg-indigo-600 border-indigo-400 text-white"
                  : "bg-[#181330] border-purple-900/60 text-purple-200"
              }`}
            >
              Căutare pe internet (cu surse)
            </button>
            <button
              type="button"
              onClick={() => setResearchMode("url_context")}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border ${
                researchMode === "url_context"
                  ? "bg-indigo-600 border-indigo-400 text-white"
                  : "bg-[#181330] border-purple-900/60 text-purple-200"
              }`}
            >
              Analiză de pagini web
            </button>
          </div>

          <form onSubmit={handleRunResearch} className="flex flex-col gap-3">
            {researchMode === "url_context" && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ge-research-urls" className="text-xs font-semibold text-purple-100">
                  Adrese HTTPS publice de analizat (1–4 linkuri, câte unul pe linie)
                </label>
                <textarea
                  id="ge-research-urls"
                  rows={3}
                  value={researchUrlsInput}
                  onChange={(e) => setResearchUrlsInput(e.target.value)}
                  placeholder="https://example.com&#10;https://eur-lex.europa.eu/..."
                  className="bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-amber-400"
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="ge-research-query" className="text-xs font-semibold text-purple-100">
                {researchMode === "google_search"
                  ? "Întrebare sau subiect de cercetare web"
                  : "Ce dorești să extragi din paginile de mai sus"}
              </label>
              <textarea
                id="ge-research-query"
                rows={2}
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Ex: Care sunt cerințele cheie ale European Accessibility Act aplicabile în România?"
                className="bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-amber-400"
              />
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              {researchMode === "google_search" ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="ge-research-depth" className="text-xs text-purple-200">
                    Format raport:
                  </label>
                  <select
                    id="ge-research-depth"
                    value={researchDepth}
                    onChange={(e) => setResearchDepth(e.target.value as any)}
                    className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
                  >
                    <option value="concis">Concis (4–6 puncte)</option>
                    <option value="detaliat">Detaliat structurat</option>
                    <option value="executiv">Raport Executiv</option>
                  </select>
                </div>
              ) : (
                <span className="text-xs text-purple-300/80">Doar adrese publice HTTPS verificate.</span>
              )}

              <button
                type="submit"
                disabled={researchLoading}
                className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                {researchLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Globe className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{researchLoading ? "Cercetez live..." : "Rulează cercetarea"}</span>
              </button>
            </div>
          </form>

          {researchResult && (
            <article className="bg-[#181330] border border-purple-800/50 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap border-b border-purple-900/50 pb-2.5">
                <h4 className="text-sm font-bold text-white">Rezultat Cercetare ({researchResult.mode})</h4>
                <span className="text-xs text-purple-300 tabular-nums">
                  {researchResult.citations.length} surse · {researchResult.latencyMs} ms
                </span>
              </div>

              <div className="text-sm text-purple-50 whitespace-pre-wrap leading-relaxed">
                {researchResult.answer}
              </div>

              {researchResult.citations.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-purple-900/40">
                  <p className="text-xs font-semibold text-purple-200">Surse citate:</p>
                  <ul className="flex flex-col gap-1">
                    {researchResult.citations.map((c) => (
                      <li key={c.url}>
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-amber-300 hover:text-amber-200 underline inline-flex items-center gap-1.5 min-h-[44px]"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {c.title} ({c.domain})
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    saveToWorkspace({
                      title: `Cercetare Google: ${researchResult.query.slice(0, 80)}`,
                      summary: researchResult.answer.slice(0, 400),
                      details:
                        researchResult.answer +
                        "\n\nSurse:\n" +
                        researchResult.citations.map((c) => `- ${c.title}: ${c.url}`).join("\n"),
                      tags: ["google-search", "cercetare"],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Salvează în Knowledge Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    quickSaveToCloudArchive({
                      category: "cercetare",
                      title: researchResult.query.slice(0, 140),
                      summary: researchResult.answer.slice(0, 1500),
                      sourceUrl: researchResult.citations[0]?.url || "",
                      tags: ["google-search", researchResult.mode],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-emerald-600/60 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/50 flex items-center gap-2"
                >
                  <Cloud className="w-4 h-4" aria-hidden="true" />
                  <span>Salvează în Arhiva Cloud</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadAccessibleReportHtml(`cercetare-${researchResult.query.slice(0, 36)}`, {
                      reportType: "Raport Cercetare Google",
                      title: researchResult.query,
                      subtitle: `Mod: ${researchResult.mode} · ${researchResult.citations.length} surse verificabile`,
                      sourceUrl: researchResult.citations[0]?.url,
                      sections: [{ heading: "Sinteză cercetare", paragraphs: [researchResult.answer] }],
                      links: researchResult.citations.map((c) => ({ title: `${c.title} (${c.domain})`, url: c.url })),
                    });
                    flashNotice("Raportul accesibil HTML a fost descărcat.");
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-amber-500/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 flex items-center gap-2"
                >
                  <FileDown className="w-4 h-4" aria-hidden="true" />
                  <span>Raport HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printAccessibleReportPdf({
                      reportType: "Raport Cercetare Google",
                      title: researchResult.query,
                      subtitle: `Mod: ${researchResult.mode} · ${researchResult.citations.length} surse verificabile`,
                      sourceUrl: researchResult.citations[0]?.url,
                      sections: [{ heading: "Sinteză cercetare", paragraphs: [researchResult.answer] }],
                      links: researchResult.citations.map((c) => ({ title: `${c.title} (${c.domain})`, url: c.url })),
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>Tipărește / PDF</span>
                </button>
              </div>
            </article>
          )}
        </div>
      )}

      {/* ═══════════════ TAB 3: YOUTUBE DATA & VIDEO INTELLIGENCE ═══════════════ */}
      {activeTab === "youtube" && (
        <div role="tabpanel" className="flex flex-col gap-5">
          <form onSubmit={handleAnalyzeYoutube} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ge-yt-url" className="text-xs font-semibold text-purple-100">
                  Link videoclip YouTube (watch, youtu.be, shorts)
                </label>
                <input
                  id="ge-yt-url"
                  type="text"
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-sm text-white"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ge-yt-focus" className="text-xs font-semibold text-purple-100">
                  Întrebare focus (opțional)
                </label>
                <input
                  id="ge-yt-focus"
                  type="text"
                  value={ytFocus}
                  onChange={(e) => setYtFocus(e.target.value)}
                  placeholder="Ex: Ce pași practici sunt recomandați?"
                  className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-sm text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={ytLoading}
              className="min-h-[44px] self-start px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              {ytLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{ytLoading ? "Analizez videoclipul..." : "Analizează videoclip YouTube"}</span>
            </button>
          </form>

          {ytResult && (
            <article className="bg-[#181330] border border-purple-800/50 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-start gap-4 flex-wrap sm:flex-nowrap">
                <img
                  src={ytResult.metadata.thumbnailUrl}
                  alt={`Miniatură YouTube: ${ytResult.metadata.title}`}
                  className="w-44 h-24 object-cover rounded-lg border border-purple-900/60 shrink-0"
                />
                <div className="flex flex-col gap-1 min-w-0">
                  <h4 className="text-sm font-bold text-white">{ytResult.metadata.title}</h4>
                  <p className="text-xs text-purple-300">Canal: {ytResult.metadata.authorName}</p>
                  <a
                    href={ytResult.metadata.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-amber-300 hover:underline inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Deschide pe YouTube</span>
                  </a>
                </div>
              </div>

              <p className="text-xs text-purple-300">{ytResult.coverage}</p>
              <p className="text-sm text-purple-50 leading-relaxed">{ytResult.summary}</p>

              {ytResult.keyTakeaways.length > 0 && (
                <div>
                  <h5 className="text-xs font-bold text-purple-200 mb-1">Idei principale</h5>
                  <ul className="list-disc pl-5 text-xs text-purple-100 space-y-1">
                    {ytResult.keyTakeaways.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {ytResult.chapters.length > 0 && (
                <div>
                  <h5 className="text-xs font-bold text-purple-200 mb-1">Structură / Teme abordate</h5>
                  <ul className="space-y-1 text-xs text-purple-100">
                    {ytResult.chapters.map((c, i) => (
                      <li key={i}>
                        <strong className="text-white">{c.label}:</strong> {c.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {ytResult.actionItems.length > 0 && (
                <div>
                  <h5 className="text-xs font-bold text-emerald-300 mb-1">Acțiuni recomandate</h5>
                  <ul className="list-disc pl-5 text-xs text-emerald-100 space-y-1">
                    {ytResult.actionItems.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-purple-900/40">
                <button
                  type="button"
                  onClick={() =>
                    saveToWorkspace({
                      title: `YouTube: ${ytResult.metadata.title}`,
                      heading: `${ytResult.metadata.authorName} · ${ytResult.metadata.url}`,
                      summary: ytResult.summary,
                      details: [
                        ytResult.summary,
                        "",
                        "Idei cheie:",
                        ...ytResult.keyTakeaways.map((x) => `- ${x}`),
                        "",
                        "Acțiuni:",
                        ...ytResult.actionItems.map((x) => `- ${x}`),
                      ].join("\n"),
                      tags: ["youtube", "video-brief"],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Salvează în Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    quickSaveToCloudArchive({
                      category: "youtube",
                      title: ytResult.metadata.title,
                      summary: ytResult.summary.slice(0, 1500),
                      sourceUrl: ytResult.metadata.url,
                      tags: ["youtube", ytResult.metadata.authorName.slice(0, 30)],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-emerald-600/60 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/50 flex items-center gap-2"
                >
                  <Cloud className="w-4 h-4" aria-hidden="true" />
                  <span>Salvează în Arhiva Cloud</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadAccessibleReportHtml(`youtube-${ytResult.metadata.videoId}`, {
                      reportType: "Sinteză Video YouTube",
                      title: ytResult.metadata.title,
                      subtitle: `Canal: ${ytResult.metadata.authorName}`,
                      sourceUrl: ytResult.metadata.url,
                      sections: [
                        { heading: "Rezumat executiv", paragraphs: [ytResult.summary] },
                        ...(ytResult.keyTakeaways.length > 0
                          ? [{ heading: "Idei principale", bullets: ytResult.keyTakeaways }]
                          : []),
                        ...(ytResult.chapters.length > 0
                          ? [{ heading: "Structură / Teme abordate", bullets: ytResult.chapters.map((c) => `${c.label}: ${c.detail}`) }]
                          : []),
                        ...(ytResult.actionItems.length > 0
                          ? [{ heading: "Acțiuni recomandate", bullets: ytResult.actionItems }]
                          : []),
                      ],
                      links: [{ title: ytResult.metadata.title, url: ytResult.metadata.url }],
                    });
                    flashNotice("Raportul accesibil HTML pentru videoclip a fost descărcat.");
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-amber-500/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 flex items-center gap-2"
                >
                  <FileDown className="w-4 h-4" aria-hidden="true" />
                  <span>Raport HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printAccessibleReportPdf({
                      reportType: "Sinteză Video YouTube",
                      title: ytResult.metadata.title,
                      subtitle: `Canal: ${ytResult.metadata.authorName}`,
                      sourceUrl: ytResult.metadata.url,
                      sections: [
                        { heading: "Rezumat executiv", paragraphs: [ytResult.summary] },
                        ...(ytResult.keyTakeaways.length > 0
                          ? [{ heading: "Idei principale", bullets: ytResult.keyTakeaways }]
                          : []),
                        ...(ytResult.actionItems.length > 0
                          ? [{ heading: "Acțiuni recomandate", bullets: ytResult.actionItems }]
                          : []),
                      ],
                      links: [{ title: ytResult.metadata.title, url: ytResult.metadata.url }],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>Tipărește / PDF</span>
                </button>
              </div>
            </article>
          )}

          {/* Zero-key Channel RSS + Optional Data API v3 Search */}
          <div className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
            <h4 className="text-xs font-bold text-white uppercase tracking-wide">
              Monitor Canal YouTube (RSS 0 chei) &amp; Căutare API v3 (opțională)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="ID canal YouTube pentru feed RSS"
                  value={ytChannelId}
                  onChange={(e) => setYtChannelId(e.target.value)}
                  placeholder="UC_x5XG1OV2P6uZZ5FSM9Ttw"
                  className="flex-1 min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleLoadYoutubeRss}
                  disabled={ytFeedLoading}
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 shrink-0"
                >
                  Încarcă RSS
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Căutare YouTube Data API v3"
                  value={ytSearchQ}
                  onChange={(e) => setYtSearchQ(e.target.value)}
                  placeholder="Caută după cuvinte cheie (necesită YOUTUBE_API_KEY)"
                  className="flex-1 min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleSearchYoutubeApi}
                  disabled={ytFeedLoading}
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 shrink-0"
                >
                  Caută API
                </button>
              </div>
            </div>

            {ytSearchNote && <p className="text-xs text-amber-200">{ytSearchNote}</p>}

            {ytFeedItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {ytFeedItems.map((item) => (
                  <div
                    key={item.videoId}
                    className="p-2.5 rounded-xl bg-[#181330] border border-purple-900/50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                      <p className="text-xs text-purple-300/80 truncate">{item.channelTitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setYtUrl(item.url)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-purple-700/60 text-xs text-amber-300 hover:bg-purple-950/60 shrink-0"
                    >
                      Preia
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════ TAB 4: STUDIO MULTIMODAL ACCESIBIL ═══════════════ */}
      {activeTab === "studio" && (
        <div role="tabpanel" className="flex flex-col gap-5">
          {/* 4A. Accessible TTS WAV */}
          <form
            onSubmit={handleGenerateTts}
            className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2">
              <AudioLines className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">Sinteză Vocală Accesibilă (WAV · Gratuit)</h4>
            </div>
            <textarea
              aria-label="Text pentru conversie vocală WAV"
              rows={2}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              className="bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 py-2.5 text-sm text-white"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Voce TTS"
                value={ttsVoice}
                onChange={(e) => setTtsVoice(e.target.value)}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
              >
                {["Kore", "Aoede", "Puck", "Charon", "Fenrir", "Leda", "Zephyr"].map((v) => (
                  <option key={v} value={v}>
                    Voce: {v}
                  </option>
                ))}
              </select>
              <select
                aria-label="Limbă TTS"
                value={ttsLang}
                onChange={(e) => setTtsLang(e.target.value)}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
              >
                <option value="ro-RO">Română (ro-RO)</option>
                <option value="en-US">Engleză (en-US)</option>
              </select>
              <button
                type="submit"
                disabled={ttsLoading}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                {ttsLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{ttsLoading ? "Generez WAV..." : "Generează Audio WAV"}</span>
              </button>
            </div>
            {ttsResult && ttsAudioDataUrl && (
              <div className="flex flex-col gap-2 pt-2 border-t border-purple-900/40">
                <audio controls src={ttsAudioDataUrl} className="w-full" />
                <div className="flex items-center justify-between text-xs text-purple-200">
                  <span className="tabular-nums">
                    Voce {ttsResult.voice} · {Math.round(ttsResult.byteLength / 1024)} KB WAV
                  </span>
                  <a
                    href={ttsAudioDataUrl}
                    download={`aura-voce-${ttsResult.voice.toLowerCase()}.wav`}
                    className="min-h-[44px] inline-flex items-center gap-1.5 text-amber-300 hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Descarcă WAV</span>
                  </a>
                </div>
              </div>
            )}
          </form>

          {/* 4B + 4C. Audio Transcription + Image Alt-Text side-by-side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <FileAudio className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <h4 className="text-sm font-bold text-white">Transcriere Audio (WAV / MP3 / M4A)</h4>
              </div>
              <label className="min-h-[44px] px-4 rounded-xl border border-dashed border-purple-700/70 bg-[#181330] text-xs text-purple-100 flex items-center justify-center cursor-pointer hover:bg-purple-950/50">
                <span>{transcribeLoading ? "Transcriu audio..." : "Alege fișier audio (max 7 MB)"}</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleTranscribeUpload}
                  disabled={transcribeLoading}
                  className="sr-only"
                />
              </label>
              {transcribeResult && (
                <div className="p-3 rounded-xl bg-[#181330] border border-purple-900/50 text-xs text-purple-50 whitespace-pre-wrap">
                  {transcribeResult.transcript}
                </div>
              )}
            </div>

            <div className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <h4 className="text-sm font-bold text-white">Generator Alt-Text WCAG pentru Imagini</h4>
              </div>
              <input
                type="text"
                aria-label="Context imagine (opțional)"
                value={altContext}
                onChange={(e) => setAltContext(e.target.value)}
                placeholder="Context opțional (ex: captură pagină produs)"
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
              />
              <label className="min-h-[44px] px-4 rounded-xl border border-dashed border-purple-700/70 bg-[#181330] text-xs text-purple-100 flex items-center justify-center cursor-pointer hover:bg-purple-950/50">
                <span>{altLoading ? "Analizez imaginea..." : "Încarcă imagine PNG / JPG / WebP"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleImageAltUpload}
                  disabled={altLoading}
                  className="sr-only"
                />
              </label>
              {altResult && (
                <div className="p-3 rounded-xl bg-[#181330] border border-purple-900/50 text-xs text-purple-100 flex flex-col gap-2">
                  <p>
                    <strong className="text-amber-300">alt=&quot;{altResult.shortAlt}&quot;</strong>
                  </p>
                  <p className="text-purple-100">{altResult.extendedDescription}</p>
                  {altResult.accessibilityTips.length > 0 && (
                    <ul className="list-disc pl-4 text-emerald-200 space-y-0.5">
                      {altResult.accessibilityTips.map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4D. Accessible Visual Presentation Card (WCAG SVG) */}
          <form
            onSubmit={handleGenerateVisualCard}
            className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-300" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">
                Card Vizual Accesibil WCAG 2.2 AA (.svg cu &lt;title&gt; și &lt;desc&gt;)
              </h4>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                aria-label="Tema cardului vizual"
                value={cardTopic}
                onChange={(e) => setCardTopic(e.target.value)}
                placeholder="Tema prezentării..."
                className="md:col-span-2 min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-xs text-white"
              />
              <select
                aria-label="Paletă contrast AAA"
                value={cardTheme}
                onChange={(e) => setCardTheme(e.target.value as any)}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
              >
                <option value="obsidian_gold">Obsidian &amp; Gold (AAA)</option>
                <option value="deep_slate_emerald">Deep Slate &amp; Emerald (AAA)</option>
                <option value="ivory_navy">Ivory &amp; Navy Light (AAA)</option>
              </select>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <input
                type="text"
                aria-label="Public țintă"
                value={cardAudience}
                onChange={(e) => setCardAudience(e.target.value)}
                placeholder="Public țintă..."
                className="flex-1 min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-xs text-white"
              />
              <button
                type="submit"
                disabled={cardLoading}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                {cardLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{cardLoading ? "Generez card..." : "Generează Card SVG Accesibil"}</span>
              </button>
            </div>

            {cardResult && cardPreviewDataUrl && (
              <div className="flex flex-col gap-3 pt-2 border-t border-purple-900/40">
                <img
                  src={cardPreviewDataUrl}
                  alt={cardResult.altText}
                  className="w-full rounded-xl border border-purple-800/50"
                />
                <p className="text-xs text-purple-200">
                  <strong className="text-white">Text alternativ WCAG:</strong> {cardResult.altText}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(`${cardResult.id}.svg`, cardResult.svgMarkup, "image/svg+xml;charset=utf-8")
                  }
                  className="min-h-[44px] self-start px-4 rounded-xl border border-purple-700/70 text-xs font-semibold text-amber-300 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Descarcă SVG Accesibil</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* ═══════════════ TAB 5: PAGESPEED CORE WEB VITALS + GSC / GA4 ═══════════════ */}
      {activeTab === "web_vitals" && (
        <div role="tabpanel" className="flex flex-col gap-4">
          <form onSubmit={handleRunPageSpeed} className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2.5">
              <input
                type="url"
                aria-label="Adresă HTTPS publică pentru audit PageSpeed"
                value={psiUrl}
                onChange={(e) => setPsiUrl(e.target.value)}
                placeholder="https://example.com"
                className="flex-1 min-w-[220px] min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-sm text-white"
              />
              <select
                aria-label="Dispozitiv testat"
                value={psiStrategy}
                onChange={(e) => setPsiStrategy(e.target.value as any)}
                className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
              >
                <option value="mobile">Mobile</option>
                <option value="desktop">Desktop</option>
              </select>
              <button
                type="submit"
                disabled={psiLoading}
                className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                {psiLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Gauge className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{psiLoading ? "Măsor Core Web Vitals..." : "Rulează Audit PageSpeed"}</span>
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-purple-200 cursor-pointer">
              <input
                type="checkbox"
                checked={psiIncludeWcag}
                onChange={(e) => setPsiIncludeWcag(e.target.checked)}
                className="w-4 h-4 accent-purple-500"
              />
              <span>Corelează rezultatul cu Auditorul AURA WCAG 2.2 AA</span>
            </label>
          </form>

          {psiReport && (
            <article className="bg-[#181330] border border-purple-800/50 rounded-xl p-4 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-bold text-white">{psiReport.finalUrl}</h4>
                  <p className="text-xs text-purple-300">
                    Strategie: {psiReport.strategy.toUpperCase()}
                    {psiReport.wcagCorrelationScore !== null && psiReport.wcagCorrelationScore !== undefined
                      ? ` · Corelație WCAG AURA: ${psiReport.wcagCorrelationScore}/100 (${psiReport.wcagCorrelationGrade})`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    ["Performanță", psiReport.scores.performance],
                    ["Accesibilitate", psiReport.scores.accessibility],
                    ["Bune Practici", psiReport.scores.bestPractices],
                    ["SEO", psiReport.scores.seo],
                  ] as const
                ).map(([label, score]) => (
                  <div
                    key={label}
                    className="p-3 rounded-xl bg-[#120f24] border border-purple-900/50 flex flex-col gap-1"
                  >
                    <span className="text-xs text-purple-300">{label}</span>
                    <span className="text-2xl font-bold text-white tabular-nums">
                      {score !== null ? `${score}` : "—"}
                      <span className="text-xs font-normal text-purple-400">/100</span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {psiReport.vitals.map((v) => (
                  <div key={v.id} className="p-3 rounded-xl bg-[#120f24] border border-purple-900/40">
                    <p className="text-xs text-purple-300">{v.label}</p>
                    <p className="text-sm font-bold text-white tabular-nums mt-0.5">{v.displayValue}</p>
                    <p
                      className={`text-xs mt-0.5 font-medium ${
                        v.status === "bun"
                          ? "text-emerald-300"
                          : v.status === "imbunatatire"
                            ? "text-amber-300"
                            : "text-rose-300"
                      }`}
                    >
                      Stare: {v.status}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-purple-900/40">
                <button
                  type="button"
                  onClick={() =>
                    saveToWorkspace({
                      title: `Core Web Vitals (${psiReport.strategy}): ${psiReport.finalUrl}`,
                      summary: `Perf: ${psiReport.scores.performance}/100 · Acc: ${psiReport.scores.accessibility}/100 · SEO: ${psiReport.scores.seo}/100`,
                      details: psiReport.vitals.map((v) => `- ${v.label}: ${v.displayValue} (${v.status})`).join("\n"),
                      tags: ["pagespeed", "web-vitals", "seo"],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Salvează în Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    quickSaveToCloudArchive({
                      category: "web_vitals",
                      title: `PageSpeed ${psiReport.strategy}: ${psiReport.finalUrl}`,
                      summary: `Performanță ${psiReport.scores.performance ?? "N/A"}, Accesibilitate ${psiReport.scores.accessibility ?? "N/A"}, SEO ${psiReport.scores.seo ?? "N/A"}.`,
                      sourceUrl: psiReport.finalUrl,
                      score: psiReport.scores.performance ?? 0,
                      tags: ["pagespeed", psiReport.strategy],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-emerald-600/60 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/50 flex items-center gap-2"
                >
                  <Cloud className="w-4 h-4" aria-hidden="true" />
                  <span>Salvează în Arhiva Cloud</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadAccessibleReportHtml(`web-vitals-${psiReport.strategy}`, {
                      reportType: "Audit Core Web Vitals & WCAG 2.2",
                      title: `Audit Performanță & Accesibilitate: ${psiReport.finalUrl}`,
                      subtitle: `Strategie: ${psiReport.strategy.toUpperCase()}${psiReport.wcagCorrelationScore != null ? ` · Corelație WCAG AURA: ${psiReport.wcagCorrelationScore}/100 (${psiReport.wcagCorrelationGrade || ""})` : ""}`,
                      sourceUrl: psiReport.finalUrl,
                      metrics: [
                        { label: "Performanță", value: psiReport.scores.performance !== null ? `${psiReport.scores.performance}/100` : "—" },
                        { label: "Accesibilitate", value: psiReport.scores.accessibility !== null ? `${psiReport.scores.accessibility}/100` : "—" },
                        { label: "Bune Practici", value: psiReport.scores.bestPractices !== null ? `${psiReport.scores.bestPractices}/100` : "—" },
                        { label: "SEO", value: psiReport.scores.seo !== null ? `${psiReport.scores.seo}/100` : "—" },
                      ],
                      sections: [
                        {
                          heading: "Metrici Core Web Vitals",
                          bullets: psiReport.vitals.map((v) => `${v.label}: ${v.displayValue} (Stare: ${v.status})`),
                        },
                      ],
                      links: [{ title: psiReport.finalUrl, url: psiReport.finalUrl }],
                    });
                    flashNotice("Raportul accesibil HTML Core Web Vitals a fost descărcat.");
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-amber-500/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 flex items-center gap-2"
                >
                  <FileDown className="w-4 h-4" aria-hidden="true" />
                  <span>Raport HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printAccessibleReportPdf({
                      reportType: "Audit Core Web Vitals & WCAG 2.2",
                      title: `Audit Performanță & Accesibilitate: ${psiReport.finalUrl}`,
                      subtitle: `Strategie: ${psiReport.strategy.toUpperCase()}${psiReport.wcagCorrelationScore != null ? ` · Corelație WCAG AURA: ${psiReport.wcagCorrelationScore}/100 (${psiReport.wcagCorrelationGrade || ""})` : ""}`,
                      sourceUrl: psiReport.finalUrl,
                      metrics: [
                        { label: "Performanță", value: psiReport.scores.performance !== null ? `${psiReport.scores.performance}/100` : "—" },
                        { label: "Accesibilitate", value: psiReport.scores.accessibility !== null ? `${psiReport.scores.accessibility}/100` : "—" },
                        { label: "Bune Practici", value: psiReport.scores.bestPractices !== null ? `${psiReport.scores.bestPractices}/100` : "—" },
                        { label: "SEO", value: psiReport.scores.seo !== null ? `${psiReport.scores.seo}/100` : "—" },
                      ],
                      sections: [
                        {
                          heading: "Metrici Core Web Vitals",
                          bullets: psiReport.vitals.map((v) => `${v.label}: ${v.displayValue} (Stare: ${v.status})`),
                        },
                      ],
                      links: [{ title: psiReport.finalUrl, url: psiReport.finalUrl }],
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>Tipărește / PDF</span>
                </button>
              </div>
            </article>
          )}

          {/* Optional Search Console & GA4 status check */}
          <div className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h4 className="text-xs font-bold text-white uppercase tracking-wide">
                  Google Search Console &amp; Google Analytics 4 (Opțional)
                </h4>
                <p className="text-xs text-purple-300/80">
                  Verifică datele organice și traficul GA4 atunci când variabilele server sunt configurate.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadOptionalAnalytics}
                className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60"
              >
                Verifică Search Console &amp; GA4
              </button>
            </div>
            {(gscSummary || ga4Summary) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#181330] border border-purple-900/50">
                  <p className="font-bold text-white mb-1">Google Search Console</p>
                  {gscSummary?.configured ? (
                    <p className="text-emerald-300">
                      Conectat ({gscSummary.siteUrl}) · {gscSummary.rows?.length || 0} interogări preluate.
                    </p>
                  ) : (
                    <p className="text-purple-200/80">{gscSummary?.note || "Neconfigurat pe server."}</p>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-[#181330] border border-purple-900/50">
                  <p className="font-bold text-white mb-1">Google Analytics 4</p>
                  {ga4Summary?.configured ? (
                    <p className="text-emerald-300 tabular-nums">
                      28 zile: {ga4Summary.activeUsers28d} utilizatori · {ga4Summary.sessions28d} sesiuni ·{" "}
                      {ga4Summary.screenPageViews28d} afișări
                    </p>
                  ) : (
                    <p className="text-purple-200/80">{ga4Summary?.note || "Neconfigurat pe server."}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════ TAB 6: ARHIVĂ BUSINESS ÎN CLOUD (FIRESTORE) ═══════════════ */}
      {activeTab === "archive" && (
        <div role="tabpanel" className="flex flex-col gap-4">
          <div className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h4 className="text-sm font-bold text-white">Arhivă Business în Cloud (Sincronizată per Cont)</h4>
              <p className="text-xs text-purple-200/80">
                {fbUser
                  ? `Conectat ca ${fbUser.displayName || fbUser.email}. Datele sunt izolate strict în contul tău.`
                  : "Conectează-te cu Google pentru a salva și sincroniza facturi, audituri WCAG, licitații, cercetări și analize."}
              </p>
            </div>
            {fbUser ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadArchive(archiveFilter)}
                  disabled={archiveLoading}
                  className="min-h-[44px] px-3.5 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-4 h-4 ${archiveLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                  <span>Actualizează</span>
                </button>
                <button
                  type="button"
                  onClick={() => signOutFirebase()}
                  className="min-h-[44px] px-3.5 rounded-xl border border-rose-700/60 text-xs font-semibold text-rose-200 hover:bg-rose-950/50 flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Deconectare</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg("");
                  try {
                    await signInWithGoogle();
                  } catch (err: any) {
                    setErrorMsg(err?.message || "Autentificarea Google nu a fost finalizată.");
                  }
                }}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Conectare cu Google</span>
              </button>
            )}
          </div>

          {fbUser && (
            <>
              <form
                onSubmit={handleAddArchiveRecord}
                className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3"
              >
                <h5 className="text-xs font-bold text-purple-200 uppercase tracking-wide">
                  Adaugă înregistrare nouă în Arhiva Cloud
                </h5>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select
                    aria-label="Categorie înregistrare"
                    value={newArcCategory}
                    onChange={(e) => setNewArcCategory(e.target.value as BusinessArchiveCategory)}
                    className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
                  >
                    {(Object.keys(CATEGORY_LABELS) as BusinessArchiveCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="Titlu înregistrare"
                    value={newArcTitle}
                    onChange={(e) => setNewArcTitle(e.target.value)}
                    placeholder="Titlu (ex: Factură #2026-04 sau Audit site client)"
                    required
                    className="md:col-span-2 min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 text-xs text-white"
                  />
                </div>
                <textarea
                  aria-label="Rezumat sau detalii"
                  rows={2}
                  value={newArcSummary}
                  onChange={(e) => setNewArcSummary(e.target.value)}
                  placeholder="Rezumat, concluzii sau detalii contractuale..."
                  required
                  className="bg-[#181330] border border-purple-800/60 rounded-xl px-3.5 py-2 text-xs text-white"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="url"
                    aria-label="URL sursă (opțional)"
                    value={newArcUrl}
                    onChange={(e) => setNewArcUrl(e.target.value)}
                    placeholder="URL sursă opțional"
                    className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    aria-label="Sumă EUR (opțional)"
                    value={newArcAmount}
                    onChange={(e) => setNewArcAmount(e.target.value)}
                    placeholder="Sumă EUR"
                    className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    aria-label="Scor 0-100 (opțional)"
                    value={newArcScore}
                    onChange={(e) => setNewArcScore(e.target.value)}
                    placeholder="Scor (0-100)"
                    className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] self-start px-5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                >
                  Salvează în Cloud
                </button>
              </form>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <label htmlFor="ge-archive-filter" className="text-xs text-purple-200">
                    Filtrează:
                  </label>
                  <select
                    id="ge-archive-filter"
                    value={archiveFilter}
                    onChange={(e) => setArchiveFilter(e.target.value as any)}
                    className="min-h-[44px] bg-[#181330] border border-purple-800/60 rounded-xl px-3 text-xs text-white"
                  >
                    <option value="all">Toate categoriile</option>
                    {(Object.keys(CATEGORY_LABELS) as BusinessArchiveCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                {archiveRecords.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        downloadAccessibleReportHtml("arhiva-business-aura", {
                          reportType: "Raport Arhivă Business Cloud",
                          title: `Sinteză Arhivă Business (${archiveRecords.length} înregistrări)`,
                          subtitle: `Filtru activ: ${archiveFilter === "all" ? "Toate categoriile" : CATEGORY_LABELS[archiveFilter]}`,
                          metrics: [
                            { label: "Înregistrări", value: String(archiveRecords.length) },
                            {
                              label: "Total EUR",
                              value: `${archiveRecords.reduce((acc, r) => acc + (r.amountEur || 0), 0).toFixed(2)} €`,
                            },
                          ],
                          sections: archiveRecords.slice(0, 40).map((rec) => ({
                            heading: `[${CATEGORY_LABELS[rec.category]}] ${rec.title}`,
                            paragraphs: [rec.summary],
                            bullets: [
                              ...(rec.score > 0 ? [`Scor: ${rec.score}/100`] : []),
                              ...(rec.amountEur > 0 ? [`Valoare: ${rec.amountEur} EUR`] : []),
                              ...(rec.sourceUrl ? [`Sursă: ${rec.sourceUrl}`] : []),
                            ],
                          })),
                        });
                        flashNotice("Raportul accesibil HTML al Arhivei Cloud a fost descărcat.");
                      }}
                      className="min-h-[44px] px-3 rounded-xl border border-amber-500/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/40 inline-flex items-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Raport HTML</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printAccessibleReportPdf({
                          reportType: "Raport Arhivă Business Cloud",
                          title: `Sinteză Arhivă Business (${archiveRecords.length} înregistrări)`,
                          subtitle: `Filtru activ: ${archiveFilter === "all" ? "Toate categoriile" : CATEGORY_LABELS[archiveFilter]}`,
                          metrics: [
                            { label: "Înregistrări", value: String(archiveRecords.length) },
                            {
                              label: "Total EUR",
                              value: `${archiveRecords.reduce((acc, r) => acc + (r.amountEur || 0), 0).toFixed(2)} €`,
                            },
                          ],
                          sections: archiveRecords.slice(0, 40).map((rec) => ({
                            heading: `[${CATEGORY_LABELS[rec.category]}] ${rec.title}`,
                            paragraphs: [rec.summary],
                            bullets: [
                              ...(rec.score > 0 ? [`Scor: ${rec.score}/100`] : []),
                              ...(rec.amountEur > 0 ? [`Valoare: ${rec.amountEur} EUR`] : []),
                              ...(rec.sourceUrl ? [`Sursă: ${rec.sourceUrl}`] : []),
                            ],
                          })),
                        })
                      }
                      className="min-h-[44px] px-3 rounded-xl border border-purple-700/70 text-xs font-semibold text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tipărește / PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          "aura-arhiva-business.csv",
                          exportBusinessArchiveToCsv(archiveRecords),
                          "text/csv;charset=utf-8"
                        )
                      }
                      className="min-h-[44px] px-3 rounded-xl border border-purple-700/70 text-xs text-purple-100 hover:bg-purple-950/60"
                    >
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          "aura-arhiva-business.json",
                          JSON.stringify(archiveRecords, null, 2),
                          "application/json;charset=utf-8"
                        )
                      }
                      className="min-h-[44px] px-3 rounded-xl border border-purple-700/70 text-xs text-purple-100 hover:bg-purple-950/60"
                    >
                      Export JSON
                    </button>
                  </div>
                )}
              </div>

              {archiveLoading ? (
                <p className="text-xs text-purple-300">Se încarcă înregistrările din Cloud...</p>
              ) : archiveRecords.length === 0 ? (
                <p className="text-xs text-purple-300/80 p-4 rounded-xl bg-[#181330] border border-purple-900/40">
                  Nu există încă înregistrări în această categorie. Adaugă una manual sau folosește butonul „Salvează în Arhiva Cloud” din taburile 2–5.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {archiveRecords.map((rec) => (
                    <div
                      key={rec.recordId}
                      className="p-3.5 rounded-xl bg-[#181330] border border-purple-900/50 flex items-start justify-between gap-3"
                    >
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-amber-300">
                            {CATEGORY_LABELS[rec.category]}
                          </span>
                          <h5 className="text-sm font-bold text-white">{rec.title}</h5>
                        </div>
                        <p className="text-xs text-purple-100/90 whitespace-pre-wrap">{rec.summary}</p>
                        <div className="flex items-center gap-3 flex-wrap text-xs text-purple-300 tabular-nums">
                          {rec.score > 0 && <span>Scor: {rec.score}/100</span>}
                          {rec.amountEur > 0 && <span>Valoare: {rec.amountEur} EUR</span>}
                          {rec.sourceUrl && (
                            <a
                              href={rec.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-amber-300 hover:underline inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              <span>Sursă</span>
                            </a>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Șterge ${rec.title}`}
                        onClick={() => handleDeleteArchive(rec.recordId)}
                        className="min-h-[44px] min-w-[44px] rounded-xl border border-rose-800/50 text-rose-300 hover:bg-rose-950/60 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ═══════════════ TAB 7: GOOGLE MASTER 4-ÎN-1 ═══════════════ */}
      {activeTab === "master" && (
        <div role="tabpanel" className="flex flex-col gap-4">
          <div className="bg-[#16112b] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <span>Google Cloud Master 4-în-1 (Document AI · Cloud Vision · Adrese · Custom Search)</span>
              </h4>
              <button
                type="button"
                onClick={() => {
                  fetch(`${MASTER_API_BASE}/status`)
                    .then((r) => r.json())
                    .then((d) => {
                      if (d?.services) setMasterStatus(d.services);
                    })
                    .catch(() => {});
                }}
                className="min-h-[36px] px-3 rounded-lg border border-purple-700/60 text-xs text-purple-200 hover:bg-purple-950/60 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verifică status</span>
              </button>
            </div>
            {masterStatus && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mt-1">
                {[
                  { key: "documentAi", label: "Document AI" },
                  { key: "cloudVision", label: "Cloud Vision" },
                  { key: "addressValidation", label: "Address Validation" },
                  { key: "customSearch", label: "Custom Search" },
                ].map((svc) => {
                  const st = masterStatus[svc.key];
                  return (
                    <div key={svc.key} className="bg-[#120f24] border border-purple-900/40 rounded-lg p-2">
                      <div className="font-semibold text-white">{svc.label}</div>
                      <div className={st?.configured ? "text-emerald-300" : "text-amber-300"}>
                        {st?.configured
                          ? st?.mode === "ai-multimodal-extraction"
                            ? "Activ (AI fallback)"
                            : "Configurat"
                          : `Necesită ${(st?.requiredEnv || []).join(" + ")}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 1. Google Document AI */}
          <div className="bg-[#181330] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
            <h5 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>1. Google Document AI (Extracție entități, tabele și rezumat)</span>
            </h5>
            <input
              type="text"
              value={docAiHint}
              onChange={(e) => setDocAiHint(e.target.value)}
              placeholder="Instrucțiune opțională (ex: extrage CUI, sumă totală, scadență)..."
              aria-label="Instrucțiune Document AI"
              className="min-h-[44px] bg-[#120f24] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
            />
            <textarea
              value={docAiText}
              onChange={(e) => setDocAiText(e.target.value)}
              rows={3}
              placeholder="Lipește textul unui contract / factură / act sau încarcă un fișier PDF / imagine mai jos..."
              aria-label="Text document pentru Document AI"
              className="bg-[#120f24] border border-purple-900/60 rounded-xl p-3 text-xs text-white"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={docAiLoading || !docAiText.trim()}
                onClick={() => runDocumentAi({ text: docAiText, mimeType: "text/plain", hint: docAiHint })}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2"
              >
                {docAiLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Procesează text cu Document AI</span>
              </button>
              <label className="min-h-[44px] px-4 rounded-xl border border-emerald-500/50 text-emerald-200 hover:bg-emerald-950/40 text-xs font-semibold flex items-center gap-2 cursor-pointer">
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>Încarcă PDF / Imagine / TXT</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp,image/tiff,text/plain"
                  onChange={handleDocumentAiFile}
                  className="sr-only"
                />
              </label>
            </div>
            {docAiResult && (
              <div className="bg-[#120f24] border border-emerald-700/40 rounded-xl p-3 flex flex-col gap-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-300 font-semibold">
                  <span>{docAiResult.documentType} · {docAiResult.pagesCount} pag. · {docAiResult.tablesCount} tabele</span>
                  <span>Model: {docAiResult.modelUsed || docAiResult.provider}</span>
                </div>
                {docAiResult.confidenceAvailable === false && (
                  <p className="text-amber-200/90 text-xs">
                    Procentele de încredere nu sunt disponibile pentru extragerea AI generală (sunt afișate doar când răspunde procesorul oficial Google Document AI).
                  </p>
                )}
                {docAiResult.summary && <p className="text-purple-100">{docAiResult.summary}</p>}
                {docAiResult.tablesSummary && <p className="text-purple-300">{docAiResult.tablesSummary}</p>}
                {docAiResult.entities.length > 0 && (
                  <div className="flex flex-col gap-1 border-t border-purple-900/40 pt-2">
                    <span className="font-semibold text-white">Entități extrase ({docAiResult.entities.length}):</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {docAiResult.entities.map((ent, idx) => (
                        <div key={idx} className="bg-[#181330] rounded-lg px-2.5 py-1.5 flex justify-between gap-2">
                          <span className="text-amber-300 font-medium">{ent.type}</span>
                          <span className="text-white truncate">
                            {ent.mentionText}
                            {typeof ent.confidence === "number" ? ` (${Math.round(ent.confidence * 100)}%)` : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    saveToWorkspace({
                      title: `Document AI: ${docAiResult.documentType}`,
                      summary: docAiResult.summary,
                      details: docAiResult.text,
                      tags: ["document-ai", "google-master"],
                    })
                  }
                  className="self-start min-h-[36px] px-3 rounded-lg border border-purple-600/60 text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvează în Knowledge Workspace</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 2. Google Cloud Vision */}
            <div className="bg-[#181330] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
              <h5 className="text-sm font-bold text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>2. Google Cloud Vision (OCR + Etichete)</span>
              </h5>
              <label className="min-h-[44px] px-4 rounded-xl border border-sky-500/50 text-sky-200 hover:bg-sky-950/40 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
                {visionLoading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ImageIcon className="w-4 h-4" aria-hidden="true" />}
                <span>Încarcă imagine pentru Cloud Vision</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleCloudVisionFile} className="sr-only" />
              </label>
              {visionResult && (
                <div className="bg-[#120f24] border border-sky-700/40 rounded-xl p-3 text-xs flex flex-col gap-2">
                  <div>
                    <span className="text-sky-300 font-semibold">Etichete:</span>{" "}
                    <span className="text-white">{visionResult.labels.join(", ") || "—"}</span>
                  </div>
                  <div className="whitespace-pre-wrap text-purple-100 max-h-40 overflow-y-auto">
                    {visionResult.text || "Fără text OCR detectat."}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Google Address Validation */}
            <form onSubmit={handleValidateAddress} className="bg-[#181330] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
              <h5 className="text-sm font-bold text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-rose-400" aria-hidden="true" />
                <span>3. Google Address Validation</span>
              </h5>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={addrInput}
                  onChange={(e) => setAddrInput(e.target.value)}
                  placeholder="Ex: Bd. Unirii nr. 10, București"
                  aria-label="Adresă de validat"
                  className="flex-1 min-h-[44px] bg-[#120f24] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={addrLoading || !addrInput.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {addrLoading ? "..." : "Validează"}
                </button>
              </div>
              {addrResult && (
                <div className="bg-[#120f24] border border-purple-800/40 rounded-xl p-3 text-xs flex flex-col gap-1">
                  <span className={addrResult.valid ? "text-emerald-300 font-semibold" : "text-amber-300 font-semibold"}>
                    {addrResult.valid ? "Adresă completă / validată" : "Adresă parțială sau inferată"}
                  </span>
                  <span className="text-white">{addrResult.formattedAddress}</span>
                </div>
              )}
            </form>
          </div>

          {/* 4. Google Custom Search */}
          <form onSubmit={handleCustomSearch} className="bg-[#181330] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
            <h5 className="text-sm font-bold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>4. Google Custom Search API</span>
            </h5>
            <div className="flex gap-2">
              <input
                type="text"
                value={csQuery}
                onChange={(e) => setCsQuery(e.target.value)}
                placeholder="Căutare programabilă Google (necesită GOOGLE_CLOUD_API_KEY + GOOGLE_CUSTOM_SEARCH_CX)..."
                aria-label="Interogare Google Custom Search"
                className="flex-1 min-h-[44px] bg-[#120f24] border border-purple-900/60 rounded-xl px-3 text-xs text-white"
              />
              <button
                type="submit"
                disabled={csLoading || !csQuery.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {csLoading ? "..." : "Caută"}
              </button>
            </div>
            {csItems.length > 0 && (
              <div className="flex flex-col gap-2">
                {csItems.map((it, i) => (
                  <a
                    key={i}
                    href={it.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 hover:border-amber-400/50 text-xs flex flex-col gap-1"
                  >
                    <span className="font-semibold text-amber-300">{it.title}</span>
                    <span className="text-purple-100/85">{it.snippet}</span>
                  </a>
                ))}
              </div>
            )}
          </form>
        </div>
      )}
    </section>
  );
}
