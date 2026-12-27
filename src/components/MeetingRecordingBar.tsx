import { useSyncExternalStore } from "react";
import { clock } from "../lib/meeting-notes";
import { getRecorderState, stopMeeting, subscribeRecorder } from "../lib/meeting-recorder";

/** Cât timp se înregistrează o întâlnire, bara se vede în orice secțiune. */
export function MeetingRecordingBar({ onOpen }: { onOpen: () => void }) {
  const { activeId, seconds } = useSyncExternalStore(subscribeRecorder, getRecorderState);
  if (!activeId) return null;
  const b = "min-h-[44px] px-3 rounded-xl text-sm font-semibold";
  return (
    <div role="region" aria-label="Înregistrare în curs" className="bg-rose-950 border-b border-rose-700 px-4 py-1.5 flex items-center justify-between gap-2 text-white">
      <span className="text-sm">Înregistrez <span className="tabular-nums">{clock(seconds)}</span></span>
      <span className="flex gap-2">
        <button type="button" onClick={onOpen} className={`${b} border border-rose-400`}>Deschide</button>
        <button type="button" onClick={() => { onOpen(); void stopMeeting(); }} className={`${b} bg-white text-rose-900`}>Oprește</button>
      </span>
    </div>
  );
}
