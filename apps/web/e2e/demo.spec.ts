import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Public portfolio demo (APP_ENV=demo) behind the real Caddy config, with a synthetic
// certificate and a synthetic OIDC provider. No real Google, GitHub, Slack, or model calls.
const evidenceDir = resolve(process.cwd(), "../../artifacts/e2e/demo");

async function captureThemes(page: Page, name: string, heading: string) {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
      localStorage.setItem("automiq-theme", value);
    }, theme);
    for (const width of [375, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (width === 375 || width === 1280) {
        await page.screenshot({ path: resolve(evidenceDir, `${name}-${theme}-${width}.png`), fullPage: width === 375 ? false : true });
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

test("public demo: HTTPS edge, SSO only, secure session, simulated providers", async ({ page, context }) => {
  test.setTimeout(180000);
  mkdirSync(evidenceDir, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });

  await test.step("edge redirects to HTTPS and sets security headers", async () => {
    const response = await page.goto("http://demo.automiq.test/");
    expect(page.url()).toBe("https://demo.automiq.test/");
    const headers = response!.headers();
    expect(headers["strict-transport-security"]).toContain("max-age=");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["server"]).toBeUndefined();
    expect(headers["x-powered-by"]).toBeUndefined();
    await expect(page.getByText("WORKSPACE / PUBLIC DEMO")).toBeVisible();
    for (const path of ["/internal/metrics", "/health/ready", "/docs", "/openapi.json"]) {
      expect((await page.goto(path))!.status(), path).toBe(404);
    }
  });

  await test.step("privacy notice is public and linked from the home page", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: "PRIVACY" }).click();
    await page.waitForURL("https://demo.automiq.test/privacy");
    await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
    await expect(page.getByText("does not store your name or photo")).toBeVisible();
    await captureThemes(page, "privacy", "Privacy notice");
  });

  await test.step("only SSO sign-in is offered; local identities are closed", async () => {
    await page.goto("/studio");
    await expect(page.getByRole("link", { name: /Continue with SSO/ })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("simulated");
    await expect(page.getByText("PUBLIC DEMO", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Sign in as/ })).toHaveCount(0);
    const modes = await page.evaluate(async () => (await fetch("/auth/modes")).json());
    expect(modes).toEqual({ dev_identity: false, demo: true });
    const devStatus = await page.evaluate(async () => (await fetch("/auth/dev", {
      method: "POST", headers: { "Content-Type": "application/json", Origin: location.origin },
      body: JSON.stringify({ identity: "owner" }),
    })).status);
    expect(devStatus).toBe(404);
    expect((await page.evaluate(async () => (await fetch("/api/v1/me")).status))).toBe(401);
    await captureThemes(page, "signed-out", "Bring your workflows to life.");
  });

  await test.step("OIDC sign-in returns to the studio with a secure session", async () => {
    await page.getByRole("link", { name: /Continue with SSO/ }).click();
    await page.waitForURL("https://demo.automiq.test/studio");
    await expect(page.getByLabel("New workspace")).toBeVisible();
    await expect(page.locator(".user-pill")).toHaveText("V");
    const session = (await context.cookies("https://demo.automiq.test")).find((cookie) => cookie.name === "automiq_session");
    expect(session).toBeDefined();
    expect(session!.secure).toBe(true);
    expect(session!.httpOnly).toBe(true);
    expect(session!.sameSite).toBe("Lax");
  });

  await test.step("simulated AI agent runs end to end", async () => {
    await page.getByLabel("New workspace").fill(`Visitor ${Date.now().toString(36)}`);
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.getByLabel("Create a workflow").fill("Demo triage");
    await page.getByRole("button", { name: "Create workflow" }).click();
    await expect(page.getByRole("heading", { name: "Demo triage" })).toBeVisible();
    await expect(page.locator(".react-flow__node")).toHaveCount(2);
    await page.getByRole("button", { name: /AI agent Bounded classification/ }).click();
    await expect(page.locator('.react-flow__node[data-id="agent_1"]')).toHaveCount(1);
    await page.getByRole("button", { name: "Remove connection start to end" }).click();
    for (const [source, target] of [["start", "agent_1"], ["agent_1", "end"]]) {
      await page.getByRole("combobox", { name: "From node" }).selectOption(source);
      await page.getByRole("combobox", { name: "To node" }).selectOption(target);
      await page.getByRole("button", { name: "Connect nodes" }).click();
    }
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText(/Draft saved at revision/)).toBeVisible();
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByRole("button", { name: "Confirm publish" }).click();
    await expect(page.getByText("Version 1 published.")).toBeVisible();
    await page.getByLabel("Manual trigger payload").fill('{"title":"Production outage"}');
    await page.getByRole("button", { name: /Start run/ }).click();
    await expect(page.getByRole("heading", { name: "Run completed" })).toBeVisible({ timeout: 60000 });
    await page.locator('.react-flow__node[data-id="agent_1"]').dispatchEvent("click");
    const output = page.locator(".inspector-attempt pre").first();
    await expect(output).toContainText('"severity": "critical"');
    await expect(output).toContainText(/"input_tokens": \d+/);
  });

  await test.step("outbound custom-app callbacks are refused", async () => {
    const before = await page.evaluate(async () => {
      const ws = document.querySelector<HTMLSelectElement>(".workspace-select-label select")?.value;
      return ws ?? "";
    });
    expect(before).not.toBe("");
    await page.locator("#app-name").fill("Visitor app");
    await page.locator("#app-callback").fill("https://example.com/automiq/events");
    await page.getByRole("button", { name: "Create connection" }).click();
    await expect(page.locator(".run-error[role=alert]")).toHaveText("Outbound app callbacks are disabled in the public demo");
    await expect(page.getByText("Visitor app")).toHaveCount(0);
  });

  await test.step("signed-in demo evidence", async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await captureThemes(page, "studio", "Demo triage");
  });
});
