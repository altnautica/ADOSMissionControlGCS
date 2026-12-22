/**
 * @license GPL-3.0-only
 *
 * The activity stream is opened again after the server refuses it: a refused
 * EventSource is closed for good and never reconnects by itself.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

import { McpActivityFeed } from "../McpActivityFeed";

class FakeEventSource {
  static CLOSED = 2;
  static opened: FakeEventSource[] = [];
  readyState = 0;
  onerror: (() => void) | null = null;
  constructor() {
    FakeEventSource.opened.push(this);
  }
  addEventListener() {}
  close() {
    this.readyState = FakeEventSource.CLOSED;
  }
}

vi.mock("@/lib/utils", async (original) => ({
  ...(await original<typeof import("@/lib/utils")>()),
  isDemoMode: () => false,
}));

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.opened = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("McpActivityFeed", () => {
  it("opens a refused stream again, leaves a dropped one alone, and stops on unmount", () => {
    const { unmount } = render(<McpActivityFeed />);
    const first = FakeEventSource.opened[0];

    first.onerror?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.opened).toHaveLength(1);

    first.readyState = FakeEventSource.CLOSED;
    first.onerror?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.opened).toHaveLength(2);

    FakeEventSource.opened[1].readyState = FakeEventSource.CLOSED;
    FakeEventSource.opened[1].onerror?.();
    unmount();
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.opened).toHaveLength(2);
  });
});
