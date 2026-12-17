// All settings come from the environment at runtime (never baked into the build).
const env = process.env;

export const config = {
  apiUrl: (env.TORLINK_API_URL ?? "http://127.0.0.1:9161").replace(/\/$/, ""),
  apiToken: env.TORLINK_API_TOKEN ?? "",
  filesUrl: (env.TORLINK_FILES_URL ?? "http://127.0.0.1:9162").replace(/\/$/, ""),
  filesToken: env.TORLINK_FILES_TOKEN ?? "",
  // Path to torlink's bundled CLI, used only for `search`.
  torlinkBin: env.TORLINK_BIN ?? "../dist/cli.cjs",
  password: env.UI_PASSWORD ?? "",
  sessionSecret: env.SESSION_SECRET ?? "",
  sessionHours: Number(env.SESSION_HOURS ?? 24 * 7),
  // Set to 1 when the UI is served over HTTPS (directly or behind a proxy).
  cookieSecure: env.COOKIE_SECURE === "1",
};

// Refuse to run without a real password and secret: this UI can write to disk.
export function configProblems(): string[] {
  const out: string[] = [];
  if (config.password.length < 12) out.push("UI_PASSWORD must be at least 12 characters");
  if (config.sessionSecret.length < 32) out.push("SESSION_SECRET must be at least 32 characters");
  return out;
}
