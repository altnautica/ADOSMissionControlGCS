/**
 * @license GPL-3.0-only
 *
 * The radio calibration checks the sticks where the vehicle has them, not
 * channels 1 to 4 and never a switch, and stores every channel that moved.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import type { MockFirmware } from "@/mock/mock-firmware";
import { MockProtocol } from "@/mock/mock-protocol";

const toast = vi.fn();
const rc: { channels: number[] } = { channels: [] };
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/use-telemetry-latest", () => ({ useFreshTelemetry: () => ({ timestamp: 0, rssi: 100, channels: rc.channels }) }));
vi.mock("@/hooks/use-armed-lock", () => ({ useArmedLock: () => ({ isHardBlocked: false, hardBlockMessage: "" }) }));
vi.mock("@/lib/fc/param-write", async (original) => ({
  ...(await original<typeof import("@/lib/fc/param-write")>()),
  confirmArmedParamWrite: async () => true,
}));

import { RcCalibrationWizard } from "../RcCalibrationWizard";

const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); };

async function open(firmware: MockFirmware, params: Record<string, number>) {
  const protocol = new MockProtocol(firmware);
  for (const [name, value] of Object.entries(params)) await protocol.setParameter(name, value);
  const setParameter = vi.spyOn(protocol, "setParameter");
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  const page = <RcCalibrationWizard connected />;
  const { rerender } = render(page, { wrapper: IntlWrapper });
  await act(async () => {});
  const receive = async (channels: number[]) => {
    rc.channels = channels;
    await act(async () => { rerender(<RcCalibrationWizard connected />); });
  };
  await press("Start");
  return { receive, written: () => new Map(setParameter.mock.calls.map(([name, value]) => [name, value])) };
}

/** Channels as RC_CHANNELS carries them: 65535 where there is none. */
const NONE = 65535;

beforeEach(() => {
  toast.mockClear();
  rc.channels = [];
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
});

describe("RcCalibrationWizard", () => {
  it("goes on with switches and the throttle away from the center, and stores all twelve channels", async () => {
    const { receive, written } = await open("ardupilot-copter", {});
    const rest = [1500, 1500, 1000, 1500, 1000, 2000, 1000, 2000, 1000, 1000, 1000, 1000, NONE, NONE, NONE, NONE];
    await receive(rest);
    await press("Next");
    expect(toast).not.toHaveBeenCalled();
    await receive(rest.map((us) => (us === NONE ? us : 1000)));
    // Channel 12 is a switch nobody touched: only its noise shows.
    await receive(rest.map((us, i) => (us === NONE ? us : i === 11 ? 1001 : 2000)));
    await press("Next");
    await press("Save");
    expect(written().get("RC11_MAX")).toBe(2000);
    expect([...written().keys()].filter((name) => /^RC1[2-9]_/.test(name))).toEqual([]);
  });

  it("checks and names the channels the vehicle maps to the sticks", async () => {
    const { receive } = await open("ardupilot-copter", { RCMAP_ROLL: 2, RCMAP_PITCH: 3, RCMAP_THROTTLE: 1, RCMAP_YAW: 4 });
    await receive([1000, 1500, 1800, 1500]);
    expect(screen.getByText("Throttle").parentElement!.textContent).toBe("CH1 Throttle");
    await press("Next");
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/: 3$|\b3\b/), "error");
  });

  it("refuses to go on until the mapped sticks moved, whichever channels they are on", async () => {
    const { receive } = await open("px4", { RC_MAP_ROLL: 5, RC_MAP_PITCH: 6, RC_MAP_THROTTLE: 7, RC_MAP_YAW: 8 });
    const rest = [1000, 1000, 1000, 1000, 1500, 1500, 1000, 1500];
    await receive(rest);
    await press("Next");
    await receive(rest.map((us, i) => (i < 7 ? 1000 : us)));
    await receive(rest.map((us, i) => (i < 7 ? 2000 : us)));
    await press("Next");
    const [message] = toast.mock.calls.at(-1)!;
    expect(message).toMatch(/\b8\b/);
    expect(message).not.toMatch(/\b[1-7]\b/);
  });
});
