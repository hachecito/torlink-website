import { defineMiddleware } from "astro:middleware";
import { COOKIE, validSession } from "./lib/session";
import { configProblems } from "./lib/config";

const PUBLIC = new Set(["/login", "/api/login"]);

// CSRF guard (replaces Astro's checkOrigin, which compares against the address the
// server listens on, not the one the browser used, so it rejects every login behind
// Docker or Tailscale). Browsers always send Origin on cross-site POSTs, so an Origin
// whose host differs from the Host header is a cross-site request.
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
function crossSite(request: Request): boolean {
  if (SAFE.has(request.method)) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return false;
  if (site) return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const problems = configProblems();
  if (problems.length) {
    return new Response(`torlink-web is not configured:\n- ${problems.join("\n- ")}\n`, {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (crossSite(context.request)) {
    return new Response("Cross-site requests are forbidden", { status: 403 });
  }

  const path = context.url.pathname;
  const ok = validSession(context.cookies.get(COOKIE)?.value);
  if (!ok && !PUBLIC.has(path)) {
    if (path.startsWith("/api/")) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    return context.redirect("/login");
  }

  const res = await next();
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  // same-origin, not no-referrer: with no-referrer Chrome sends "Origin: null" on form posts.
  res.headers.set("Referrer-Policy", "same-origin");
  return res;
});
