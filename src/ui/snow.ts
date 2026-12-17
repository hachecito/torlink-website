// December snow for the splash: far flakes fall one row every other tick, near
// ones every tick, and what lands builds a bank on the last row that melts off.

export const SNOW_TICK_MS = 300;
const DENSITY = 1 / 70; // flakes per cell
const SWAY = 0.2; // chance a falling flake drifts one column
const MELT = 0.05; // chance per tick a bank cell loses a level
const BANK = " ▁▂▃"; // settled snow, by depth

interface Flake {
  x: number;
  y: number;
  near: boolean;
}

export interface SnowField {
  w: number;
  h: number;
  tick: number;
  flakes: Flake[];
  bank: Uint8Array;
}

export function isSnowSeason(now = new Date()): boolean {
  return now.getMonth() === 11;
}

export function newSnow(w: number, h: number, rand = Math.random): SnowField {
  const flakes = Array.from({ length: Math.floor(w * h * DENSITY) }, (_, i) => ({
    x: Math.floor(rand() * w),
    y: Math.floor(rand() * Math.max(1, h - 1)),
    near: i % 2 === 0,
  }));
  return { w, h, tick: 0, flakes, bank: new Uint8Array(w) };
}

export function stepSnow(s: SnowField, rand = Math.random): void {
  s.tick++;
  for (const f of s.flakes) {
    if (!f.near && s.tick % 2) continue;
    if (rand() < SWAY) f.x = (f.x + (rand() < 0.5 ? 1 : s.w - 1)) % s.w;
    if (++f.y < s.h - 1) continue;
    s.bank[f.x] = Math.min(BANK.length - 1, (s.bank[f.x] ?? 0) + 1);
    f.x = Math.floor(rand() * s.w);
    f.y = 0;
  }
  for (let x = 0; x < s.w; x++) if (s.bank[x] && rand() < MELT) s.bank[x]!--;
}

// One string per row, each ending at its last flake.
export function drawSnow(s: SnowField): string[] {
  const rows = Array.from({ length: s.h }, (): (string | undefined)[] => []);
  for (const f of s.flakes) {
    const row = rows[f.y];
    if (row) row[f.x] = f.near ? "*" : "·";
  }
  const ground = rows[s.h - 1];
  if (ground) s.bank.forEach((depth, x) => depth && (ground[x] = BANK[depth]));
  return rows.map((row) => Array.from(row, (cell) => cell ?? " ").join(""));
}
