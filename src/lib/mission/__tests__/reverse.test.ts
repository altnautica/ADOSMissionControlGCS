/**
 * @license GPL-3.0-only
 *
 * A reversed plan is judged by what each leg is flown with: the same leg has
 * the same camera trigger, speed and aim in both directions.
 */

import { describe, expect, it } from "vitest";

import type { MissionAction, PlanVehicleClass, Waypoint } from "@/lib/types";
import { reverseWaypoints } from "../reverse";

const DEFAULT_SPEED = 5;

function wp(id: string, actions: Omit<MissionAction, "id">[] = [], extra: Partial<Waypoint> = {}): Waypoint {
  return {
    id, lat: 47, lon: 8, alt: 50,
    ...(actions.length ? { actions: actions.map((a, i) => ({ ...a, id: `${id}-${i}` }) as MissionAction) } : {}),
    ...extra,
  };
}

function reversed(plan: Waypoint[], vehicleClass: PlanVehicleClass = "copter"): Waypoint[] {
  const result = reverseWaypoints(plan, { defaultSpeed: DEFAULT_SPEED, vehicleClass });
  if (!result.ok) throw new Error(result.reason);
  return result.waypoints;
}

/** What the vehicle does on each leg, by the two waypoints it joins. */
function legsOf(plan: Waypoint[]): Record<string, { trigger: number; speed: number; pitch: number | null }> {
  const legs: ReturnType<typeof legsOf> = {};
  let trigger = 0;
  let pitch: number | null = null;
  let governing: number | null = null;
  plan.forEach((w, i) => {
    if (w.speed !== undefined) governing = null;
    const speed = w.speed ?? governing ?? DEFAULT_SPEED;
    if (i > 0) legs[[plan[i - 1].id, w.id].sort().join("-")] = { trigger, speed, pitch };
    for (const act of w.actions ?? []) {
      if (act.command === "DO_SET_CAM_TRIGG") trigger = act.param1 ?? 0;
      if (act.command === "DO_MOUNT_CONTROL") pitch = act.param1 ?? null;
      if (act.command === "DO_SET_SPEED") governing = act.param2 ?? null;
    }
  });
  return legs;
}

const on = { command: "DO_SET_CAM_TRIGG", param1: 20, param3: 1 } as const;
const off = { command: "DO_SET_CAM_TRIGG", param1: 0, param3: 1 } as const;

/** Two survey lines with run-ins and run-outs, the turn flown slower. */
const survey: Waypoint[] = [
  wp("t", [], { command: "TAKEOFF" }),
  wp("in1", [], { speed: 8 }), wp("a", [on], { speed: 8 }), wp("b", [off], { speed: 8 }), wp("out1", [], { speed: 8 }),
  wp("in2", [], { speed: 3 }), wp("c", [on], { speed: 8 }), wp("d", [off], { speed: 8 }), wp("out2", [], { speed: 8 }),
  wp("r", [], { command: "RTL" }),
];

