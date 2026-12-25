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
