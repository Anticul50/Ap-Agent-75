import React, { useState } from "react";
import {
  Smartphone,
  Mic,
  Clock,
  Sparkles,
  Building2,
  Copy,
  Check,
  ShieldCheck,
  Radio,
  CheckCircle2,
} from "lucide-react";

export function GlanceWidgetView() {
  const [widgetType, setWidgetType] = useState<"home4x2" | "home2x2" | "lockscreen">("home4x2");
  const [copiedCode, setCopiedCode] = useState(false);
  const [clickedAction, setClickedAction] = useState<string | null>(null);

  const kotlinGlanceCode = `package ro.accesspower.agent.glance

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.*
import androidx.glance.text.*

class APAgentGlanceWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            GlanceTheme {
                Column(
                    modifier = GlanceModifier
                        .fillMaxSize()
                        .background(androidx.glance.color.ColorProvider(0xFF120F24.toInt()))
                        .padding(12.dp)
                ) {
                    Text(
                        text = "AP AGENT · Samsung Galaxy A34",
                        style = TextStyle(fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    )
                    Text(
                        text = "Hei AP (Activ) · Cota Legea 448: 1.423 firme",
                        style = TextStyle(fontSize = 11.sp, color = androidx.glance.color.ColorProvider(0xFF34D399.toInt()))
                    )
                }
            }
        }
    }
}

class APAgentWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = APAgentGlanceWidget()
}`;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(kotlinGlanceCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2200);
  };

  const handleSimulateTap = (label: string) => {
    setClickedAction(`Acțiune declanșată din Widget: „${label}”`);
    setTimeout(() => setClickedAction(null), 3000);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header Info Banner */}
      <div className="bg-gradient-to-r from-purple-950/70 via-[#181236] to-indigo-950/70 border border-purple-800/50 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center shrink-0 text-purple-300">
            <Smartphone className="w-5 h-5 text-purple-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">Google Jetpack Glance (Android Widgets)</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 border border-indigo-800/60 font-semibold">
                Samsung Galaxy A34 One UI 6
              </span>
            </div>
            <p className="text-xs text-purple-300/80 mt-1 max-w-2xl leading-relaxed">
              Widget-uri declarative native dezvoltate cu <strong>Google Jetpack Glance</strong> pentru ecranul principal și Lock Screen. Oferă acces vocal instantaneu cu o singură atingere, monitorizare proactivă a cotei Legea 448 și sarcini prioritare.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyCode}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow-sm shrink-0"
        >
          {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedCode ? "Copiat!" : "Copiază Codul Glance"}</span>
        </button>
      </div>

      {clickedAction && (
        <div className="p-3 bg-emerald-950/50 border border-emerald-500/40 rounded-xl text-xs text-emerald-200 flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{clickedAction}</span>
        </div>
      )}

      {/* Selector Widget Formats */}
      <div className="flex items-center gap-2 border-b border-purple-900/40 pb-3">
        <span className="text-xs text-purple-300/80 font-medium mr-2">Format Widget:</span>
        <button
          type="button"
          onClick={() => setWidgetType("home4x2")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            widgetType === "home4x2"
              ? "bg-purple-600 text-white"
              : "bg-[#120f24] text-purple-300/70 hover:text-white"
          }`}
        >
          Ecran Principal (4×2 Extins)
        </button>
        <button
          type="button"
          onClick={() => setWidgetType("home2x2")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            widgetType === "home2x2"
              ? "bg-purple-600 text-white"
              : "bg-[#120f24] text-purple-300/70 hover:text-white"
          }`}
        >
          Ecran Principal (2×2 Compact)
        </button>
        <button
          type="button"
          onClick={() => setWidgetType("lockscreen")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            widgetType === "lockscreen"
              ? "bg-purple-600 text-white"
              : "bg-[#120f24] text-purple-300/70 hover:text-white"
          }`}
        >
          Lock Screen Pill (Samsung AOD)
        </button>
      </div>

      {/* Simulated Samsung Galaxy A34 Screen Mockup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Left: Device Simulator */}
        <div className="bg-[#0b0914] border-4 border-slate-800 rounded-[38px] p-5 shadow-2xl relative max-w-sm mx-auto w-full aspect-9/16 flex flex-col justify-between">
          {/* Top Notch / Camera Cutout */}
          <div className="w-full flex items-center justify-between px-3 text-[11px] text-slate-400 font-mono">
            <span>12:45</span>
            <div className="w-3.5 h-3.5 rounded-full bg-slate-900 border border-slate-700" />
            <span>5G · 92%</span>
          </div>

          {/* Widget Area */}
          <div className="my-auto flex flex-col gap-3">
            {widgetType === "home4x2" && (
              <div
                onClick={() => handleSimulateTap("Deschide Asistent Vocal AP")}
                className="bg-[#15112e]/95 backdrop-blur-md border border-purple-600/40 rounded-3xl p-4 shadow-xl cursor-pointer hover:border-purple-400 transition-all group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-purple-600 flex items-center justify-center text-white">
                      <Mic className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">AP AGENT</div>
                      <div className="text-[10px] text-emerald-400 flex items-center gap-1">
                        <Radio className="w-2.5 h-2.5 animate-pulse" />
                        <span>Hotword: „Hei AP”</span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/60">
                    Glance 4×2
                  </span>
                </div>

                <div className="mt-3 p-2.5 rounded-xl bg-[#1c163d] border border-purple-800/40 flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-purple-300/80 font-medium">Următoarea sarcină:</span>
                    <span className="text-indigo-300 font-mono">14:00</span>
                  </div>
                  <p className="text-xs font-semibold text-white">
                    Verificare Raport UPA Petrom & Declarația 100
                  </p>
                </div>
              </div>
            )}

            {widgetType === "home2x2" && (
              <div
                onClick={() => handleSimulateTap("Lansare Rapidă Hunter UPA")}
                className="bg-[#15112e]/95 backdrop-blur-md border border-purple-600/40 rounded-3xl p-4 shadow-xl cursor-pointer hover:border-purple-400 transition-all flex flex-col justify-between aspect-square max-w-[200px] mx-auto w-full"
              >
                <div className="flex items-center justify-between">
                  <Building2 className="w-5 h-5 text-purple-400" />
                  <span className="text-[10px] font-mono text-emerald-400 font-bold">UPA 4%</span>
                </div>
                <div>
                  <div className="text-xs font-bold text-white">AP Hunter</div>
                  <div className="text-[11px] text-purple-300/80">1.423 Mari Contribuabili</div>
                </div>
                <button
                  type="button"
                  className="w-full py-1.5 rounded-xl bg-purple-600 text-white text-[10px] font-bold"
                >
                  Scanează CUI
                </button>
              </div>
            )}

            {widgetType === "lockscreen" && (
              <div
                onClick={() => handleSimulateTap("Deblocare & Comandă Vocală")}
                className="bg-black/80 border border-purple-500/60 rounded-full px-4 py-2 flex items-center justify-between shadow-2xl cursor-pointer hover:border-purple-300 transition-all max-w-xs mx-auto w-full"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-purple-600 flex items-center justify-center text-white">
                    <Mic className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-white">AP Agent · Spune „Hei AP”</span>
                </div>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
            )}
          </div>

          {/* Bottom Navigation Indicator Bar */}
          <div className="w-24 h-1 bg-slate-600 rounded-full mx-auto" />
        </div>

        {/* Right: Jetpack Glance Architecture & Instructions */}
        <div className="flex flex-col gap-4">
          <div className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              Arhitectura Google Jetpack Glance
            </h4>
            <p className="text-xs text-purple-300/80 leading-relaxed">
              În loc de vechile `RemoteViews` cu fișiere XML rigide, Google Glance permite compunerea widget-urilor folosind sintaxa declarativă Kotlin Compose. Widget-ul rulează izolat în fundal pe Samsung Galaxy A34, economisind bateria și oferind actualizări imediate ale stării asistentului.
            </p>

            <div className="flex flex-col gap-2 mt-2">
              <div className="p-3 rounded-xl bg-[#181433] border border-purple-900/40 text-xs">
                <span className="font-bold text-white">1. Actualizare Pasivă:</span>
                <p className="text-purple-300/70 mt-0.5">
                  Actualizează periodic lista sarcinilor și cota UPA fără a trezi procesorul principal.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#181433] border border-purple-900/40 text-xs">
                <span className="font-bold text-white">2. Interacțiune One-Tap:</span>
                <p className="text-purple-300/70 mt-0.5">
                  Atingerea butonului de microfon activează direct transcrierea on-device prin MediaPipe.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#181433] border border-purple-900/40 text-xs">
                <span className="font-bold text-white">3. Compatibilitate One UI:</span>
                <p className="text-purple-300/70 mt-0.5">
                  Se integrează nativ cu tema de culori Dynamic Color (Material You) de pe telefoanele Samsung.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
