import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";

// SSR on purpose: the browser never talks to torlink directly. This server holds
// the tokens, checks the login, and proxies. checkOrigin (default on) rejects
// cross-site form posts.
export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [react()],
  security: { checkOrigin: true },
  server: { host: true, port: 8787 },
  devToolbar: { enabled: false },
});
