import type { APIRoute } from "astro";
import { api, json } from "../../lib/upstream";

// seed-time is left out on purpose: deletion is manual only.
const ACTIONS = new Set(["pause", "resume", "start-seed", "stop-seed", "remove", "delete"]);
const ID = /^[0-9a-f]{40,64}$/i;

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  const action = typeof body?.action === "string" ? body.action : "";
  if (!ID.test(id) || !ACTIONS.has(action)) return json({ error: "invalid request" }, 400);
  try {
    const r = await api("/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    return json(await r.json().catch(() => ({})), r.status);
  } catch {
    return json({ error: "torlink is not reachable" }, 502);
  }
};
