import { describe, expect, it } from "vitest";
import { pathSegments } from "./pathsegs";

const req = (path: string) => new Request("http://x.test" + path);

describe("pathSegments", () => {
  it("decodes every segment once, including the characters decodeURI leaves alone", () => {
    expect(pathSegments(req("/api/files/Foo%40x%20(1)%2C%26%2B.mkv"), "/api/files/")).toEqual(["Foo@x (1),&+.mkv"]);
  });

  it("does not decode twice", () => {
    expect(pathSegments(req("/api/files/50%2540.mkv"), "/api/files/")).toEqual(["50%40.mkv"]);
  });

  it("splits folders and ignores empty parts and a trailing slash", () => {
    expect(pathSegments(req("/api/zip//Dir%20%40/sub/"), "/api/zip/")).toEqual(["Dir @", "sub"]);
  });

  it("keeps an encoded slash inside one name, so it cannot add a folder", () => {
    expect(pathSegments(req("/api/files/a%2Fb"), "/api/files/")).toEqual(["a/b"]);
  });

  it("refuses a broken % sequence and a wrong prefix", () => {
    expect(pathSegments(req("/api/files/%E0%A4%A.mkv"), "/api/files/")).toBeNull();
    expect(pathSegments(req("/other/x"), "/api/files/")).toBeNull();
  });
});
