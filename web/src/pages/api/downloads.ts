import type { APIRoute } from "astro";
import { api, json } from "../../lib/upstream";

export const GET: APIRoute = async () => {
  try {
    const r = await api("/downloads");
    if (!r.ok) return json({ error: `torlink answered ${r.status}` }, 502);
    return json(await r.json());
  } catch {
    return json({ error: "torlink is not reachable" }, 502);
  }
};
