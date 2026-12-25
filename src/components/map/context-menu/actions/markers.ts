/**
 * @module map/context-menu/actions/markers
 * @description Marker action handlers: rally points, POI markers, set-heading.
 * The add-rally and add-poi actions go through sub-panels; this module exposes
 * the confirm handlers those panels call.
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "@/lib/protocol/types";
import type { RallyPoint, RallyTransferResult } from "@/stores/rally-store";
import { bearing } from "@/lib/telemetry-utils";
import type { MenuPosition, MenuReport } from "../types";

interface AddRallyArgs {
  menuPos: MenuPosition;
  /** Operator-confirmed altitude, metres relative to home. */
  alt: number;
  addRally: (point: RallyPoint) => void;
  uploadRally: () => Promise<RallyTransferResult>;
  report: MenuReport;
}

/** Add the rally point, upload the rally set, and report what the FC said. */
export async function handleAddRallyConfirmed({
  menuPos,
  alt,
  addRally,
  uploadRally,
  report,
}: AddRallyArgs): Promise<void> {
  addRally({ id: `rally-${Date.now()}`, lat: menuPos.lat, lon: menuPos.lon, alt });
  const r = await uploadRally();
  if (r.success) report("rallyAdded", "success", { altitude: Math.round(alt) });
  else report("rallyFailed", "error", { reason: r.message });
}

interface AddPoiArgs {
  menuPos: MenuPosition;
  label: string;
  addPoi: (lat: number, lon: number, label: string) => void;
}

export function handleAddPoiConfirmed({ menuPos, label, addPoi }: AddPoiArgs): void {
  addPoi(menuPos.lat, menuPos.lon, label);
}

interface SetHeadingArgs {
  protocol: DroneProtocol | null;
  menuPos: MenuPosition;
  fromLat: number;
  fromLon: number;
  report: MenuReport;
}

/** Yaw rate for Set Heading Toward, deg/s. */
const SET_HEADING_RATE_DPS = 30;

/**
 * Turn the vehicle to face the clicked point (MAV_CMD_CONDITION_YAW, absolute
 * heading). Direction 0 lets the autopilot take the shortest turn; a fixed
 * clockwise direction turned 350° to reach a heading 10° to the left.
 */
export async function handleSetHeading({
  protocol,
  menuPos,
  fromLat,
  fromLon,
  report,
}: SetHeadingArgs): Promise<void> {
  if (!protocol) {
    report("noDrone", "error");
    return;
  }
  const brng = bearing(fromLat, fromLon, menuPos.lat, menuPos.lon);
  let success = false;
  let message = "";
  try {
    const result = await protocol.setYaw(brng, SET_HEADING_RATE_DPS, 0, false);
    success = result.success;
    message = result.message;
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  if (success) report("heading", "success", { degrees: Math.round(brng) });
  else report("headingFailed", "error", { reason: message });
}
