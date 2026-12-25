/**
 * Which pending commands a newer one replaces.
 *
 * A command that decides what the vehicle does next (its mode, a return, a
 * landing, a target, arming, termination) is obsolete once a later one is
 * sent. An older one still waiting for its COMMAND_ACK must not be sent again
 * after that: the repeat would undo the newer command.
 *
 * @module protocol/command-queue-authority
 */

import type { PendingCommand, PendingCommands } from "./command-queue-retry";

const DO_REPOSITION = 192;
/** MAV_DO_REPOSITION_FLAGS_CHANGE_MODE, bit 0 of DO_REPOSITION param2. */
const REPOSITION_CHANGE_MODE = 1;

/** Commands that replace each other on one vehicle. */
const AUTHORITY_COMMANDS: ReadonlySet<number> = new Set([
  176, // DO_SET_MODE
  20, // NAV_RETURN_TO_LAUNCH
  21, // NAV_LAND
  22, // NAV_TAKEOFF
  185, // DO_FLIGHTTERMINATION
  DO_REPOSITION,
  193, // DO_PAUSE_CONTINUE
  34, // DO_ORBIT
  400, // COMPONENT_ARM_DISARM
]);

/** The part of a pending command an ack is matched on. */
type AckAddress = Pick<PendingCommand, "command" | "targetSys" | "sysId" | "compId">;

/** A replaced command whose ack may still arrive. */
export interface LateAck extends AckAddress {
  /** When the ack is no longer expected (ms since epoch). */
  until: number;
}

/**
 * Settle every pending command that `command` replaces on `targetSys` and stop
 * its timers. A reposition without the change-mode flag moves the target of a
 * vehicle already in its guided mode and takes nothing over, so it replaces
 * older repositions only.
 *
 * @returns the replaced commands whose ack is still outstanding
 */
export function supersedeOlder(
  pending: PendingCommands,
  command: number,
  param2: number,
  targetSys: number,
): LateAck[] {
  if (!AUTHORITY_COMMANDS.has(command)) return [];
  const targetOnly = command === DO_REPOSITION && (param2 & REPOSITION_CHANGE_MODE) === 0;
  const late: LateAck[] = [];
  for (const [ticket, entry] of pending) {
    if (entry.targetSys !== targetSys) continue;
    if (targetOnly ? entry.command !== DO_REPOSITION : !AUTHORITY_COMMANDS.has(entry.command)) continue;
    // The resend timer runs for as long as the vehicle has not answered.
    if (entry.resendTimer !== undefined) {
      late.push({
        command: entry.command,
        targetSys: entry.targetSys,
        sysId: entry.sysId,
        compId: entry.compId,
        until: entry.sentAt + entry.timeoutMs,
      });
    }
    clearTimeout(entry.timer);
    clearTimeout(entry.resendTimer);
    pending.delete(ticket);
    entry.resolve({ success: false, resultCode: -1, message: "superseded" });
  }
  return late;
}

/** Whether a COMMAND_ACK from `sourceSys` to `ackSys`/`ackComp` can answer `sent`. */
export function ackAnswers(
  sent: AckAddress,
  command: number,
  sourceSys?: number,
  ackSys?: number,
  ackComp?: number,
): boolean {
  if (sent.command !== command) return false;
  // Not from the vehicle we addressed. A broadcast source (0) is accepted.
  if (sourceSys !== undefined && sourceSys !== 0 && sourceSys !== sent.targetSys) return false;
  // Not addressed to us. 0 means "any", and an old sender that leaves the
  // extension fields off decodes as 0 too, so this stays permissive.
  if (ackSys !== undefined && ackSys !== 0 && ackSys !== sent.sysId) return false;
  return ackComp === undefined || ackComp === 0 || ackComp === sent.compId;
}
