/**
 * @module can/test-utilities/may-be-armed
 * @description The arm lock's rule read from the live store, for the moment a
 * bench tool puts a frame on the bus: a connected vehicle counts as armed
 * until it reports that it is disarmed.
 * @license GPL-3.0-only
 */

import { useDroneStore } from "@/stores/drone-store";

export function mayBeArmedNow(): boolean {
  const { connectionState, armState } = useDroneStore.getState();
  return connectionState !== "disconnected" && armState !== "disarmed";
}
