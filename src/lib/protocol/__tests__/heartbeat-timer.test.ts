import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startHeartbeatTimer } from "../mavlink-adapter/heartbeat-timer";

class FakeWorker {
  static last: FakeWorker | null = null;
  onmessage: (() => void) | null = null;
  onerror: (() => void) | null = null;
  posted: unknown[] = [];
  terminated = false;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(msg: unknown) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
}

describe("startHeartbeatTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FakeWorker);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("beats from the worker, not from the page's own timers", () => {
    const beat = vi.fn();
    const stop = startHeartbeatTimer(beat);
    vi.advanceTimersByTime(10_000);
    expect(beat).not.toHaveBeenCalled();
    FakeWorker.last!.onmessage!();
    expect(beat).toHaveBeenCalledTimes(1);
    stop();
    expect(FakeWorker.last!.terminated).toBe(true);
  });

  it("keeps beating on a page timer when the worker script cannot load", () => {
    const beat = vi.fn();
    const stop = startHeartbeatTimer(beat, 250);
    FakeWorker.last!.onerror!();
    vi.advanceTimersByTime(1000);
    expect(beat).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(1000);
    expect(beat).toHaveBeenCalledTimes(4);
  });
});
