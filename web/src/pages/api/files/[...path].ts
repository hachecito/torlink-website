import type { APIRoute } from "astro";
import { pathSegments } from "../../../lib/pathsegs";
import { files, json } from "../../../lib/upstream";

// GET /api/files/<name>/<file>        stream the file (Range supported)
// GET /api/files/<name>/?ls=1         folder listing, or {file:true} for a single file
// Add ?dl=1 to force a download instead of in-browser playback.
export const GET: APIRoute = async ({ request, url }) => {
  const segments = pathSegments(request, "/api/files/");
  if (!segments) return json({ error: "bad path" }, 400);
  if (segments.some((s) => s === ".." || s === "." || s.includes("/") || s.includes("\\") || s.includes("\0"))) {
    return json({ error: "bad path" }, 400);
  }
  const upstreamPath = "/" + segments.map(encodeURIComponent).join("/");

  const headers: Record<string, string> = {};
  const range = request.headers.get("range");
  if (range) headers.Range = range;

  let up: Response;
  try {
    up = await files(upstreamPath, { headers, signal: request.signal });
  } catch {
    return json({ error: "file server is not reachable" }, 502);
  }

  if (url.searchParams.has("ls")) {
    const type = up.headers.get("content-type") ?? "";
    if (up.ok && type.startsWith("application/json") && !range) {
      return json(await up.json());
    }
    await up.body?.cancel();
    return up.ok ? json({ file: true }) : json({ error: "not found" }, up.status === 404 ? 404 : 502);
  }

  if (!up.ok && up.status !== 206) {
    await up.body?.cancel();
    return json({ error: "not found" }, up.status === 404 ? 404 : 502);
  }

  // Stream, never buffer: these are multi-gigabyte files.
  const out = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified"]) {
    const v = up.headers.get(h);
    if (v) out.set(h, v);
  }
  out.set("X-Content-Type-Options", "nosniff");
  out.set("Cache-Control", "private, no-store");
  if (url.searchParams.has("dl")) {
    const name = segments[segments.length - 1] ?? "download";
    out.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  } else {
    // Never let an untrusted file run as a page on this origin.
    out.set("Content-Security-Policy", "sandbox");
  }
  return new Response(up.body, { status: up.status, headers: out });
};
