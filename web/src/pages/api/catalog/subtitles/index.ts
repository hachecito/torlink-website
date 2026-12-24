import type { APIRoute } from "astro";
import { json } from "../../../../lib/upstream";
import { isKind, VIDEO_ID } from "../../../../lib/catalog";
import { subtitlesOf } from "../../../../lib/subtitles";

// GET /api/catalog/subtitles?kind=<movie|series|anime>&video=<movie or episode id>
export const GET: APIRoute = async ({ url }) => {
  const kind = url.searchParams.get("kind");
  const video = url.searchParams.get("video") ?? "";
  if (!isKind(kind) || !VIDEO_ID.test(video)) return json({ error: "invalid id" }, 400);
  try {
    return json({ subtitles: await subtitlesOf(kind, video) });
  } catch {
    return json({ error: "OpenSubtitles no responde" }, 502);
  }
};
