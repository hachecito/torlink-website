import os from "node:os";
import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

// Keep tests off the real user data dir: redirect all persisted state (queue /
// history / seeds / config) into a temp folder via the TORLINK_STATE_DIR
// override that src/config/paths.ts honors. Applied before test modules import
// paths.ts, so every write during a run lands here instead.
//
// web/ is its own package (Astro) with its own dependencies and tsconfig, which
// CI does not install, so this root run leaves it out.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "web/**"],
    env: {
      TORLINK_STATE_DIR: path.join(os.tmpdir(), "torlink-test-state"),
    },
  },
});
