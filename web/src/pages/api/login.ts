import type { APIRoute } from "astro";
import { COOKIE, clearFailures, issueSession, passwordMatches, recordFailure, throttled } from "../../lib/session";
import { config } from "../../lib/config";

export const POST: APIRoute = async ({ request, cookies, redirect, clientAddress }) => {
  let key = "unknown";
  try {
    key = clientAddress;
  } catch {
    // no address behind some proxies; all such clients share one bucket
  }
  if (throttled(key)) return redirect("/login?e=wait", 303);

  const form = await request.formData().catch(() => null);
  const password = form?.get("password");
  if (typeof password !== "string" || !passwordMatches(password)) {
    recordFailure(key);
    return redirect("/login?e=bad", 303);
  }
  clearFailures(key);
  const s = issueSession();
  cookies.set(COOKIE, s.value, {
    httpOnly: true,
    sameSite: "strict",
    secure: config.cookieSecure,
    path: "/",
    maxAge: s.maxAge,
  });
  return redirect("/", 303);
};
