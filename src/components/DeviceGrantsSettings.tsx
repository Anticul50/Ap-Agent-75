import React, { useState } from "react";
import { grantLabel, loadGrants, revokeGrant } from "../lib/device-grants";
import { ShieldCheck, Users, MapPin, Clipboard, FileText, CheckCircle2 } from "lucide-react";

const ICONS: Record<string, any> = {
  contacts: Users,
  location: MapPin,
  clipboard: Clipboard,
  files: FileText,
};

/** Setări → Confidențialitate: accesele date agentului, ținute minte, cu retragere. */
export function DeviceGrantsSettings() {
  const [grants, setGrants] = useState(loadGrants());
  const entries = Object.entries(grants);

  return (
    <section aria-label="Accese acordate" className="bg-[#120f24] border border-purple-900/40 p-5 rounded-2xl flex flex-col gap-4 mb-4">
      <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-purple-400" />
            <span>Accese permanente acordate agentului</span>
          </h3>
          <p className="text-xs text-purple-300/70 mt-0.5">
            Permisiuni memorate la comanda ta explicită. Se sincronizează pe dispozitivele tale conectate.
          </p>
        </div>
        <span className="text-xs font-mono text-purple-300 bg-purple-950/60 border border-purple-800/40 px-2.5 py-1 rounded-lg">
          {entries.length} {entries.length === 1 ? "permisiune" : "permisiuni"}
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-purple-900/40 text-center text-xs text-purple-400">
          Niciun acces permanent acordat în prezent.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {entries.map(([r, at]) => {
            const Icon = ICONS[r] || FileText;
            return (
              <div
                key={r}
                className="p-2.5 sm:p-3.5 rounded-xl border bg-[#181330] border-purple-900/40 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">{grantLabel(r)}</h4>
                      <span className="text-[11px] text-purple-300/70">
                        Acordat la: {new Date(at).toLocaleDateString("ro-RO")}
                      </span>
                    </div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-purple-900/30">
                  <span className="text-[11px] text-emerald-300 font-medium">Activ & autorizat</span>
                  <button
                    type="button"
                    onClick={() => {
                      revokeGrant(r);
                      setGrants(loadGrants());
                    }}
                    className="px-3 py-1.5 rounded-lg border border-red-500/40 hover:bg-red-950/40 text-red-300 hover:text-red-100 text-xs font-medium transition-colors"
                  >
                    Retrage accesul
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
