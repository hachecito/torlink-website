import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "./config";

export const COOKIE = "torlink_session";

function sign(payload: string): string {
  return createHmac("sha256", config.sessionSecret).update(payload).digest("base64url");
}

export function issueSession(): { value: string; maxAge: number } {
  const maxAge = Math.round(config.sessionHours * 3600);
  const exp = Date.now() + maxAge * 1000;
  const payload = String(exp);
  return { value: `${payload}.${sign(payload)}`, maxAge };
}

export function validSession(value: string | undefined): boolean {
  if (!value || !config.sessionSecret) return false;
  const dot = value.indexOf(".");
  if (dot < 1) return false;
  const payload = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1));
  const want = Buffer.from(sign(payload));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return false;
  const exp = Number(payload);
  return Number.isFinite(exp) && exp > Date.now();
}

export function passwordMatches(input: string): boolean {
  const a = createHmac("sha256", "pw").update(input).digest();
  const b = createHmac("sha256", "pw").update(config.password).digest();
  return config.password.length > 0 && timingSafeEqual(a, b);
}

// Login throttle: 5 failures per 15 minutes per client key, in memory.
const fails = new Map<string, { n: number; until: number }>();
const WINDOW_MS = 15 * 60 * 1000;

export function throttled(key: string): boolean {
  const e = fails.get(key);
  if (!e) return false;
  if (e.until < Date.now()) {
    fails.delete(key);
    return false;
  }
  return e.n >= 5;
}

export function recordFailure(key: string): void {
  const e = fails.get(key);
  if (!e || e.until < Date.now()) fails.set(key, { n: 1, until: Date.now() + WINDOW_MS });
  else e.n += 1;
}

export function clearFailures(key: string): void {
  fails.delete(key);
}
