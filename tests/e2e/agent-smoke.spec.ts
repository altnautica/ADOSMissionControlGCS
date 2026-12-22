/**
 * Live smoke against a real agent flying an ArduPilot SITL. Not part of the
 * Vitest unit run; an external harness starts the agent, the SITL and this
 * server, then runs `playwright test tests/e2e/agent-smoke.spec.ts`, naming the
 * node through the environment:
 *   MC_E2E_URL            this Mission Control server
 *   ADOS_E2E_AGENT_HOST   the agent's LAN address (added by IP)
 *   ADOS_E2E_FC_MODE      the flight mode the SITL reports (e.g. ALT_HOLD)
 *   ADOS_E2E_PREARM       the pre-arm failure the SITL reports
 *
 * @license GPL-3.0-only
 */
import { expect, test } from "@playwright/test";
import { seedSettings } from "./seed-settings";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run this spec through the agent end-to-end harness`);
  return value;
}

test("add the agent by IP, then read its live vehicle state", async ({ page }) => {
  const agentHost = env("ADOS_E2E_AGENT_HOST");
  const fcMode = env("ADOS_E2E_FC_MODE");
  const prearm = env("ADOS_E2E_PREARM");

  await page.goto("/", { waitUntil: "domcontentloaded" });
  // The first-run wizard renders only after the settings store hydrated, so a
  // seed written now is not overwritten by the store's own first write.
  await page.getByText("Before You Fly").waitFor({ state: "attached", timeout: 120_000 });
  await seedSettings(page, { demoMode: false });
  await page.reload({ waitUntil: "domcontentloaded" });

  // Add a node by IP. Served from this computer, the form first probes the
  // local agent on its own; dismiss that card and use the typed address, which
  // goes through the server-side lan-pair proxy.
  await page.getByText("Pair a companion computer", { exact: true }).first().click();
  const dialog = page.getByRole("dialog").first();
  await dialog.waitFor({ state: "visible" });
  const field = dialog.getByPlaceholder("my-drone.local  or  9TW85C");
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  await expect(async () => {
    if (await cancel.isVisible()) await cancel.click();
    await expect(field).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 60_000 });
  await field.fill(agentHost);
  await dialog.getByRole("button", { name: "Pair", exact: true }).click();
  const pairLocally = dialog.getByRole("button", { name: "Pair locally" });
  await expect(dialog.getByText(`http://${agentHost}:8080`)).toBeVisible({ timeout: 45_000 });
  await pairLocally.click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 60_000 });

  // Heartbeat and flight mode: the fleet overview card reads them from the
  // agent's MAVLink stream. Right after pairing the app may still move to the
  // node's own page, so reopen the overview until the card reads back.
  const main = page.locator("main");
  await expect(async () => {
    if (!(await main.getByText("Agent Overview").isVisible())) {
      await page.getByRole("button", { name: "Fleet overview" }).click();
    }
    await expect(main.getByText("FC ON", { exact: true })).toBeVisible({ timeout: 2_000 });
    await expect(main.getByText("DISARMED", { exact: true })).toBeVisible({ timeout: 2_000 });
    await expect(main.getByText(fcMode, { exact: true })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 90_000 });

  // Arm while the SITL's pre-arm check fails: the confirm sheet names the
  // failure and holding to confirm does not arm the vehicle.
  await page.getByRole("option", { name: /e2e-sitl/ }).click();
  await page.mouse.move(900, 700); // close the row's hover card over the tabs
  await page.getByRole("tab", { name: "Flight", exact: true }).click();
  const flight = page.locator("[data-testid='flight-screen']");
  await flight.waitFor({ state: "visible" });
  const tip = page.getByRole("button", { name: "Got it" });
  const sheet = page.getByRole("alertdialog");
  // The arm skill waits for a fresh link and the screen's first-run tip.
  await expect(async () => {
    if (await tip.isVisible()) await tip.click();
    await flight.click({ position: { x: 600, y: 300 } });
    await page.keyboard.press("Shift+A");
    await expect(sheet.getByText("Arm motors")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(sheet.getByText(prearm, { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.keyboard.down("Enter");
  await page.waitForTimeout(1_500);
  await page.keyboard.up("Enter");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel" }).last().click();

  await page.getByRole("button", { name: "Fleet overview" }).click();
  await expect(main.getByText("DISARMED", { exact: true })).toBeVisible({ timeout: 10_000 });
});
