import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const api = "http://127.0.0.1:14418";
const site = "http://127.0.0.1:14173";
// Test-only, shared between Playwright's server and its Node workers.
process.env.WAVE2D_TEST_ROOM_BRIDGE ??= randomUUID();

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: "list",
  use: { baseURL: site, browserName: "chromium", trace: "retain-on-failure" },
  webServer: [
    {
      command: "go run .",
      cwd: fileURLToPath(new URL("../api/", import.meta.url)),
      url: api + "/api/classroom/status",
      reuseExistingServer: false,
      env: {
        WAVE2D_MOCK_ITMO: "1",
        HOST: "127.0.0.1",
        PORT: "14418",
        WAVE2D_IDENTITY_KEY: "",
        WAVE2D_SLIDES_DIR: "",
        WAVE2D_ROOMS_DIR: "",
        WAVE2D_ADMIN_ISU: "",
        WAVE2D_AI_PROVIDER: "off",
        CLASSROOM_ALLOWED_ORIGINS: site,
        CLASSROOM_CATALOG: fileURLToPath(
          new URL("./private/classroom-catalog.json", import.meta.url),
        ),
      },
    },
    {
      command: "go run .",
      cwd: fileURLToPath(new URL("../api/", import.meta.url)),
      url: "http://127.0.0.1:14419" + "/api/classroom/status",
      reuseExistingServer: false,
      env: {
        WAVE2D_MOCK_ITMO: "0",
        HOST: "127.0.0.1",
        PORT: "14419",
        WAVE2D_IDENTITY_KEY: process.env.WAVE2D_TEST_ROOM_BRIDGE,
        WAVE2D_SLIDES_DIR: "",
        WAVE2D_ROOMS_DIR: "",
        WAVE2D_ADMIN_ISU: "654321,654322",
        WAVE2D_AI_PROVIDER: "off",
        CLASSROOM_ALLOWED_ORIGINS: site,
        CLASSROOM_CATALOG: fileURLToPath(
          new URL("./private/classroom-catalog.json", import.meta.url),
        ),
      },
    },
    {
      command: "npm run preview -- --port 14173 --strictPort",
      url: site,
      reuseExistingServer: false,
      env: { CLASSROOM_PROXY_TARGET: api },
    },
  ],
});
