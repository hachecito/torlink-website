// The catalogue: four Stremio addons, called over their public JSON protocol.
//   Cinemeta          popular movies and series, search by title (any language), details; IMDb ids
//   Kitsu             the same for anime, with ids of its own
//   Torrent Catalogs  the most seeded of a period, for the three kinds
//   Torrentio         the torrents of one movie or one episode
// The server calls them, not the browser, so they never see who is asking.
import { buildMagnet } from "../../../src/sources/magnet";

const CINEMETA = "https://v3-cinemeta.strem.io";
const TORRENT_CATALOGS = "https://torrent-catalogs.strem.fun";
const TORRENTIO = "https://torrentio.strem.fun";
export const KITSU = "https://anime-kitsu.strem.fun";

export type Kind = "movie" | "series" | "anime";
export const isKind = (v: unknown): v is Kind => v === "movie" || v === "series" || v === "anime";
export const TITLE_ID = /^(tt\d{5,10}|kitsu:\d{1,7})$/;
// What Torrentio is asked for: a movie's own id, or an episode's (series:season:episode, anime:episode).
export const VIDEO_ID = /^(tt\d{5,10}(:\d{1,4}:\d{1,5})?|kitsu:\d{1,7}(:\d{1,5})?)$/;
export const PERIODS: Record<string, string> = {
  yesterday: "Yesterday",
  week: "This Week",
  lastweek: "Last Week",
  month: "This Month",
  lastmonth: "Last Month",
};

export type Title = { id: string; name: string; year: string; rating: string; poster: string };
export type Episode = { id: string; season: number; number: number; name: string; released: string };
// No episodes means the title is one video: a movie, or an anime movie.
// background is a wide picture and logo the name drawn as in the poster; the lesser known anime has none.
export type TitleDetail = Title & { background: string; logo: string; runtime: string; genres: string[]; description: string; episodes: Episode[] };
export type Quality = "4k" | "1080p" | "720p" | "other";
export type CatalogTorrent = {
  infoHash: string;
  name: string;
  sizeBytes: number;
  seeders: number;
  leechers: number;
  healthKnown: boolean;
  source: string;
  magnet: string;
  quality: Quality;
  tags: string[];
  langs: string[];
  // The torrent holds more than what was asked for; the size is that of the one video.
  multi: boolean;
  // Which file of the torrent the video is, when it holds others too.
  file?: { name: string; index?: number };
};

// ---- fetching, with a short memory so going back and forth does not ask again ----
const TTL_MS = 10 * 60_000;
const MAX_KEPT = 200;
const kept = new Map<string, { at: number; data: unknown }>();

export async function getJson(url: string): Promise<Record<string, unknown>> {
  const hit = kept.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data as Record<string, unknown>;
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  const data = (await r.json()) as Record<string, unknown>;
  kept.delete(url);
  kept.set(url, { at: Date.now(), data });
  while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  return data;
}

// ---- parsing: every field comes from a third party, so nothing is trusted to be there ----
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
export const text = (v: unknown): string =>
  typeof v === "string" ? v.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, n: string) => ENTITIES[n]!).trim() : "";
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const picture = (v: unknown): string => (text(v).startsWith("https://") ? text(v) : "");

export function parseTitle(raw: unknown): Title | null {
  const m = (raw ?? {}) as Record<string, unknown>;
  // Anime also carries an IMDb id, but its episodes go by the Kitsu one, so "id" comes first.
  const id = [m.id, m.imdb_id].find((x): x is string => typeof x === "string" && TITLE_ID.test(x));
  const name = text(m.name);
  if (!id || !name || list(m.genres).includes("Hentai")) return null;
  return {
    id,
    name,
    year: text(m.releaseInfo) || text(m.year),
    rating: text(m.imdbRating),
    poster: picture(m.poster),
  };
}

function parseTitles(doc: Record<string, unknown>): Title[] {
  const seen = new Set<string>();
  return list(doc.metas).flatMap((raw) => {
    const m = parseTitle(raw);
    if (!m || seen.has(m.id)) return [];
    seen.add(m.id);
    return [m];
  });
}

