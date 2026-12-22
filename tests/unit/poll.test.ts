import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPoll } from "@/lib/poll";

function setVisibility(state: DocumentVisibilityState): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("startPoll", () => {
  it("never overlaps a slow round, and carries on after a failed one", async () => {
    let settle: Array<(ok: boolean) => void> = [];
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fn = vi.fn(
      () => new Promise<void>((resolve, reject) => settle.push((ok) => (ok ? resolve() : reject(new Error("down"))))),
    );
    const stop = startPoll({ fn, intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(fn).toHaveBeenCalledTimes(1);
    settle.forEach((s) => s(false));
    settle = [];
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
  });

  it("pauses while hidden and reads at once on return", async () => {
    const fn = vi.fn();
    const stop = startPoll({ fn, intervalMs: 1000 });
    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fn).toHaveBeenCalledTimes(1);
    setVisibility("visible");
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
  });

  it("slows down while hidden when given an interval for it", async () => {
    const fn = vi.fn();
    const stop = startPoll({ fn, intervalMs: 5000, hiddenIntervalMs: 30_000 });
    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
  });

  it("aborts its signal and never runs again once stopped", async () => {
    let signal: AbortSignal | undefined;
    const fn = vi.fn((s: AbortSignal) => {
      signal = s;
    });
    startPoll({ fn, intervalMs: 1000 })();
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    setVisibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
