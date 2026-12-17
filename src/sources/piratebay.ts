import { fetchResilient, HttpError, USER_AGENT } from "../util/net";
import { buildMagnet } from "./magnet";
import type { BrowseView, SearchOptions, Source, SourceGroup, SourceId, TorrentResult } from "./types";

const API = "https://apibay.org";

const MOVIE_CATS = new Set([201, 202, 207, 209, 211]);
const TV_CATS = new Set([205, 208, 212]);
// apibay's Audio and Other branches: 101 MP3, 104 FLAC, 102 audio books, 601 e-books, 602 comics.
const MUSIC_CATS = new Set([101, 104]);
const AUDIOBOOK_CATS = new Set([102]);
const BOOK_CATS = new Set([601, 602]);
// Games: 401 PC, 402 Mac, 403 PSx, 404 Xbox 360, 405 Wii, 406 handheld, 499 other.
// 407 (iOS) and 408 (Android) are left out: they are mostly apps.
const GAME_CATS = new Set([401, 402, 403, 404, 405, 406, 499]);

// The category lists a browse draws from. Narrower than the search sets on
// purpose: the top lists exist per category, and these are the main ones.
const MOVIE_BROWSE = [207];
const TV_BROWSE = [208];
const MUSIC_BROWSE = [101, 104];
const AUDIOBOOK_BROWSE = [102];
const BOOK_BROWSE = [601, 602];
const GAME_BROWSE = [401, 402, 403, 404, 405, 406, 499];

const BROWSE_LIMIT = 100;

// 500-599 is the adult branch. Search never reaches it (each source keeps only
// its own categories), and a browse list is filtered here so none can slip in.
const isAdult = (category: number) => category >= 500 && category < 600;

interface ApibayItem {
  id?: string;
  name?: string;
  info_hash?: string;
  seeders?: string;
  leechers?: string;
  num_files?: string;
  size?: string;
  added?: string;
  category?: string;
}

const ZERO_HASH = "0000000000000000000000000000000000000000";

// apibay sends names HTML-escaped ("Kill &rsquo;Em All", "Soul &amp; Funk").
const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—",
};

// The accented Latin-1 letters (&uuml; is U+00FC, &Uuml; is U+00DC): case matters here.
const LATIN: Record<string, string> = {};
"Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml - Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig"
  .split(" ").forEach((n, i) => { if (n !== "-") LATIN[n] = String.fromCharCode(0xc0 + i); });
"agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml - oslash ugrave uacute ucirc uuml yacute thorn yuml"
  .split(" ").forEach((n, i) => { if (n !== "-") LATIN[n] = String.fromCharCode(0xe0 + i); });

export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (name) return LATIN[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function toResult(it: ApibayItem, source: SourceId): TorrentResult | null {
  const infoHash = (it.info_hash ?? "").toLowerCase();
  if (!infoHash || infoHash === ZERO_HASH || it.id === "0") return null;
  const name = decodeEntities(it.name || "Unknown");
  const numFiles = Number(it.num_files);
  return {
    infoHash,
    name,
    sizeBytes: Number(it.size) || 0,
    seeders: Number(it.seeders) || 0,
    leechers: Number(it.leechers) || 0,
    numFiles: Number.isFinite(numFiles) && numFiles > 0 ? numFiles : undefined,
    source,
    magnet: buildMagnet(infoHash, name),
    added: Number(it.added) || undefined,
  };
}

async function requestItems(url: string, opts: SearchOptions): Promise<ApibayItem[]> {
  const res = await fetchResilient(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: opts.signal,
    retries: 1,
  });
  if (!res.ok) throw new HttpError(res.status, `Pirate Bay returned ${res.status}`);
  const json = (await res.json()) as ApibayItem[];
  return Array.isArray(json) ? json : [];
}

// Every Pirate Bay source asks apibay the very same question for one search
// (the categories are filtered afterwards), so five sources used to send five
// identical requests at once, which invites throttling. Requests in flight for
// one URL are shared; the entry goes away as soon as it settles, so nothing is
// cached beyond the moment. A search is one process with one abort signal, so
// whoever asks first speaks for all.
const inflight = new Map<string, Promise<ApibayItem[]>>();

