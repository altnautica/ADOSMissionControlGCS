/**
 * @license GPL-3.0-only
 *
 * Choosing a PX4 airframe asks before it stages anything, stages nothing if
 * the vehicle armed meanwhile, and "Current airframe" keeps showing what the
 * vehicle holds while a change is staged.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/param-cache-idb", () => ({
  cachePanelToIDB: () => Promise.resolve(),
  getCachedPanelFromIDB: () => Promise.resolve(null),
}));

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { DroneProtocol, ParameterValue } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { usePanelCacheStore } from "@/stores/panel-cache-store";
import { AirframePanel } from "../AirframePanel";

const save = () => screen.getByRole("button", { name: /save to/i }) as HTMLButtonElement;
const current = () => screen.getByText("Current Airframe").parentElement?.textContent;
const tile = (name: string) => screen.getByText(name, { selector: "button div" });

beforeEach(async () => {
  const protocol = {
    isConnected: true,
    getFirmwareHandler: () => null,
    getParameter: async (name: string) =>
      ({ name, value: name === "SYS_AUTOSTART" ? 4001 : 0, type: 9, index: 0, count: 2 }) as ParameterValue,
  } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "d1", protocol } as Partial<ManagedDrone> as ManagedDrone]]),
    selectedDroneId: "d1",
  });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  renderWithIntl(<AirframePanel />);
  await waitFor(() => expect(current()).toContain("Generic Quadrotor X (4001)"));
});

afterEach(() => {
  cleanup();
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  useDroneStore.setState({ connectionState: "disconnected", armState: "unknown" });
  usePanelCacheStore.getState().clear();
});

describe("PX4 airframe change", () => {
  it("stages nothing until the danger dialog is confirmed", () => {
    fireEvent.click(tile("S500"));
    expect(screen.getByRole("alertdialog").textContent).toContain("S500 (4014)");
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save().disabled).toBe(true);
  });

  it("keeps the vehicle's airframe as the current one while a change is staged", () => {
    fireEvent.click(tile("S500"));
    fireEvent.click(screen.getByRole("button", { name: "Select airframe" }));
    expect(save().disabled).toBe(false);
    expect(current()).toContain("Generic Quadrotor X (4001)");
  });

  it("a typed custom id asks once, after it is complete", () => {
    fireEvent.change(screen.getByLabelText("Custom Airframe ID"), { target: { value: "13000" } });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("(13000)");
  });

  it("cannot be confirmed once the vehicle is armed", () => {
    fireEvent.click(tile("S500"));
    act(() => useDroneStore.setState({ armState: "armed" }));
    const confirm = screen.getByRole("button", { name: "Select airframe" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    act(() => useDroneStore.setState({ armState: "disarmed" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save().disabled).toBe(true);
  });
});
