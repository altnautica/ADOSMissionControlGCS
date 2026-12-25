"use client";

/**
 * @module command/swarm-view/SwarmResumeAction
 * @description Hands the selected drones back to the swarm.
 *
 * Once the operator took a drone (Pause, Land, Return, the sticks or a mode
 * change), its pilot refuses every swarm goal until someone hands it back on
 * purpose. This is that act: one confirmation naming the drones, then the
 * `swarm_resume` pilot action to each through its own agent. The result names
 * every drone that refused and why, since a drone still held is one the fleet
 * flies without.
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import type { NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import type { NodeRowModel } from "@/lib/nodes/node-rows";
import { useSwarmBeaconStore } from "@/stores/swarm-beacon-store";
import { resolveSwarmResumeTargets, resumeSwarmOnNodes, type SwarmResumeTarget } from "./swarm-resume";

export function SwarmResumeAction({ nodeRows, selectedCount, nameByDeviceId, laneOptions, gated, onRun }: {
  nodeRows: readonly NodeRowModel[];
  selectedCount: number;
  nameByDeviceId: ReadonlyMap<string, string>;
  laneOptions: NodeCommandSinkOptions;
  /** The selection is the whole fleet and broadcast is not armed. */
  gated: boolean;
  /** The operator confirmed and the action is going out. */
  onRun: () => void;
}) {
  const t = useTranslations("swarmView");
  const { toast } = useToast();
  // Until the fleet-wide stop is cleared the swarm layer flies nobody, so
  // handing one drone back would do nothing.
  const stopped = useSwarmBeaconStore((s) => s.swarmStop?.latched === true);
  // Fixed when the dialog opens, so it does what it says whatever changes.
  const [asking, setAsking] = useState<{ targets: SwarmResumeTarget[]; total: number } | null>(null);
  const targets = resolveSwarmResumeTargets(nodeRows, laneOptions);
  const nameOf = (deviceId: string) => nameByDeviceId.get(deviceId) ?? deviceId;

  async function run(chosen: readonly SwarmResumeTarget[]) {
    const outcomes = await resumeSwarmOnNodes(chosen);
    const refused = outcomes.filter((o) => !o.ok);
    if (refused.length === 0) {
      toast(t("bulk.resumeDone", { count: outcomes.length }), "success");
      return;
    }
    toast(
      t("bulk.resumePartial", {
        done: outcomes.length - refused.length,
        total: outcomes.length,
        failures: refused.map((o) => `${nameOf(o.deviceId)}: ${o.message}`).join(" · "),
      }),
      "warning",
    );
  }

  const reason = stopped
    ? t("stop.resumeFirst")
    : gated
      ? t("broadcast.required")
      : targets.length === 0
        ? t("bulk.noneReady")
        : undefined;
  return (
    <>
      <button
        type="button"
        disabled={reason !== undefined}
        title={reason ?? t("bulk.resumeSwarmHint")}
        onClick={() => setAsking({ targets, total: selectedCount })}
        className="rounded-md border border-border-default bg-bg-secondary px-2 py-1 text-xs text-text-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
      >
        {t("bulk.resumeSwarm")}
      </button>
      {asking && (
        <ConfirmDialog
          open
          title={t("bulk.resumeConfirmTitle")}
          message={`${t("bulk.resumeConfirmMessage", { ready: asking.targets.length, total: asking.total })} ${t("bulk.confirmTargets", {
            names: asking.targets.map((target) => nameOf(target.deviceId)).join(", "),
          })}`}
          confirmLabel={t("bulk.resumeSwarm")}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            const chosen = asking.targets;
            setAsking(null);
            onRun();
            void run(chosen);
          }}
        />
      )}
    </>
  );
}
