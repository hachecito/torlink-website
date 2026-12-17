import type { APIRoute } from "astro";
import { api, json } from "../../lib/upstream";

const MAGNET = /^magnet:\?(?:[^\s]*&)?xt=urn:btih:[0-9a-zA-Z]{32,40}(?:&[^\s]*)?$/i;
const HASH = /^[0-9a-f]{40}$/i;

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  let magnet = typeof body?.magnet === "string" ? body.magnet.trim() : "";
  if (HASH.test(magnet)) magnet = `magnet:?xt=urn:btih:${magnet}`;
  if (magnet.length > 8192 || !MAGNET.test(magnet)) return json({ error: "invalid magnet" }, 400);
  try {
    const r = await api("/add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ magnet }),
    });
    return json(await r.json().catch(() => ({})), r.status);
  } catch {
    return json({ error: "torlink is not reachable" }, 502);
  }
};
