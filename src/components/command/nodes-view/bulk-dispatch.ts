"use client";

/**
 * @module command/nodes-view/bulk-dispatch
 * @description One skill across several nodes, and one answer for all of them:
 * how many took it, and each node that did not by name with its reason.
 *
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { useToast } from "@/components/ui/toast";
import { skillMessageText } from "@/hooks/use-skill-toast-bridge";
import { describeFleetOutcome, type FleetCommandOutcome } from "@/lib/fleet-commands";
import type { NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import {
  activate,
  buildSkillContextForNode,
  type Skill,
  type SkillTargetNode,
} from "@/lib/skills";
import { skillDisplayLabel } from "@/lib/skills/skill-label";

/** The reason given for a node whose dispatcher dropped the press unsaid: the
 *  same command is still on its way, or was sent a moment ago. */
const NOT_SENT = "nodesView.reason.notSent";

/** A node a batch commands, with the name its result is reported under. */
export type BulkTargetNode = SkillTargetNode & { name: string };

/**
 * Run one skill across several nodes after the operator has already confirmed
 * the batch, and collect what became of it on each.
 *
 * The confirm seam holds ONE pending request and cancels any prior one, so
 * looping the dispatcher over N nodes would have each node's dialog cancel the
 * last — the operator would confirm once and N-1 commands would silently
 * abort. Instead the caller takes a single confirmation for the whole batch,
 * and each node's context reports that confirmation as already given. Every
 * other gate the dispatcher runs — disabled state, arm requirement, charges,
 * press debounce — still runs per node.
 *
 * Dispatch is concurrent because the remaining guards are all keyed per node,
 * and because a fleet-wide recovery command should not queue behind another
 * node's round trip.
 *
 * A node's own notices are not shown: a toast with no name on it cannot say
 * which node it is about. `reasonText` words a refusal for the outcome.
 */
export async function dispatchSkillForNodes(
  skillId: string,
  nodes: readonly BulkTargetNode[],
  options: NodeCommandSinkOptions,
  reasonText: (message: string) => string,
): Promise<FleetCommandOutcome> {
  const results = await Promise.all(
    nodes.map((node) =>
      activate(skillId, {
        ...buildSkillContextForNode(node, options),
        confirm: async () => true,
        notify: () => {},
      }),
    ),
  );
  const outcome: FleetCommandOutcome = { acknowledged: [], failures: [], attempted: nodes.length };
  results.forEach((result, i) => {
    const { name } = nodes[i];
    if (result.ok) outcome.acknowledged.push(name);
    else outcome.failures.push(`${name}: ${reasonText(result.reason ?? NOT_SENT)}`);
  });
  return outcome;
}

/** Dispatch a confirmed batch and show its one summary. */
export function useBulkSkillDispatch(
  options: NodeCommandSinkOptions,
): (skill: Skill, nodes: readonly BulkTargetNode[]) => Promise<void> {
  const { toast } = useToast();
  const t = useTranslations();
  return useCallback(
    async (skill, nodes) => {
      const outcome = await dispatchSkillForNodes(skill.id, nodes, options, (m) => skillMessageText(t, m));
      const summary = describeFleetOutcome(outcome, skillDisplayLabel(skill, t));
      toast(summary.message, summary.variant);
    },
    [options, t, toast],
  );
}
