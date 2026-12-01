import { defineConfig, devices } from "@playwright/test";

// Public-demo E2E: the browser reaches Caddy on 443 and the fake OIDC provider on 9443
// through synthetic hostnames mapped to loopback. The certificate is synthetic.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "demo.spec.ts",
  outputDir: "../../artifacts/e2e/demo/results",
  reporter: [
    ["list"],
    ["junit", { outputFile: "../../artifacts/e2e/demo/playwright.xml" }],
    ["json", { outputFile: "../../artifacts/e2e/demo/report.json" }],
  ],
  use: {
    baseURL: "https://demo.automiq.test",
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    launchOptions: {
      args: ["--host-resolver-rules=MAP demo.automiq.test 127.0.0.1, MAP auth.automiq.test 127.0.0.1"],
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
