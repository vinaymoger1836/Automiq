import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "acceptance.spec.ts",
  outputDir: "../../artifacts/e2e/acceptance/results",
  reporter: [
    ["list"],
    ["junit", { outputFile: "../../artifacts/e2e/acceptance/playwright.xml" }],
    ["json", { outputFile: "../../artifacts/e2e/acceptance/report.json" }],
  ],
  use: { baseURL: process.env.WEB_ORIGIN || "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
