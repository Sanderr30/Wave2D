import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const api = "http://127.0.0.1:14418";
const site = "http://127.0.0.1:14173";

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
        HOST: "127.0.0.1",
        PORT: "14418",
        CLASSROOM_ALLOWED_ORIGINS: site,
        CLASSROOM_CATALOG: fileURLToPath(
          new URL("./dist/classroom-catalog.json", import.meta.url),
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
