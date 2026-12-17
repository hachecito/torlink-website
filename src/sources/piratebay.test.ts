import { describe, it, expect, vi, beforeEach } from "vitest";
import { decodeEntities, tpbAudiobooks, tpbBooks, tpbGames, tpbMovies, tpbMusic, tpbTv } from "./piratebay";
import { fetchResilient } from "../util/net";

vi.mock("../util/net", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../util/net")>();
  return { ...actual, fetchResilient: vi.fn() };
});

const mockFetch = vi.mocked(fetchResilient);

const page = (items: unknown[]): Response =>
  ({ ok: true, status: 200, json: async () => items }) as unknown as Response;

// apibay answers an empty search with this single placeholder instead of [].
const SENTINEL = {
  id: "0",
  name: "No results returned",
  info_hash: "0000000000000000000000000000000000000000",
  category: "0",
};

const movieRow = {
  id: "1",
  name: "Dune Part Two 2024 1080p",
  info_hash: "a".repeat(40),
  seeders: "12",
  leechers: "3",
  size: "4000",
  num_files: "2",
  added: "1700000000",
  category: "207",
};

const askedUrl = (call: number): string => String(mockFetch.mock.calls[call]![0]);

beforeEach(() => {
  mockFetch.mockReset();
});

// apibay caches search results per exact URL, and a query can be stuck with
// the sentinel on one URL form while the alternate form answers fine (live:
// q=metallica is poisoned bare but healthy with &cat=0; q=dune the other way
// around). One retry on the other form re-rolls that cache key instead of
// showing the user an empty column.
describe("apibay sentinel retry", () => {
  it("retries with cat=0 when a search comes back as the no-results sentinel", async () => {
    mockFetch.mockResolvedValueOnce(page([SENTINEL]));
    mockFetch.mockResolvedValueOnce(page([movieRow]));
    const results = await tpbMovies.search("metallica");
    expect(results.map((r) => r.name)).toEqual([movieRow.name]);
    expect(askedUrl(0)).toBe("https://apibay.org/q.php?q=metallica");
    expect(askedUrl(1)).toBe("https://apibay.org/q.php?q=metallica&cat=0");
  });

  it("asks once when the search returns real rows", async () => {
    mockFetch.mockResolvedValueOnce(page([movieRow]));
    await tpbMovies.search("dune");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("returns empty when both forms answer with the sentinel", async () => {
    mockFetch.mockResolvedValueOnce(page([SENTINEL]));
    mockFetch.mockResolvedValueOnce(page([SENTINEL]));
    expect(await tpbMovies.search("qqqqzzzz")).toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("never retries a browse, which hits the precompiled feed", async () => {
    mockFetch.mockResolvedValueOnce(page([movieRow]));
    await tpbMovies.search("");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(askedUrl(0)).toContain("/precompiled/");
  });
});

const row = (category: string, name: string, seeders = "5", added = "1700000000") => ({
  ...movieRow,
  id: name,
  name,
  category,
  seeders,
  added,
  info_hash: Buffer.from(name).toString("hex").padEnd(40, "0").slice(0, 40),
});

// One search over the whole site, then each source keeps only its own apibay
// categories: 101 MP3 and 104 FLAC, 102 audio books, 601 e-books and 602 comics.
describe("music, audiobooks and books", () => {
  const mixed = [
    row("101", "Album MP3"),
    row("104", "Album FLAC"),
    row("102", "Novel audiobook"),
    row("601", "Novel epub"),
    row("602", "Comic cbr"),
    row("207", "A movie"),
  ];

  it("music keeps MP3 and FLAC only", async () => {
    mockFetch.mockResolvedValueOnce(page(mixed));
    expect((await tpbMusic.search("album")).map((r) => r.name)).toEqual(["Album MP3", "Album FLAC"]);
  });

  it("audiobooks keeps category 102 only", async () => {
    mockFetch.mockResolvedValueOnce(page(mixed));
    expect((await tpbAudiobooks.search("novel")).map((r) => r.name)).toEqual(["Novel audiobook"]);
  });

  it("books keeps e-books and comics", async () => {
    mockFetch.mockResolvedValueOnce(page(mixed));
    expect((await tpbBooks.search("novel")).map((r) => r.name)).toEqual(["Novel epub", "Comic cbr"]);
  });

  it("music and audiobooks share the Audio tab, books has its own", () => {
    expect([tpbMusic.groups, tpbAudiobooks.groups, tpbBooks.groups]).toEqual([["Audio"], ["Audio"], ["Books"]]);
  });

  it("4K movies and shows count as movies and TV", async () => {
    mockFetch.mockResolvedValueOnce(page([row("211", "A 4K movie"), row("212", "A 4K show")]));
    expect((await tpbMovies.search("x")).map((r) => r.name)).toEqual(["A 4K movie"]);
    mockFetch.mockResolvedValueOnce(page([row("211", "A 4K movie"), row("212", "A 4K show")]));
    expect((await tpbTv.search("y")).map((r) => r.name)).toEqual(["A 4K show"]);
  });
});

describe("games", () => {
  it("keeps PC, Mac and console games, not iOS or Android apps", async () => {
    mockFetch.mockResolvedValueOnce(
      page([row("401", "PC game"), row("403", "PS3 game"), row("499", "Retro ROMs"), row("407", "iOS app"), row("408", "Android app"), row("207", "A movie")]),
    );
    expect((await tpbGames.search("game")).map((r) => r.name)).toEqual(["PC game", "PS3 game", "Retro ROMs"]);
    expect(tpbGames.groups).toEqual(["Games"]);
  });
});

describe("browse lists", () => {
  it("asks the top, 48 hour and newest list of each category", async () => {
    mockFetch.mockResolvedValue(page([]));
    await tpbMusic.browse!("top");
    await tpbMusic.browse!("48h");
    await tpbMusic.browse!("recent");
    expect([0, 1, 2, 3, 4, 5].map(askedUrl)).toEqual([
      "https://apibay.org/precompiled/data_top100_101.json",
      "https://apibay.org/precompiled/data_top100_104.json",
      "https://apibay.org/precompiled/data_top100_48h_101.json",
      "https://apibay.org/precompiled/data_top100_48h_104.json",
      "https://apibay.org/q.php?q=category:101",
      "https://apibay.org/q.php?q=category:104",
    ]);
  });

  it("an empty query is the top list, as before", async () => {
    mockFetch.mockResolvedValue(page([]));
    await tpbMovies.search("");
    expect(askedUrl(0)).toBe("https://apibay.org/precompiled/data_top100_207.json");
  });

  it("merges the lists, drops repeats and orders by seeds", async () => {
    mockFetch.mockResolvedValueOnce(page([row("101", "Low", "3"), row("101", "High", "90")]));
    mockFetch.mockResolvedValueOnce(page([row("104", "Mid", "40"), row("101", "High", "90")]));
    expect((await tpbMusic.browse!("top")).map((r) => r.name)).toEqual(["High", "Mid", "Low"]);
  });

  it("orders the newest list by upload time", async () => {
    mockFetch.mockResolvedValue(page([row("102", "Old", "50", "100"), row("102", "New", "1", "900")]));
    expect((await tpbAudiobooks.browse!("recent")).map((r) => r.name)).toEqual(["New", "Old"]);
  });

  it("never lets an adult row through", async () => {
    mockFetch.mockResolvedValue(page([row("501", "Adult"), row("505", "Adult HD"), row("207", "A movie")]));
    expect((await tpbMovies.browse!("top")).map((r) => r.name)).toEqual(["A movie"]);
  });

  it("sources asking the same thing at once send one request", async () => {
    mockFetch.mockResolvedValue(page([row("207", "A movie"), row("101", "An album"), row("601", "A book")]));
    const all = await Promise.all([tpbMovies, tpbTv, tpbMusic, tpbAudiobooks, tpbBooks].map((s) => s.search("shared")));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(all.map((r) => r.map((x) => x.name))).toEqual([["A movie"], [], ["An album"], [], ["A book"]]);
  });
});

describe("names", () => {
  it("decodes accented letters, keeping the case", () => {
    expect(decodeEntities("M&uuml;ller &Uuml;ber ma&ntilde;ana caf&eacute; &szlig; &Ntilde;")).toBe("M\u00fcller \u00dcber ma\u00f1ana caf\u00e9 \u00df \u00d1");
  });

  it("decodes the HTML entities apibay leaves in them", async () => {
    expect(decodeEntities("Kill &rsquo;Em All &amp; More &#39;x&#39; &#x41; &unknown; &quot;q&quot;")).toBe(
      "Kill \u2019Em All & More 'x' A &unknown; \"q\"",
    );
    mockFetch.mockResolvedValueOnce(page([{ ...movieRow, name: "Dune &amp; Co" }]));
    expect((await tpbMovies.search("dune")).map((r) => r.name)).toEqual(["Dune & Co"]);
  });
});
