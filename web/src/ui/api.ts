import type { CatalogTorrent, Kind, Title, TitleDetail } from "../lib/catalog";
import type { Subtitle } from "../lib/subtitles";

export type Result = {
  infoHash: string;
  name: string;
  sizeBytes: number;
  seeders: number;
  leechers: number;
  source: string;
  magnet: string;
  added?: number;
  healthKnown?: boolean;
};
export type Item = { id: string; name: string; status: string; progress: number; peers: number; speed: number; only?: string[]; error?: string };
export type Seed = { id: string; name: string; status: string; peers: number; uploaded: number; only?: string[] };
export type Entry = { name: string; type: "file" | "dir"; size?: number };
export type BrowseView = "top" | "48h" | "recent";
export type SearchDoc = { count: number; sources: Record<string, { ok: boolean }>; results: Result[] };

// Sources whose feed carries no swarm data: "0 seeds" there means unknown, not dead.
const NO_HEALTH = new Set(["fitgirl", "subsplease"]);
export const healthUnknown = (r: Result) => (r.healthKnown === undefined ? NO_HEALTH.has(r.source) : !r.healthKnown);

const SOURCE_LABEL: Record<string, string> = {
  fitgirl: "FitGirl", yts: "YTS", bittorrented: "BitTorrented",
  "tpb-movies": "TPB Películas", "tpb-tv": "TPB Series", "tpb-music": "TPB Música",
  "tpb-audiobooks": "TPB Audiolibros", "tpb-books": "TPB Libros", "tpb-games": "TPB Juegos",
  eztv: "EZTV", nyaa: "Nyaa", subsplease: "SubsPlease",
};
export const sourceLabel = (id: string) => SOURCE_LABEL[id] ?? id;

export class ApiError extends Error {}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  if (r.status === 401) {
    location.href = "/login";
    throw new ApiError("sesión caducada");
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError((data && data.error) || `error ${r.status}`);
  return data as T;
}

const post = (url: string, body: unknown) =>
  call<Record<string, unknown>>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const searchApi = (q: string, category: string, signal: AbortSignal) =>
  call<SearchDoc>(`/api/search?q=${encodeURIComponent(q)}${category ? `&category=${category}` : ""}`, { signal });
// A category's top, last-48-hours or newest rows, no query needed (The Pirate Bay's own lists).
export const browseApi = (category: string, view: BrowseView, signal: AbortSignal) =>
  call<SearchDoc>(`/api/search?view=${view}${category ? `&category=${category}` : ""}`, { signal });
// `file` downloads only that file of the torrent.
export type PackFile = NonNullable<CatalogTorrent["file"]>;
export const addApi = (magnet: string, file?: PackFile) => post("/api/add", { magnet, file }) as Promise<{ outcome?: string }>;
export const controlApi = (id: string, action: string) => post("/api/control", { id, action });
export const downloadsApi = () => call<{ downloads: Item[]; seeds: Seed[] }>("/api/downloads");

// ---- the catalogue ----
export type { CatalogTorrent, Episode, Kind, Title, TitleDetail } from "../lib/catalog";
export type CatalogList = "popular" | "seeded";
export type Period = "yesterday" | "week" | "lastweek" | "month" | "lastmonth";
type Ask = { kind: Kind; q: string; list: CatalogList; period: Period; skip: number };
export const catalogApi = ({ kind, q, list, period, skip }: Ask, signal: AbortSignal) =>
  call<{ titles: Title[] }>("/api/catalog?" + new URLSearchParams(q ? { kind, q } : { kind, list, period, skip: String(skip) }), { signal });
export const titleApi = (kind: Kind, id: string, signal: AbortSignal) =>
  call<{ title: TitleDetail }>("/api/catalog/item?" + new URLSearchParams({ kind, id }), { signal });
export const torrentsApi = (kind: Kind, video: string, signal: AbortSignal) =>
  call<{ torrents: CatalogTorrent[] }>("/api/catalog/torrents?" + new URLSearchParams({ kind, video }), { signal });

export type { Subtitle } from "../lib/subtitles";
export const subtitlesApi = (kind: Kind, video: string, signal: AbortSignal) =>
  call<{ subtitles: Subtitle[] }>("/api/catalog/subtitles?" + new URLSearchParams({ kind, video }), { signal });
export const subtitlePath = (s: Subtitle) => "/api/catalog/subtitles/file?" + new URLSearchParams({ file: s.file, name: s.name });

export const filePath = (segs: string[]) => "/api/files/" + segs.map(encodeURIComponent).join("/");
export const zipPath = (segs: string[]) => "/api/zip/" + segs.map(encodeURIComponent).join("/");
export const listApi = (segs: string[]) => call<{ entries?: Entry[]; file?: boolean }>(filePath(segs) + "/?ls=1");
