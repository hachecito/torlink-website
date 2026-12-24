import { describe, expect, it } from "vitest";
import { namesOneEpisode, parseEpisodes, parseStream, parseTitle } from "./catalog";

const HASH = "65fc916711647cfe3a5ab0e3718f776414a5914f";
const stream = (name: string, title: string, more = {}) => parseStream({ name, title, infoHash: HASH, ...more })!;

describe("parseStream", () => {
  it("reads name, seeds, size, site, quality and languages", () => {
    const t = stream("Torrentio\n4k HDR", "La noche [4K][ES-EN]\n👤 12 💾 1.5 GB ⚙️ Wolfmax4k\n🇬🇧 / 🇪🇸");
    expect(t).toMatchObject({
      name: "La noche [4K][ES-EN]", seeders: 12, healthKnown: true, sizeBytes: 1.5 * 1024 ** 3, source: "Wolfmax4k",
      quality: "4k", tags: ["4K HDR"], langs: ["Inglés", "Español"], multi: false,
    });
    expect(t.magnet).toContain(`xt=urn:btih:${HASH}`);
  });

  it("marks a torrent that holds more than the movie and keeps the torrent's name", () => {
    const t = stream("Torrentio\n1080p", "Collection 1080p\nfolder/Movie.mkv\n👤 4 💾 900 MB ⚙️ EXT\nMulti Subs / 🇲🇽");
    expect(t).toMatchObject({ name: "Collection 1080p", multi: true, langs: ["Latino"], source: "EXT", file: { name: "Movie.mkv" } });
    const known = stream("T", "Pack\ndir/a.mkv\n👤 1", { fileIdx: 4, behaviorHints: { filename: "a.mkv" } });
    expect(known.file).toEqual({ name: "a.mkv", index: 4 });
  });

  it("says unknown, not zero seeds, when the text changes shape", () => {
    expect(stream("Torrentio", "Some movie")).toMatchObject({
      name: "Some movie", healthKnown: false, sizeBytes: 0, quality: "other", tags: [], source: "Torrentio", multi: false,
    });
  });

  it("adds the trackers it is given and ignores anything else", () => {
    const t = stream("T\n720p", "X\n👤 1 💾 1 GB ⚙️ A", { sources: ["tracker:udp://t.example:1/a", "dht:abc", "tracker:javascript:x", 5] });
    expect(t.magnet).toContain(encodeURIComponent("udp://t.example:1/a"));
    expect(t.magnet).not.toContain("javascript");
  });

  it("drops what is not a torrent", () => {
    expect(parseStream({ name: "x", title: "y", url: "https://host/file.mp4" })).toBeNull();
    expect(parseStream(null)).toBeNull();
  });
});

describe("namesOneEpisode", () => {
  const yes: [string, string][] = [
    ["Breaking.Bad.S01E01.1080p.BluRay.x264", "tt0903747:1:1"], ["Breaking Bad 1x01 [HDTV]", "tt0903747:1:1"],
    ["Breaking Bad - Temporada 1 [HDTV][Cap.101][Castellano]", "tt0903747:1:1"], ["Show S01E01 - 1080p WEB", "tt0903747:1:1"],
    ["[SubsPlease] One Piece - 1100 (1080p) [ABCD]", "kitsu:12:1100"], ["Naruto - 05v2 [720p]", "kitsu:11:5"], ["Frieren S01E05 1080p", "kitsu:46474:5"],
  ];
  const no: [string, string][] = [
    ["Breaking.Bad.S01.1080p", "tt0903747:1:1"], ["Breaking Bad S01e01-07 [1080p]", "tt0903747:1:1"], ["Show S01E01-E13", "tt0903747:1:1"],
    ["Show S01E01E02", "tt0903747:1:1"], ["Show 1x01 al 1x07", "tt0903747:1:1"], ["Show [Cap.101_107]", "tt0903747:1:1"],
    ["Show S01E10", "tt0903747:1:1"], ["Show S02E01", "tt0903747:1:1"], ["One Piece 001 - 100", "kitsu:12:100"], ["Naruto - 01-12", "kitsu:11:1"],
    ["Naruto - 01 ~ 220", "kitsu:11:1"], ["A movie S01E01", "tt0063350"],
  ];
  it.each(yes)("%s is one episode", (name, id) => expect(namesOneEpisode(name, id)).toBe(true));
  it.each(no)("%s is not", (name, id) => expect(namesOneEpisode(name, id)).toBe(false));

  it("keeps a folder with one episode out of the packs", () => {
    const title = (n: string) => `${n}\nfile.mkv\n👤 4 💾 900 MB ⚙️ EXT`;
    expect(parseStream({ name: "T\n1080p", title: title("Show S01E01"), infoHash: HASH }, "tt0903747:1:1")?.multi).toBe(false);
    expect(parseStream({ name: "T\n1080p", title: title("Show S01"), infoHash: HASH }, "tt0903747:1:1")?.multi).toBe(true);
  });
});

describe("parseEpisodes", () => {
  it("reads both shapes, sorts, leaves specials last and drops a movie's single video", () => {
    expect(parseEpisodes([
      { id: "tt0903747:0:1", season: 0, episode: 1, name: "Special" }, { id: "tt0903747:1:2", season: 1, number: 2, name: "Two", firstAired: "2008" },
      { id: "tt0903747:1:1", season: 1, episode: 1, title: "One", released: "2007" }, { id: "../x", season: 1, episode: 3 },
    ]).map((e) => [e.id, e.name, e.released])).toEqual([["tt0903747:1:1", "One", "2007"], ["tt0903747:1:2", "Two", "2008"], ["tt0903747:0:1", "Special", ""]]);
    expect(parseEpisodes([{ id: "kitsu:176", season: 1, episode: 1 }])).toEqual([]);
    expect(parseEpisodes([{ id: "kitsu:12:7", season: 1, episode: 7 }])).toHaveLength(1);
  });
});

describe("parseTitle", () => {
  it("reads a movie and decodes its name", () => {
    expect(parseTitle({ id: "tt0063350", name: "Tom &amp; Judith O&apos;Dea", releaseInfo: "1968", imdbRating: "7.8", poster: "https://h/p" }))
      .toEqual({ id: "tt0063350", name: "Tom & Judith O'Dea", year: "1968", rating: "7.8", poster: "https://h/p" });
  });

  it("keeps the Kitsu id of an anime and drops adult anime", () => {
    expect(parseTitle({ id: "kitsu:12", imdb_id: "tt0388629", name: "One Piece" })?.id).toBe("kitsu:12");
    expect(parseTitle({ id: "kitsu:13", name: "x", genres: ["Hentai"] })).toBeNull();
  });

  it("refuses a bad id and a poster that is not https", () => {
    expect(parseTitle({ id: "../x", name: "a" })).toBeNull();
    expect(parseTitle({ id: "tt0063350", name: "a", poster: "javascript:x" })?.poster).toBe("");
  });
});
