/**
 * ITEM #3: YouTube Data & Video Intelligence (Zero-Key Live + Optional YOUTUBE_API_KEY)
 *
 * - Parses any YouTube URL (watch?v=, youtu.be/, shorts/, live/, embed/)
 * - Zero-key live metadata via official YouTube oEmbed API
 * - Zero-key public channel feed via YouTube Atom RSS (when channel ID is provided)
 * - Optional YouTube Data API v3 live search when `YOUTUBE_API_KEY` is configured on server
 * - Fișa videoclipului în română: Gemini Helium primește videoul însuși (imagine și sunet), nu doar titlul
 */

import { apConnectorUniversal, safeConnectorFetch } from "../../server/ap-connector-universal";
import type { YoutubeAnalysisResult, YoutubeSearchItem, YoutubeVideoMetadata } from "./contracts";
import { assertAiBudget, parseJsonReply, trackAi } from "../../lib/ai.server";
import { EXPANSION_MODELS, extractTextFromInteraction, getGeminiClient, interactionUsage } from "./gemini-clients.server";

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function extractYoutubeVideoId(rawInput: string): string | null {
  const input = (rawInput || "").trim();
  if (!input) return null;
  if (VIDEO_ID_REGEX.test(input)) return input;

  let parsed: URL;
  try {
    parsed = new URL(input.startsWith("http") ? input : `https://${input}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  if (host === "youtu.be") {
    const seg = parsed.pathname.split("/").filter(Boolean)[0] || "";
    return VIDEO_ID_REGEX.test(seg) ? seg : null;
  }

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    const vParam = parsed.searchParams.get("v");
    if (vParam && VIDEO_ID_REGEX.test(vParam)) return vParam;

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length >= 2 && ["shorts", "embed", "live", "v"].includes(segments[0]!)) {
      const candidate = segments[1]!;
      return VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }
  }

  return null;
}

export async function fetchYoutubeOEmbedMetadata(rawUrlOrId: string): Promise<YoutubeVideoMetadata> {
  const videoId = extractYoutubeVideoId(rawUrlOrId);
  if (!videoId) {
    throw new Error(
      "Link YouTube invalid. Acceptăm linkuri youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/... sau ID-ul de 11 caractere."
    );
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const resp = await safeConnectorFetch(oembedUrl, {
    headers: { Accept: "application/json" },
  });

  if (!resp.ok) {
    if (resp.status === 404 || resp.status === 401 || resp.status === 403) {
      throw new Error("Videoclipul YouTube nu este public, a fost șters sau nu permite preluarea metadatelor.");
    }
    throw new Error(`YouTube oEmbed a răspuns cu HTTP ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    title?: string;
    author_name?: string;
    author_url?: string;
    thumbnail_url?: string;
    provider_name?: string;
  };

  return {
    videoId,
    url: canonicalUrl,
    title: data.title || `Video YouTube (${videoId})`,
    authorName: data.author_name || "Canal YouTube",
    authorUrl: data.author_url || "https://www.youtube.com",
    thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    providerName: data.provider_name || "YouTube",
  };
}

/** Cât vede Helium dintr-un videoclip. Un cadru la 2 secunde, la rezoluție mică, plus sunetul: circa 65 de tokeni pe secundă. */
const MAX_SECONDS = 20 * 60;
const FPS = 0.5;
const TOKENS_PER_SECOND = 66 * FPS + 32;

/** Durata din pagina publică a videoclipului; 0 când YouTube nu o arată. */
async function youtubeSeconds(url: string): Promise<number> {
  try {
    const resp = await safeConnectorFetch(url, { headers: { Accept: "text/html" } });
    return resp.ok ? Number((await resp.text()).match(/"lengthSeconds":"(\d+)"/)?.[1] || 0) : 0;
  } catch {
    return 0;
  }
}

export async function analyzeYoutubeVideo(input: {
  url: string;
  focusQuestion?: string;
}): Promise<YoutubeAnalysisResult> {
  const metadata = await fetchYoutubeOEmbedMetadata(input.url);
  const focus = (input.focusQuestion || "").trim().slice(0, 400);

  const ai = getGeminiClient();
  const schema = {
    type: "object",
    properties: {
      summary: { type: "string" },
      keyTakeaways: { type: "array", items: { type: "string" } },
      chapters: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string" },
            detail: { type: "string" },
          },
          required: ["label", "detail"],
        },
      },
      actionItems: { type: "array", items: { type: "string" } },
    },
    required: ["summary", "keyTakeaways", "chapters", "actionItems"],
  };

  const length = await youtubeSeconds(metadata.url);
  const seconds = length ? Math.min(length, MAX_SECONDS) : MAX_SECONDS;
  const clipped = !length || length > MAX_SECONDS;
  // 1,50 $ la milion la intrare; ieșirea, cu tot cu gândire, sub 4.000 de tokeni la 7,50 $ la milion.
  assertAiBudget(seconds * TOKENS_PER_SECOND * 1.4e-6 + 0.028, `youtube:${metadata.videoId}`);

  const prompt = [
    `Urmărește videoclipul atașat (imagine și sunet) și fă o fișă structurată în limba română.`,
    `Titlu oficial: ${metadata.title}`,
    `Canal: ${metadata.authorName}`,
    focus ? `Întrebare specifică a utilizatorului: ${focus}` : "",
    `Scrie numai ce se vede sau se aude în videoclip. La „chapters”, pune în „label” minutul și tema, de exemplu „03:20 Prețuri”. „actionItems” rămâne listă goală dacă videoclipul nu îndeamnă la nimic concret.`,
  ]
    .filter(Boolean)
    .join("\n");

  let interaction: any;
  try {
    interaction = await Promise.race([
      ai.interactions.create({
        model: EXPANSION_MODELS.YOUTUBE,
        input: [
          { type: "text", text: prompt },
          {
            type: "video",
            uri: metadata.url,
            resolution: "low",
            processing: { type: "static", fps: FPS, ...(clipped ? { end_offset: `${MAX_SECONDS}s` } : {}) },
          },
        ],
        generation_config: { thinking_level: "low" },
        response_format: { type: "text", mime_type: "application/json", schema },
        store: false,
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("a durat prea mult")), 180_000).unref()),
    ]);
  } catch (err) {
    // Fără video nu inventăm o fișă din titlu: spunem ce s-a întâmplat.
    const msg = err instanceof Error ? err.message : String(err || "");
    throw new Error(
      /429|quota|rate[- ]?limit|RESOURCE_EXHAUSTED/i.test(msg)
        ? "Cota Gemini pentru videoclipuri e atinsă acum. Încearcă mai târziu."
        : `Helium nu a putut vedea videoclipul „${metadata.title}”: ${msg.slice(0, 200)}`
    );
  }
  trackAi(EXPANSION_MODELS.YOUTUBE, interactionUsage(interaction), `youtube:${metadata.videoId}`);

  const rawText = extractTextFromInteraction(interaction);
  const parsed: {
    summary?: string;
    keyTakeaways?: string[];
    chapters?: Array<{ label: string; detail: string }>;
    actionItems?: string[];
  } = parseJsonReply(rawText) || { summary: rawText };
  if (!parsed.summary) throw new Error(`Helium nu a scris nimic despre „${metadata.title}”. Încearcă din nou.`);

  return {
    id: `yt-${metadata.videoId}-${Date.now().toString(36)}`,
    metadata,
    summary: String(parsed.summary || "").trim() || `Videoclip: ${metadata.title}`,
    keyTakeaways: Array.isArray(parsed.keyTakeaways)
      ? parsed.keyTakeaways.map((x) => String(x)).filter(Boolean).slice(0, 8)
      : [],
    chapters: Array.isArray(parsed.chapters)
      ? parsed.chapters
          .filter((c) => c && (c.label || c.detail))
          .map((c) => ({ label: String(c.label || "Secțiune"), detail: String(c.detail || "") }))
          .slice(0, 8)
      : [],
    actionItems: Array.isArray(parsed.actionItems)
      ? parsed.actionItems.map((x) => String(x)).filter(Boolean).slice(0, 6)
      : [],
    citations: [{ title: metadata.title, url: metadata.url, domain: "youtube.com" }],
    coverage: !clipped
      ? "Fișa acoperă tot videoclipul."
      : length
        ? `Fișa acoperă primele ${MAX_SECONDS / 60} de minute din ${Math.round(length / 60)}.`
        : `Fișa acoperă cel mult primele ${MAX_SECONDS / 60} de minute.`,
    model: EXPANSION_MODELS.YOUTUBE,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Fetches latest public videos from a YouTube Channel ID via official zero-key Atom RSS feed.
 */
export async function fetchYoutubeChannelRss(channelIdRaw: string): Promise<YoutubeSearchItem[]> {
  const channelId = (channelIdRaw || "").trim();
  if (!/^UC[a-zA-Z0-9_-]{20,30}$/.test(channelId)) {
    throw new Error("ID-ul de canal YouTube trebuie să înceapă cu UC (ex: UC_x5XG1OV2P6uZZ5FSM9Ttw).");
  }

  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const resp = await safeConnectorFetch(rssUrl, {
    headers: { Accept: "application/atom+xml, application/xml, text/xml" },
  });
  if (!resp.ok) {
    throw new Error(`Feed-ul RSS YouTube a răspuns cu HTTP ${resp.status}.`);
  }

  const xml = await resp.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  const items: YoutubeSearchItem[] = [];

  for (const entry of entries.slice(0, 8)) {
    const vidMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i);
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/i);
    const authorMatch = entry.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/i);
    const pubMatch = entry.match(/<published>([^<]+)<\/published>/i);
    const videoId = vidMatch?.[1]?.trim() || "";
    if (!VIDEO_ID_REGEX.test(videoId)) continue;

    items.push({
      videoId,
      title: decodeBasicXmlEntities(titleMatch?.[1]?.trim() || "Video YouTube"),
      channelTitle: decodeBasicXmlEntities(authorMatch?.[1]?.trim() || "Canal YouTube"),
      publishedAt: pubMatch?.[1]?.trim() || "",
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      source: "youtube_channel_rss",
    });
  }

  return items;
}

