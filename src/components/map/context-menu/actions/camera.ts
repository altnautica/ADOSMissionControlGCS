/**
 * @module map/context-menu/actions/camera
 * @description Camera and gimbal action handlers: ROI point/clear, shutter trigger.
 *
 * The ROI location is sent in MAV_FRAME_GLOBAL, so its altitude is AMSL: the
 * clicked ground point's terrain elevation, never the vehicle's height above
 * home. When the elevation cannot be resolved the ROI is refused.
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "@/lib/protocol/types";
import type { MenuPosition, MenuReport } from "../types";
import { resolvePointElevation } from "./elevation";

interface CameraArgs {
  protocol: DroneProtocol | null;
  menuPos: MenuPosition;
  report: MenuReport;
}

export async function handlePointCamera({
  protocol,
  menuPos,
  report,
}: CameraArgs): Promise<void> {
  if (!protocol) {
    report("noDrone", "error");
    return;
  }
  const camera = protocol.facets.camera;
  if (!camera) {
    report("roiUnsupported", "error");
    return;
  }
  const groundAmsl = await resolvePointElevation(menuPos, report);
  if (groundAmsl === null) {
    report("roiNoElevation", "error");
    return;
  }
  // Ack-tracked: an ROI the vehicle refused used to look identical to one it
  // accepted, because the handler discarded the result.
  const result = await camera.setRoiLocation(menuPos.lat, menuPos.lon, groundAmsl);
  if (result.success) report("roiSet", "success");
  else report("roiFailed", "error", { reason: result.message });
}

export async function handleClearRoi(
  protocol: DroneProtocol | null,
  report: MenuReport,
): Promise<void> {
  if (!protocol?.facets.camera) {
    report("roiClearUnsupported", "error");
    return;
  }
  const result = await protocol.facets.camera.clearRoi();
  if (result.success) report("roiCleared", "success");
  else report("roiClearFailed", "error", { reason: result.message });
}

export async function handleTriggerCamera(
  protocol: DroneProtocol | null,
  report: MenuReport,
): Promise<void> {
  if (!protocol) {
    report("noDrone", "error");
    return;
  }
  const result = await protocol.cameraTrigger();
  if (result.success) report("shutter", "success");
  else report("shutterFailed", "error", { reason: result.message });
}
