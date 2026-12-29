/**
 * @module fc/osd/displayport-osd-stale.test
 * @description The OSD preview only says "live" while frames keep arriving;
 * the last grid of a stopped stream is labelled stale. Every character is
 * drawn in the cell the vehicle put it in.
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl as render } from "../../../../../tests/helpers/intl-wrapper";
import { DisplayPortPage } from "../DisplayPortPage";
import { useDisplayPortStore } from "@/stores/displayport-store";
import { useClockStore } from "@/stores/clock-store";

const droneState = { drones: new Map(), selectedDroneId: null };
vi.mock("@/stores/drone-manager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/drone-manager")>()),
  useDroneManager: (selector: (s: unknown) => unknown) => selector(droneState),
}));

const NOW = 1_700_000_000_000;

beforeEach(() => {
  // The clock reads the time when its first consumer subscribes, so pin it.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  useClockStore.setState({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("DisplayPortPage status", () => {
  it("is live while the last frame is recent", () => {
    useDisplayPortStore.setState({ lastFrameAt: NOW - 500, lines: ["ALT 12"] });
    render(<DisplayPortPage />);
    expect(screen.getByText("Live")).toBeTruthy();
  });

  it("turns stale once frames stop arriving", () => {
    useDisplayPortStore.setState({ lastFrameAt: NOW - 30_000, lines: ["ALT 12"] });
    render(<DisplayPortPage />);
    expect(screen.queryByText("Live")).toBeNull();
    expect(screen.getByText("Stopped")).toBeTruthy();
  });

  it("draws each character in its own cell, whatever is left of it", () => {
    useDisplayPortStore.setState({ lastFrameAt: NOW - 500, cols: 10, rows: 2, lines: ["", "  A   B C"] });
    const { container } = render(<DisplayPortPage />);
    const x = Object.fromEntries([...container.querySelectorAll("svg text")].map((el) => [el.textContent, Number(el.getAttribute("x"))]));
    const cell = (x.C - x.B) / 2;
    expect(cell).toBeGreaterThan(0);
    expect(x.B - x.A).toBeCloseTo(4 * cell);
    expect(x.A).toBeGreaterThan(2 * cell);
  });
});
