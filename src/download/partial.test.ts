import { describe, it, expect } from "vitest";
import { includesAll, leftoverPaths, mergeWanted, pickFiles } from "./partial";

describe("pickFiles", () => {
  const files = ["Show/S1/01.mkv", "Show/S1/02.mkv", "Show/S2/01.mkv"].map((path) => ({ path }));

  it("finds a file by name, and by place when the name repeats", () => {
    expect(pickFiles(files, [{ name: "02.mkv" }])).toEqual([files[1]]);
    expect(pickFiles(files, [{ name: "01.mkv", index: 2 }])).toEqual([files[2]]);
  });

  it("trusts the name over a wrong place", () => {
    expect(pickFiles(files, [{ name: "02.mkv", index: 0 }])).toEqual([files[1]]);
  });

  it("gives nothing when a file is missing or could be two", () => {
    expect(pickFiles(files, [{ name: "03.mkv", index: 1 }])).toBeNull();
    expect(pickFiles(files, [{ name: "01.mkv" }])).toBeNull();
    expect(pickFiles(files, [{ name: "02.mkv" }, { name: "nope" }])).toBeNull();
    expect(pickFiles(files, [])).toBeNull();
  });
});

describe("wanted lists", () => {
  it("adds up without repeating", () => {
    const a = [{ name: "a", index: 0 }];
    expect(mergeWanted(a, [{ name: "a" }, { name: "b", index: 1 }])).toEqual([a[0], { name: "b", index: 1 }]);
    expect(includesAll(a, [{ name: "a" }])).toBe(true);
    expect(includesAll(a, [{ name: "a", index: 5 }])).toBe(false);
  });
});

describe("leftoverPaths", () => {
  it("lists incomplete files nobody asked for, never those that were there", () => {
    const f = (path: string, done = false) => ({ path, done });
    const files = [f("a"), f("b", true), f("c"), f("info.txt", true)];
    expect(leftoverPaths(files, [files[1]!], ["a", "b", "c", "info.txt"])).toEqual(["a", "c"]);
    expect(leftoverPaths(files, [files[1]!], ["a", "b"])).toEqual(["a"]);
  });
});
