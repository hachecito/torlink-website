// The movie catalogue: three Stremio addons, called over their public JSON protocol.
//   Cinemeta          popular movies, search by title (any language) and details, by IMDb id
//   Torrent Catalogs  the most seeded movies of a period
//   Torrentio         the torrents of one movie, by IMDb id
// The server calls them, not the browser, so they never see who is asking.
import { buildMagnet } from "../../../src/sources/magnet";

const CINEMETA = "https://v3-cinemeta.strem.io";
const TORRENT_CATALOGS = "https://torrent-catalogs.strem.fun";
const TORRENTIO = "https://torrentio.strem.fun";

export const MOVIE_ID = /^tt\d{5,10}$/;
export const PERIODS: Record<string, string> = {
  yesterday: "Yesterday",
  week: "This Week",
  lastweek: "Last Week",
  month: "This Month",
  lastmonth: "Last Month",
};

export type Movie = { id: string; name: string; year: string; rating: string; poster: string };
export type MovieDetail = Movie & { runtime: string; genres: string[]; description: string };
export type Quality = "4k" | "1080p" | "720p" | "other";
export type MovieTorrent = {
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
  // The torrent holds more files than this movie; the size is the movie's alone.
  multi: boolean;
};

// ---- fetching, with a short memory so going back and forth does not ask again ----
const TTL_MS = 10 * 60_000;
const MAX_KEPT = 200;
const kept = new Map<string, { at: number; data: unknown }>();

async function getJson(url: string): Promise<Record<string, unknown>> {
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
const text = (v: unknown): string =>
  typeof v === "string" ? v.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, n: string) => ENTITIES[n]!).trim() : "";
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function parseMovie(raw: unknown): Movie | null {
  const m = (raw ?? {}) as Record<string, unknown>;
  const id = [m.imdb_id, m.id].find((x): x is string => typeof x === "string" && MOVIE_ID.test(x));
  const name = text(m.name);
  if (!id || !name) return null;
  const poster = text(m.poster);
  return {
    id,
    name,
    year: text(m.releaseInfo) || text(m.year),
    rating: text(m.imdbRating),
    poster: poster.startsWith("https://") ? poster : "",
  };
}

function parseMovies(doc: Record<string, unknown>): Movie[] {
  const seen = new Set<string>();
  return list(doc.metas).flatMap((raw) => {
    const m = parseMovie(raw);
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

// A stream's title is text for people, one thing per line:
//   torrent name
//   path of the movie inside it   (only when the torrent holds more than the movie)
//   👤 seeds 💾 size ⚙️ site
//   flags and audio notes         (only when known)
export function parseStream(raw: unknown): MovieTorrent | null {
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
    multi: at > 1,
  };
}

// ---- what the endpoints ask for ----
export async function popular(skip: number): Promise<Movie[]> {
  return parseMovies(await getJson(`${CINEMETA}/catalog/movie/top${skip ? `/skip=${skip}` : ""}.json`));
}

export async function searchMovies(q: string): Promise<Movie[]> {
  return parseMovies(await getJson(`${CINEMETA}/catalog/movie/top/search=${encodeURIComponent(q)}.json`));
}

export async function mostSeeded(period: string, skip: number): Promise<Movie[]> {
  const extra = `genre=${encodeURIComponent(PERIODS[period]!)}${skip ? `&skip=${skip}` : ""}`;
  return parseMovies(await getJson(`${TORRENT_CATALOGS}/catalog/movie/top-movies/${extra}.json`));
}

export async function movieDetail(id: string): Promise<MovieDetail | null> {
  const meta = (await getJson(`${CINEMETA}/meta/movie/${id}.json`)).meta as Record<string, unknown> | undefined;
  const m = parseMovie(meta);
  if (!m) return null;
  return {
    ...m,
    runtime: text(meta!.runtime),
    genres: list(meta!.genres ?? meta!.genre).map(text).filter(Boolean),
    description: text(meta!.description),
  };
}

export async function movieTorrents(id: string): Promise<MovieTorrent[]> {
  const seen = new Set<string>();
  return list((await getJson(`${TORRENTIO}/stream/movie/${id}.json`)).streams).flatMap((raw) => {
    const t = parseStream(raw);
    if (!t || seen.has(t.infoHash)) return [];
    seen.add(t.infoHash);
    return [t];
  });
}
