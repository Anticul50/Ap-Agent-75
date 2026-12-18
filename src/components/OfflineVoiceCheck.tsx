import { useEffect, useState } from "react";
import { onNativeEvent } from "../platform/native-bridge";

/**
 * Setări → Asistent: ce poate face telefonul în română fără internet (baza nivelului „Reflex” al vocii).
 * Verifică recunoașterea vorbirii pe dispozitiv și vocile românești de citire care nu cer rețea.
 */
type Report = Record<string, any>;

const STT: Record<string, string> = {
  installed: "✓ Da — pachetul românesc e instalat pe telefon.",
  downloading: "⏳ Pachetul românesc se descarcă. Verifică din nou peste câteva minute.",
  downloadable: "Poate, dar pachetul românesc nu e descărcat încă.",
  missing: "✗ Nu — recunoașterea de pe telefon nu are română. Folosim un model deschis (ex. Parakeet) în aplicație.",
  unknown: "Nu se poate verifica (recunoașterea pe dispozitiv cere Android 13 sau mai nou).",
  timeout: "Telefonul nu a răspuns la timp. Încearcă din nou.",
};
const TTS: Record<string, string> = {
  available: "✓ Da",
  "missing-data": "Româna există, dar datele vocii nu sunt descărcate (Setări → Limbă → Citire text → instalează română).",
  missing: "✗ Motorul de citire nu are română.",
  timeout: "Telefonul nu a răspuns la timp.",
};

export function OfflineVoiceCheck() {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const available = typeof window !== "undefined" && typeof window.APNative?.voiceOfflineCheck === "function";

  useEffect(
    () =>
      onNativeEvent((ev) => {
        if (ev.type === "voicecheck") {
          setReport(ev.report);
          setBusy(false);
        }
      }),
    []
  );

  if (!available) return null;

  const run = (download: boolean) => {
    setBusy(true);
    setReport(null);
    window.APNative!.voiceOfflineCheck!(download);
  };

  const offlineVoices: string[] = report?.ttsOfflineVoices || [];

  return (
    <section aria-label="Vocea fără internet" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-3 text-sm text-purple-100">
      <h3 className="font-semibold text-white">Vocea în română fără internet</h3>
      <p className="text-xs text-purple-300/80">
        Verific ce poate telefonul să audă și să spună în română fără internet și fără cost. Pe asta se construiește nivelul „Reflex”
        al vocii.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => run(false)}
        className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white font-semibold self-start disabled:opacity-50"
      >
        {busy ? "Verific…" : "Verifică telefonul"}
      </button>
      <div role="status" aria-live="polite">
        {report && (
          <dl className="flex flex-col gap-2">
            <div>
              <dt className="font-semibold text-white">Telefon</dt>
              <dd>
                {report.device} · Android API {report.android}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-white">Înțelege română fără internet?</dt>
              <dd>{STT[report.stt] || `Nu se știe (${report.stt})`}</dd>
            </div>
            <div>
              <dt className="font-semibold text-white">Vorbește română fără internet?</dt>
              <dd>
                {TTS[report.tts] || `Nu se știe (${report.tts})`}
                {report.tts === "available" &&
                  (offlineVoices.length
                    ? ` — ${offlineVoices.length} ${offlineVoices.length === 1 ? "voce locală" : "voci locale"}.`
                    : " — dar doar cu internet (nicio voce românească locală).")}
              </dd>
            </div>
          </dl>
        )}
      </div>
      {report?.stt === "downloadable" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(true)}
          className="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white font-semibold self-start disabled:opacity-50"
        >
          Descarcă pachetul românesc
        </button>
      )}
    </section>
  );
}
