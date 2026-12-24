import { describe, expect, it } from "vitest";
import { FILE_ID, fileName, imdbPaths, langName, parseSubtitle } from "./subtitles";

const FILES = "https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/";

describe("parseSubtitle", () => {
  it("reads the file, name, language, format and frame rate", () => {
    expect(parseSubtitle({ url: `${FILES}195`, lang: "spa", movieReleaseName: "Show.S01E02.BluRay", releaseFormat: "BluRay", fpsMilli: 23976 }))
      .toEqual({ file: "195", name: "Show.S01E02.BluRay", lang: "Español", format: "BluRay", fps: "23.976 fps" });
  });
  it("keeps the encoding some files need", () => {
    expect(parseSubtitle({ url: `${FILES}195?senc=cp1250`, lang: "pol" })).toMatchObject({ file: "195~cp1250", name: "Subtítulo 195", fps: "" });
  });
  it("refuses links to anywhere else", () => {
    expect(parseSubtitle({ url: "https://evil.example/file/195" })).toBeNull();
    expect(parseSubtitle({ url: `${FILES}../../x` })).toBeNull();
    expect(parseSubtitle(null)).toBeNull();
  });
});

it("names the languages, also the codes that are not standard", () => {
  expect(["spa", "spl", "pob", "eng", "", "??"].map(langName)).toEqual(["Español", "Español latino", "Portugués de Brasil", "Inglés", "Otro", "??"]);
});

describe("imdbPaths", () => {
  it("uses IMDb ids as they are", () => {
    expect(imdbPaths("movie", "tt0063350")).toEqual(["movie/tt0063350"]);
    expect(imdbPaths("series", "tt0944947:1:2")).toEqual(["series/tt0944947:1:2"]);
  });
  it("finds the IMDb season and episode of an anime", () => {
    const meta = { imdb_id: "tt0388629", videos: [null, { id: "kitsu:12:101", imdb_id: "tt0388629", imdbSeason: 7, imdbEpisode: 10, absoluteEpisode: 101 }, { id: "kitsu:12:102" }] };
    expect(imdbPaths("anime", "kitsu:12:101", meta)).toEqual(["series/tt0388629:7:10", "series/tt0388629:1:101"]);
    expect(imdbPaths("anime", "kitsu:12:102", meta)).toEqual([]);
    expect(imdbPaths("anime", "kitsu:12", meta)).toEqual(["movie/tt0388629"]);
    expect(imdbPaths("anime", "kitsu:12", undefined)).toEqual([]);
  });
});

it("only takes file ids made of a number and an encoding", () => {
  expect(["195", "195~cp1250"].every((x) => FILE_ID.test(x))).toBe(true);
  expect(["", "a", "195/../x", "195?x=1", "195~a&b"].some((x) => FILE_ID.test(x))).toBe(false);
});

it("makes a safe file name that ends in .srt", () => {
  expect(fileName("a/b\\c: d")).toBe("a b c d.srt");
  expect(fileName("x.SRT")).toBe("x.SRT");
  expect(fileName("")).toBe("subtitulo.srt");
});
