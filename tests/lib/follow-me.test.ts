/**
 * Follow-me session behaviour: bound to one drone, never re-forcing the guided
 * mode after the first reposition, and ending itself when the followed drone
 * leaves the guided mode, refuses repositions, or when a preemptive skill runs.
 * The target stands off from the operator, and the ground stays clear below.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { checkFollowMe, startFollowMe, stopFollowMe } from "@/lib/follow-me";
import { bearing } from "@/lib/drawing/geo-utils";
import { haversineDistance } from "@/lib/geo/distance";
import { activate } from "@/lib/skills";
import { setSkillNotifier, useSkillRegistry } from "@/lib/skills/registry";
import { useFollowMeStore } from "@/stores/follow-me-store";
import { useGcsLocationStore } from "@/stores/gcs-location-store";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import type { CommandResult, DroneProtocol, GuidedGotoOptions } from "@/lib/protocol/types";
import type { Skill, SkillContext, SkillState } from "@/lib/skills/types";
import type { FlightMode } from "@/lib/types";

/** Ground elevation at a point, metres AMSL; null where it is unknown. */
let ground: (lat: number, lon: number) => number | null;
vi.mock("@/lib/terrain/terrain-provider", async (original) => ({
  ...(await original<typeof import("@/lib/terrain/terrain-provider")>()),
  getElevations: async (points: Array<{ lat: number; lon: number }>) => points.map((p) => ground(p.lat, p.lon)),
}));

const DRONE = "drone-f";
const OPERATOR = { lat: 10.001, lon: 20.001 };
const ACCEPTED: CommandResult = { success: true, resultCode: 0, message: "Accepted" };
const DENIED: CommandResult = { success: false, resultCode: 2, message: "Denied" };

type GotoCall = [number, number, number, GuidedGotoOptions | undefined];

let replies: CommandResult[];
const guidedGoto = vi.fn(
  async (..._args: GotoCall): Promise<CommandResult> => replies.shift() ?? ACCEPTED,
);

function fcTelemetry(flightMode: FlightMode, relativeAlt = 40): void {
  useNodeRegistryStore.getState().updateFcTelemetry(DRONE, {
    armState: "armed",
    flightMode,
    position: {
      timestamp: Date.now(),
      lat: 10,
      lon: 20,
      alt: relativeAlt,
      relativeAlt,
      heading: 0,
      groundSpeed: 0,
      airSpeed: 0,
      climbRate: 0,
    },
  });
}

function gcsFix(accuracy = 5): void {
  useGcsLocationStore.setState({
    position: { ...OPERATOR, accuracy, altitude: null, timestamp: Date.now() },
  });
}

/** Advance one send interval with fresh drone + GCS data, letting acks settle. */
async function tick(mode: FlightMode = "GUIDED"): Promise<void> {
  fcTelemetry(mode);
  gcsFix();
  await vi.advanceTimersByTimeAsync(250);
}

