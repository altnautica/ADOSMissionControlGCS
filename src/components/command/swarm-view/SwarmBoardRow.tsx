"use client";

/**
 * @module command/swarm-view/SwarmBoardRow
 * @description One slot's row on the swarm board.
 *
 * Every cell reads the row model it is handed, never a store holding the
 * focused drone's state, so twenty-four rows show twenty-four aircraft rather
 * than twenty-four copies of the selected one.
 *
 * Freshness is resolved once here from the beacon age and threaded into every
 * live cell, so the whole row agrees on whether its readings are current. A
 * slot the bus has not heard from renders as a real row — dimmed, named, and
 * empty where the readings would be — because a registered drone that has gone
 * silent is the single most important thing on this board and must never be a
 * row that simply is not drawn.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import type { NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import type { CommandAgentLiveness } from "@/lib/nodes/presence";
import { describeNodeReach } from "@/lib/nodes/node-reach";
import { StatusDot } from "@/components/ui/status-dot";
import { NodeIdentityCell } from "@/components/command/nodes-view/NodeIdentityCell";
import { NodeActionsMenu } from "@/components/command/nodes-view/NodeActionsMenu";
import { useNodeSkills } from "@/components/command/nodes-view/use-node-skills";
import { BOARD_ROW, STICKY_CELL, UnknownValue } from "@/components/command/nodes-view/cell-primitives";
import {
  SWARM_SEVERITY_LEVEL,
  SWARM_SEVERITY_SHAPE,
  swarmBeaconFreshness,
  swarmRowDeviceId,
  swarmRowName,
  type SwarmSlotRow,
} from "./swarm-rows";
import {
  BatteryCell,
  BeaconAgeCell,
  PrecedenceCell,
  RssiCell,
} from "./swarm-cells";
import { SwarmFocusToggle } from "./SwarmFocusToggle";
import type { SwarmFocus } from "./use-swarm-focus";
import { ConditionsCell } from "./SwarmConditionsCell";

const CELL = "px-2 py-2 align-middle";

export interface SwarmBoardRowProps {
  row: SwarmSlotRow;
  laneOptions: NodeCommandSinkOptions;
  selected: boolean;
  onToggleSelected: () => void;
  onOpen: (deviceId: string) => void;
  focus: SwarmFocus;
}

export function SwarmBoardRow({
  row,
  laneOptions,
  selected,
  onToggleSelected,
  onOpen,
  focus,
}: SwarmBoardRowProps) {
  const t = useTranslations("swarmView.table");
  const freshness = swarmBeaconFreshness(row.beacon);
  const slotLabel = t("slotLabel", { slot: row.slot });
  const deviceId = swarmRowDeviceId(row);

  return (
    <tr
      className={cn(
        BOARD_ROW,
        // A row with nothing behind it is the loudest exception on the board;
        // the tint is a second channel beside the severity dot, not the only one.
        row.severity === "noBeacon"
          ? "[--row-tint:color-mix(in_oklab,var(--color-status-serious)_5%,transparent)]"
          : selected
            ? "[--row-tint:color-mix(in_oklab,var(--color-accent-primary)_5%,transparent)]"
            : "[--row-tint:transparent]",
      )}
    >
      <td className={CELL}>
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelected}
          aria-label={t("selectSlot", { slot: row.slot })}
          className="accent-[var(--alt-accent-primary)]"
        />
      </td>

      <td className={CELL}>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <StatusDot
            status={SWARM_SEVERITY_LEVEL[row.severity]}
            shape={SWARM_SEVERITY_SHAPE[row.severity]}
            size="sm"
            label={t(`severityLabel.${row.severity}`)}
          />
          <span className="font-mono text-2xs font-semibold tabular-nums text-text-primary">
            {row.slot}
          </span>
        </span>
      </td>

      <td className={CELL}>
        {row.node ? (
          <NodeIdentityCell node={row.node} onOpen={(node) => onOpen(node.deviceId)} />
        ) : (
          // A slot with no paired node: named by its beacon's device id, else
          // the registry's, so the operator can go find out who it is.
          <span className="font-mono text-2xs text-text-secondary">
            {swarmRowName(row, slotLabel)}
          </span>
        )}
      </td>

      <td className={CELL}>
        <ConditionsCell row={row} freshness={freshness} />
      </td>
      <td className={CELL}>
        <PrecedenceCell row={row} freshness={freshness} />
      </td>
      <td className={CELL}>
        <BatteryCell row={row} />
      </td>
      <td className={CELL}>
        <RssiCell row={row} freshness={freshness} />
      </td>
      <td className={CELL}>
        <BeaconAgeCell row={row} />
      </td>
      <td className={CELL}>
        {/* The swarm beacon is 20 bytes and carries neither the formation role
            nor the assigned task, so the bus cannot report either one here.
            Rendered as an explained blank rather than omitted, so the column
            means "not reported yet" instead of the operator wondering whether
            the drone has no role. */}
        <UnknownValue title={t("pendingSwarmRuntime")} />
      </td>
      <td className={CELL}>
        <UnknownValue title={t("pendingSwarmRuntime")} />
      </td>

      <td className={CELL}>
        <SwarmFocusToggle deviceId={deviceId} focus={focus} />
      </td>

      <td className={cn(CELL, STICKY_CELL, "text-right")}>
        {row.node ? (
          <SwarmRowActions
            node={row.node}
            laneOptions={laneOptions}
            liveness={row.summary?.liveness ?? "offline"}
            onOpen={onOpen}
          />
        ) : (
          <UnknownValue title={t("notRegistered")} />
        )}
      </td>
    </tr>
  );
}

/**
 * The row's action menu, split out so the hooks it needs are never conditional:
 * a slot with no registered node has no command lane to resolve, and this
 * subtree simply does not mount for it.
 */
function SwarmRowActions({
  node,
  laneOptions,
  liveness,
  onOpen,
}: {
  node: FleetNodeEntry;
  laneOptions: NodeCommandSinkOptions;
  liveness: CommandAgentLiveness;
  onOpen: (deviceId: string) => void;
}) {
  // Resolved every render rather than memoised: it reads LAN credentials
  // imperatively, so recomputing is what keeps the row honest the moment a node
  // is paired or forgotten.
  const reach = describeNodeReach(node, laneOptions);
  const skills = useNodeSkills(node, reach, laneOptions, liveness);
  return (
    <NodeActionsMenu
      node={node}
      skills={skills}
      onOpen={(entry) => onOpen(entry.deviceId)}
    />
  );
}
