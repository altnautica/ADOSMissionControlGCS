/**
 * @license GPL-3.0-only
 *
 * Taking the sticks as their centre writes only the channels the vehicle maps
 * to a stick, and a signal strength nobody measures is not shown as zero.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useTelemetryStore } from "@/stores/telemetry-store";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/use-firmware-capabilities", () => ({ useFirmwareCapabilities: () => ({ firmwareType: "ardupilot-copter" }) }));

import { ReceiverTools } from "../ReceiverTools";

const setParameter = vi.fn(async () => ({ success: true, resultCode: 0, message: "" }));
const reload = vi.fn();
const show = (params: [string, number][]) =>
  renderWithIntl(<ReceiverTools values={new Map(params)} dirty={new Set()} set={() => {}} reload={reload} />);
const receive = (rssi: number, channels: number[]) =>
  act(() => useTelemetryStore.getState().pushRc({ timestamp: Date.now(), rssi, channels }));

beforeEach(() => {
  vi.clearAllMocks();
  useTelemetryStore.getState().clear();
  const protocol = { isConnected: false, storesParamsOnWrite: true, setParameter } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "d1", protocol } as Partial<ManagedDrone> as ManagedDrone]]),
    selectedDroneId: "d1",
  });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
});

describe("ReceiverTools", () => {
  it("writes the centre of the mapped sticks only, then reads the page again", async () => {
    show([["RCMAP_ROLL", 1], ["RCMAP_YAW", 4], ["RC1_TRIM", 1500]]);
    receive(200, [1512, 1490, 1100, 1498]);
    fireEvent.click(await screen.findByRole("button", { name: "Use as center" }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(setParameter.mock.calls).toEqual([["RC1_TRIM", 1512], ["RC4_TRIM", 1498]]);
  });

  it("cannot store a centre with no receiver talking", () => {
    show([["RCMAP_ROLL", 1]]);
    expect(screen.getByRole("button", { name: "Use as center" })).toBeDisabled();
  });

  it("does not turn an unmeasured signal into a number", async () => {
    show([]);
    receive(255, [1500]);
    expect(await screen.findByText("Not reported by the receiver")).toBeTruthy();
    expect(screen.queryByText("100")).toBeNull();
  });
});
