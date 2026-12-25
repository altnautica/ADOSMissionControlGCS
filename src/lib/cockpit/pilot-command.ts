/**
 * A flight action a button or the controller sends to the pilot, with its
 * refusal shown to the operator.
 *
 * @module cockpit/pilot-command
 * @license GPL-3.0-only
 */

import { refusalText } from "@/lib/hud/refusal";
import { requestPilotAction, takePilotSession } from "@/lib/input/pilot-stream";
import { PILOT_NO_LINK, type PilotActionName } from "@/lib/input/pilot-wire";
import { notifySkill } from "@/lib/skills/registry";
import { specString } from "./spec-strings";

function refused(label: string, reason: string | undefined): void {
  notifySkill(specString("flow.mode.result.failed", { label, reason: refusalText(reason) }), "error");
}

/** Send `name`; a refusal, or no answer, is shown under `label`. */
export function commandPilot(name: PilotActionName, label: string): void {
  void requestPilotAction(name).then((r) => {
    if (!r.ok) refused(label, r.err);
  });
}

/** Take the sticks from the surface holding them; the pilot state shows who has them. */
export function takeSticks(): void {
  if (!takePilotSession()) refused(specString("flow.sticks_take_over"), PILOT_NO_LINK);
}
