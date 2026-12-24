import type { APIRoute } from "astro";
import { json } from "../../../../lib/upstream";
import { FILE_ID, fileName, subtitleFile } from "../../../../lib/subtitles";

// GET /api/catalog/subtitles/file?file=<id>&name=<name to save it with>
export const GET: APIRoute = async ({ url }) => {
  const file = url.searchParams.get("file") ?? "";
  if (!FILE_ID.test(file)) return json({ error: "invalid id" }, 400);
  try {
    return new Response(await subtitleFile(file), {
      headers: {
        "Content-Type": "application/x-subrip; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName((url.searchParams.get("name") ?? "").toWellFormed()))}`,
      },
    });
  } catch {
    return json({ error: "no se pudo descargar el subtítulo" }, 502);
  }
};
