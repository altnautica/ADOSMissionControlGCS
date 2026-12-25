/**
 * @license GPL-3.0-only
 *
 * Follow this device: offered to an armed drone in the air only, checks this
 * device's location before the confirm sheet opens, names the height on it,
 * and the same press stops it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stopFollowMe } from "@/lib/follow-me";
import { activate, registerBuiltins, useSkillRegistry } from "@/lib/skills";
import { followDeviceSkill } from "@/lib/skills/builtins";
import { forgetDrone, noteFcLandedState } from "@/lib/skills/flight-facts";
import type { ConfirmPolicy, SkillContext } from "@/lib/skills/types";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useFollowMeStore } from "@/stores/follow-me-store";
import { useGcsLocationStore } from "@/stores/gcs-location-store";
import { useNodeRegistryStore } from "@/stores/node-registry";

vi.mock("@/lib/terrain/terrain-provider", async (original) => ({
  ...(await original<typeof import("@/lib/terrain/terrain-provider")>()),
  getElevations: async (points: unknown[]) => points.map(() => 860),
}));

const DRONE = "drone-follow-device";
const ON_GROUND = 1;
const IN_AIR = 2;

const confirm = vi.fn(async (_policy: ConfirmPolicy) => true);
const notify = vi.fn();
const realRequest = useGcsLocationStore.getState().requestPermission;
let protocol: DroneProtocol;

function ctx(over: Partial<SkillContext> = {}): SkillContext {
  return {
    droneId: DRONE,
    protocol: protocol as unknown as SkillContext["protocol"],
    armState: "armed",
    flightMode: "LOITER",
    availableModes: [],
    missionState: null,
    supports: () => true,
    checklistReady: true,
    confirm,
    notify,
    ...over,
  };
}

/** What the browser answers when the location is asked for. */
function location(permission: "granted" | "denied" | "prompt", accuracy = 5, ageMs = 0): void {
  useGcsLocationStore.setState({
    requestPermission: async () => {
      useGcsLocationStore.setState({
        permission,
        ...(permission === "granted"
          ? { position: { lat: 10, lon: 20, accuracy, altitude: null, timestamp: Date.now() - ageMs } }
          : {}),
      });
      return permission;
    },
  });
}

beforeEach(() => {
  registerBuiltins();
  confirm.mockClear();
  notify.mockClear();
  protocol = {
    isConnected: true,
    guidedGoto: vi.fn(async () => ({ success: true, resultCode: 0, message: "" })),
    getVehicleInfo: () => ({ firmwareType: "ardupilot-copter" }),
    getFirmwareHandler: () => null,
    getCapabilities: () => ({}),
  } as unknown as DroneProtocol;
  useDroneManager.setState({
    selectedDroneId: DRONE,
    drones: new Map([[DRONE, { id: DRONE, name: "Alpha", protocol } as unknown as ManagedDrone]]),
  });
  useNodeRegistryStore.getState().clear();
  useNodeRegistryStore.getState().attachFc(DRONE, DRONE);
  useNodeRegistryStore.getState().updateFcTelemetry(DRONE, {
    armState: "armed",
    flightMode: "LOITER",
    position: { timestamp: Date.now(), lat: 10, lon: 20, alt: 900, relativeAlt: 32.4, heading: 0, groundSpeed: 0, airSpeed: 0, climbRate: 0 },
  });
  useGcsLocationStore.setState({ permission: "granted", position: null, watchId: 1 });
  noteFcLandedState(DRONE, IN_AIR);
  location("granted");
});

afterEach(() => {
  stopFollowMe();
  forgetDrone(DRONE);
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
  useNodeRegistryStore.getState().clear();
  useGcsLocationStore.setState({ permission: "prompt", position: null, watchId: null, requestPermission: realRequest });
  useSkillRegistry.setState({ states: new Map() });
});

describe("follow this device", () => {
  it("asks with the height it will hold, starts, and stops on the same press", async () => {
    await activate("follow-device", ctx());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0].values).toMatchObject({ altitude: 32, drone: "Alpha" });
    expect(useFollowMeStore.getState().droneId).toBe(DRONE);
    await activate("follow-device", ctx());
    expect(useFollowMeStore.getState().isActive).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the operator declines", async () => {
    confirm.mockResolvedValueOnce(false);
    await activate("follow-device", ctx());
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it.each([
    ["location access is refused", () => location("denied"), "permission"],
    ["no fix arrives", () => location("prompt"), "noFix"],
    ["the fix is old", () => location("granted", 5, 60_000), "noFix"],
    ["the fix is imprecise", () => location("granted", 11), "accuracy"],
  ] as const)("refuses before the sheet opens when %s", async (_name, arrange, reason) => {
    arrange();
    await activate("follow-device", ctx());
    expect(confirm).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(`skills.followDevice.refused.${reason}`, "warning");
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("is offered only to an armed drone known to be in the air", () => {
    expect(followDeviceSkill.getState(ctx()).kind).toBe("idle");
    expect(followDeviceSkill.getState(ctx({ armState: "disarmed" })).kind).toBe("disabled");
    expect(followDeviceSkill.getState(ctx({ protocol: null })).kind).toBe("disabled");
    noteFcLandedState(DRONE, ON_GROUND);
    expect(followDeviceSkill.getState(ctx()).kind).toBe("disabled");
    forgetDrone(DRONE);
    expect(followDeviceSkill.getState(ctx()).kind).toBe("disabled");
  });
});
