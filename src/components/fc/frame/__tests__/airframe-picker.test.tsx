/**
 * @license GPL-3.0-only
 *
 * Choosing a PX4 airframe asks before it stages anything, stages nothing if
 * the vehicle armed meanwhile, and keeps showing what the vehicle holds while
 * a change is staged.
 */

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { AirframePicker } from "../AirframePicker";

const staged = vi.fn();

function Page() {
  const [values, setValues] = useState(new Map([["SYS_AUTOSTART", 4001], ["SYS_AUTOCONFIG", 0]]));
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  return (
    <AirframePicker
      values={values}
      dirty={dirty}
      set={(name, value) => {
        staged(name, value);
        setValues((all) => new Map(all).set(name, value));
        setDirty((all) => new Set(all).add(name));
      }}
    />
  );
}

const onVehicle = () => screen.getByText("On the vehicle:").textContent;
const tile = (name: RegExp) => screen.getByRole("button", { name });
const confirm = () => screen.getByRole("button", { name: "Change airframe" });

beforeEach(() => {
  staged.mockReset();
  const protocol = { isConnected: true } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "d1", protocol } as Partial<ManagedDrone> as ManagedDrone]]),
    selectedDroneId: "d1",
  });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  renderWithIntl(<Page />);
});

afterEach(() => {
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  useDroneStore.setState({ connectionState: "disconnected", armState: "unknown" });
});

describe("AirframePicker", () => {
  it("stages nothing until the question is answered", () => {
    fireEvent.click(tile(/^S500/));
    expect(screen.getByRole("alertdialog").textContent).toContain("S500 (4014)");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(staged).not.toHaveBeenCalled();
  });

  it("stages the airframe with its defaults, and still names the one on the vehicle", () => {
    fireEvent.click(tile(/^S500/));
    fireEvent.click(confirm());
    expect(staged.mock.calls).toEqual([["SYS_AUTOSTART", 4014], ["SYS_AUTOCONFIG", 1]]);
    expect(onVehicle()).toContain("Generic Quadrotor X (4001)");
    expect(screen.getByRole("status").textContent).toMatch(/restart/);
  });

  it("asks about a typed number only once it is complete", () => {
    fireEvent.change(screen.getByLabelText("Airframe number"), { target: { value: "13000" } });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("(13000)");
  });

  it("offers nothing while the vehicle is armed, also with the question open", () => {
    fireEvent.click(tile(/^S500/));
    act(() => useDroneStore.setState({ armState: "armed" }));
    expect(confirm()).toBeDisabled();
    fireEvent.click(confirm());
    expect(staged).not.toHaveBeenCalled();
    act(() => screen.getByRole("button", { name: "Cancel" }).click());
    expect(tile(/^S500/)).toBeDisabled();
  });
});
