/**
 * Fleet-wide command fan-out.
 *
 * The one place a "do X to every active drone" control is implemented. Both
 * the command palette and the dashboard quick-action bar previously toasted an
 * affirmative for a fleet RTH they never issued; this module exists so a
 * fleet control either commands the vehicles or reports per-drone why it
 * could not.
 *
 * A drone with no resolvable protocol is a FAILURE, never a skip: the operator
 * asked for a fleet recall and one aircraft did not get it.
 */

import { getFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneManager } from "@/stores/drone-manager";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { sticksRouteToPilot } from "@/lib/input/pilot-stream";
import { returnOverAgent } from "@/lib/nodes/command-lanes";
import { reachableAgent, resolveNodeCommandReach, type CommandTargetNode } from "@/lib/nodes/command-sink";
import { nodeCanFly } from "@/lib/nodes/node-profile";
import type { CommandResult } from "@/lib/protocol/types";
import type { FleetDrone } from "@/lib/types";
import { pilotActionResult, pilotLive } from "@/lib/skills/builtins/_shared";
import { noteModeOnSuccess } from "@/lib/skills/flight-facts";

/** A fleet drone as a command target, with its relay facts: a drone that
 *  names a ground node it is linked through and holds no agent identity of
 *  its own (no LAN or cloud pairing) is seen only through that relay. */
function commandTarget(drone: Pick<FleetDrone, "id" | "reachedVia" | "directDeviceId">): CommandTargetNode {
  return {
    deviceId: deviceIdFromNodeId(drone.id) ?? drone.id,
    isRelayed: drone.reachedVia !== undefined && drone.directDeviceId === undefined,
    reachedVia: drone.reachedVia,
  };
}

/**
 * How long a drone's agent has to answer a fleet recall before the flight
 * controller's own return goes out. Shorter than any other command's deadline:
 * a recall is urgent, and a second return changes nothing for a drone whose
 * agent took the first.
 */
export const RECALL_AGENT_TIMEOUT_MS = 3_000;

/**
 * One drone's return. A drone this station flies through its ADOS pilot
 * (`ados` control, a live pilot) gets the pilot's `rth`, which flies back
 * along the flown path; a drone with an agent this browser reaches, or seen
 * only through a ground station's relay, gets the agent's `rtl` command, which
 * the agent hands to its pilot in `ados` control. A drone with neither (a
 * flight controller with no agent, or no agent lane in this browser), or whose
 * pilot or agent does not answer in time, gets the flight controller's own RTL.
 */
export function returnOneToLaunch(
  drone: Pick<FleetDrone, "id" | "reachedVia" | "directDeviceId">,
  protocol: { returnToLaunch(): Promise<CommandResult> },
): Promise<CommandResult> {
  if (sticksRouteToPilot(drone.id) && pilotLive(drone.id)) {
    return pilotActionResult("rth", undefined, () => protocol.returnToLaunch());
  }
  const node = commandTarget(drone);
  if (node.isRelayed) {
    const { sink } = resolveNodeCommandReach(node, { returnTimeoutMs: RECALL_AGENT_TIMEOUT_MS });
    return sink ? sink.returnToLaunch() : protocol.returnToLaunch();
  }
  const agent = reachableAgent(node.deviceId);
  return agent
    ? returnOverAgent(agent, protocol, drone.id, "from the drone's agent", RECALL_AGENT_TIMEOUT_MS)
    : protocol.returnToLaunch();
}

export interface FleetCommandOutcome {
  /** Drones that acknowledged the command. */
  acknowledged: string[];
  /** `"<name>: <reason>"` per drone that did not. */
  failures: string[];
  /** Total drones the command was attempted against. */
  attempted: number;
}

/** The drones a fleet recall commands: vehicles armed or airborne on a live FC
 *  link. A Visor's sensor hub is not a vehicle. */
export function recallTargets(): FleetDrone[] {
  return getFleetDrones().filter(
    (d) => nodeCanFly(d.profile) && (d.connectionState === "in_flight" || d.connectionState === "armed"),
  );
}

/**
 * Command every fleet drone that is airborne or armed on a live FC link to
 * return to launch, all at once, and report each vehicle's own
 * acknowledgement. The sends run concurrently so a silent drone's ACK timeout
 * never delays the recall of the others. A drone whose FC link is lost has an
 * unknown arm state: it is reported as a failure without a send, because
 * nothing would acknowledge it and the operator has to know that aircraft was
 * not recalled.
 */
export async function returnFleetToLaunch(): Promise<FleetCommandOutcome> {
  const fleet = getFleetDrones().filter((d) => nodeCanFly(d.profile));
  const targets = recallTargets();
  const managed = useDroneManager.getState().drones;
  const acknowledged: string[] = [];
  const failures: string[] = [];
  let attempted = targets.length;

  for (const drone of fleet) {
    if (drone.fcLinkLost !== true) continue;
    failures.push(`${drone.name}: FC link lost, arm state unknown`);
    attempted++;
  }

  const results = await Promise.allSettled(
    targets.map(async (drone) => {
      const protocol = managed.get(drone.id)?.protocol;
      if (!protocol) throw new Error("no command link");
      // A recall the drone accepted is this station's return, not a failsafe.
      return noteModeOnSuccess(drone.id, "RTL", returnOneToLaunch(drone, protocol));
    }),
  );
  results.forEach((settled, i) => {
    const name = targets[i].name;
    if (settled.status === "rejected") {
      const err = settled.reason;
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    } else if (settled.value.success) {
      acknowledged.push(name);
    } else {
      failures.push(`${name}: ${settled.value.message}`);
    }
  });

  return { acknowledged, failures, attempted };
}

/**
 * Operator-facing summary of a fleet fan-out, with the toast severity. An
 * outcome that attempted nothing is a warning, never an affirmative.
 */
export function describeFleetOutcome(
  outcome: FleetCommandOutcome,
  verb: string,
): { message: string; variant: "success" | "warning" | "error" } {
  if (outcome.attempted === 0) {
    return { message: `No active drones for ${verb}`, variant: "warning" };
  }
  if (outcome.failures.length === 0) {
    const n = outcome.acknowledged.length;
    return {
      message: `${verb} acknowledged by ${n} drone${n === 1 ? "" : "s"}`,
      variant: "success",
    };
  }
  return {
    message: `${verb} failed for ${outcome.failures.length} of ${outcome.attempted}: ${outcome.failures.join("; ")}`,
    variant: "error",
  };
}
