/**
 * A backup restored in one window is not overwritten by another: the other
 * stops saving when the restore starts, and must reload once it changed data.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardedLocalStorage } from "../persistence-gate";
import {
  announceRestoreEnded,
  announceRestoreStarted,
  subscribeRestoredElsewhere,
  wasRestoredElsewhere,
} from "../restore-channel";

const CHANNEL = "altcmd:restore";
const saved = () => localStorage.getItem("k");

describe("a restore in another window", () => {
  let other: BroadcastChannel;
  let heard: string[];

  beforeEach(() => {
    localStorage.clear();
    heard = [];
    other = new BroadcastChannel(CHANNEL);
    other.addEventListener("message", (e: MessageEvent<string>) => heard.push(e.data));
  });
  afterEach(() => other.close());

  it("holds this window's saves, and lets them go when nothing was restored", async () => {
    const stop = subscribeRestoredElsewhere(() => {});
    other.postMessage("started");
    await vi.waitFor(() => {
      localStorage.clear();
      guardedLocalStorage.setItem("k", "old");
      expect(saved()).toBeNull();
    });
    other.postMessage("unchanged");
    await vi.waitFor(() => expect(saved()).toBe("old"));
    stop();
  });

  it("asks this window to reload, and keeps its saves back, when something was restored", async () => {
    const onChange = vi.fn();
    const stop = subscribeRestoredElsewhere(onChange);
    other.postMessage("started");
    other.postMessage("restored");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(wasRestoredElsewhere()).toBe(true);
    localStorage.setItem("k", "restored");
    guardedLocalStorage.setItem("k", "old");
    expect(saved()).toBe("restored");
    stop();
  });

  it("is told when this window restores, and how it ended", async () => {
    await announceRestoreStarted();
    expect(heard).toEqual(["started"]);
    announceRestoreEnded(true);
    await vi.waitFor(() => expect(heard).toEqual(["started", "restored"]));
  });
});
