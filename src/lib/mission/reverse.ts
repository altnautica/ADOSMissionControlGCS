/**
 * A plan flown the other way round. What an item sets for the legs after it
 * (camera trigger, recording, camera aim, fence, speed) belongs to those legs,
 * not to the waypoint it hangs on, so each reversed leg gets the state the
 * same leg had: a survey line is photographed end to start and the turns are
 * not. Everything else (a photo, a delay, a servo) stays at its waypoint, with
 * the camera aimed there as it was.
 *
 * The takeoff and the landing sequence keep their place, and so does the state
 * of the legs into the first reversed waypoint and into the landing.
 *
 * @module mission/reverse
 * @license GPL-3.0-only
 */

import type { CommandMissionAction, MissionAction, PlanVehicleClass, Waypoint } from "@/lib/types/mission";
import { landingSequenceStart, TAKEOFF_COMMANDS } from "@/lib/mission/landing-sequence";
import { randomId } from "@/lib/utils";

/** MAV_CMD DO_JUMP and DO_JUMP_TAG, carried as unmodelled items. */
const RAW_JUMPS: ReadonlySet<number> = new Set([177, 601]);

export type ReverseResult =
  | { ok: true; waypoints: Waypoint[] }
  /** `jumps`: a jump means a repeated leg, which has no reversed counterpart. */
  | { ok: false; reason: "jumps" };

export interface ReverseOptions {
  /** The mission default speed, m/s. */
  defaultSpeed: number;
  /** Decides whether a LAND has an approach point that stays in place. */
  vehicleClass?: PlanVehicleClass;
}

type Action = CommandMissionAction;

/** One kind of state an action sets for the legs after it. */
interface Channel {
  owns: (act: Action) => boolean;
  /** The action ends the state rather than setting one. */
  ends: (act: Action) => boolean;
  /** Commands that end `state` when the plan never does; empty when none can. */
  release: (state: Action) => Omit<Action, "id">[];
}

const TRIGGERS: readonly Channel[] = [
  {
    owns: (act) => act.command === "DO_SET_CAM_TRIGG",
    ends: (act) => !((act.param1 ?? 0) > 0),
    release: () => [{ command: "DO_SET_CAM_TRIGG", param1: 0 }],
  },
  {
    owns: (act) => act.command === "PHOTO_INTERVAL" || act.command === "PHOTO_STOP",
    ends: (act) => act.command === "PHOTO_STOP",
    release: () => [{ command: "PHOTO_STOP" }],
  },
  {
    owns: (act) => act.command === "VIDEO_START" || act.command === "VIDEO_STOP",
    ends: (act) => act.command === "VIDEO_STOP",
    release: () => [{ command: "VIDEO_STOP" }],
  },
  {
    // On and off are both states: a plan may switch either one for its legs.
    owns: (act) => act.command === "DO_FENCE_ENABLE",
    ends: () => false,
    release: (state) => (state.param1 === 1 ? [] : [{ command: "DO_FENCE_ENABLE", param1: 1 }]),
  },
];

const AIM_COMMANDS: ReadonlySet<string> = new Set(["ROI", "DO_SET_ROI_NONE", "DO_MOUNT_CONTROL"]);

/** The speed a leg is flown at: the waypoint's own, the attached speed actions in effect, or the default. */
type LegSpeed = number | Action[] | null;

/** An action kept at its waypoint, with the camera aim in effect when it fires. */
interface PointAction {
  act: MissionAction;
  aim: Action | null;
}

interface LegStates {
  /** Per trigger channel: the action in effect on the leg into each waypoint,
   *  then the one the plan ends with (`aim` and `speed` likewise). */
  triggers: (Action | null)[][];
  /** Per trigger channel: the action the plan ends each state with. */
  ends: Map<Action, Action>[];
  aim: (Action | null)[];
  speed: LegSpeed[];
  points: PointAction[][];
}

/** Two actions that ask the vehicle for the same thing. */
function sameAction(a: Action | null, b: Action | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const facts = ({ id: _id, ...rest }: Action) => JSON.stringify(Object.entries(rest).sort());
  return facts(a) === facts(b);
}

function sameSpeed(a: LegSpeed, b: LegSpeed): boolean {
  if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
  return a.length === b.length && a.every((act, i) => sameAction(act, b[i]));
}

