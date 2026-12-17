import { describe, it, expect } from "vitest";
import { pageStep, stickCursor, wrapStep, windowStart, wrappedLines, resultsPanelOuter } from "./move";

describe("stickCursor", () => {
  const rows = (...hashes: string[]) => hashes.map((infoHash) => ({ infoHash }));

  it("pins an untouched cursor to the top while the list reshuffles", () => {
    expect(stickCursor(rows("a", "b", "c"), null, 0)).toBe(0);
  });

  it("follows the selected row to its new index", () => {
    expect(stickCursor(rows("b", "c", "a"), "a", 0)).toBe(2);
    expect(stickCursor(rows("a", "b"), "b", 1)).toBe(1);
  });

  it("clamps when the selected row disappears", () => {
    expect(stickCursor(rows("a", "b"), "z", 5)).toBe(1);
    expect(stickCursor(rows(), "z", 3)).toBe(0);
  });
});

describe("wrappedLines", () => {
  it("is one line for text that fits", () => {
    expect(wrappedLines("seed it back", 12)).toBe(1);
    expect(wrappedLines("", 10)).toBe(1);
  });

  it("breaks between words, so a line can end short of the width", () => {
    // By characters these 17 would fit two lines of 9; no word may be split.
    expect(wrappedLines("aaaa bbbbbb ccccc", 9)).toBe(3);
  });

  it("cuts a word wider than the box", () => {
    expect(wrappedLines("abcdefghij", 4)).toBe(3);
  });
});

describe("pageStep", () => {
  const key = (name?: "pageUp" | "pageDown" | "home" | "end") => ({
    pageUp: name === "pageUp",
    pageDown: name === "pageDown",
    home: name === "home",
    end: name === "end",
  });

  it("moves a page and stops at the ends instead of wrapping", () => {
    expect(pageStep(key("pageDown"), 3, 50, 10)).toBe(13);
    expect(pageStep(key("pageDown"), 45, 50, 10)).toBe(49);
    expect(pageStep(key("pageUp"), 13, 50, 10)).toBe(3);
    expect(pageStep(key("pageUp"), 4, 50, 10)).toBe(0);
  });

  it("jumps to the first and last row", () => {
    expect(pageStep(key("home"), 30, 50, 10)).toBe(0);
    expect(pageStep(key("end"), 30, 50, 10)).toBe(49);
    expect(pageStep(key("end"), 0, 0, 10)).toBe(0);
  });

  it("leaves every other key alone", () => {
    expect(pageStep(key(), 30, 50, 10)).toBeUndefined();
  });
});

describe("wrapStep", () => {
  it("wraps around both ends", () => {
    expect(wrapStep(0, -1, 5)).toBe(4);
    expect(wrapStep(4, 1, 5)).toBe(0);
    expect(wrapStep(2, 1, 5)).toBe(3);
    expect(wrapStep(0, 1, 0)).toBe(0);
  });
});

describe("windowStart", () => {
  it("keeps the cursor centered within bounds", () => {
    expect(windowStart(0, 10, 5)).toBe(0);
    expect(windowStart(9, 10, 5)).toBe(5);
    expect(windowStart(5, 10, 5)).toBe(3);
    expect(windowStart(2, 4, 10)).toBe(0);
  });
});

describe("resultsPanelOuter", () => {
  // The results view is: search bar (searchH rows) + a 1-row gap + the panel.
  const searchH = 3;
  const resultsHeight = (listRows: number): number =>
    searchH + 1 + resultsPanelOuter(listRows, searchH);

  it("leaves a row of slack so results never exactly fill the body box (issue #21)", () => {
    // An exact fit inside the parent overflow:hidden body desyncs Ink's
    // incremental renderer and swallows a row while scrolling. The view must
    // stay strictly shorter than the row budget it is given.
    for (let listRows = 12; listRows <= 80; listRows++) {
      expect(resultsHeight(listRows)).toBeLessThan(listRows);
    }
  });

  it("uses exactly one row of slack, matching Downloads/Seeding (listRows - 1)", () => {
    for (let listRows = 12; listRows <= 80; listRows++) {
      expect(resultsHeight(listRows)).toBe(listRows - 1);
    }
  });

  it("clamps to a minimum usable panel height on tiny terminals", () => {
    expect(resultsPanelOuter(4, searchH)).toBe(5);
    expect(resultsPanelOuter(0, searchH)).toBe(5);
  });
});
