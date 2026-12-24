import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { AddHandlers } from "./engine";
import type { WantedFile } from "./partial";

const engine = {
  add: vi.fn(),
  remove: vi.fn((_id: string, closed?: () => void) => closed?.()),
  leftovers: vi.fn((_id: string, _before: string[]): string[] => []),
  filePaths: () => ["Pack/e1.mkv", "Pack/e2.mkv"],
  stats: () => null,
  destroy: () => {},
};
vi.mock("./engine", () => ({
  TorrentEngine: class { constructor() { return engine; } },
  message: String,
}));
vi.mock("./persist", async (original) => ({
  ...(await original<typeof import("./persist")>()),
  saveQueue: async () => {},
  saveSeeds: async () => {},
  torrentMetaExists: () => false,
}));
vi.mock("./history", () => ({ saveHistory: async () => {}, saveHistorySync: () => {} }));

const { DownloadQueue } = await import("./queue");
const { NOT_IN_TORRENT } = await import("./partial");

const id = "a".repeat(40);
const e1 = { name: "e1.mkv", index: 0 };
const e2 = { name: "e2.mkv", index: 1 };
const ask = (only?: WantedFile[]) => ({ id, name: "Pack", magnet: `magnet:?xt=urn:btih:${id}`, ...(only ? { only } : {}) });
const lastAdd = () => engine.add.mock.calls.at(-1)!;
const handlers = () => lastAdd()[3] as AddHandlers;
const wanted = () => lastAdd()[7] as WantedFile[] | undefined;

describe("DownloadQueue with chosen files", () => {
  let dir: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "torlink-partial-"));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it("ends stopped, never seeding, and clears the leftovers", async () => {
    const q = new DownloadQueue({ maxDownloads: 0 });
    q.add(ask([e1]), dir);
    expect(wanted()).toEqual([e1]);
    const meta = { name: "Pack", total: 1, files: 1 };
    handlers().onMetadata!(meta);
    await fs.mkdir(path.join(dir, "Pack"));
    for (const n of ["e1.mkv", "e2.mkv"]) await fs.writeFile(path.join(dir, "Pack", n), "x");
    handlers().onMetadata!(meta); // a restart, now that its own files are there
    engine.leftovers.mockReturnValueOnce(["Pack/e2.mkv", "../" + path.basename(dir) + "x"]);
    handlers().onDone!();
    expect(engine.leftovers).toHaveBeenCalledWith(id, ["Pack/e1.mkv", "Pack/e2.mkv"]);
    expect(engine.remove).toHaveBeenCalledWith(id, expect.any(Function));
    expect(q.getItems()).toEqual([]);
    expect(q.getSeed(id)?.status).toBe("paused");
    q.startSeeding(q.getHistory()[0]!);
    expect(q.getSeed(id)?.status).toBe("paused");
    await vi.waitFor(async () => expect(await fs.readdir(path.join(dir, "Pack"))).toEqual(["e1.mkv"]));
  });

  it("adds up a second file, while downloading and once finished", () => {
    const q = new DownloadQueue({ maxDownloads: 0 });
    q.add(ask([e1]), dir);
    expect(q.covers(id, [e1])).toBe(true);
    expect(q.covers(id, [e2])).toBe(false);
    q.add(ask([e1]), dir);
    expect(engine.add).toHaveBeenCalledTimes(1);
    q.add(ask([e2]), dir);
    expect(wanted()).toEqual([e1, e2]);
    handlers().onDone!();
    expect(q.covers(id, [e2])).toBe(true);
    const e3 = { name: "e3.mkv", index: 2 };
    q.add(ask([e3]), dir);
    expect(wanted()).toEqual([e1, e2, e3]);
  });

  it.each([["another file", [e2]], ["the whole torrent", undefined]])("cancelling %s keeps the finished one", async (_what, more) => {
    const q = new DownloadQueue({ maxDownloads: 0 });
    q.add(ask([e1]), dir);
    handlers().onDone!();
    await fs.mkdir(path.join(dir, "Pack"));
    await fs.writeFile(path.join(dir, "Pack", "e1.mkv"), "x");
    q.add(ask(more), dir);
    handlers().onMetadata!({ name: "Pack", total: 1, files: 1 });
    await fs.writeFile(path.join(dir, "Pack", "e2.mkv"), "x");
    q.pause(id);
    expect(await q.remove(id, { deleteFiles: true })).toBe(true);
    await vi.waitFor(async () => expect(await fs.readdir(path.join(dir, "Pack"))).toEqual(["e1.mkv"]));
    expect(q.getItems()).toEqual([]);
    expect(q.getSeed(id)?.status).toBe("paused");
    expect(q.getHistory()[0]?.only).toEqual([e1]);
  });

  it("grows to the whole torrent, and never back", () => {
    const q = new DownloadQueue({ maxDownloads: 0 });
    q.add(ask([e1]), dir);
    expect(q.covers(id)).toBe(false);
    q.add(ask(), dir);
    expect(wanted()).toBeUndefined();
    q.add(ask([e2]), dir);
    expect(engine.add).toHaveBeenCalledTimes(2);
    handlers().onDone!();
    expect(q.getSeed(id)?.status).toBe("seeding");
    expect(q.covers(id, [e2])).toBe(true);
    q.suspend();
  });

  it("drops a name the torrent does not have on the next request", () => {
    const q = new DownloadQueue({ maxDownloads: 0 });
    q.add(ask([{ name: "nope" }]), dir);
    handlers().onError!(NOT_IN_TORRENT);
    expect(q.getItems()[0]?.status).toBe("failed");
    q.add(ask([e2]), dir);
    expect(wanted()).toEqual([e2]);
  });
});
