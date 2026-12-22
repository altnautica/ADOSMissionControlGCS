/**
 * Badge colour of a detected event or flag, shared by the flight detail tabs.
 *
 * @license GPL-3.0-only
 */

import type { FlightEvent } from "@/lib/types";

/** A normal event stays neutral; only a fault takes colour. */
export const SEVERITY_VARIANT: Record<FlightEvent["severity"], "neutral" | "warning" | "error"> = {
  info: "neutral",
  warning: "warning",
  error: "error",
};
