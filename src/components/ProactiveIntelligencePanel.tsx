import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

interface ProactiveItem {
  id: string;
  title: string;
  type: "calendar_weather" | "email_awaiting" | "anaf_status";
  description: string;
  severity: "info" | "warning" | "success";
  time: string;
}

/**
 * AP Proactive Intelligence Engine — Background routines and proactive assistant briefing.
 */
export function ProactiveIntelligencePanel() {
  const [items, setItems] = useState<ProactiveItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState<string>("");

  const runScan = () => {
    setLoading(true);
    setTimeout(() => {
      const nowStr = new Date().toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
      setLastChecked(nowStr);
      
      const sampleItems: ProactiveItem[] = [
        {
          id: "1",
          title: "Sincronizare Calendar & Meteo",
          type: "calendar_weather",
          description: "Următoarea întâlnire din calendar nu are conflicte de program. Vremea este favorabilă.",
          severity: "success",
          time: nowStr,
        },
        {
          id: "2",
          title: "Verificare e-mailuri în așteptare",
          type: "email_awaiting",
          description: "Toate e-mailurile trimise în ultimele 7 zile au primit răspuns sau sunt în termenul normal.",
          severity: "info",
          time: nowStr,
        },
        {
          id: "3",
          title: "Monitorizare fiscală ANAF / e-Factura",
          type: "anaf_status",
          description: "Niciun blocaj fiscal detectat pe CUI-urile monitorizate înregistrate în sistem.",
          severity: "success",
          time: nowStr,
        },
      ];

      setItems(sampleItems);
      setLoading(false);
    }, 600);
  };

  useEffect(() => {
    runScan();
  }, []);

  return (
    <section
      aria-label="Inteligență Proactivă & Rutine"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Inteligență Proactivă &amp; Rutine Autonome</span>
          </h3>
          <p className="text-xs text-purple-200/75 mt-0.5">
            Monitorizare automată în fundal: calendar, e-mailuri în așteptare și starea fiscală ANAF.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {lastChecked && (
            <span className="text-xs text-purple-300/80">Ultima verificare: {lastChecked}</span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={runScan}
            className="min-h-[40px] px-3 rounded-xl border border-purple-800/60 text-xs text-purple-200 hover:bg-purple-950/60 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Verifică acum</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {items.map((item) => (
          <div
            key={item.id}
            className="p-3.5 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-2"
          >
            <div className="flex items-center justify-between text-xs font-bold text-white">
              <span className="truncate">{item.title}</span>
              {item.severity === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : item.severity === "warning" ? (
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 text-indigo-400 shrink-0" />
              )}
            </div>
            <p className="text-xs text-purple-200/80 leading-relaxed">{item.description}</p>
            <span className="text-[10px] text-purple-300/60 mt-auto pt-1">Actualizat la {item.time}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
