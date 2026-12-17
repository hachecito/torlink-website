import { defineMiddleware } from "astro:middleware";
import { COOKIE, validSession } from "./lib/session";
import { configProblems } from "./lib/config";

const PUBLIC = new Set(["/login", "/api/login"]);

export const onRequest = defineMiddleware(async (context, next) => {
  const problems = configProblems();
  if (problems.length) {
    return new Response(`torlink-web is not configured:\n- ${problems.join("\n- ")}\n`, {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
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
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
});
