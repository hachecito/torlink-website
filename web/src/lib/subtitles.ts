// Subtitles come from the public OpenSubtitles addon of Stremio: no account, no key.
// It only knows IMDb ids, so an anime episode is first looked up in Kitsu, which gives both.
import { getJson, KITSU, list, text, type Kind } from "./catalog";

const ADDON = "https://opensubtitles-v3.strem.io";
const FILES = "https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/";
// What identifies a file: its number and, for some, the encoding it was written in.
export const FILE_ID = /^\d{1,15}(~[a-z0-9-]{2,20})?$/i;
const MAX_BYTES = 5 * 1024 * 1024;

export type Subtitle = { file: string; name: string; lang: string; format: string; fps: string };

// The codes that are not standard, or that would be told apart badly.
const NAMES: Record<string, string> = {
  spl: "Español latino", ea: "Español latino", spn: "Español", pob: "Portugués de Brasil",
  zht: "Chino tradicional", zhc: "Chino", zhe: "Chino", mne: "Montenegrino",
};
const languages = new Intl.DisplayNames("es", { type: "language", fallback: "none" });
export function langName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  let name: string | undefined;
  try { name = languages.of(code); } catch { /* not a language code */ }
  return name ? name[0]!.toUpperCase() + name.slice(1) : code || "Otro";
}

export function parseSubtitle(raw: unknown): Subtitle | null {
  const s = (raw ?? {}) as Record<string, unknown>;
  const url = text(s.url);
  if (!url.startsWith(FILES)) return null;
  const [id, query] = url.slice(FILES.length).split("?");
  const encoding = new URLSearchParams(query).get("senc");
  const file = encoding ? `${id}~${encoding}` : id!;
  if (!FILE_ID.test(file)) return null;
  const fps = Number(s.fpsMilli) / 1000;
  return {
    file,
    name: text(s.movieReleaseName) || text(s.subtitleFileName) || `Subtítulo ${id}`,
    lang: langName(text(s.lang)),
    format: text(s.releaseFormat),
    fps: fps > 0 ? `${Number(fps.toFixed(3))} fps` : "",
  };
}

// The addresses to try for a title or episode, in order; none when an anime has no IMDb id.
export function imdbPaths(kind: Kind, videoId: string, meta?: Record<string, unknown>): string[] {
  if (!videoId.startsWith("kitsu:")) return [`${kind === "movie" || !videoId.includes(":") ? "movie" : "series"}/${videoId}`];
  const episode = videoId.split(":").length === 3;
  const v = (episode ? list(meta?.videos).find((x) => (x as Record<string, unknown> | null)?.id === videoId) : meta) as Record<string, unknown> | undefined;
  const id = text(v?.imdb_id);
  if (!/^tt\d{5,10}$/.test(id)) return [];
  if (!episode) return [`movie/${id}`];
  const [season, number, absolute] = [v!.imdbSeason, v!.imdbEpisode, v!.absoluteEpisode].map((n) => (Number.isInteger(n) ? (n as number) : -1)) as [number, number, number];
  if (season < 0 || number < 0) return [];
  // OpenSubtitles counts the long ones without seasons: One Piece 7x10 is there as 1x101.
  return [`series/${id}:${season}:${number}`, ...(season > 1 && absolute > number ? [`series/${id}:1:${absolute}`] : [])];
}

export async function subtitlesOf(kind: Kind, videoId: string): Promise<Subtitle[]> {
  const kitsu = /^kitsu:\d+/.exec(videoId)?.[0];
  const meta = kitsu ? ((await getJson(`${KITSU}/meta/anime/${kitsu}.json`)).meta as Record<string, unknown> | undefined) : undefined;
  for (const path of imdbPaths(kind, videoId, meta)) {
    const seen = new Set<string>();
    const found = list((await getJson(`${ADDON}/subtitles/${path}.json`)).subtitles).flatMap((raw) => {
      const s = parseSubtitle(raw);
      if (!s || seen.has(s.file)) return [];
      seen.add(s.file);
      return [s];
    });
    if (found.length > 0) return found;
  }
  return [];
}

// The addon turns every file into UTF-8.
export async function subtitleFile(file: string): Promise<ArrayBuffer> {
  const [id, encoding] = file.split("~");
  const r = await fetch(FILES + id + (encoding ? `?senc=${encoding}` : ""), { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`subtitles answered ${r.status}`);
  if (Number(r.headers.get("content-length")) > MAX_BYTES) throw new Error("subtitle too big");
  const data = await r.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_BYTES) throw new Error("not a subtitle");
  return data;
}

export function fileName(name: string): string {
  const clean = name.replace(/[\s\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ").trim().slice(0, 180) || "subtitulo";
  return /\.srt$/i.test(clean) ? clean : `${clean}.srt`;
}
