"use client";

/**
 * @module command/nodes-view/NodesView
 * @description The fleet-operations board — the Dashboard's third view mode.
 *
 * The card grid answers "how is each node doing?" one node at a time. This
 * board answers the fleet-wide question instead: one dense live row per node,
 * ordered live → stale → offline, with the controls that change a node's state
 * in the row itself rather than three clicks into its detail panel, and a
 * selection that applies one change across many.
 *
 * Rows are the membership list joined to the same per-node telemetry projection
 * the grid consumes, so liveness, radio and battery are derived once and read
 * identically on both surfaces.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import { Page } from "@/components/ui/page";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { useCommandAgentFleet } from "@/hooks/use-command-agent-fleet";
import { joinNodeRows, nodeMatchesQuery } from "@/lib/nodes/node-rows";
import { buildNodeTree } from "@/lib/nodes/node-tree";
import { describeNodeReach } from "@/lib/nodes/node-reach";
import { cn } from "@/lib/utils";
import { STICKY_CELL } from "./cell-primitives";
import { NodeBoardRow } from "./NodeBoardRow";
import { useNodeCommandLane } from "./use-node-command-lane";
import { BulkActionBar } from "./BulkActionBar";
import {
  NodesHeader,
  REACH_FILTERS,
  matchesReachFilter,
  type ReachFilter,
} from "./NodesHeader";
import { useBulkSkillDispatch } from "./bulk-dispatch";
import { FleetActionConfirm } from "./FleetActionConfirm";
import { MeshReachPanel } from "./MeshReachPanel";

const HEAD_CELL =
  "px-1.5 py-2 text-left text-2xs font-semibold whitespace-nowrap text-text-tertiary";

/** Column order, as translation keys. Each maps to one cell in the row. */
const COLUMNS = [
  "columnNode",
  "columnBattery",
  "columnMode",
  "columnReach",
  "columnLink",
  "columnRelay",
  "columnLastSeen",
  "columnActions",
] as const;

export interface NodesViewProps {
  fleetNodes: FleetNodeEntry[];
  /** Opens a node's detail panel. Takes the agent device id, as the grid does. */
  onOpenAgent: (deviceId: string) => void;
  /** Opens the shared add-a-node dialog. */
  onOpenPairing: () => void;
}

export function NodesView({
  fleetNodes,
  onOpenAgent,
  onOpenPairing,
}: NodesViewProps) {
  const t = useTranslations("nodesView");
  const laneOptions = useNodeCommandLane();
  const dispatch = useBulkSkillDispatch(laneOptions);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ReachFilter>("all");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirmingReturnAll, setConfirmingReturnAll] = useState(false);

  // The same projection the grid consumes. It carries its own 1 Hz tick, so
  // liveness and the age labels below re-derive every second.
  const summaries = useCommandAgentFleet(fleetNodes);
  const rows = useMemo(
    () => joinNodeRows(fleetNodes, summaries),
    [fleetNodes, summaries],
  );

  // Reach drives both the filter chips and their counts, so a chip's number is
  // the number of rows it will actually show.
  const reachKinds = useMemo(
    () =>
      new Map(
        rows.map((row) => [
          row.node._id,
          describeNodeReach(row.node, laneOptions).kind,
        ]),
      ),
    [rows, laneOptions],
  );

  const searched = useMemo(
    () => rows.filter((row) => nodeMatchesQuery(row.node, query)),
    [rows, query],
  );

  const counts = useMemo(() => {
    const out = Object.fromEntries(
      REACH_FILTERS.map((id) => [id, 0]),
    ) as Record<ReachFilter, number>;
    for (const row of searched) {
      out.all += 1;
      const kind = reachKinds.get(row.node._id);
      if (kind) out[kind] += 1;
    }
    return out;
  }, [searched, reachKinds]);

  const visible = useMemo(
    () =>
      searched.filter((row) => {
        const kind = reachKinds.get(row.node._id);
        return kind ? matchesReachFilter(filter, kind) : filter === "all";
      }),
    [searched, filter, reachKinds],
  );

  // Selection survives filtering, but only the rows on screen can be acted on —
  // a bulk command must never reach a node the operator cannot currently see.
  const selectedRows = useMemo(
    () => visible.filter((row) => selected.has(row.node._id)),
    [visible, selected],
  );

  const allVisibleSelected =
    visible.length > 0 && selectedRows.length === visible.length;

  // Nest the visible rows into the reach hierarchy: a drone reached only through
  // a ground node's WFB relay renders indented under that ground node. A pure
  // projection over reach-path — same rows, re-sequenced with a depth.
  const tree = useMemo(() => buildNodeTree(visible), [visible]);

  function toggleRow(nodeId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelected((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        for (const row of visible) next.delete(row.node._id);
        return next;
      }
      const next = new Set(prev);
      for (const row of visible) next.add(row.node._id);
      return next;
    });
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <Page variant="wide" title={t("title")} help={t("subtitle")}>
        <NodesHeader
          query={query}
          onQueryChange={setQuery}
          filter={filter}
          onFilterChange={setFilter}
          counts={counts}
          onReturnAll={() => setConfirmingReturnAll(true)}
          onAddNode={onOpenPairing}
        />

        <BulkActionBar
          selectedRows={selectedRows}
          laneOptions={laneOptions}
          onClear={() => setSelected(new Set())}
        />

        {visible.length === 0 ? (
          <p className="mt-10 text-center text-xs text-text-tertiary">
            {t("noMatches")}
          </p>
        ) : (
          // The table needs 1040 px for its columns, so the graph sits beside it
          // only where both fit and is otherwise a full-width panel below. Where
          // the table itself scrolls, its last column (the actions) stays in view.
          <div className="flex flex-col gap-3 @min-[1400px]:flex-row">
            <div className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-border-default bg-bg-secondary">
              <table className="w-full min-w-[1040px] border-collapse text-xs [&_:is(th,td):nth-last-child(2)]:pr-4!">
                <caption className="sr-only">{t("tableCaption")}</caption>
                <thead>
                  <tr className="border-b border-border-default">
                    <th scope="col" className={HEAD_CELL}>
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        disabled={visible.length === 0}
                        aria-label={t("selectAll")}
                        className="accent-[var(--alt-accent-primary)]"
                      />
                    </th>
                    {COLUMNS.map((column) => (
                      <th
                        key={column}
                        scope="col"
                        className={cn(HEAD_CELL, column === "columnActions" && STICKY_CELL)}
                      >
                        {t(column)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tree.map(({ row, depth }) => (
                    <NodeBoardRow
                      key={row.node._id}
                      row={row}
                      depth={depth}
                      laneOptions={laneOptions}
                      selected={selected.has(row.node._id)}
                      onToggleSelected={() => toggleRow(row.node._id)}
                      onOpen={(node) => onOpenAgent(node.deviceId)}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <MeshReachPanel rows={visible} laneOptions={laneOptions} />
          </div>
        )}

      </Page>

      {confirmingReturnAll && (
        <FleetActionConfirm
          rows={rows}
          laneOptions={laneOptions}
          onDone={() => setConfirmingReturnAll(false)}
          onRun={(skill, targets) => void dispatch(skill, targets.map((row) => row.node))}
        />
      )}
    </div>
  );
}
