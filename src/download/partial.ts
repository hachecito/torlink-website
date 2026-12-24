// Downloading some of a torrent's files instead of all of them.
//
// A file is asked for by its name, and by its place in the torrent when two
// share that name. What does not match is never swapped for something else, and
// never turned into the whole torrent.

import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { TorrentFile } from "webtorrent";

export interface WantedFile {
  name: string;
  index?: number;
}

export const NOT_IN_TORRENT = "that file is not in this torrent";

const baseName = (p: string): string => p.split(/[\\/]/).pop() ?? p;

// The torrent's files that were asked for, or null when any of them is missing.
export function pickFiles<T extends { path: string }>(files: T[], wanted: WantedFile[]): T[] | null {
  const picked = new Set<T>();
  for (const w of wanted) {
    const named = files.filter((f) => baseName(f.path) === w.name);
    const at = w.index === undefined ? undefined : files[w.index];
    const file = at && named.includes(at) ? at : named.length === 1 ? named[0] : undefined;
    if (!file) return null;
    picked.add(file);
  }
  return picked.size > 0 ? [...picked] : null;
}

const same = (a: WantedFile, b: WantedFile): boolean =>
  a.name === b.name && (a.index === undefined || b.index === undefined || a.index === b.index);

export function includesAll(have: WantedFile[], wanted: WantedFile[]): boolean {
  return wanted.every((w) => have.some((x) => same(x, w)));
}

export function mergeWanted(a: WantedFile[], b: WantedFile[]): WantedFile[] {
  return [...a, ...b.filter((w) => !a.some((x) => same(x, w)))];
}

// Files nobody asked for still get written: pieces do not stop where files do,
// and peers hand out a few pieces of their own choosing ("allowed fast"). Each
// looks like a real file of nearly full size. These are the ones to clear once
// the chosen files are whole: incomplete, and not there before (`fresh`).
export function leftoverPaths<T extends Pick<TorrentFile, "path" | "done">>(files: T[], picked: T[], fresh: string[]): string[] {
  const ours = new Set(fresh);
  return files.filter((f) => !picked.includes(f) && !f.done && ours.has(f.path)).map((f) => f.path);
}

export function missingFrom(dir: string, paths: string[]): string[] {
  return paths.filter((p) => !existsSync(path.join(dir, p)));
}

// Best effort, and only ever inside the download dir.
export async function deletePaths(dir: string, paths: string[]): Promise<void> {
  for (const p of paths) {
    const target = path.resolve(dir, p);
    const inside = path.relative(path.resolve(dir), target);
    if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) continue;
    await rm(target, { force: true, maxRetries: 3 }).catch(() => {});
  }
}
