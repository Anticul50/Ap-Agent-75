import { closeVideo, pickVideo, useVideo } from "../lib/video";

/** Playerul video, vizibil în orice secțiune până îl închizi. */
export function VideoPlayer() {
  const v = useVideo();
  if (!v.open) return null;
  const b = "min-h-[44px] px-4 rounded-xl text-sm font-semibold";
  return (
    <section aria-label="Video" className="bg-black border-b border-purple-700 px-4 py-3 text-white flex flex-col gap-3">
      <p role="status" className="text-sm text-amber-100 empty:hidden">{v.busy ? "Caut videoul…" : v.error}</p>
      {v.now && (
        <>
          <div className="w-full max-w-3xl mx-auto aspect-video">
            <iframe
              key={v.now.id}
              id="ap-video"
              title={`Video: ${v.now.title}`}
              src={`https://www.youtube-nocookie.com/embed/${v.now.id}?autoplay=1&playsinline=1&enablejsapi=1&rel=0&hl=ro&cc_lang_pref=ro&origin=${encodeURIComponent(window.location.origin)}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0 rounded-xl"
            />
          </div>
          <p className="text-sm"><strong>{v.now.title}</strong>{v.now.channel ? ` · ${v.now.channel}` : ""}</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={closeVideo} className={`${b} bg-white text-black`}>Închide videoul</button>
        {v.now && <a href={`https://www.youtube.com/watch?v=${v.now.id}`} target="_blank" rel="noreferrer" className={`${b} border border-purple-500 inline-flex items-center`}>Deschide în YouTube</a>}
      </div>
      {v.hits.length > 1 && (
        <details>
          <summary className="min-h-[44px] flex items-center underline underline-offset-4 text-sm cursor-pointer">Alte videouri găsite ({v.hits.length - 1})</summary>
          <ul className="flex flex-col gap-2">
            {v.hits.filter((h) => h.id !== v.now?.id).map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => pickVideo(h)} className={`${b} border border-purple-700 w-full text-left py-2`}>
                  {h.title}{h.channel && <span className="block font-normal text-purple-200">{h.channel}</span>}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
