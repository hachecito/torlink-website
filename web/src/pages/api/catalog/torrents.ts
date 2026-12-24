import type { APIRoute } from "astro";
import { json } from "../../../lib/upstream";
import { isKind, torrentsOf, VIDEO_ID } from "../../../lib/catalog";

// GET /api/catalog/torrents?kind=<movie|series|anime>&video=<movie or episode id>
export const GET: APIRoute = async ({ url }) => {
  const kind = url.searchParams.get("kind");
  const video = url.searchParams.get("video") ?? "";
  if (!isKind(kind) || !VIDEO_ID.test(video)) return json({ error: "invalid id" }, 400);
  try {
    return json({ torrents: await torrentsOf(kind, video) });
  } catch {
    return json({ error: "Torrentio no responde" }, 502);
  }
};
