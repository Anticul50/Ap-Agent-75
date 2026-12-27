/** Caută videouri: cu cheia YouTube, dacă există; altfel prin căutarea pe web. Titlul vine de la YouTube, deci videoul chiar există. */
import type { Request, Response } from "express";
import type { VideoHit } from "../lib/video";
import { searchWebLive } from "../lib/web-search.server";
import { extractYoutubeVideoId, fetchYoutubeOEmbedMetadata, searchYoutubeDataApi } from "../modules/ap-google-expansion/youtube-intelligence.server";

export interface VideoDeps {
  api: typeof searchYoutubeDataApi;
  web: (q: string) => Promise<Array<{ url: string }>>;
  meta: typeof fetchYoutubeOEmbedMetadata;
}
const real: VideoDeps = { api: searchYoutubeDataApi, web: (q) => searchWebLive(q, false), meta: fetchYoutubeOEmbedMetadata };

export async function searchVideos(q: string, deps = real): Promise<VideoHit[]> {
  const direct = /[/.]/.test(q) ? extractYoutubeVideoId(q) : null;
  if (!direct) {
    const found = await deps.api(q, 6).catch(() => null);
    const list = (found?.items || []).flatMap((i) => (i.videoId ? [{ id: i.videoId, title: i.title, channel: i.channelTitle || "" }] : []));
    if (list.length) return list;
  }
  const pages = direct ? [] : (await Promise.all([`${q} site:youtube.com/watch`, `${q} video youtube`].map((x) => deps.web(x).catch(() => [])))).flat();
  const ids = direct ? [direct] : [...new Set(pages.flatMap((p) => (/youtu/.test(p.url) ? extractYoutubeVideoId(p.url) || [] : [])))].slice(0, 6);
  const metas = await Promise.allSettled(ids.map((id) => deps.meta(id)));
  const ok = metas.flatMap((m) => (m.status === "fulfilled" ? [{ id: m.value.videoId, title: m.value.title, channel: m.value.authorName }] : []));
  if (!ok.length && direct) throw new Error("Videoul nu e public sau nu mai există.");
  return ok;
}

export async function videoSearchRoute(req: Request, res: Response): Promise<void> {
  const q = String(req.query.q || "").trim().slice(0, 200);
  if (q.length < 2) return void res.status(400).json({ error: "Spune-mi ce video vrei." });
  try {
    res.json({ items: await searchVideos(q) });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || "Nu am putut căuta videoul." });
  }
}
