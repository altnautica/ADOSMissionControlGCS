/**
 * @module input/manual-override
 * @description Which link the manual-control stream last put sticks on, and
 * the release owed to it. A vehicle holds the last stick frame until its own
 * override timeout (3 s on ArduPilot), so every path that stops sending ends
 * the override instead of leaving it to run out.
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "@/lib/protocol/types";

/** Copies of each release: the frame has no acknowledgement. */
const RELEASE_REPEATS = 3;

type StickLink = Pick<DroneProtocol, "releaseManualControl">;

let holder: StickLink | null = null;

/** Note that a stick frame is about to go out on `link`; a different link that
 *  still had the sticks is released first. */
export function holdManualOverride(link: StickLink): void {
  if (holder !== link) releaseManualOverride();
  holder = link;
}

/** End the override, if one is held. */
export function releaseManualOverride(): void {
  const link = holder;
  if (!link) return;
  holder = null;
  for (let i = 0; i < RELEASE_REPEATS; i++) {
    try {
      link.releaseManualControl();
    } catch (err) {
      console.error("[gamepad] stick release failed", err);
    }
  }
}
