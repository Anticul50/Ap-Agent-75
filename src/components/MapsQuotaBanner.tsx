import { useEffect, useState } from "react";
import { X } from "lucide-react";

/**
 * Top-level sticky banner for Google Maps Platform quota / auth exhaustion.
 * Persists across view changes until dismissed by the user.
 */
export function MapsQuotaBanner() {
  const [exceeded, setExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setExceeded(true);
    window.addEventListener("gmp-quota-exceeded", handler);
    return () => window.removeEventListener("gmp-quota-exceeded", handler);
  }, []);

  if (!exceeded) return null;

  return (
    <div
      role="alert"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3"
    >
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{" "}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{" "}
        for instructions to update your account.
      </span>
      <button
        type="button"
        onClick={() => setExceeded(false)}
        aria-label="Închide notificarea"
        className="shrink-0 p-1 rounded hover:bg-amber-200/60 text-amber-900"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
