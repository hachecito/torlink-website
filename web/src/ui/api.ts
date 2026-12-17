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
export type Item = { id: string; name: string; status: string; progress: number; peers: number; speed: number };
export type Seed = { id: string; name: string; status: string; peers: number; uploaded: number };
export type Entry = { name: string; type: "file" | "dir"; size?: number };
export type SearchDoc = { count: number; sources: Record<string, { ok: boolean }>; results: Result[] };

// Sources whose feed carries no swarm data: "0 seeds" there means unknown, not dead.
const NO_HEALTH = new Set(["fitgirl", "subsplease"]);
export const healthUnknown = (r: Result) => (r.healthKnown === undefined ? NO_HEALTH.has(r.source) : !r.healthKnown);

const SOURCE_LABEL: Record<string, string> = {
  fitgirl: "FitGirl", yts: "YTS", "tpb-movies": "TPB", "tpb-tv": "TPB", "tpb-music": "TPB", "tpb-audiobooks": "TPB", "tpb-books": "TPB", bittorrented: "BitTorrented",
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
export const addApi = (magnet: string) => post("/api/add", { magnet }) as Promise<{ outcome?: string }>;
export const controlApi = (id: string, action: string) => post("/api/control", { id, action });
export const downloadsApi = () => call<{ downloads: Item[]; seeds: Seed[] }>("/api/downloads");

export const filePath = (segs: string[]) => "/api/files/" + segs.map(encodeURIComponent).join("/");
export const zipPath = (segs: string[]) => "/api/zip/" + segs.map(encodeURIComponent).join("/");
export const listApi = (segs: string[]) => call<{ entries?: Entry[]; file?: boolean }>(filePath(segs) + "/?ls=1");
