/**
 * @module command/settings/background-work.test
 * @description An open settings page costs nothing it does not need: it does
 * not re-render with the clock, and it stops asking the node about Wi-Fi while
 * the window is hidden.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useClockStore } from "@/stores/clock-store";
import { useNodeDirectAgent } from "../use-node-direct-agent";
import { startPoll } from "@/lib/poll";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("settings pages in the background", () => {
  it("do not re-render every second", () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useNodeDirectAgent("node-1");
    });
    const first = renders;
    act(() => useClockStore.setState({ now: Date.now() + 1000 }));
    act(() => useClockStore.setState({ now: Date.now() + 2000 }));
    expect(renders).toBe(first);
  });

  it("do not poll while hidden", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const fn = vi.fn();
    const stop = startPoll({ fn, intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(fn).not.toHaveBeenCalled();
    stop();
  });
});
