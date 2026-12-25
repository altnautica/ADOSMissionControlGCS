/**
 * @module command/swarm-view/swarm-resume
 * @description Which drones can be handed back to the swarm, and handing them
 * back. The action is the pilot's own, so only a node an agent lane reaches
 * takes it.
 * @license GPL-3.0-only
 */

import type { NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import { describeNodeReach } from "@/lib/nodes/node-reach";
import type { NodeRowModel } from "@/lib/nodes/node-rows";
import type { CommandResult } from "@/lib/protocol/types";

export interface SwarmResumeTarget {
  deviceId: string;
  resume: () => Promise<CommandResult>;
}

export interface SwarmResumeOutcome {
  deviceId: string;
  ok: boolean;
  /** Why the drone was not handed back, when it was not. */
  message: string;
}

/** The rows whose agent can be told to resume the swarm right now. */
export function resolveSwarmResumeTargets(
  rows: readonly NodeRowModel[],
  options: NodeCommandSinkOptions,
): SwarmResumeTarget[] {
  return rows.flatMap(({ node, summary }) => {
    const resume = summary.liveness === "offline" ? null : describeNodeReach(node, options).sink?.resumeSwarm;
    return resume ? [{ deviceId: node.deviceId, resume }] : [];
  });
}

/** Hand every target back at once; one that fails does not hold up the rest. */
export function resumeSwarmOnNodes(targets: readonly SwarmResumeTarget[]): Promise<SwarmResumeOutcome[]> {
  return Promise.all(
    targets.map(async ({ deviceId, resume }) => {
      try {
        const result = await resume();
        return { deviceId, ok: result.success, message: result.message };
      } catch (error) {
        return { deviceId, ok: false, message: error instanceof Error ? error.message : String(error) };
      }
    }),
  );
}
