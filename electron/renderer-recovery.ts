import type { BrowserWindow } from "electron";

/** A renderer lost again this soon after a reload is reloaded after a delay. */
export const REPEAT_LOSS_WINDOW_MS = 10_000;

/** Delay before reloading a renderer that keeps ending. */
export const REPEAT_RELOAD_DELAY_MS = 2000;

/**
 * Load the page again whenever its renderer process ends without being asked
 * to, which otherwise leaves a blank window. The first loss reloads at once
 * and calls `notify`; repeated losses reload on a fixed delay with no cap and
 * without a further notice.
 */
export function recoverRenderer(win: BrowserWindow, reload: () => void, notify: () => void): void {
  let timer: NodeJS.Timeout | undefined;
  let lastReload = -Infinity;

  win.webContents.on("render-process-gone", (_event, details) => {
    console.error(`[window] renderer gone: ${details.reason} (${details.exitCode})`);
    if (details.reason === "clean-exit" || timer) return;
    const repeated = Date.now() - lastReload < REPEAT_LOSS_WINDOW_MS;
    // Never from inside the event: the other listeners still have to close
    // what the lost page owned before a new page opens its own.
    timer = setTimeout(() => {
      timer = undefined;
      if (win.isDestroyed()) return;
      lastReload = Date.now();
      reload();
      if (!repeated) notify();
    }, repeated ? REPEAT_RELOAD_DELAY_MS : 0);
  });

  win.on("closed", () => clearTimeout(timer));
}
