import { defineConfig, devices } from "@playwright/test";

// Deliberately target the local development app, not a production deployment.
// Both the API and Vite are started separately, with the existing demo data.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts", // Do not let Bun's test runner discover these files.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  outputDir: "./e2e/results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:5173",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
