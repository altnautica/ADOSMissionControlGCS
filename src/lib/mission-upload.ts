/**
 * @module mission-upload
 * @description The one expansion the planner uploads, and what follows from it:
 * the content hash an upload receipt records and the mapping from a mission
 * `seq` reported by the FC back to a planner waypoint.
 *
 * Upload, receipt comparison and progress tracking all go through here, so the
 * hash and the seq mapping always describe the exact items that were sent:
 * the plan with its transit legs added (see `mission/transit`).
 *
 * @license GPL-3.0-only
 */

import type { PlanVehicleClass, PlanVehicleProfile, Waypoint } from "@/lib/types";
import type { MissionItem } from "@/lib/protocol/types";
import { usePlannerStore } from "@/stores/planner-store";
import { contentHash } from "@/stores/upload-receipts-store";
import {
  expandToItems,
  expandedItemOwners,
  type HomeSlot,
} from "@/lib/mission/mission-expand";
import { DEFAULT_PLAN_PROFILE } from "@/lib/mission/plan-profile";
import { MAV_FRAME_GLOBAL_TERRAIN_ALT, MAV_FRAME_GLOBAL_TERRAIN_ALT_INT } from "@/lib/mission/altitude-frame";
import { applyTransit } from "@/lib/mission/transit";

/** The plan settings, besides the waypoints, that change what an upload sends. */
export interface MissionWireSettings {
  /** Transit altitude above home; `null` = off. */
  transitAltM: number | null;
  /** Ground elevation at the planned home, metres MSL, when known. */
  homeGroundElevation?: number;
  /** Vehicle class flying the plan: decides where its landing sequence starts. */
  vehicleClass?: PlanVehicleClass;
}

/**
 * The waypoints an upload flies: the plan with its transit legs. The
 * generated legs exist only here, never in the planner model.
 */
export function missionWireWaypoints(
  waypoints: readonly Waypoint[],
  settings: MissionWireSettings,
): Waypoint[] {
  return applyTransit(
    waypoints as Waypoint[],
    settings.transitAltM,
    {
      homeGroundElevation: settings.homeGroundElevation,
      defaultFrame: usePlannerStore.getState().defaultFrame,
    },
    settings.vehicleClass,
  );
}

/**
 * Expand the planner waypoints into the wire items an upload sends to an
 * autopilot of `profile`. Each waypoint without its own frame takes the
 * planner's default frame, and each without its own speed flies the planner's
 * default speed.
 *
 * @throws Error when the profile is PX4 and an item is in the terrain frame:
 * PX4 has no terrain altitude frame and refuses the whole upload.
 */
export function missionUploadItems(
  waypoints: readonly Waypoint[],
  profile: PlanVehicleProfile,
  reserveHomeSlot?: HomeSlot,
): MissionItem[] {
  const { defaultFrame, defaultSpeed } = usePlannerStore.getState();
  const items = expandToItems(waypoints, {
    autopilot: profile.autopilot,
    vehicleClass: profile.vehicleClass,
    defaultFrame,
    defaultSpeed,
    reserveHomeSlot,
  });
  if (
    profile.autopilot === "px4" &&
    items.some((it) => it.frame === MAV_FRAME_GLOBAL_TERRAIN_ALT || it.frame === MAV_FRAME_GLOBAL_TERRAIN_ALT_INT)
  ) {
    throw new Error("PX4 has no terrain altitude frame");
  }
  return items;
}

/**
 * Hash of the mission content an upload would send, without the ArduPilot
 * home slot. The home position moves (the FC resets it on arming), but it is
 * not part of the plan, so it must not make an unchanged mission look edited.
 * The hash identifies the plan, so it is taken over one fixed encoding: the
 * upload and every later comparison agree whatever the target autopilot.
 */
export function missionContentHash(
  waypoints: readonly Waypoint[],
  settings: MissionWireSettings,
): string {
  return wireFacts(waypoints, settings).hash();
}

interface WireFacts {
  /** What the facts were computed from, besides the waypoint list. */
  key: string;
  hash: () => string;
  /** Planner waypoint index per uploaded item; null when it maps onto none. */
  owners: () => (number | null)[];
}

/**
 * The facts of the last-asked settings per waypoint list. The store replaces
 * the list on every edit, so its identity stands for its content, and the FC
 * asks for the same facts with every progress message.
 */
const wireFactsByPlan = new WeakMap<readonly Waypoint[], WireFacts>();

function lazy<T>(compute: () => T): () => T {
  let cell: { value: T } | undefined;
  return () => (cell ??= { value: compute() }).value;
}

function wireFacts(waypoints: readonly Waypoint[], settings: MissionWireSettings): WireFacts {
  const { defaultFrame, defaultSpeed } = usePlannerStore.getState();
  const key = JSON.stringify([settings.transitAltM, settings.homeGroundElevation, settings.vehicleClass, defaultFrame, defaultSpeed]);
  const known = wireFactsByPlan.get(waypoints);
  if (known?.key === key) return known;
  const flown = lazy(() => missionWireWaypoints(waypoints, settings));
  const facts: WireFacts = {
    key,
    hash: lazy(() => contentHash(missionUploadItems(flown(), DEFAULT_PLAN_PROFILE))),
    owners: lazy(() => itemOwners(waypoints, flown(), defaultSpeed)),
  };
  wireFactsByPlan.set(waypoints, facts);
  return facts;
}

function itemOwners(
  waypoints: readonly Waypoint[],
  flown: readonly Waypoint[],
  defaultSpeed: number,
): (number | null)[] {
  const owners = expandedItemOwners(flown, { defaultSpeed });
  if (flown === waypoints) return owners;
  const planIndex = new Map(waypoints.map((w, i) => [w.id, i]));
  // A generated leg belongs to the next waypoint of the plan.
  const nextPlanned: (number | null)[] = new Array(flown.length);
  let next: number | null = null;
  for (let i = flown.length - 1; i >= 0; i--) {
    next = planIndex.get(flown[i].id) ?? next;
    nextPlanned[i] = next;
  }
  return owners.map((owner) => nextPlanned[owner]);
}

/**
 * Planner waypoint index for a mission `seq` reported by the FC, or `null` when
 * the seq is the home slot or lies outside the mission. An action item maps to
 * the waypoint it is attached to; a generated transit leg maps to the planner
 * waypoint it leads to.
 *
 * @param homeSlot the upload reserved ArduPilot's seq 0 for home.
 */
export function missionSeqToWaypointIndex(
  waypoints: readonly Waypoint[],
  seq: number,
  homeSlot: boolean,
  settings: MissionWireSettings,
): number | null {
  const itemIndex = homeSlot ? seq - 1 : seq;
  if (!Number.isInteger(itemIndex) || itemIndex < 0) return null;
  return wireFacts(waypoints, settings).owners()[itemIndex] ?? null;
}
