/**
 * The agent's hardware cards: every scan ends (an empty or failed one never
 * leaves the button busy), and a stale node's FC link reads as last known,
 * never as a live "FC connected".
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../helpers/intl-wrapper";
import type { Freshness } from "@/lib/agent/freshness";
import type { PeripheralScanOutcome } from "@/stores/agent-peripherals-store";

const h = vi.hoisted(() => ({
  connected: false,
  scan: vi.fn<() => Promise<PeripheralScanOutcome>>(),
  status: null as Record<string, unknown> | null,
  freshness: { state: "live", elapsedMs: 0, label: "0s ago" } as Freshness,
}));

vi.mock("@/stores/agent-connection", () => ({
  useAgentConnectionStore: (sel: (s: unknown) => unknown) => sel({ connected: h.connected }),
}));

vi.mock("@/stores/agent-peripherals-store", () => ({
  useAgentPeripheralsStore: (sel: (s: unknown) => unknown) =>
    sel({ peripherals: [], scanPeripherals: h.scan }),
}));

vi.mock("@/stores/agent-system-store", () => ({
  useAgentSystemStore: (sel: (s: unknown) => unknown) =>
    sel({ status: h.status, resources: null }),
}));

vi.mock("@/lib/agent/freshness", () => ({
  useFreshness: () => h.freshness,
}));

import { HardwareStatusPanel } from "@/components/command/system/HardwareStatusPanel";
import { PeripheralsPanel } from "@/components/command/system/PeripheralsPanel";

beforeEach(() => {
  h.connected = false;
  h.scan.mockReset();
  h.status = null;
  h.freshness = { state: "live", elapsedMs: 0, label: "0s ago" };
});

afterEach(cleanup);

describe("PeripheralsPanel scan", () => {
  it("stops scanning when the scan finds no devices", async () => {
    h.connected = true;
    h.scan.mockResolvedValue("done");
    renderWithIntl(<PeripheralsPanel />);

    expect(await screen.findByText(/No peripherals detected/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Scan now" }).hasAttribute("disabled")).toBe(false);
  });

  it("says the scan did not complete when it fails", async () => {
    h.connected = true;
    h.scan.mockResolvedValue("failed");
    renderWithIntl(<PeripheralsPanel />);

    expect(await screen.findByText(/scan did not complete/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Scan now" }).hasAttribute("disabled")).toBe(false);
  });
});

describe("HardwareStatusPanel FC link freshness", () => {
  const liveStatus = {
    version: "1.0.0",
    fc_connected: true,
    transport_open: true,
    mavlink_alive: true,
    heartbeat_age_s: 0.4,
  };

  it("reads a stale node's FC link as last known, not live", () => {
    h.status = liveStatus;
    h.freshness = { state: "stale", elapsedMs: 50_000, label: "50s ago" };
    renderWithIntl(<HardwareStatusPanel />);

    const line = screen.getByText(/Flight controller connected/);
    expect(line.textContent).toContain("last known, 50s ago");
    expect(line.className).toContain("text-text-tertiary");
    expect(screen.queryByText("Last heartbeat")).toBeNull();
  });

  it("reads a live node's FC link as connected", () => {
    h.status = liveStatus;
    renderWithIntl(<HardwareStatusPanel />);

    expect(screen.getByText("Flight controller connected").className).toContain("text-text-primary");
    expect(screen.getByText("Last heartbeat")).toBeDefined();
  });
});
