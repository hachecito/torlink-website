import type { APIRoute } from "astro";
import { json } from "../../../lib/upstream";
import { isKind, mostSeeded, PERIODS, popular, searchTitles } from "../../../lib/catalog";

// GET /api/catalog?kind=<movie|series|anime>&q=<title>                       search
// GET /api/catalog?kind=<...>&list=popular&skip=<n>                          Cinemeta or Kitsu
// GET /api/catalog?kind=<...>&list=seeded&period=<p>&skip=<n>                most seeded of a period
export const GET: APIRoute = async ({ url }) => {
  const kind = url.searchParams.get("kind");
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
  const which = url.searchParams.get("list") ?? "popular";
  const period = url.searchParams.get("period") ?? "yesterday";
  const skip = Number(url.searchParams.get("skip") ?? 0);
  if (!isKind(kind)) return json({ error: "invalid kind" }, 400);
  if (!Number.isInteger(skip) || skip < 0 || skip > 5000) return json({ error: "invalid skip" }, 400);
  if (which !== "popular" && which !== "seeded") return json({ error: "invalid list" }, 400);
  if (!Object.hasOwn(PERIODS, period)) return json({ error: "invalid period" }, 400);
  try {
    if (q) return json({ titles: await searchTitles(kind, q) });
    return json({ titles: which === "seeded" ? await mostSeeded(kind, period, skip) : await popular(kind, skip) });
  } catch {
    return json({ error: "el catálogo no responde" }, 502);
  }
};
