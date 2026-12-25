/**
 * @module fc/session
 * @description The running flight-controller session supervisor. The shell
 * starts it once; everything else reads the stores it feeds.
 * @license GPL-3.0-only
 */

import { agentLinks } from "./agent-links";
import { relayedLinks } from "./relayed-links";
import { FcSessionSupervisor, type DirectLinkNotice } from "./supervisor";

export type { DirectLinkNotice };

let running: FcSessionSupervisor | null = null;

/** Start supervising every link this GCS should hold. Returns the stop. */
export function startFcSessions(notify: (notice: DirectLinkNotice) => void): () => void {
  const supervisor = new FcSessionSupervisor([agentLinks(), relayedLinks()], notify);
  const stop = supervisor.start();
  running = supervisor;
  return () => {
    stop();
    if (running === supervisor) running = null;
  };
}

/** Stop dialling a vehicle whose link dropped. */
export function stopRedialling(droneId: string): void {
  running?.release(droneId);
}
