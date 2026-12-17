import type { APIRoute } from "astro";
import { execFile } from "node:child_process";
import { config } from "../../lib/config";
import { json } from "../../lib/upstream";

const CATEGORIES = new Set(["games", "movies", "tv", "anime", "audio", "books"]);
const VIEWS = new Set(["top", "48h", "recent"]);

// A browse list changes slowly and each one costs a process and several requests
// to the sources, so the last answers are kept for a few minutes.
const TTL_MS = 5 * 60_000;
const kept = new Map<string, { at: number; body: string }>();
let running = 0;

// Runs torlink's own `search` command. No shell, argv only; the query can never
// become a flag because leading dashes are stripped.
function runSearch(query: string, category: string | null, view: string | null, signal: AbortSignal): Promise<string> {
  const args = [config.torlinkBin, "search"];
  if (query) args.push(query);
  if (view) args.push("--browse", view);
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
  const view = url.searchParams.get("view");
  if (view && !VIEWS.has(view)) return json({ error: "invalid view" }, 400);
  // A browse (a view and no query) needs no text; a search needs at least two characters.
  if (view ? q.length === 1 : q.length < 2) return json({ error: "query too short" }, 400);
  if (cat && !CATEGORIES.has(cat)) return json({ error: "invalid category" }, 400);

  const browseKey = view && !q ? `${cat ?? ""}:${view}` : null;
  const hit = browseKey ? kept.get(browseKey) : undefined;
  if (hit && Date.now() - hit.at < TTL_MS) {
    return new Response(hit.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }

  if (running >= 3) return json({ error: "too many searches in flight" }, 429);
  running++;
  try {
    const body = await runSearch(q, cat, view, request.signal);
    if (browseKey) {
      kept.set(browseKey, { at: Date.now(), body });
      while (kept.size > 30) kept.delete(kept.keys().next().value as string);
    }
    return new Response(body, {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return json({ error: "search failed" }, 502);
  } finally {
    running--;
  }
};