// Torrentio marks languages with flags, which Windows does not draw.
const LANGS: Record<string, string> = {
  "🇪🇸": "Español", "🇲🇽": "Latino", "🇬🇧": "Inglés", "🇮🇹": "Italiano", "🇫🇷": "Francés", "🇩🇪": "Alemán",
  "🇵🇹": "Portugués", "🇧🇷": "Portugués", "🇷🇺": "Ruso", "🇺🇦": "Ucraniano", "🇵🇱": "Polaco", "🇳🇱": "Neerlandés",
  "🇯🇵": "Japonés", "🇰🇷": "Coreano", "🇨🇳": "Chino", "🇮🇳": "Hindi", "🇹🇷": "Turco", "🇸🇪": "Sueco", "🇩🇰": "Danés",
  "🇫🇮": "Finés", "🇳🇴": "Noruego", "🇨🇿": "Checo", "🇭🇺": "Húngaro", "🇷🇴": "Rumano", "🇬🇷": "Griego",
};
const UNITS: Record<string, number> = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };

function qualityOf(label: string): Quality {
  if (/\b(4k|2160p)\b/i.test(label)) return "4k";
  if (/\b1080p\b/i.test(label)) return "1080p";
  if (/\b720p\b/i.test(label)) return "720p";
  return "other";
}

// Many one-episode torrents are a folder, so they look like packs. The name tells them apart: it
// carries the episode (S01E02, 1x02, Cap.102, "- 02") and no range after it (E01-E07, 01~12).
export function namesOneEpisode(name: string, videoId: string): boolean {
  const parts = videoId.split(":");
  if (parts.length < 3) return false;
  const e = `0*${Number(parts.at(-1))}`;
  const anime = parts[0] === "kitsu";
  const s = anime ? "\\d{1,2}" : `0*${Number(parts[1])}`;
  const end = "(?!\\d)(?!\\s*(?:[-~+&]|al?\\s|to\\s)\\s*(?:S\\d{1,2})?[ .]?(?:E|x|Cap\\.?)?\\s*\\d{1,4}(?![\\dp]))(?![ .]?E\\d)";
  const forms = [`S${s}[ ._-]*E${e}${end}`, `(?<!\\d)${s}x${e}${end}`];
  if (anime) forms.push(`(?<!\\d)\\s[-–]\\s${e}(?:v\\d)?${end}`, `\\b(?:EP?|Episode)[ ._]?${e}${end}`);
  else forms.push(`Cap[ ._]*${Number(parts[1])}${parts[2]!.padStart(2, "0")}(?![\\d_])`);
  return new RegExp(forms.join("|"), "i").test(name);
}

