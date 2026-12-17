import { describe, expect, it } from "vitest";
import { drawSnow, isSnowSeason, newSnow, stepSnow } from "./snow";

// Deterministic stand-in for Math.random.
function seeded(seed = 1): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe("snow", () => {
  it("falls only in December", () => {
    expect(isSnowSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isSnowSeason(new Date(2027, 0, 1))).toBe(false);
  });

  it("keeps every frame inside the field", () => {
    const rand = seeded();
    const snow = newSnow(40, 12, rand);
    for (let i = 0; i < 500; i++) {
      stepSnow(snow, rand);
      const lines = drawSnow(snow);
      expect(lines).toHaveLength(12);
      expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(40);
    }
  });

  it("banks what lands on the last row, then melts it", () => {
    const rand = seeded();
    const snow = newSnow(40, 12, rand);
    for (let i = 0; i < 200; i++) stepSnow(snow, rand);
    expect(drawSnow(snow).at(-1)).toMatch(/[▁▂▃]/);

    snow.flakes.length = 0;
    for (let i = 0; i < 2000; i++) stepSnow(snow, rand);
    expect(drawSnow(snow).join("")).toBe("");
  });

  it("survives a field too small to hold a flake", () => {
    for (const [w, h] of [[0, 0], [1, 1], [80, 1]] as const) {
      const snow = newSnow(w, h);
      stepSnow(snow);
      expect(() => drawSnow(snow)).not.toThrow();
    }
  });
});
