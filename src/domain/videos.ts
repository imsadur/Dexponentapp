/**
 * Manager videos on a DTF: walkthroughs, strategy explainers, AMA recordings. Each video is either a link
 * (YouTube, Vimeo or a direct .mp4/.webm file) or a file uploaded and kept in this browser's file store.
 */

export type DtfVideo = {
  id: string;
  title: string;
  description: string;
  /** A link the manager pasted. */
  url?: string;
  /** An uploaded file, stored under videoFileKey(farmId, id). */
  file?: { name: string; size: number; type: string };
  /** Small JPEG data URL captured from an uploaded file. */
  poster?: string;
  at: string;
};

export const MAX_VIDEOS = 12;
export const MAX_VIDEO_MB = 200;
export const VIDEO_TITLE_MAX = 80;
export const VIDEO_DESC_MAX = 240;
export const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime";

export const videoFileKey = (farmId: string, videoId: string) => `${farmId}:video-${videoId}`;

export type VideoSource =
  | { kind: "youtube"; id: string; url: string }
  | { kind: "vimeo"; id: string; url: string }
  | { kind: "direct"; url: string };

const YT_ID = /^[\w-]{11}$/;

/** Recognises YouTube, Vimeo and direct https video links. Anything else is rejected. */
export function parseVideoUrl(raw: string): VideoSource | null {
  const text = raw.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\.|^m\./, "").toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be") return ytOf(parts[0]);
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") return ytOf(url.searchParams.get("v") ?? "");
    if (["shorts", "embed", "live", "v"].includes(parts[0])) return ytOf(parts[1]);
    return null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = [...parts].reverse().find((p) => /^\d{5,12}$/.test(p));
    return id ? { kind: "vimeo", id, url: `https://vimeo.com/${id}` } : null;
  }
  if (url.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(url.pathname)) return { kind: "direct", url: url.toString() };
  return null;
}

function ytOf(id: string | undefined): VideoSource | null {
  return id && YT_ID.test(id) ? { kind: "youtube", id, url: `https://www.youtube.com/watch?v=${id}` } : null;
}

/** Player address for links; uploads and direct files play in a <video> element instead. */
export function embedUrl(src: VideoSource): string | null {
  if (src.kind === "youtube") return `https://www.youtube-nocookie.com/embed/${src.id}?autoplay=1&rel=0&modestbranding=1`;
  if (src.kind === "vimeo") return `https://player.vimeo.com/video/${src.id}?autoplay=1&dnt=1`;
  return null;
}

export function thumbnailUrl(video: DtfVideo): string | null {
  if (video.poster) return video.poster;
  const src = video.url ? parseVideoUrl(video.url) : null;
  return src?.kind === "youtube" ? `https://i.ytimg.com/vi/${src.id}/hqdefault.jpg` : null;
}

export function sourceLabel(video: DtfVideo): string {
  if (video.file) return "Uploaded video";
  const src = video.url ? parseVideoUrl(video.url) : null;
  if (src?.kind === "youtube") return "YouTube";
  if (src?.kind === "vimeo") return "Vimeo";
  try {
    return video.url ? new URL(video.url).hostname.replace(/^www\./, "") : "Video";
  } catch {
    return "Video";
  }
}

export type VideoDraft = { title: string; description: string; url: string; hasFile: boolean };

export function videoErrors(d: VideoDraft): Partial<Record<"title" | "description" | "url", string>> {
  const out: Partial<Record<"title" | "description" | "url", string>> = {};
  const title = d.title.trim();
  if (!title) out.title = "Give the video a title.";
  else if (title.length > VIDEO_TITLE_MAX) out.title = `Use ${VIDEO_TITLE_MAX} characters or fewer.`;
  if (d.description.trim().length > VIDEO_DESC_MAX) out.description = `Use ${VIDEO_DESC_MAX} characters or fewer.`;
  if (!d.hasFile) {
    if (!d.url.trim()) out.url = "Paste a link or upload a video file.";
    else if (!parseVideoUrl(d.url)) out.url = "Use a YouTube or Vimeo link, or a direct https link to an .mp4 or .webm file.";
  }
  return out;
}

/** Reads stored videos defensively: drops entries without a title or a usable source. */
export function cleanVideos(list: unknown): DtfVideo[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (v): v is DtfVideo =>
      !!v && typeof v.id === "string" && typeof v.title === "string" && v.title.trim() !== "" &&
      ((typeof v.url === "string" && !!parseVideoUrl(v.url)) || (!!v.file && typeof v.file.name === "string")),
  );
}
