import { defineConfig, devices } from "@playwright/test";

const baseURL = (process.env.UI_BASE_URL || process.env.BASE_URL || "http://127.0.0.1:5173")
  .trim()
  .replace(/\/+$/, "");

const jsonOutputFile = process.env.PLAYWRIGHT_JSON_OUTPUT_FILE?.trim();

const reporter: NonNullable<Parameters<typeof defineConfig>[0]["reporter"]> = jsonOutputFile
  ? [["list"], ["json", { outputFile: jsonOutputFile }]]
  : [["list"]];

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  reporter,
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