describe("follow-me session", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    replies = [];
    ground = () => 0;
    guidedGoto.mockClear();
    const protocol = {
      isConnected: true,
      guidedGoto,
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
    fcTelemetry("LOITER");
    // An already-running watch: the test drives the fix itself.
    useGcsLocationStore.setState({ permission: "granted", position: null, watchId: 1 });
    expect(await startFollowMe(DRONE, 40)).toEqual({ ok: true });
  });

  afterEach(() => {
    stopFollowMe();
    useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
    useNodeRegistryStore.getState().clear();
    vi.useRealTimers();
  });

  it("binds the session to the drone it was started on", () => {
    const s = useFollowMeStore.getState();
    expect(s.isActive).toBe(true);
    expect(s.droneId).toBe(DRONE);
    expect(s.droneName).toBe("Alpha");
  });

  it("reports accuracy as unknown until the first GCS fix", async () => {
    expect(useFollowMeStore.getState().gcsAccuracy).toBeNull();
    await tick("LOITER");
    expect(useFollowMeStore.getState().gcsAccuracy).toBe(5);
  });

  it("refuses a second start with its reason", async () => {
    expect(await startFollowMe(DRONE, 40)).toEqual({
      ok: false,
      reason: "skills.followDevice.refused.running",
    });
  });

  it("names a refused location permission instead of failing silently", async () => {
    stopFollowMe();
    useGcsLocationStore.setState({
      permission: "denied",
      requestPermission: async () => "denied",
    });
    const result = await startFollowMe(DRONE, 40);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toBe("skills.followDevice.refused.permission");
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("asks for the mode change on the first reposition only", async () => {
    await tick("LOITER");
    await tick("GUIDED");
    expect(guidedGoto).toHaveBeenCalledTimes(2);
    expect(guidedGoto.mock.calls[0][3]).toEqual({ changeMode: true });
    expect(guidedGoto.mock.calls[1][3]).toEqual({ changeMode: false });
  });

  it("holds the confirmed height, whatever height the drone reports", async () => {
    await tick("GUIDED");
    fcTelemetry("GUIDED", 63);
    gcsFix();
    await vi.advanceTimersByTimeAsync(250);
    expect(guidedGoto.mock.calls.map((c) => c[2])).toEqual([40, 40]);
  });

  it.each([
    [2, 10],
    [5, 10],
    [9, 14],
  ])("with a %i m fix, stands %i m off the operator toward the drone", async (accuracy, standoff) => {
    fcTelemetry("GUIDED");
    gcsFix(accuracy);
    await vi.advanceTimersByTimeAsync(250);
    const [lat, lon] = guidedGoto.mock.calls[0];
    expect(haversineDistance(OPERATOR.lat, OPERATOR.lon, lat, lon)).toBeCloseTo(standoff, 1);
    const toTarget = bearing(OPERATOR.lat, OPERATOR.lon, lat, lon);
    expect(toTarget).toBeCloseTo(bearing(OPERATOR.lat, OPERATOR.lon, 10, 20), 1);
  });

  it("does not fly to a fix less precise than 10 m", async () => {
    fcTelemetry("GUIDED");
    gcsFix(11);
    await vi.advanceTimersByTimeAsync(250);
    expect(guidedGoto).not.toHaveBeenCalled();
    expect(useFollowMeStore.getState().isPaused).toBe(true);
  });

  it.each([
    ["less than 8 m below the drone", (lat: number) => (lat === 10 ? 33 : 0), "terrainLow"],
    ["less than 8 m below the target", (lat: number) => (lat === 10 ? 0 : 33), "terrainLow"],
    ["not known", () => null, "terrainUnknown"],
  ] as const)("stops and holds the drone where it is when the ground is %s", async (_name, at, reason) => {
    const notes: string[] = [];
    setSkillNotifier((msg) => notes.push(msg));
    try {
      await tick("GUIDED");
      ground = at;
      await tick("GUIDED");
      expect(useFollowMeStore.getState().isActive).toBe(false);
      expect(notes).toEqual([`skills.followDevice.stopped.${reason}`]);
      expect(guidedGoto).toHaveBeenCalledTimes(2);
      expect(guidedGoto.mock.calls[1]).toEqual([10, 20, 40, { changeMode: false }]);
    } finally {
      setSkillNotifier(() => {});
    }
  });

  it("keeps following with 8 m of height above the ground", async () => {
    ground = () => 32;
    await tick("GUIDED");
    expect(useFollowMeStore.getState().isActive).toBe(true);
    expect(guidedGoto).toHaveBeenCalledTimes(1);
  });

  it("refuses before the confirm when the ground is too close or not known", async () => {
    stopFollowMe();
    const real = useGcsLocationStore.getState().requestPermission;
    useGcsLocationStore.setState({ requestPermission: async () => "granted" });
    try {
      gcsFix();
      expect(await checkFollowMe(DRONE)).toEqual({ ok: true, altitudeM: 40 });
      ground = () => 33;
      expect(await checkFollowMe(DRONE)).toEqual({ ok: false, reason: "skills.followDevice.refused.terrainLow" });
      ground = () => null;
      expect(await checkFollowMe(DRONE)).toEqual({ ok: false, reason: "skills.followDevice.refused.terrainUnknown" });
    } finally {
      useGcsLocationStore.setState({ requestPermission: real });
    }
  });

  it("sends one fix once: with no new fix nothing is repeated", async () => {
    await tick("GUIDED");
    for (let i = 0; i < 4; i++) {
      fcTelemetry("GUIDED");
      await vi.advanceTimersByTimeAsync(250);
    }
    expect(useFollowMeStore.getState().isActive).toBe(true);
    expect(guidedGoto).toHaveBeenCalledTimes(1);
  });

  it("stops at once when location access is taken away", async () => {
    await tick("GUIDED");
    useGcsLocationStore.setState({ permission: "denied" });
    fcTelemetry("GUIDED");
    await vi.advanceTimersByTimeAsync(250);
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("does not send a GCS fix taken before the session started", async () => {
    useGcsLocationStore.setState({
      position: { lat: 1, lon: 1, accuracy: 5, altitude: null, timestamp: Date.now() - 1000 },
    });
    fcTelemetry("GUIDED");
    await vi.advanceTimersByTimeAsync(250);
    expect(guidedGoto).not.toHaveBeenCalled();
  });

  it("stops within one tick when the drone leaves GUIDED", async () => {
    await tick("LOITER");
    await tick("GUIDED");
    const sent = guidedGoto.mock.calls.length;

    await tick("RTL");

    expect(useFollowMeStore.getState().isActive).toBe(false);
    expect(guidedGoto).toHaveBeenCalledTimes(sent);
    await tick("RTL");
    expect(guidedGoto).toHaveBeenCalledTimes(sent);
  });

  it("stops after three repositions in a row are not accepted", async () => {
    replies = [DENIED, DENIED];
    await tick("LOITER");
    await tick("LOITER");
    expect(useFollowMeStore.getState().isActive).toBe(true);

    replies = [DENIED];
    await tick("LOITER");
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("stops when another drone is selected", async () => {
    await tick("GUIDED");
    useDroneManager.setState({ selectedDroneId: "drone-other" });
    await tick("GUIDED");
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("stops when the followed drone disarms", async () => {
    await tick("GUIDED");
    useNodeRegistryStore.getState().updateFcTelemetry(DRONE, { armState: "disarmed" });
    gcsFix();
    await vi.advanceTimersByTimeAsync(250);
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("stops when the GCS fix goes stale", async () => {
    await tick("GUIDED");
    for (let i = 0; i < 24; i++) {
      fcTelemetry("GUIDED");
      await vi.advanceTimersByTimeAsync(250);
    }
    expect(useFollowMeStore.getState().isActive).toBe(false);
  });

  it("is ended by activate('rth') on the same drone before RTH runs", async () => {
    await tick("GUIDED");
    expect(useFollowMeStore.getState().isActive).toBe(true);
    let activeWhenRthRan: boolean | null = null;
    const rth: Skill = {
      id: "rth",
      label: "skills.rth",
      icon: "Home",
      category: "flight",
      source: "builtin",
      toggle: false,
      getState: () => ({ kind: "idle" }) as SkillState,
      activate: async () => {
        activeWhenRthRan = useFollowMeStore.getState().isActive;
      },
    };
    useSkillRegistry.getState().register(rth);
    const ctx: SkillContext = {
      droneId: DRONE,
      protocol: null,
      armState: "armed",
      flightMode: "GUIDED",
      availableModes: [],
      missionState: null,
      supports: () => true,
      checklistReady: true,
      confirm: async () => true,
      notify: () => {},
    };

    await activate("rth", ctx);

    expect(activeWhenRthRan).toBe(false);

    useSkillRegistry.getState().unregister("rth");
  });

  it("ends itself before an extension's motion skill on the same drone runs", async () => {
    await tick("GUIDED");
    let activeWhenSkillRan: boolean | null = null;
    const orbit = motionSkill(() => {
      activeWhenSkillRan = useFollowMeStore.getState().isActive;
    });
    useSkillRegistry.getState().register(orbit);
    try {
      await activate(orbit.id, skillCtx());
      expect(activeWhenSkillRan).toBe(false);
    } finally {
      useSkillRegistry.getState().unregister(orbit.id);
    }
  });

  it("refuses to start while a motion skill is active on that drone", async () => {
    stopFollowMe();
    const orbit = motionSkill(() => {});
    useSkillRegistry.getState().register(orbit);
    useSkillRegistry.setState((s) => {
      const states = new Map(s.states);
      states.set(DRONE, new Map([[orbit.id, { kind: "active" } as SkillState]]));
      return { states };
    });
    try {
      const result = await startFollowMe(DRONE, 40);
      expect(result).toEqual({ ok: false, reason: "skills.followDevice.refused.motionSkill" });
      expect(useFollowMeStore.getState().isActive).toBe(false);
    } finally {
      useSkillRegistry.getState().unregister(orbit.id);
      useSkillRegistry.setState({ states: new Map() });
    }
  });

  it("says why it stopped itself", async () => {
    const notes: string[] = [];
    setSkillNotifier((msg) => notes.push(msg));
    try {
      await tick("GUIDED");
      useNodeRegistryStore.getState().updateFcTelemetry(DRONE, { armState: "disarmed" });
      gcsFix();
      await vi.advanceTimersByTimeAsync(250);
      expect(notes).toContain("skills.followDevice.stopped.disarmed");
    } finally {
      setSkillNotifier(() => {});
    }
  });
});

function motionSkill(run: () => void): Skill {
  return {
    id: "ext.orbit",
    label: "Orbit",
    icon: "Orbit",
    category: "flight",
    source: "plugin",
    toggle: false,
    motion: true,
    getState: () => ({ kind: "idle" }) as SkillState,
    activate: async () => {
      run();
    },
  } as Skill;
}

function skillCtx(): SkillContext {
  return {
    droneId: DRONE,
    protocol: null,
    armState: "armed",
    flightMode: "GUIDED",
    availableModes: [],
    missionState: null,
    supports: () => true,
    checklistReady: true,
    confirm: async () => true,
    notify: () => {},
  };
}
