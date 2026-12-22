/**
 * Smoke of a production build in demo mode: every main surface opens without
 * crashing, throwing, or tripping the page's content security policy. The
 * policy differs between the development and the production server, so this
 * runs against `npm run build && npm start` (or a deployed server), never the
 * development one:
 *   NEXT_PUBLIC_DEMO_MODE=true npm run build && npm start
 *   MC_E2E_URL=http://127.0.0.1:4000 npx playwright test demo-smoke
 *
 * @license GPL-3.0-only
 */
import { expect, test, type Page } from "@playwright/test";
import { seedSettings } from "./seed-settings";

declare global {
  interface Window {
    __reportPolicyViolation: (text: string) => void;
  }
}

/** Policy violations, uncaught errors and missing build files seen since the page opened. */
const problems: string[] = [];

test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on("pageerror", (err) => problems.push(`uncaught: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().includes("/_next/static/")) problems.push(`missing: ${res.url()} (${res.status()})`);
  });
  await page.exposeFunction("__reportPolicyViolation", (text: string) => problems.push(`policy: ${text}`));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__reportPolicyViolation(`${e.violatedDirective} blocked ${e.blockedURI} (${e.sourceFile}:${e.lineNumber})`);
    });
  });
  await seedSettings(page, { demoMode: true });
});

test.setTimeout(120_000);

async function expectHealthy(page: Page): Promise<void> {
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  expect(problems).toEqual([]);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(`${path}${path.includes("?") ? "&" : "?"}demo=true`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("main")).toBeVisible();
  // Late chunks, workers and WebAssembly modules load after first paint.
  await page.waitForTimeout(3_000);
}

/** The globe is up once Cesium has sized its canvas and drawn into it. */
async function expectGlobe(page: Page): Promise<void> {
  const canvas = page.locator(".cesium-widget canvas");
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () => canvas.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 30_000 })
    .toBeGreaterThan(300);
  await page.waitForTimeout(5_000);
  await expect(page.locator(".cesium-widget-errorPanel")).toHaveCount(0);
}

for (const path of ["/", "/flight-logs", "/config"]) {
  test(`${path} opens`, async ({ page }) => {
    await open(page, path);
    await expectHealthy(page);
  });
}

test("/simulate draws the globe", async ({ page }) => {
  await open(page, "/simulate");
  await expectGlobe(page);
  await expectHealthy(page);
});

test("the planner switches to 3D", async ({ page }) => {
  await open(page, "/plan");
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expectGlobe(page);
  await expectHealthy(page);
});

test("a drone's setup opens", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("option").first().click();
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.waitForTimeout(3_000);
  await expectHealthy(page);
});
