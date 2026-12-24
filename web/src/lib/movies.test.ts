import { describe, expect, it } from "vitest";
import { parseMovie, parseStream } from "./movies";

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
    expect(t).toMatchObject({ name: "Collection 1080p", multi: true, langs: ["Latino"], source: "EXT" });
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

describe("parseMovie", () => {
  it("reads a movie and decodes its name", () => {
    expect(parseMovie({ id: "tt0063350", name: "Tom &amp; Judith O&apos;Dea", releaseInfo: "1968", imdbRating: "7.8", poster: "https://h/p" }))
      .toEqual({ id: "tt0063350", name: "Tom & Judith O'Dea", year: "1968", rating: "7.8", poster: "https://h/p" });
  });

  it("refuses a bad id and a poster that is not https", () => {
    expect(parseMovie({ id: "../x", name: "a" })).toBeNull();
    expect(parseMovie({ id: "tt0063350", name: "a", poster: "javascript:x" })?.poster).toBe("");
  });
});
