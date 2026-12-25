/**
 * ArduPilot emits CAN_FRAME only while a GCS has forwarding enabled, so the
 * CAN monitor's Start must ask the flight controller for it and show
 * "Capturing" only after the FC accepted. Stop turns forwarding back off, and
 * the frame rate falls to 0 once frames stop instead of freezing.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../helpers/intl-wrapper";
import { useCanMonitorStore } from "@/stores/can-monitor-store";

const h = vi.hoisted(() => ({ enableCanForward: vi.fn(), other: vi.fn(), toast: vi.fn(), selected: "d1" }));

vi.mock("@/stores/drone-manager", async (importOriginal) => {
  const drones = new Map([
    ["d1", { protocol: { isConnected: true, enableCanForward: h.enableCanForward } }],
    ["d2", { protocol: { isConnected: true, enableCanForward: h.other } }],
  ]);
  return {
    ...(await importOriginal<typeof import("@/stores/drone-manager")>()),
    useDroneManager: (sel: (s: unknown) => unknown) => sel({ drones, selectedDroneId: h.selected }),
  };
});
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));

import { CanMonitorPanel } from "@/components/fc/can/CanMonitorPanel";

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  h.selected = "d1";
  useCanMonitorStore.getState().stopCapture();
});

describe("CanMonitorPanel forwarding", () => {
  it("enables forwarding on the FC before capturing, and disables it on Stop", async () => {
    h.enableCanForward.mockResolvedValue({ success: true, resultCode: 0, message: "ok" });
    renderWithIntl(<CanMonitorPanel />);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start/ })); });
    expect(h.enableCanForward).toHaveBeenCalledWith(1);
    expect(useCanMonitorStore.getState().captureDroneId).toBe("d1");

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop" })); });
    expect(h.enableCanForward).toHaveBeenLastCalledWith(0);
    expect(useCanMonitorStore.getState().captureDroneId).toBeNull();
  });

  it("keeps forwarding alive while capturing, since the FC drops it after 5 s", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.enableCanForward.mockResolvedValue({ success: true, resultCode: 0, message: "ok" });
    renderWithIntl(<CanMonitorPanel />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start/ })); });
    const afterStart = h.enableCanForward.mock.calls.length;

    await act(async () => { vi.advanceTimersByTime(4_500); });
    expect(h.enableCanForward.mock.calls.length - afterStart).toBeGreaterThanOrEqual(2);
    expect(h.enableCanForward).toHaveBeenLastCalledWith(1);
    vi.useRealTimers();
  });

  it("stays stopped when the FC refuses forwarding", async () => {
    h.enableCanForward.mockResolvedValue({ success: false, resultCode: 4, message: "denied" });
    renderWithIntl(<CanMonitorPanel />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start/ })); });
    expect(useCanMonitorStore.getState().captureDroneId).toBeNull();
    expect(screen.queryByText("Stop")).toBeNull();
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("refused"), "error");
  });

  it("shows 0 frames/sec once frames stop", () => {
    act(() => {
      useCanMonitorStore.setState({ captureDroneId: "d1", framesPerSecond: 850, _lastTallyAt: Date.now() - 10_000 });
    });
    const { container } = renderWithIntl(<CanMonitorPanel />);
    expect(container.textContent).not.toContain("850");
  });

  it("records only the captured drone's frames, and a drone switch ends the capture on the drone it ran on", async () => {
    h.enableCanForward.mockResolvedValue({ success: true, resultCode: 0, message: "ok" });
    const { rerender } = renderWithIntl(<CanMonitorPanel />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Start/ })); });

    const frame = { timestamp: Date.now(), bus: 0, id: 0x123, len: 1, data: new Uint8Array(1) };
    act(() => {
      useCanMonitorStore.getState().pushFrame({ ...frame, droneId: "d1" });
      useCanMonitorStore.getState().pushFrame({ ...frame, droneId: "d2" });
    });
    expect(useCanMonitorStore.getState().frames.toArray().map((f) => f.droneId)).toEqual(["d1"]);

    h.selected = "d2";
    await act(async () => { rerender(<CanMonitorPanel />); });
    expect(h.enableCanForward).toHaveBeenLastCalledWith(0);
    expect(h.other).not.toHaveBeenCalled();
    expect(useCanMonitorStore.getState().captureDroneId).toBeNull();
    expect(useCanMonitorStore.getState().frames.length).toBe(0);
  });
});
