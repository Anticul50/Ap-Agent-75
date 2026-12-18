import React, { useState } from "react";
import { grantLabel, loadGrants, revokeGrant } from "../lib/device-grants";

const LABEL: Record<string, string> = { contacts: "Contacte", location: "Locație", clipboard: "Clipboard", files: "Fișiere" };

/** Setări → Confidențialitate: accesele date agentului, ținute minte, cu retragere. */
export function DeviceGrantsSettings() {
  const [grants, setGrants] = useState(loadGrants());
  const entries = Object.entries(grants);
  return (
    <section aria-label="Accese acordate" className="bg-[#120f24] border border-purple-900/40 p-4 rounded-2xl flex flex-col gap-2 text-sm text-purple-100 mb-4">
      <h3 className="font-semibold text-white">Accese acordate agentului</h3>
      <p className="text-xs text-purple-300/70">
        Odată ce ai permis un acces sau i-ai spus „îți permit să…”, agentul îl ține minte, pe toate dispozitivele tale conectate, și nu te mai întreabă. Telefonul sau browserul pot cere totuși confirmarea lor (de ex. alegerea contactelor).
      </p>
      {entries.length === 0 ? (
        <p className="text-xs text-purple-300/85">Niciun acces acordat încă.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map(([r, at]) => (
            <li key={r} className="flex items-center justify-between gap-2 border border-purple-900/50 rounded-xl px-3 py-2">
              <span>
                {grantLabel(r)} <span className="text-xs text-purple-300/70">· din {new Date(at).toLocaleDateString("ro-RO")}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  revokeGrant(r);
                  setGrants(loadGrants());
                }}
                className="min-h-[44px] px-3 rounded-xl border border-purple-700/60 text-xs"
              >
                Retrage
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
