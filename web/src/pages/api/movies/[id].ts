import type { APIRoute } from "astro";
import { json } from "../../../lib/upstream";
import { MOVIE_ID, movieDetail, movieTorrents } from "../../../lib/movies";

// GET /api/movies/<imdb id>: the movie and its torrents. The two come from different
// services, so one failing (null) does not hide what the other answered.
export const GET: APIRoute = async ({ params }) => {
  const id = params.id ?? "";
  if (!MOVIE_ID.test(id)) return json({ error: "invalid id" }, 400);
  const [movie, torrents] = await Promise.all([
    movieDetail(id).catch(() => null),
    movieTorrents(id).catch(() => null),
  ]);
  if (!movie && !torrents) return json({ error: "el catálogo no responde" }, 502);
  return json({ movie, torrents });
};