/**
 * Optional YouTube Data API v3 search (only active when server-side YOUTUBE_API_KEY is configured).
 */
export async function searchYoutubeDataApi(queryRaw: string, maxResults = 6): Promise<{
  configured: boolean;
  items: YoutubeSearchItem[];
  note?: string;
}> {
  const query = (queryRaw || "").trim().slice(0, 120);
  if (!query) {
    throw new Error("Introdu cuvintele cheie de căutare YouTube.");
  }

  const gate = apConnectorUniversal.assertCallable("youtube_data");
  if (!gate.ok) {
    return {
      configured: false,
      items: [],
      note: gate.error,
    };
  }

  const key = process.env.YOUTUBE_API_KEY!.trim();
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    q: query,
    maxResults: String(Math.min(10, Math.max(1, maxResults))),
    key,
  });

  const resp = await safeConnectorFetch(
    `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
    { headers: { Accept: "application/json" } }
  );
  if (!resp.ok) {
    throw new Error(`YouTube Data API v3 a răspuns cu HTTP ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
      };
    }>;
  };

  const items: YoutubeSearchItem[] = (data.items || [])
    .filter((it) => it?.id?.videoId)
    .map((it) => ({
      videoId: it.id!.videoId!,
      title: decodeBasicXmlEntities(it.snippet?.title || "Video YouTube"),
      channelTitle: decodeBasicXmlEntities(it.snippet?.channelTitle || "YouTube"),
      publishedAt: it.snippet?.publishedAt || "",
      url: `https://www.youtube.com/watch?v=${it.id!.videoId!}`,
      thumbnailUrl:
        it.snippet?.thumbnails?.medium?.url ||
        it.snippet?.thumbnails?.default?.url ||
        `https://i.ytimg.com/vi/${it.id!.videoId!}/hqdefault.jpg`,
      source: "youtube_data_api_v3",
    }));

  return { configured: true, items };
}

function decodeBasicXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
