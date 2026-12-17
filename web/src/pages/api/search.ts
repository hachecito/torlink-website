import type { APIRoute } from "astro";
import { execFile } from "node:child_process";
import { config } from "../../lib/config";
import { json } from "../../lib/upstream";

const CATEGORIES = new Set(["games", "movies", "tv", "anime", "music", "audiobooks", "books"]);
let running = 0;

// Runs torlink's own `search` command. No shell, argv only; the query can never
// become a flag because leading dashes are stripped.
function runSearch(query: string, category: string | null, signal: AbortSignal): Promise<string> {
  const args = [config.torlinkBin, "search", query];
  if (category) args.push("--category", category);
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      args,
      {
        timeout: 60_000,
        signal, // client left or sent a newer query: kill the child
        maxBuffer: 20 * 1024 * 1024,
        env: { ...process.env, TORLINK_NO_UPDATE_CHECK: "1" },
      },
      // exit 1 means every source failed, but stdout is still the JSON document
      (err, stdout) => (stdout.trim().startsWith("{") ? resolve(stdout) : reject(err ?? new Error("no output"))),
    );
  });
}

export const GET: APIRoute = async ({ url, request }) => {
  const q = (url.searchParams.get("q") ?? "").trim().replace(/^-+/, "").slice(0, 200);
  const cat = url.searchParams.get("category");
  if (q.length < 2) return json({ error: "query too short" }, 400);
  if (cat && !CATEGORIES.has(cat)) return json({ error: "invalid category" }, 400);
  if (running >= 3) return json({ error: "too many searches in flight" }, 429);
  running++;
  try {
    return new Response(await runSearch(q, cat, request.signal), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return json({ error: "search failed" }, 502);
  } finally {
    running--;
  }
};
