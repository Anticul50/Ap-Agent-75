import React, { useEffect, useState } from "react";
import {
  Image as ImageIcon,
  FolderOpen,
  Receipt,
  FileText,
  Search,
  ExternalLink,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Eye,
  Send,
  Loader2,
} from "lucide-react";
import {
  listRecentGooglePhotos,
  searchGooglePhotosByCategory,
  createGooglePhotosPickerSession,
  getPickedGooglePhotos,
  listGooglePhotoAlbums,
  type GooglePhotoItem,
  type GooglePhotoAlbum,
} from "../lib/google-photos";
import { getInMemoryTokenMeta } from "../lib/google-workspace-suite";

interface GooglePhotosPanelProps {
  onSelectPhotoForChat?: (photoUrl: string, name: string) => void;
}

export function GooglePhotosPanel({ onSelectPhotoForChat }: GooglePhotosPanelProps) {
  const [photos, setPhotos] = useState<GooglePhotoItem[]>([]);
  const [albums, setAlbums] = useState<GooglePhotoAlbum[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState<"ALL" | "RECEIPTS" | "DOCUMENTS">("ALL");
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [pickerSessionId, setPickerSessionId] = useState<string | null>(null);
  const [selectedPreview, setSelectedPreview] = useState<GooglePhotoItem | null>(null);

  const tokenMeta = getInMemoryTokenMeta();
  const isConnected = Boolean(tokenMeta.token);

  const loadPhotos = async (cat: "ALL" | "RECEIPTS" | "DOCUMENTS" = activeCategory) => {
    if (!isConnected) return;
    setLoading(true);
    setError(null);
    try {
      const items = await searchGooglePhotosByCategory(cat);
      setPhotos(items);
      const albumList = await listGooglePhotoAlbums(6);
      setAlbums(albumList);
    } catch (e: any) {
      setError(e?.message || "Nu s-au putut încărca fotografiile din Google Foto.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isConnected) {
      void loadPhotos("ALL");
    }
  }, [isConnected]);

  const handleLaunchPicker = async () => {
    setError(null);
    try {
      setLoading(true);
      const session = await createGooglePhotosPickerSession();
      setPickerSessionId(session.sessionId);
      if (session.pickerUri) {
        window.open(session.pickerUri, "_blank", "width=800,height=600");
        setSuccessNotice("Sesiunea Google Photos Picker a fost deschisă. După selectare, apasă «Preluare fotografii alese».");
      }
    } catch (e: any) {
      setError("Photos Picker API cere autorizare suplimentară. Folosim vizualizatorul integrat de fotografii Google.");
    } finally {
      setLoading(false);
    }
  };

  const handleFetchPickedItems = async () => {
    if (!pickerSessionId) return;
    setLoading(true);
    try {
      const picked = await getPickedGooglePhotos(pickerSessionId);
      if (picked.length > 0) {
        setPhotos((prev) => [...picked, ...prev]);
        setSuccessNotice(`S-au preluat ${picked.length} fotografii din Google Foto.`);
      } else {
        setSuccessNotice("Nu a fost selectată nicio fotografie din sesiune.");
      }
    } catch (e: any) {
      setError(e?.message || "Eroare la preluarea fotografiilor alese.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#120f24] border border-purple-900/40 p-4 sm:p-5 rounded-2xl flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/30 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-gradient-to-tr from-amber-500/20 to-purple-600/30 border border-purple-800/50 text-amber-300">
            <ImageIcon className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>Google Foto (Google Photos & Picker)</span>
              <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                Cloud Media
              </span>
            </h3>
            <p className="text-xs text-purple-300/70 mt-0.5">
              Acces la biblioteca ta Google Foto, scanări, chitanțe și imagini din cloud.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {pickerSessionId && (
            <button
              type="button"
              onClick={handleFetchPickedItems}
              disabled={loading}
              className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Preluare fotografii alese</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLaunchPicker}
            disabled={loading || !isConnected}
            className="px-3 py-1.5 rounded-xl border border-purple-700/60 bg-[#181330] hover:bg-purple-900/40 text-purple-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <FolderOpen className="w-3.5 h-3.5 text-purple-300" />
            <span>Google Photos Picker</span>
          </button>

          <button
            type="button"
            onClick={() => loadPhotos(activeCategory)}
            disabled={loading || !isConnected}
            className="p-2 rounded-xl border border-purple-800/50 bg-[#181330] text-purple-300 hover:text-white transition-colors disabled:opacity-50"
            title="Reîmprospătează"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Mesaje & Alerte */}
      {error && (
        <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {successNotice && (
        <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successNotice}</span>
        </div>
      )}

      {!isConnected && (
        <div className="p-4 rounded-xl border border-dashed border-purple-900/50 bg-[#16122d] text-center text-xs text-purple-300/80">
          Conectează contul Google în secțiunea Google Workspace pentru a explora fotografiile din Google Foto.
        </div>
      )}

      {/* Filtre pe categorii inteligente (2-3 pe rând pe mobil) */}
      {isConnected && (
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: "ALL" as const, label: "Toate fotografiile", icon: ImageIcon },
            { id: "RECEIPTS" as const, label: "Bonuri & Chitanțe", icon: Receipt },
            { id: "DOCUMENTS" as const, label: "Documente & Scan", icon: FileText },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setActiveCategory(cat.id);
                void loadPhotos(cat.id);
              }}
              className={`p-2 sm:p-2.5 rounded-xl border text-center flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-colors ${
                activeCategory === cat.id
                  ? "bg-purple-600 border-purple-400 text-white font-semibold shadow-sm"
                  : "bg-[#181330] border-purple-900/40 text-purple-200 hover:border-purple-700 hover:bg-[#1f193d]"
              }`}
            >
              <cat.icon className="w-3.5 h-3.5" />
              <span className="text-[11px] sm:text-xs truncate">{cat.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Albume Google Foto (dacă există) */}
      {albums.length > 0 && (
        <div className="flex flex-col gap-2 mt-1">
          <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
            Albume Google Foto ({albums.length})
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {albums.map((a) => (
              <div
                key={a.id}
                className="p-2.5 rounded-xl border bg-[#181330] border-purple-900/40 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-bold text-white truncate">{a.title}</h4>
                  <span className="text-[10px] text-purple-300/70 font-mono">
                    {a.mediaItemsCount} elemente
                  </span>
                </div>
                {a.productUrl && (
                  <a
                    href={a.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 rounded text-purple-400 hover:text-white"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grid Fotografii (2 pe rând pe telefon, 3-4 pe ecran mare) */}
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-purple-300 text-xs">
          <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
          <span>Se citesc fotografiile din Google Foto...</span>
        </div>
      ) : photos.length === 0 ? (
        isConnected && (
          <div className="py-8 text-center text-xs text-purple-300/70 border border-dashed border-purple-900/40 rounded-xl">
            Nu s-au găsit fotografii pentru categoria selectată. Poți folosi butonul «Google Photos Picker» pentru a alege direct.
          </div>
        )
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5 mt-1">
          {photos.map((item) => (
            <div
              key={item.id}
              className="group p-2 sm:p-2.5 rounded-xl border bg-[#181330] border-purple-900/40 hover:border-purple-600/60 flex flex-col justify-between transition-all"
            >
              <div className="relative aspect-4/3 rounded-lg overflow-hidden bg-[#0e0b1c] border border-purple-950 mb-2">
                <img
                  src={item.baseUrl}
                  alt={item.filename}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  onError={(e) => {
                    // Fallback to stylized SVG placeholder if thumbnail expired
                    (e.target as HTMLElement).style.display = "none";
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-1.5 justify-between">
                  {item.productUrl && (
                    <a
                      href={item.productUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1 rounded bg-black/60 text-white hover:bg-black/90 text-[10px]"
                      title="Deschide în Google Foto"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {onSelectPhotoForChat && (
                    <button
                      type="button"
                      onClick={() => onSelectPhotoForChat(item.baseUrl, item.filename)}
                      className="p-1 rounded bg-purple-600 text-white hover:bg-purple-500 text-[10px] flex items-center gap-0.5"
                      title="Trimite în conversația curentă"
                    >
                      <Send className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-xs font-semibold text-white truncate" title={item.filename}>
                  {item.filename}
                </span>
                <div className="flex items-center justify-between text-[10px] text-purple-300/60 font-mono">
                  <span>
                    {item.createTime ? new Date(item.createTime).toLocaleDateString("ro-RO") : "Google Foto"}
                  </span>
                  <span className="text-purple-400 capitalize">
                    {item.source === "photos_picker" ? "Picker" : item.source === "drive_photos" ? "Drive" : "Foto"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
