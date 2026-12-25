/**
 * Launches the packaged desktop app once: its embedded server answers, the
 * page draws with its bridge to the main process, and quitting frees the port.
 * It opens a window, so run it under a virtual display:
 *   npm run build && npm run electron:compile
 *   npx electron-builder --linux dir --publish never
 *   MC_DESKTOP_APP=release/linux-unpacked/altnautica-command \
 *     xvfb-run -a npx playwright test desktop-launch
 *
 * @license GPL-3.0-only
 */
import { mkdtempSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, expect, test } from "@playwright/test";
import { APP_PORT } from "../../electron/server-port";

const ORIGIN = `http://127.0.0.1:${APP_PORT}`;

/** Whether anything listens on the app's port. */
function portTaken(): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const socket = createConnection({ host: "127.0.0.1", port: APP_PORT });
  socket.once("connect", () => resolve(true));
  socket.once("error", () => resolve(false));
  return promise.finally(() => socket.destroy());
}

test("the packaged app starts, draws its page and quits cleanly", async () => {
  const executablePath = process.env.MC_DESKTOP_APP;
  if (!executablePath) throw new Error("MC_DESKTOP_APP is not set; name the packaged app's executable");
  expect(await portTaken(), `port ${APP_PORT} is already in use`).toBe(false);

  // A profile of its own, so the first run is a first run.
  const profile = mkdtempSync(join(tmpdir(), "mc-desktop-"));
  const app = await _electron.launch({
    executablePath,
    env: { ...process.env, XDG_CONFIG_HOME: profile } as Record<string, string>,
    timeout: 120_000,
  });
  const output: string[] = [];
  app.process().stdout?.on("data", (d: Buffer) => output.push(d.toString()));
  app.process().stderr?.on("data", (d: Buffer) => output.push(d.toString()));
  try {
    const page = await app.firstWindow({ timeout: 120_000 });
    const problems: string[] = [];
    page.on("pageerror", (err) => problems.push(`uncaught: ${err.message}`));
    page.on("response", (res) => {
      if (res.status() >= 400 && res.url().startsWith(ORIGIN)) problems.push(`${res.status()} ${res.url()}`);
    });
    // Load it again with the listeners attached, so no early fault is missed.
    await page.waitForURL(`${ORIGIN}/**`);
    await page.reload();

    await expect(page).toHaveTitle("ADOS Mission Control");
    await expect(page.locator("main")).toBeVisible();
    // Late chunks load after first paint.
    await page.waitForTimeout(5_000);
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    expect(problems).toEqual([]);

    expect(await app.evaluate(({ app: main }) => main.isPackaged)).toBe(true);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()))).toEqual([true]);
    // The preload is in the package and its calls reach the main process.
    expect(await page.evaluate(() => window.electronAPI?.isElectron)).toBe(true);
    expect(await page.evaluate(() => window.electronAPI?.updates.status())).toBeTruthy();
  } catch (err) {
    console.log(output.join(""));
    throw err;
  } finally {
    await app.close();
    rmSync(profile, { recursive: true, force: true });
  }
  await expect.poll(portTaken, { message: "the embedded server outlived the app" }).toBe(false);
});
