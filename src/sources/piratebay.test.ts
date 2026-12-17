import { describe, it, expect, vi, beforeEach } from "vitest";
import { tpbAudiobooks, tpbBooks, tpbMovies, tpbMusic } from "./piratebay";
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

// One search over the whole site, then each source keeps only its own apibay
// categories: 101 MP3 and 104 FLAC, 102 audio books, 601 e-books and 602 comics.
describe("music, audiobooks and books", () => {
  const row = (category: string, name: string) => ({ ...movieRow, id: name, name, category, info_hash: name.length.toString().padStart(40, "b") });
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

  it("an empty query browses the matching top 100 list", async () => {
    mockFetch.mockResolvedValue(page([]));
    await tpbMusic.search("");
    await tpbAudiobooks.search("");
    await tpbBooks.search("");
    expect(askedUrl(0)).toBe("https://apibay.org/precompiled/data_top100_101.json");
    expect(askedUrl(1)).toBe("https://apibay.org/precompiled/data_top100_102.json");
    expect(askedUrl(2)).toBe("https://apibay.org/precompiled/data_top100_601.json");
  });

  it("each source feeds its own tab", () => {
    expect([tpbMusic.groups, tpbAudiobooks.groups, tpbBooks.groups]).toEqual([["Music"], ["Audiobooks"], ["Books"]]);
  });
});
