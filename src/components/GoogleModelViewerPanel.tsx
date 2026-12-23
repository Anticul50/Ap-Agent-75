import React, { useEffect, useRef, useState } from "react";
import { Box, Trash2, Upload } from "lucide-react";

let modelViewerImported = false;

export function GoogleModelViewerPanel() {
  const [ready, setReady] = useState(modelViewerImported);
  const [error, setError] = useState<string | null>(null);
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!modelViewerImported) {
      import("@google/model-viewer")
        .then(() => {
          modelViewerImported = true;
          if (active) setReady(true);
        })
        .catch((err) => {
          if (active) setError(err?.message || "Nu am putut încărca @google/model-viewer.");
        });
    }
    return () => {
      active = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setError("Selectează un fișier 3D valid (.glb sau .gltf).");
      return;
    }
    setError(null);
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const nextUrl = URL.createObjectURL(file);
    objectUrlRef.current = nextUrl;
    setModelUrl(nextUrl);
    setFileName(file.name);
  };

  const handleClear = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setModelUrl(null);
    setFileName(null);
    setError(null);
  };

  return (
    <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Box className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>Google Model Viewer (glTF / GLB / AR)</span>
        </h4>
        {fileName && (
          <button
            type="button"
            onClick={handleClear}
            className="text-xs text-rose-300 hover:text-rose-200 inline-flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Elimină</span>
          </button>
        )}
      </div>
      <p className="text-[11px] text-purple-200/75">
        Web Component oficial Google <code className="text-purple-200">@google/model-viewer</code> (cu{" "}
        <code className="text-purple-200">three</code>). Încarcă local orice model real <strong>.glb</strong> sau{" "}
        <strong>.gltf</strong> de pe dispozitivul tău pentru vizualizare 3D și AR.
      </p>

      <label className="min-h-[38px] self-start px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{fileName ? `Înlocuiește (${fileName})` : "Alege fișier .glb / .gltf"}</span>
        <input type="file" accept=".glb,.gltf" onChange={handleFile} className="hidden" />
      </label>

      {error && <p className="text-xs text-rose-300">{error}</p>}

      {ready && modelUrl ? (
        <div className="w-full h-72 rounded-xl overflow-hidden bg-[#120f24] border border-purple-900/50">
          {React.createElement("model-viewer", {
            src: modelUrl,
            alt: fileName || "Model 3D",
            "camera-controls": "",
            "auto-rotate": "",
            ar: "",
            "shadow-intensity": "1",
            style: { width: "100%", height: "100%", backgroundColor: "#120f24" },
          })}
        </div>
      ) : (
        <div className="w-full h-36 rounded-xl bg-[#120f24] border border-dashed border-purple-800/60 flex items-center justify-center text-xs text-purple-300/75 px-4 text-center">
          {ready
            ? "Niciun model încărcat încă. Alege un fișier .glb sau .gltf real de pe dispozitiv."
            : "Se inițializează @google/model-viewer…"}
        </div>
      )}
    </div>
  );
}
