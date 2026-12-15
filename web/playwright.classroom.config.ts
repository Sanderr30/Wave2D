import { defineConfig } from "@playwright/test";

// Exercise the actual local deployment, including nginx and the built catalog.
const port = Number(process.env.WAVE2D_TEST_PORT || 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Invalid WAVE2D_TEST_PORT");

const prefix = process.env.WAVE2D_TEST_PREFIX || "/";
if (!/^\/(?:[\w-]+\/)*$/.test(prefix))
  throw new Error("Invalid WAVE2D_TEST_PREFIX");

export default defineConfig({
  testDir: "./classroom",
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: new URL("http://127.0.0.1:" + port + prefix).href,
    browserName: "chromium",
    actionTimeout: 8_000,
    trace: "retain-on-failure",
  },
});
