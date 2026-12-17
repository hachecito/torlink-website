import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";

// SSR on purpose: the browser never talks to torlink directly. This server holds
// the tokens, checks the login, and proxies. Cross-site posts are rejected in
// src/middleware.ts (Astro's own checkOrigin breaks behind Docker/Tailscale).
export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [react()],
  security: { checkOrigin: false },
  server: { host: true, port: 8787 },
  devToolbar: { enabled: false },
});
