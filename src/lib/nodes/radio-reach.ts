/**
 * @module nodes/radio-reach
 * @description Whether a node's radio link is carrying anything, for the
 * surfaces and links that need one answer from its link state.
 *
 * Three answers, not two: "unproven" is a link whose transmitter is running
 * while nothing has confirmed reception. Collapsing it into "down" reports a
 * live transmitter as silent; collapsing it into "up" reports an unproven path
 * as working. Both are claims the reading exists to refuse.
 * @license GPL-3.0-only
 */

import type { RadioLinkWord } from "@/lib/api/ground-station/types";
import { normalizeRadio } from "@/stores/agent-capabilities/normalizer";
import type { CommandNodeStatus } from "@/stores/command-fleet-store";

export type RadioLinkReach = "up" | "unproven" | "down";

export function linkStateReach(state: RadioLinkWord): RadioLinkReach {
  switch (state) {
    case "connected":
    case "degraded":
      return "up";
    case "rf_unverified":
      return "unproven";
    default:
      return "down";
  }
}

/** True only when the node's WFB link is verified up (frames confirmed
 * received). A missing or unproven radio block is not up. */
export function nodeRadioUp(status: CommandNodeStatus | undefined): boolean {
  const radio = status?.radio ? normalizeRadio(status.radio) : null;
  return radio != null && linkStateReach(radio.state) === "up";
}
