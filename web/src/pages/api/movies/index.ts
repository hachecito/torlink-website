import type { APIRoute } from "astro";
import { json } from "../../../lib/upstream";
import { mostSeeded, PERIODS, popular, searchMovies } from "../../../lib/movies";

// GET /api/movies?q=<title>                       search
// GET /api/movies?list=popular&skip=<n>           Cinemeta's popular movies
// GET /api/movies?list=seeded&period=<p>&skip=<n> the most seeded of a period
export const GET: APIRoute = async ({ url }) => {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
  const which = url.searchParams.get("list") ?? "popular";
  const period = url.searchParams.get("period") ?? "yesterday";
  const skip = Number(url.searchParams.get("skip") ?? 0);
  if (!Number.isInteger(skip) || skip < 0 || skip > 5000) return json({ error: "invalid skip" }, 400);
  if (which !== "popular" && which !== "seeded") return json({ error: "invalid list" }, 400);
  if (!Object.hasOwn(PERIODS, period)) return json({ error: "invalid period" }, 400);
  try {
    if (q) return json({ movies: await searchMovies(q) });
    return json({ movies: which === "seeded" ? await mostSeeded(period, skip) : await popular(skip) });
  } catch {
    return json({ error: "el catálogo no responde" }, 502);
  }
};
