/**
 * Land here and Loiter here steer the drone to a point, so a follow running on
 * it ends first: its next reposition would fly the drone away again.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as followMe from "@/lib/follow-me";
import type { DroneProtocol } from "@/lib/protocol/types";
import { activate, registerBuiltins, useSkillRegistry, type SkillContext } from "@/lib/skills";
import { cancelGuidedTarget } from "@/lib/skills/guided-target";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useFollowMeStore } from "@/stores/follow-me-store";
import { useGuidedStore } from "@/stores/guided-store";

const order: string[] = [];
const guidedGoto = vi.fn(async () => {
  order.push("goto");
  return { success: true, resultCode: 0, message: "" };
});
const notify = vi.fn();
const confirm = vi.fn(async () => true);
const report = vi.fn();

let droneId = "";
let run = 0;

function context(over: Partial<SkillContext> = {}): SkillContext {
  return {
    droneId, protocol: {}, armState: "armed", flightMode: "GUIDED", systemStatus: 4, notify, confirm, ...over,
  } as unknown as SkillContext;
}

const point = { lat: 12.97, lon: 77.59, altitudeM: 30, report };

beforeEach(() => {
  // A new drone each time: the dispatcher drops a repeat on the same one.
  droneId = `drone-point-${++run}`;
  registerBuiltins();
  order.length = 0;
  vi.clearAllMocks();
  const protocol = {
    isConnected: true, guidedGoto,
    getVehicleInfo: () => ({ firmwareType: "ardupilot-copter" }),
    getCapabilities: () => ({}),
    getFirmwareHandler: () => null,
    getCachedParameterNames: () => [],
  } as unknown as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([[droneId, { id: droneId, name: droneId, protocol } as unknown as ManagedDrone]]),
    selectedDroneId: droneId,
  });
  vi.spyOn(followMe, "stopFollowMe").mockImplementation(() => void order.push("follow stopped"));
  useFollowMeStore.getState().activate(droneId, "One");
});

afterEach(() => {
  cancelGuidedTarget();
  vi.restoreAllMocks();
  useFollowMeStore.getState().deactivate();
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
});

describe("Land here and Loiter here", () => {
  it.each([["land-here", "land"], ["loiter-here", "loiter"]])("%s ends a follow, then moves", async (id, purpose) => {
    await activate(id, context(), point);
    expect(order).toEqual(["follow stopped", "goto"]);
    expect(guidedGoto).toHaveBeenCalledWith(12.97, 77.59, 30);
    expect(useGuidedStore.getState().target).toMatchObject({ droneId, purpose });
  });

  it("asks before landing somewhere, and a declined landing leaves the follow running", async () => {
    confirm.mockResolvedValueOnce(false);
    await activate("land-here", context(), point);
    expect(order).toEqual([]);
  });

  it("are refused while disarmed", async () => {
    await activate("land-here", context({ armState: "disarmed" }), point);
    await activate("loiter-here", context({ armState: "disarmed" }), point);
    expect(order).toEqual([]);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("take no slot or key", () => {
    const offered = useSkillRegistry.getState().resolveForDrone(droneId).map((s) => s.id);
    expect(offered).not.toContain("land-here");
    expect(offered).not.toContain("loiter-here");
  });
});
