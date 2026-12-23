/**
 * @license GPL-3.0-only
 *
 * The gimbal's aim goes out when the slider is let go and a refusal is shown;
 * a photo counts only when the vehicle acknowledged it; the survey helper
 * stages the distance the overlap needs, on the parameter the firmware has.
 */

import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import type { CommandResult, DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { parseAddress } from "../../comms/NetworkFields";
import { CameraTools } from "../CameraTools";
import { GimbalTools } from "../GimbalTools";
import { photoDistance } from "../photo-footprint";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

const setGimbalAngle = vi.fn<(p: number, r: number, y: number) => Promise<CommandResult>>();
const cameraTrigger = vi.fn<() => Promise<CommandResult>>();
const ok: CommandResult = { success: true, resultCode: 0, message: "" };
const denied: CommandResult = { success: false, resultCode: 4, message: "denied" };

const props = (values: Record<string, number>): FcVisualProps => ({
  values: { get: (name) => values[name], has: (name) => name in values },
  dirty: new Set(),
  set: vi.fn(),
});

beforeEach(() => {
  toast.mockReset();
  setGimbalAngle.mockReset().mockResolvedValue(ok);
  cameraTrigger.mockReset().mockResolvedValue(ok);
  const protocol = { isConnected: true, facets: {}, getVehicleInfo: () => null, setGimbalAngle, cameraTrigger } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "d1", protocol } as Partial<ManagedDrone> as ManagedDrone]]),
    selectedDroneId: "d1",
  });
});

afterEach(() => {
  vi.useRealTimers();
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
});

const release = async (value: string) => {
  const pitch = screen.getByRole("slider", { name: "Pitch" });
  fireEvent.change(pitch, { target: { value } });
  await act(async () => { fireEvent.pointerUp(pitch); });
};

describe("aiming the gimbal", () => {
  it("sends the pitch when the slider is let go, and shows a refusal", async () => {
    renderWithIntl(<GimbalTools {...props({ MNT1_TYPE: 1 })} />);
    await release("-45");
    expect(setGimbalAngle).toHaveBeenCalledWith(-45, 0, 0);
    setGimbalAngle.mockResolvedValue(denied);
    await release("-30");
    expect(toast).toHaveBeenCalledWith("denied", "error");
  });

  it("aims a PX4 mount that drives servos no further than they turn", () => {
    renderWithIntl(<GimbalTools {...props({ MNT_MODE_IN: 0, MNT_MODE_OUT: 0, MNT_MIN_PITCH: -70, MNT_MAX_PITCH: 20 })} />);
    const pitch = screen.getByRole("slider", { name: "Pitch" });
    expect([pitch.getAttribute("min"), pitch.getAttribute("max")]).toEqual(["-70", "20"]);
  });

  it("treats PX4's input mode 0 as a mount and -1 as none", () => {
    const { rerender } = renderWithIntl(<GimbalTools {...props({ MNT_MODE_IN: 0 })} />);
    expect(screen.getByRole("slider", { name: "Pitch" })).toBeInTheDocument();
    rerender(<GimbalTools {...props({ MNT_MODE_IN: -1 })} />);
    expect(screen.queryByRole("slider", { name: "Pitch" })).toBeNull();
  });
});

describe("taking photos", () => {
  const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

  it("counts acknowledged photos only", async () => {
    renderWithIntl(<CameraTools {...props({ CAM1_TYPE: 1 })} />);
    await press("Take a photo");
    expect(screen.getByText("1 photo")).toBeInTheDocument();
    cameraTrigger.mockResolvedValue(denied);
    await press("Take a photo");
    expect(screen.getByText("1 photo")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith("denied", "error");
  });

  it("stops the series when the page closes", async () => {
    vi.useFakeTimers();
    const { unmount } = renderWithIntl(<CameraTools {...props({ CAM1_TYPE: 1 })} />);
    await press("Start");
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(cameraTrigger).toHaveBeenCalledTimes(2);
    unmount();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(cameraTrigger).toHaveBeenCalledTimes(2);
  });

  it("says once that a timed series is refused, and counts what was missed", async () => {
    vi.useFakeTimers();
    cameraTrigger.mockResolvedValue(denied);
    renderWithIntl(<CameraTools {...props({ CAM1_TYPE: 1 })} />);
    await press("Start");
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(cameraTrigger).toHaveBeenCalledTimes(3);
    expect(toast).toHaveBeenCalledExactlyOnceWith("denied", "error");
    expect(screen.getByText("3 refused")).toBeInTheDocument();
  });

  it("stages the survey distance on PX4's own parameter", async () => {
    const page = props({ TRIG_MODE: 4, TRIG_DISTANCE: 25 });
    renderWithIntl(<CameraTools {...page} />);
    await press(/^Use /);
    expect(page.set).toHaveBeenCalledWith("TRIG_DISTANCE", 17.3);
  });
});

describe("numbers", () => {
  it("needs a height, a lens and an overlap below 100%", () => {
    expect(photoDistance(50, 90, 50)).toBeCloseTo(50);
    expect(photoDistance(0, 90, 50)).toBeNull();
    expect(photoDistance(50, 180, 50)).toBeNull();
    expect(photoDistance(50, 90, 100)).toBeNull();
  });

  it("reads an IPv4 address or nothing", () => {
    expect(parseAddress(" 192.168.1.10 ")).toEqual([192, 168, 1, 10]);
    expect(parseAddress("192.168.1")).toBeNull();
    expect(parseAddress("192.168.1.256")).toBeNull();
    expect(parseAddress("192.168..1")).toBeNull();
  });
});
