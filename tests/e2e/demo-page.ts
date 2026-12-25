/**
 * What every smoke of a demo build shares: a page past the first-run wizard
 * that collects each policy violation, uncaught error and missing build file.
 *
 * @license GPL-3.0-only
 */
import { expect, type Page } from "@playwright/test";
import { seedSettings } from "./seed-settings";

declare global {
  interface Window {
    __reportPolicyViolation: (text: string) => void;
  }
}

/** Policy violations, uncaught errors and missing build files seen since the page opened. */
const problems: string[] = [];

/** Collect the page's problems from now on, and put it past the first-run wizard. */
export async function watchPage(page: Page): Promise<void> {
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
}

export async function expectHealthy(page: Page): Promise<void> {
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  expect(problems).toEqual([]);
}

export async function open(page: Page, path: string): Promise<void> {
  await page.goto(`${path}${path.includes("?") ? "&" : "?"}demo=true`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("main")).toBeVisible();
  // Late chunks, workers and WebAssembly modules load after first paint.
  await page.waitForTimeout(3_000);
}