// A stream's title is text for people, one thing per line:
//   torrent name
//   path of the video inside it   (only when it is not the whole torrent)
//   👤 seeds 💾 size ⚙️ site
//   flags and audio notes         (only when known)
export function parseStream(raw: unknown, videoId = ""): CatalogTorrent | null {
  const s = (raw ?? {}) as Record<string, unknown>;
  const infoHash = text(s.infoHash).toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(infoHash)) return null; // a direct link, not a torrent
  const lines = (text(s.title) || text(s.description)).split("\n").map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => l.includes("👤") || l.includes("💾"));
  const stats = at < 0 ? "" : lines[at]!;
  const name = (at === 0 ? "" : lines[0]) || infoHash;
  const seeds = /👤\s*(\d+)/u.exec(stats);
  const size = /💾\s*([\d.]+)\s*(KB|MB|GB|TB)/u.exec(stats);
  const site = /⚙\uFE0F?\s*(.+)$/u.exec(stats);
  const notes = at < 0 ? [] : lines.slice(at + 1).flatMap((l) => l.split("/")).map((l) => l.trim()).filter(Boolean);
  const inside = at > 1 ? text((s.behaviorHints as Record<string, unknown> | undefined)?.filename) || lines[1]!.split("/").pop()! : "";
  const index = Number.isInteger(s.fileIdx) ? { index: s.fileIdx as number } : {};
  const label = text(s.name).split("\n").slice(1).join(" ").trim();
  return {
    infoHash,
    name,
    sizeBytes: size ? Math.round(Number(size[1]) * UNITS[size[2]!]!) : 0,
    seeders: seeds ? Number(seeds[1]) : 0,
    leechers: 0,
    healthKnown: seeds !== null,
    source: site ? site[1]!.trim() : "Torrentio",
    magnet: buildMagnet(
      infoHash,
      name,
      list(s.sources).flatMap((x) => (typeof x === "string" && /^tracker:(udp|https?):\/\//.test(x) ? [x.slice(8)] : [])).slice(0, 20),
    ),
    quality: qualityOf(label),
    tags: label ? [label.replace(/^4k\b/i, "4K")] : [],
    langs: [...new Set(notes.flatMap((n) => LANGS[n] ?? []))],
    multi: at > 1 && !namesOneEpisode(name, videoId),
    ...(inside ? { file: { name: inside, ...index } } : {}),
  };
}

// ---- what the endpoints ask for ----
export async function popular(kind: Kind, skip: number): Promise<Title[]> {
  const page = skip ? `/skip=${skip}` : "";
  return parseTitles(await getJson(
    kind === "anime" ? `${KITSU}/catalog/anime/kitsu-anime-popular${page}.json` : `${CINEMETA}/catalog/${kind}/top${page}.json`));
}

export async function searchTitles(kind: Kind, q: string): Promise<Title[]> {
  const search = `search=${encodeURIComponent(q)}.json`;
  return parseTitles(await getJson(
    kind === "anime" ? `${KITSU}/catalog/anime/kitsu-anime-list/${search}` : `${CINEMETA}/catalog/${kind}/top/${search}`));
}

const SEEDED: Record<Kind, string> = { movie: "movie/top-movies", series: "series/top-series", anime: "anime/top-anime" };
export async function mostSeeded(kind: Kind, period: string, skip: number): Promise<Title[]> {
  const extra = `genre=${encodeURIComponent(PERIODS[period]!)}${skip ? `&skip=${skip}` : ""}`;
  return parseTitles(await getJson(`${TORRENT_CATALOGS}/catalog/${SEEDED[kind]}/${extra}.json`));
}

export function parseEpisodes(raw: unknown): Episode[] {
  return list(raw)
    .flatMap((x) => {
      const v = (x ?? {}) as Record<string, unknown>;
      const id = text(v.id);
      const season = Number(v.season ?? 1);
      const number = Number(v.episode ?? v.number);
      if (!VIDEO_ID.test(id) || !/:\d+:\d+$/.test(id) || !Number.isInteger(season) || !Number.isInteger(number)) return [];
      return [{ id, season, number, name: text(v.title) || text(v.name), released: text(v.released) || text(v.firstAired) }];
    })
    .sort((a, b) => (a.season || Infinity) - (b.season || Infinity) || a.number - b.number); // specials (season 0) last
}

export async function titleDetail(kind: Kind, id: string): Promise<TitleDetail | null> {
  const base = kind === "anime" ? KITSU : CINEMETA;
  const meta = (await getJson(`${base}/meta/${kind}/${id}.json`)).meta as Record<string, unknown> | undefined;
  const t = parseTitle(meta);
  if (!t) return null;
  return {
    ...t,
    background: picture(meta!.background),
    logo: picture(meta!.logo),
    runtime: text(meta!.runtime),
    genres: list(meta!.genres ?? meta!.genre).map(text).filter(Boolean),
    description: text(meta!.description),
    episodes: kind === "movie" ? [] : parseEpisodes(meta!.videos),
  };
}

export async function torrentsOf(kind: Kind, videoId: string): Promise<CatalogTorrent[]> {
  const type = kind === "movie" ? "movie" : "series";
  const seen = new Set<string>();
  return list((await getJson(`${TORRENTIO}/stream/${type}/${videoId}.json`)).streams).flatMap((raw) => {
    const t = parseStream(raw, videoId);
    if (!t || seen.has(t.infoHash)) return [];
    seen.add(t.infoHash);
    return [t];
  });
}