function fetchItems(url: string, opts: SearchOptions): Promise<ApibayItem[]> {
  const shared = inflight.get(url);
  if (shared) return shared;
  const request = requestItems(url, opts).finally(() => inflight.delete(url));
  inflight.set(url, request);
  return request;
}

// apibay answers an empty search with one placeholder row instead of [].
function isNoResultsSentinel(items: ApibayItem[]): boolean {
  return items.length === 1 && items[0]?.id === "0";
}

// apibay caches search results per exact URL, and a query can be stuck with a
// bogus sentinel on one URL form while the alternate form answers fine. One
// retry on the explicit-category form re-rolls that cache key; a genuinely
// empty search costs one extra request and still comes back empty.
async function searchItems(q: string, opts: SearchOptions): Promise<ApibayItem[]> {
  const items = await fetchItems(`${API}/q.php?q=${encodeURIComponent(q)}`, opts);
  if (!isNoResultsSentinel(items)) return items;
  return fetchItems(`${API}/q.php?q=${encodeURIComponent(q)}&cat=0`, opts);
}

// One list per category: the top 100 by seeds, the top 100 of the last 48
// hours, or the 50 newest uploads.
function browseUrl(category: number, view: BrowseView): string {
  if (view === "48h") return `${API}/precompiled/data_top100_48h_${category}.json`;
  if (view === "recent") return `${API}/q.php?q=category:${category}`;
  return `${API}/precompiled/data_top100_${category}.json`;
}

async function browse(
  categories: readonly number[],
  view: BrowseView,
  source: SourceId,
  opts: SearchOptions,
): Promise<TorrentResult[]> {
  const lists = await Promise.all(categories.map((c) => fetchItems(browseUrl(c, view), opts)));
  const seen = new Set<string>();
  const out: TorrentResult[] = [];
  for (const it of lists.flat()) {
    if (isAdult(Number(it.category))) continue;
    const r = toResult(it, source);
    if (!r || seen.has(r.infoHash)) continue;
    seen.add(r.infoHash);
    out.push(r);
  }
  // The top lists are by seeds, the recent list by upload time.
  out.sort(
    view === "recent"
      ? (a, b) => (b.added ?? 0) - (a.added ?? 0)
      : (a, b) => b.seeders - a.seeders || (b.added ?? 0) - (a.added ?? 0),
  );
  return out.slice(0, BROWSE_LIMIT);
}

async function search(
  query: string,
  cats: Set<number>,
  source: SourceId,
  opts: SearchOptions,
): Promise<TorrentResult[]> {
  const items = await searchItems(query, opts);
  const out: TorrentResult[] = [];
  for (const it of items) {
    if (!cats.has(Number(it.category))) continue;
    const r = toResult(it, source);
    if (r) out.push(r);
  }
  return out;
}

function tpb(id: SourceId, group: SourceGroup, cats: Set<number>, browseCats: readonly number[]): Source {
  return {
    id,
    label: "TPB",
    groups: [group],
    homepage: "https://thepiratebay.org",
    reportsHealth: true,
    // An empty query is a browse of the top list, as it always was.
    search: (query, opts = {}) => {
      const q = query.trim();
      return q ? search(q, cats, id, opts) : browse(browseCats, "top", id, opts);
    },
    browse: (view, opts = {}) => browse(browseCats, view, id, opts),
  };
}

export const tpbMovies = tpb("tpb-movies", "Movies", MOVIE_CATS, MOVIE_BROWSE);
export const tpbTv = tpb("tpb-tv", "TV", TV_CATS, TV_BROWSE);
export const tpbMusic = tpb("tpb-music", "Audio", MUSIC_CATS, MUSIC_BROWSE);
export const tpbAudiobooks = tpb("tpb-audiobooks", "Audio", AUDIOBOOK_CATS, AUDIOBOOK_BROWSE);
export const tpbBooks = tpb("tpb-books", "Books", BOOK_CATS, BOOK_BROWSE);
export const tpbGames = tpb("tpb-games", "Games", GAME_CATS, GAME_BROWSE);