/** What each leg of `waypoints` is flown with, and what happens at each waypoint. */
function readLegs(waypoints: readonly Waypoint[]): LegStates {
  const states: LegStates = {
    triggers: TRIGGERS.map(() => []),
    ends: TRIGGERS.map(() => new Map()),
    aim: [],
    speed: [],
    points: [],
  };
  const active: (Action | null)[] = TRIGGERS.map(() => null);
  let aim: Action | null = null;
  let governing: Action[] | null = null;

  for (const wp of waypoints) {
    const acts = wp.actions ?? [];
    // Started and ended while standing here: it covers no leg, so it stays.
    const standing = new Set<MissionAction>();

    TRIGGERS.forEach((channel, c) => {
      const before = active[c];
      states.triggers[c].push(before);
      const own = acts.filter((act): act is Action => act.command !== "RAW" && channel.owns(act));
      for (const act of own) {
        const state = active[c];
        if (!channel.ends(act)) active[c] = act;
        else {
          if (state) states.ends[c].set(state, act);
          active[c] = null;
        }
      }
      if (before === null && active[c] === null) own.forEach((act) => standing.add(act));
    });

    states.aim.push(aim);
    if (wp.speed !== undefined && wp.speed > 0) {
      states.speed.push(wp.speed);
      governing = null;
    } else {
      states.speed.push(governing);
    }

    const points: PointAction[] = [];
    const speeds: Action[] = [];
    for (const act of acts) {
      if (act.command === "RAW") points.push({ act, aim });
      else if (AIM_COMMANDS.has(act.command)) aim = act;
      else if (act.command === "DO_SET_SPEED") speeds.push(act);
      else if (standing.has(act) || !TRIGGERS.some((channel) => channel.owns(act))) points.push({ act, aim });
    }
    if (speeds.length > 0) governing = speeds;
    states.points.push(points);
  }
  active.forEach((state, c) => states.triggers[c].push(state));
  states.aim.push(aim);
  states.speed.push(governing);
  return states;
}

/** `waypoints` in reverse flight order between the takeoff and the landing sequence. */
export function reverseWaypoints(waypoints: readonly Waypoint[], options: ReverseOptions): ReverseResult {
  const jumps = waypoints.some((w) =>
    w.actions?.some((a) => a.command === "DO_JUMP" || (a.command === "RAW" && RAW_JUMPS.has(a.rawCommand))),
  );
  if (jumps) return { ok: false, reason: "jumps" };

  const start = waypoints.length > 0 && TAKEOFF_COMMANDS[waypoints[0].command ?? "WAYPOINT"] ? 1 : 0;
  const end = landingSequenceStart(waypoints, options.vehicleClass);
  if (end - start < 2) return { ok: true, waypoints: [...waypoints] };

  const legs = readLegs(waypoints);
  /** The original index of the waypoint now at `j`. */
  const pointAt = (j: number) => (j >= start && j < end ? start + end - 1 - j : j);
  /** The original index of the leg now flown into `j`: leg `i` ends at waypoint `i`. */
  const legInto = (j: number) => (j > start && j < end ? start + end - j : j);

  // What the vehicle is set to as the new order is flown.
  const active: (Action | null)[] = TRIGGERS.map(() => null);
  let aim: Action | null = null;
  let speed: LegSpeed = null;

  const reversed = waypoints.map((_, j): Waypoint => {
    const from = pointAt(j);
    const { actions: _actions, speed: _speed, ...wp } = waypoints[from];
    const inSpeed = legs.speed[legInto(j)];
    // Speed actions hold until a waypoint sets its own speed, so a default leg
    // after them names the default.
    const own = typeof inSpeed === "number" ? inSpeed : inSpeed === null && Array.isArray(speed) ? options.defaultSpeed : null;
    speed = inSpeed;

    const stops: MissionAction[] = [];
    const starts: MissionAction[] = [];
    const points: MissionAction[] = [];
    const out = legInto(j + 1);

    TRIGGERS.forEach((channel, c) => {
      const next = legs.triggers[c][out];
      const now = active[c];
      if (sameAction(now, next)) return;
      if (next) starts.push({ ...next, id: randomId() });
      else if (now) {
        const planned = legs.ends[c].get(now);
        for (const act of planned ? [planned] : channel.release(now)) stops.push({ ...act, id: randomId() });
      }
      active[c] = next;
    });

    for (const point of legs.points[from]) {
      if (point.aim && !sameAction(aim, point.aim)) {
        aim = point.aim;
        points.push({ ...aim, id: randomId() });
      }
      points.push(point.act);
    }

    const nextAim = legs.aim[out];
    if (nextAim && !sameAction(aim, nextAim)) {
      aim = nextAim;
      points.push({ ...aim, id: randomId() });
    } else if (!nextAim && aim?.command === "ROI") {
      points.push({ id: randomId(), command: "DO_SET_ROI_NONE" });
      aim = null;
    }
    const nextSpeed = legs.speed[out];
    if (Array.isArray(nextSpeed) && !sameSpeed(speed, nextSpeed)) {
      for (const act of nextSpeed) starts.push({ ...act, id: randomId() });
    }

    const actions = [...stops, ...points, ...starts];
    return {
      ...wp,
      // A stand-in position means "where the vehicle is", which is no longer the point shown.
      ...(j >= start && j < end && wp.inheritsPosition ? { inheritsPosition: undefined } : {}),
      ...(own !== null ? { speed: own } : {}),
      ...(actions.length > 0 ? { actions } : {}),
    };
  });
  return { ok: true, waypoints: reversed };
}
