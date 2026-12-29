/**
 * Smoke tests for CanConfigPage. Without a drone it says so and offers no
 * tools; with one, the section tabs route between the sections.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../helpers/intl-wrapper";
import { useDroneManager } from "@/stores/drone-manager";

vi.mock("@/hooks/use-armed-lock", () => ({
  useArmedLock: () => ({ isArmed: false, lockMessage: "" }),
}));

vi.mock("@/hooks/use-unsaved-guard", () => ({
  useUnsavedGuard: () => undefined,
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
  ToastProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/hooks/use-flash-commit-toast", () => ({
  useFlashCommitToast: () => vi.fn(),
}));

import { CanConfigPage } from "@/components/config/can/CanConfigPage";

function withDrone() {
  const enableCanForward = vi.fn(async () => ({ success: true, resultCode: 0, message: "OK" }));
  const protocol = { enableCanForward, onCanFrame: () => () => {}, getFirmwareHandler: () => null };
  const drone = { id: "d1", protocol };
  useDroneManager.setState({
    drones: new Map([["d1", drone]]),
    selectedDroneId: "d1",
    getSelectedProtocol: () => protocol,
    getSelectedDrone: () => drone,
  } as never);
  return enableCanForward;
}

describe("CanConfigPage", () => {
  beforeEach(() => {
    useDroneManager.setState({
      drones: new Map(),
      selectedDroneId: null,
      getSelectedProtocol: () => null,
      getSelectedDrone: () => null,
    } as never);
  });

  it("says no drone is selected and offers no bus tools", () => {
    renderWithIntl(<CanConfigPage />);
    expect(screen.getByRole("heading", { name: "DroneCAN" })).toBeDefined();
    expect(screen.getByText(/No drone selected/i)).toBeDefined();
    expect(screen.queryAllByRole("tab")).toEqual([]);
    expect(screen.queryByRole("button", { name: "Open session" })).toBeNull();
  });

  it("offers every section for a connected drone", () => {
    withDrone();
    renderWithIntl(<CanConfigPage />);
    expect(screen.getByRole("heading", { name: "DroneCAN" })).toBeDefined();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Bus setup", "Node browser", "Node settings", "Bus monitor", "Diagnostics", "Test utilities",
    ]);
  });

  it("opens and closes the debug drawer from the title row", () => {
    withDrone();
    renderWithIntl(<CanConfigPage />);
    expect(screen.queryByTestId("debug-drawer")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Debug" }));
    expect(screen.getByTestId("debug-drawer")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
    expect(screen.queryByTestId("debug-drawer")).toBeNull();
  });

  it("switches to the node browser tab on click", () => {
    withDrone();
    renderWithIntl(<CanConfigPage />);
    const tab = screen.getByRole("tab", { name: "Node browser" });
    fireEvent.click(tab);
    expect(screen.getByText("Detected DroneCAN nodes")).toBeDefined();
  });

  it("switches to the node settings tab on click", () => {
    withDrone();
    renderWithIntl(<CanConfigPage />);
    const tab = screen.getByRole("tab", { name: "Node settings" });
    fireEvent.click(tab);
    // With no node picked it says so, and leads to where nodes are picked.
    expect(screen.getByText("Pick a node to edit its parameters.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Node browser" }));
    expect(screen.getByText("Detected DroneCAN nodes")).toBeDefined();
  });

  describe("DroneCAN session", () => {
    function fillInject() {
      fireEvent.click(screen.getByRole("tab", { name: "Test utilities" }));
      fireEvent.change(screen.getByPlaceholderText("0x18000000"), { target: { value: "0x123" } });
      fireEvent.change(screen.getByPlaceholderText("0011223344556677"), { target: { value: "0011223344556677" } });
      return screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    }

    it("gives the node tools a live bus only after the FC forwards it", async () => {
      const enableCanForward = withDrone();
      renderWithIntl(<CanConfigPage />);
      expect(fillInject().disabled).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Open session" }));
      await waitFor(() => expect(screen.getByText(/Session open on bus 1/)).toBeDefined());
      expect(enableCanForward).toHaveBeenCalledWith(1);
      expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);

      fireEvent.click(screen.getByRole("button", { name: "Close session" }));
      await waitFor(() => expect(enableCanForward).toHaveBeenLastCalledWith(0));
    });

    it("turns forwarding off when the page closes", async () => {
      const enableCanForward = withDrone();
      const { unmount } = renderWithIntl(<CanConfigPage />);
      fireEvent.click(screen.getByRole("button", { name: "Open session" }));
      await waitFor(() => expect(screen.getByText(/Session open on bus 1/)).toBeDefined());
      unmount();
      await waitFor(() => expect(enableCanForward).toHaveBeenLastCalledWith(0));
    });
  });
});