describe("reverseWaypoints", () => {
  it("keeps the takeoff first and the return last", () => {
    expect(reversed(survey).map((w) => w.id)).toEqual(["t", "out2", "d", "c", "in2", "out1", "b", "a", "in1", "r"]);
  });

  it("photographs the lines and not the turns, each leg at its own speed", () => {
    const before = legsOf(survey);
    const after = legsOf(reversed(survey));
    for (const leg of ["a-b", "c-d"]) expect(after[leg]).toMatchObject({ trigger: 20, speed: 8 });
    for (const leg of ["a-in1", "b-out1", "in2-out1", "c-in2", "d-out2"]) expect(after[leg]).toEqual(before[leg]);
    expect(after["in2-out1"]).toMatchObject({ trigger: 0, speed: 3 });
  });

  it("is undone by reversing again", () => {
    expect(legsOf(reversed(reversed(survey)))).toEqual(legsOf(survey));
  });

  it("stops a trigger at the end of a plan with no landing", () => {
    const out = reversed([wp("a", [on]), wp("b"), wp("c", [off])]);
    expect(out.map((w) => w.id)).toEqual(["c", "b", "a"]);
    expect(out[0].actions).toMatchObject([on]);
    expect(out[2].actions).toMatchObject([off]);
  });

  it("carries attached speed changes to the legs they governed", () => {
    const slow = { command: "DO_SET_SPEED", param1: 1, param2: 2 } as const;
    const plan = [
      wp("t", [], { command: "TAKEOFF" }), wp("a"), wp("b", [slow]), wp("c"), wp("d"), wp("r", [], { command: "RTL" }),
    ];
    const after = legsOf(reversed(plan));
    expect(after["a-b"].speed).toBe(DEFAULT_SPEED);
    expect(after["b-c"].speed).toBe(2);
    expect(after["c-d"].speed).toBe(2);
  });

  it("aims the camera before the first reversed line and photographs a point with its own aim", () => {
    const down = { command: "DO_MOUNT_CONTROL", param1: -90 } as const;
    const level = { command: "DO_MOUNT_CONTROL", param1: 0 } as const;
    const line = [wp("t", [], { command: "TAKEOFF" }), wp("a", [down, on]), wp("b", [off]), wp("r", [], { command: "RTL" })];
    expect(legsOf(reversed(line))["a-b"]).toMatchObject({ trigger: 20, pitch: -90 });

    const photo = { command: "DO_DIGICAM", param5: 1 } as const;
    const points = [wp("t", [], { command: "TAKEOFF" }), wp("a", [down, photo]), wp("b", [level, photo]), wp("r", [], { command: "RTL" })];
    const out = reversed(points);
    expect(out[1].actions?.slice(0, 2)).toMatchObject([level, photo]);
    expect(out[2].actions?.map((a) => a.command)).toContain("DO_DIGICAM");
    const atA = out[2].actions ?? [];
    const shot = atA.findIndex((a) => a.command === "DO_DIGICAM");
    const aims = [...(out[1].actions ?? []), ...atA.slice(0, shot)].filter((a) => a.command === "DO_MOUNT_CONTROL");
    expect(aims.at(-1)).toMatchObject(down);
  });

  it("keeps a recording made while standing at a waypoint there", () => {
    const acts = [{ command: "VIDEO_START" }, { command: "DELAY", param1: 10 }, { command: "VIDEO_STOP" }] as const;
    const out = reversed([wp("a", [...acts]), wp("b"), wp("c")]);
    expect(out[2].actions).toMatchObject(acts);
    expect(out[0].actions).toBeUndefined();
  });

  it("leaves a plane's approach and landing as they are", () => {
    const plan = [
      wp("t", [], { command: "TAKEOFF" }), wp("a"), wp("b"), wp("ap"), wp("l", [], { command: "LAND", alt: 0 }),
    ];
    expect(reversed(plan, "plane").map((w) => w.id)).toEqual(["t", "b", "a", "ap", "l"]);
    expect(reversed(plan, "copter").map((w) => w.id)).toEqual(["t", "ap", "b", "a", "l"]);
    const marked = [...plan.slice(0, 3), wp("ls", [], { command: "DO_LAND_START" }), ...plan.slice(3)];
    expect(reversed(marked, "copter").map((w) => w.id)).toEqual(["t", "b", "a", "ls", "ap", "l"]);
  });

  it("refuses a plan with a jump, modelled or not", () => {
    const jump = wp("b", [{ command: "DO_JUMP", jumpTargetId: "a", param2: 2 } as Omit<MissionAction, "id">]);
    const tag = wp("b", [{
      command: "RAW", rawCommand: 601, param1: 1, param2: 1, param3: 0, param4: 0, x: 0, y: 0, z: 0, frame: 2,
    } as Omit<MissionAction, "id">]);
    for (const plan of [[wp("a"), jump, wp("c")], [wp("a"), tag, wp("c")]]) {
      expect(reverseWaypoints(plan, { defaultSpeed: DEFAULT_SPEED })).toEqual({ ok: false, reason: "jumps" });
    }
  });
});
