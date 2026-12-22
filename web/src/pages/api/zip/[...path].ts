import type { APIRoute } from "astro";
import { pathSegments } from "../../../lib/pathsegs";
import { files, json } from "../../../lib/upstream";
import { zipLength, zipStream, type ZipSource } from "../../../lib/zip";

// GET /api/zip/<name>[/<subfolder>]
// Streams a folder as one .zip (no compression, exact Content-Length). A single
// file is redirected to its normal download instead.
const MAX_FILES = 20000;
const MAX_DEPTH = 16;
const MAX_ACTIVE = 3;
let active = 0;

type Entry = { name: string; type: "file" | "dir"; size?: number };
const badName = (s: string) => s === "." || s === ".." || s.includes("/") || s.includes("\\") || s.includes("\0");
const upstreamPath = (segs: string[]) => "/" + segs.map(encodeURIComponent).join("/");

class Reject extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function listing(segs: string[], signal: AbortSignal): Promise<Entry[] | "file"> {
  let up: Response;
  try {
    up = await files(upstreamPath(segs), { signal });
  } catch {
    throw new Reject("file server is not reachable", 502);
  }
  if (!up.ok) {
    await up.body?.cancel();
    throw new Reject("not found", up.status === 404 ? 404 : 502);
  }
  if (!(up.headers.get("content-type") ?? "").startsWith("application/json")) {
    await up.body?.cancel();
    return "file";
  }
  return ((await up.json()) as { entries?: Entry[] }).entries ?? [];
}

export const GET: APIRoute = async ({ request }) => {
  const base = pathSegments(request, "/api/zip/");
  if (!base || base.length === 0 || base.some(badName)) return json({ error: "bad path" }, 400);

  const root = base[base.length - 1]!;
  const sources: ZipSource[] = [];
  try {
    const top = await listing(base, request.signal);
    if (top === "file") {
      const to = "/api/files/" + base.map(encodeURIComponent).join("/") + "?dl=1";
      return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });
    }

    const walk = async (segs: string[], entries: Entry[], depth: number): Promise<void> => {
      if (depth > MAX_DEPTH) throw new Reject("folder is nested too deeply", 422);
      for (const e of entries) {
        if (badName(e.name)) throw new Reject("a file name is not supported", 422);
        const here = [...segs, e.name];
        if (e.type === "dir") {
          const sub = await listing(here, request.signal);
          if (sub !== "file") await walk(here, sub, depth + 1);
        } else {
          if (typeof e.size !== "number") throw new Reject("a file could not be read", 502);
          if (sources.length >= MAX_FILES) throw new Reject("too many files", 422);
          sources.push({
            name: [root, ...here.slice(base.length)].join("/"),
            size: e.size,
            open: async () => {
              const up = await files(upstreamPath(here), { signal: request.signal });
              if (!up.ok) {
                await up.body?.cancel();
                throw new Error("file vanished while zipping");
              }
              return up.body ?? new ReadableStream({ start: (c) => c.close() });
            },
          });
        }
      }
    };
    await walk(base, top, 0);
  } catch (err) {
    if (err instanceof Reject) return json({ error: err.message }, err.status);
    return json({ error: "could not read the folder" }, 502);
  }

  if (sources.length === 0) return json({ error: "the folder is empty" }, 404);
  if (active >= MAX_ACTIVE) return json({ error: "too many zip downloads in progress" }, 429);
  active++;

  return new Response(zipStream(sources, { onEnd: () => void active-- }), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(zipLength(sources)),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(root + ".zip")}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
};
