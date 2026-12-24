import type { APIRoute } from "astro";
import { json } from "../../../lib/upstream";
import { isKind, TITLE_ID, titleDetail } from "../../../lib/catalog";

// GET /api/catalog/item?kind=<movie|series|anime>&id=<title id>: details, and the episodes if it has any.
export const GET: APIRoute = async ({ url }) => {
  const kind = url.searchParams.get("kind");
  const id = url.searchParams.get("id") ?? "";
  if (!isKind(kind) || !TITLE_ID.test(id)) return json({ error: "invalid id" }, 400);
  try {
    const title = await titleDetail(kind, id);
    return title ? json({ title }) : json({ error: "no está en el catálogo" }, 404);
  } catch {
    return json({ error: "el catálogo no responde" }, 502);
  }
};
