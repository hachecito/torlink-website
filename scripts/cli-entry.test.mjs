import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, it, expect } from "vitest";

const entry = fileURLToPath(new URL("./cli-entry.cjs", import.meta.url));

// cli-entry settles the WebRTC question, loads React and Ink, and only then
// imports ./index.js. The tests run a copy of it in a folder of stand-ins, so
// none of them waits on the real packages: a react, ink and node-datachannel
// that do nothing but note the NODE_ENV they loaded under, and an index.js
// that prints those notes and the NODE_ENV it sees itself.
let dir;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "torlnk-entry-"));
  copyFileSync(entry, join(dir, "cli.cjs"));
  const note = "(globalThis.seen ??= []).push(process.env.NODE_ENV);\n";
  const exports = { ".": "./index.js", "./jsx-runtime": "./jsx-runtime.js" };
  for (const [pkg, file, body] of [
    ["react", "index.js", note],
    ["react", "jsx-runtime.js", note],
    ["ink", "index.js", note],
    ["node-datachannel", "index.js", ""],
  ]) {
    mkdirSync(join(dir, "node_modules", pkg), { recursive: true });
    writeFileSync(join(dir, "node_modules", pkg, "package.json"), JSON.stringify({ exports }));
    writeFileSync(join(dir, "node_modules", pkg, file), body);
  }
  writeFileSync(
    join(dir, "index.js"),
    "process.stdout.write(JSON.stringify([globalThis.seen, process.env.NODE_ENV ?? null]));\n",
  );
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

function runEntry(env) {
  const { NODE_ENV: _, ...shell } = process.env;
  return spawnSync(process.execPath, [join(dir, "cli.cjs")], {
    env: { ...shell, ...env },
    encoding: "utf8",
  });
}

describe("TORLINK_NO_WEBRTC", () => {
  it("turns WebRTC off when it is set", () => {
    // The second branch is Node 22.0-22.14, where module.registerHooks does not
    // exist and the opt-out says so rather than pretending to work.
    expect(runEntry({ TORLINK_NO_WEBRTC: "1" }).stderr).toMatch(
      /WebRTC peers disabled by TORLINK_NO_WEBRTC|TORLINK_NO_WEBRTC needs Node 22\.15/,
    );
  });

  it("says nothing about the flag when it is unset", () => {
    expect(runEntry({ TORLINK_NO_WEBRTC: "" }).stderr).not.toMatch(/TORLINK_NO_WEBRTC/);
  });
});

describe("NODE_ENV", () => {
  it("is production while React and Ink load, then what the shell had", () => {
    for (const shell of ["development", "test", undefined]) {
      const res = runEntry(shell === undefined ? {} : { NODE_ENV: shell });
      expect(JSON.parse(res.stdout)).toEqual([["production", "production", "production"], shell ?? null]);
    }
  });
});
