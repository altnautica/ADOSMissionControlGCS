/**
 * A command a newer operator command replaced before the vehicle answered it.
 * Nothing refused it and it had no effect of its own, so it is neither a
 * failure to show nor a success to act on.
 *
 * @module skills/superseded
 * @license GPL-3.0-only
 */

import type { CommandResult } from "@/lib/protocol/types";

export function wasSuperseded(result: CommandResult): boolean {
  return !result.success && result.message === "superseded";
}

/**
 * True when the vehicle itself answered that it will not do it: a MAV_RESULT
 * other than ACCEPTED (0). A command nobody answered, one that never left, and
 * a refusal by the ADOS pilot carry no MAV_RESULT and read false.
 */
export function vehicleRefused(result: CommandResult): boolean {
  return !result.success && result.resultCode > 0;
}
