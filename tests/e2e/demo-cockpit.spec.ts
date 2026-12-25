/**
 * The cockpit of a flying demo drone, in a production build: its readouts are
 * live, every view draws, a lost link is announced and clears, and STOP cuts
 * the motors only after its hold. Run like `demo-smoke`:
 *   NEXT_PUBLIC_DEMO_MODE=true npm run build && npm start
 *   MC_E2E_URL=http://127.0.0.1:4000 npx playwright test demo-cockpit
 *
 * @license GPL-3.0-only
 */
import { expect, test, type Page } from "@playwright/test";
import { expectHealthy, open, watchPage } from "./demo-page";

/** A flying copter with an onboard computer, and one with none. */
const DRONES = [/Alpha-01/, /Bravo-02/];

test.beforeEach(({ page }) => watchPage(page));

test.setTimeout(240_000);

/** Select a drone, open its Flight tab and wait until its readouts have values. */
async function openCockpit(page: Page, drone: RegExp): Promise<void> {
  await open(page, "/");
  await page.getByRole("option", { name: drone }).click();
  await page.mouse.move(900, 700); // close the row's hover card over the tabs
  await page.getByRole("tab", { name: "Flight", exact: true }).click();
  await expect(page.getByTestId("flight-screen")).toBeVisible();
  await expect(page.getByTestId("fs-row-h")).toContainText(/\d/);
  await expect(page.getByTestId("fs-battery")).toContainText(/\d/);
}

for (const drone of DRONES) {
  test(`${drone.source} flies with live readouts and STOP in reach`, async ({ page }) => {
    await openCockpit(page, drone);
    // A moving drone's distance home changes; a frozen screen keeps its first value.
    const distance = page.getByTestId("fs-row-d");
    const first = await distance.innerText();
    await expect(distance).not.toHaveText(first);
    // Land, return home and pause are offered, and nothing covers STOP.
    for (const id of ["land", "rth", "pause"]) {
      await expect(page.locator(`[data-builtin="${id}"]`)).not.toHaveAttribute("aria-disabled", "true");
    }
    await page.getByTestId("cockpit-kill").click({ trial: true });
    await expectHealthy(page);
  });
}

test("every view draws", async ({ page }) => {
  await openCockpit(page, DRONES[0]);
  const screen = page.getByTestId("flight-screen");
  for (const view of ["map", "split", "vision", "pilot"]) {
    await page.getByTestId("fs-menu-button").click();
    await page.getByTestId(`fs-view-${view}`).click();
    await page.keyboard.press("Escape");
    await expect(screen).toHaveAttribute("data-view", view);
    await expect(page.getByTestId("cockpit-kill")).toBeVisible();
    await page.waitForTimeout(2_000);
    await expectHealthy(page);
  }
});

test("a lost link is announced, and clears when it returns", async ({ page }) => {
  await openCockpit(page, DRONES[0]);
  const lost = page.getByTestId("cockpit-alert-linkLost");
  await expect(lost).toHaveCount(0);
  await page.evaluate(() => window.__adosDemo?.freezeTelemetry());
  await expect(lost).toBeVisible();
  // The old values are gone, and STOP is still there to be sent blind.
  await expect(page.getByTestId("fs-row-h")).not.toContainText(/\d/);
  await expect(page.getByTestId("cockpit-kill")).toBeEnabled();
  await page.evaluate(() => window.__adosDemo?.resumeTelemetry());
  await expect(lost).toHaveCount(0);
  await expect(page.getByTestId("fs-row-h")).toContainText(/\d/);
  await expectHealthy(page);
});

test("STOP cuts the motors only once its hold is complete", async ({ page }) => {
  // The drone without an onboard computer: the command goes to its flight controller.
  await openCockpit(page, DRONES[1]);
  const takeoff = page.locator('[data-builtin="takeoff"]');
  await page.getByTestId("cockpit-kill").click();
  const hold = page.getByTestId("stop-sheet-hold");

  // Let go early: the sheet stays and the drone flies on.
  await hold.hover();
  await page.mouse.down();
  await expect(hold).toHaveAttribute("data-holding", "true");
  await page.mouse.up();
  await expect(hold).toHaveAttribute("data-holding", "false");
  await expect(takeoff).toHaveCount(0);

  await page.mouse.down();
  await expect(page.getByTestId("stop-sheet")).toHaveCount(0);
  await page.mouse.up();
  // On the ground with its motors off, the drone offers Take off again.
  await expect(takeoff).toBeVisible();
  await expectHealthy(page);
});
