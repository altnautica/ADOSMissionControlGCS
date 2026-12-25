/**
 * The desktop window after its page's process ends: loaded again, with one
 * notice, and on a delay when it keeps ending.
 *
 * @license GPL-3.0-only
 */

import { EventEmitter } from "events";
import type { BrowserWindow } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  recoverRenderer,
  REPEAT_LOSS_WINDOW_MS,
  REPEAT_RELOAD_DELAY_MS,
} from "../../../electron/renderer-recovery";

class FakeWindow extends EventEmitter {
  webContents = new EventEmitter();
  destroyed = false;
  isDestroyed = () => this.destroyed;
  lose(reason = "crashed") {
    this.webContents.emit("render-process-gone", {}, { reason, exitCode: 5 });
  }
}

let win: FakeWindow;
const reload = vi.fn();
const notify = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  reload.mockReset();
  notify.mockReset();
  win = new FakeWindow();
  recoverRenderer(win as unknown as BrowserWindow, reload, notify);
});

describe("recoverRenderer", () => {
  it.each(["crashed", "oom", "killed", "abnormal-exit"])("reloads and tells the operator after %s", (reason) => {
    win.lose(reason);
    // The sockets of the lost page close in the same event, before the reload.
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("leaves a page that ended on purpose alone", () => {
    win.lose("clean-exit");
    vi.runAllTimers();
    expect(reload).not.toHaveBeenCalled();
  });

  it("slows down and stays quiet while the page keeps ending, and never gives up", () => {
    win.lose();
    vi.advanceTimersByTime(0);
    for (let i = 1; i <= 5; i += 1) {
      win.lose();
      vi.advanceTimersByTime(REPEAT_RELOAD_DELAY_MS - 1);
      expect(reload).toHaveBeenCalledTimes(i);
      vi.advanceTimersByTime(1);
      expect(reload).toHaveBeenCalledTimes(i + 1);
    }
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("treats a later loss as a new one", () => {
    win.lose();
    vi.advanceTimersByTime(REPEAT_LOSS_WINDOW_MS);
    win.lose();
    vi.advanceTimersByTime(0);
    expect(reload).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("does not reload a window that closed", () => {
    win.lose();
    win.destroyed = true;
    win.emit("closed");
    vi.runAllTimers();
    expect(reload).not.toHaveBeenCalled();
  });
});
