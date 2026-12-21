import { strict as assert } from "node:assert";
import test from "node:test";
import { isFileServingAllowed, resolveConfig } from "vite";
import { devDeny } from "../vite.config";

test("Vite serves the app from a macOS temporary checkout and keeps its working files private", async () => {
  const root = "/private/tmp/Wave2D (2) [demo]/web";
  const config = await resolveConfig(
    {
      root,
      configFile: false,
      envFile: false,
      server: { fs: { allow: [root], deny: devDeny(root) } },
    },
    "serve",
  );
  const allows = (file: string) =>
    isFileServingAllowed(config, root + "/" + file);
  assert.ok(allows("index.html"));
  assert.ok(allows("src/main.tsx"));
  for (const file of [
    "private/classroom-catalog.json",
    ".wave2d/draft.json",
    "classroom/defense.spec.ts",
    "tests/scan.ts",
    "scripts/export-course.ts",
    ".env.local",
  ]) {
    assert.equal(allows(file), false, file);
  }
});
