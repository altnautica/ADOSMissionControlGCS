"use client";

/**
 * @module command/swarm-view/SwarmView
 * @description The fleet-wide Swarm board — the Dashboard's fourth view mode.
 *
 * The grid answers "how is this node doing?", the nodes board answers "how is
 * each node doing?". This board answers the only question that scales to
 * twenty-four aircraft: "which ones need me?" Bands stack summary → exception
 * → detail, and a quiet fleet renders no chips at all: twenty healthy slots
 * must visually disappear, because a dashboard full of green is as hard to
 * read as one full of red.
 *
 * The shell owns five things and nothing else:
 *   1. the beacon rows, read once from `swarm-beacon-store`;
 *   2. the slot -> node join, so no band re-derives it and no two bands can
 *      disagree about which aircraft sits in which slot;
 *   3. the slot selection; fleet-wide actions take the part of it the active
 *      severity chip shows;
 *   4. the severity chip currently narrowing the board;
 *   5. the drones in focus, which the table and the video rail share.
 *
 * When the ground station feeding the board stops answering, a banner says so
 * once for the whole fleet, and silent slots read `unknown` rather than
 * `noBeacon` — a GCS-side link fault must not look like every aircraft lost.
 *
 * Every band derives everything else itself from those inputs. Prop contract
 * is identical to `CommandFleetOverview` and `NodesView`, so the switcher in
 * `app/page.tsx` treats all four views the same way.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { useNodeCommandLane } from "@/components/command/nodes-view/use-node-command-lane";
import { useClockTick } from "@/lib/agent/freshness";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useClockStore } from "@/stores/clock-store";
import {
  useSwarmBeaconStore,
  selectSwarmRows,
  selectSwarmFleetSlots,
} from "@/stores/swarm-beacon-store";
import { useFleetMembersWatch } from "@/stores/ground-station/fleet-members-store";
import { SwarmSeverityStrip } from "./SwarmSeverityStrip";
import { SwarmActionBar } from "./SwarmActionBar";
import { SwarmBoardTable } from "./SwarmBoardTable";
import { SwarmFleetMap } from "./SwarmFleetMap";
import { SwarmVideoRail } from "./SwarmVideoRail";
import { useSwarmFocus } from "./use-swarm-focus";
import { swarmSourceSilent, type SwarmSeverityId } from "./swarm-rows";

export interface SwarmViewProps {
  fleetNodes: FleetNodeEntry[];
  /** Opens a node's detail panel. Takes the agent device id, as the grid does. */
  onOpenAgent: (deviceId: string) => void;
  /** Opens the shared add-a-node dialog. */
  onOpenPairing: () => void;
}

export function SwarmView({
  fleetNodes,
  onOpenAgent,
  onOpenPairing,
}: SwarmViewProps) {
  const t = useTranslations("swarmView");
  const laneOptions = useNodeCommandLane();

  const rows = useSwarmBeaconStore(selectSwarmRows);
  const fleetSlots = useSwarmBeaconStore(selectSwarmFleetSlots);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [activeFilter, setActiveFilter] = useState<SwarmSeverityId | null>(null);
  const focus = useSwarmFocus();
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  // A ground station counts: its picture is the drone it receives.
  const connected =
    fleetNodes.find(
      (node) =>
        node.deviceId === attachedDeviceId &&
        (node.profile === "drone" || node.profile === "ground-station"),
    ) ?? null;
  useFleetMembersWatch();
  const lastAnswerMs = useSwarmBeaconStore((s) => s.lastUpdatedMs);
  useClockTick();
  const now = useClockStore((s) => s.now);
  const sourceSilent = swarmSourceSilent(lastAnswerMs, now);

  // Slot -> node. The registry is the slot table (who the fleet has ISSUED a
  // slot to); beacons fill in who is currently HEARD. A slot present in one
  // and not the other is exactly the exception this board exists to show —
  // a registered-and-silent slot renders with `node` (once paired) and
  // `beacon: null`; a beaconing-but-unregistered slot renders with `node`
  // (once paired) and no registry entry. Resolve the registry first so a
  // silent registered slot still gets a node; a beacon slot the registry
  // does not already name fills in whatever the registry left unset.
  const nodesBySlot = useMemo(() => {
    const byDeviceId = new Map(fleetNodes.map((node) => [node.deviceId, node]));
    const out = new Map<number, FleetNodeEntry>();
    for (const slot of fleetSlots) {
      const node = slot.deviceId ? byDeviceId.get(slot.deviceId) : undefined;
      if (node) out.set(slot.slot, node);
    }
    for (const row of rows) {
      if (out.has(row.slot)) continue;
      const node = row.deviceId ? byDeviceId.get(row.deviceId) : undefined;
      if (node) out.set(row.slot, node);
    }
    return out;
  }, [fleetNodes, fleetSlots, rows]);

  function toggleSlot(slot: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(slot)) next.delete(slot);
      else next.add(slot);
      return next;
    });
  }

  // Header-checkbox and marquee semantics differ: the header adds or removes
  // exactly the slots it was handed, leaving a selection made elsewhere alone;
  // a marquee drag REPLACES the selection, which is what a drag means.
  function toggleAll(slots: readonly number[], selectAll: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const slot of slots) {
        if (selectAll) next.add(slot);
        else next.delete(slot);
      }
      return next;
    });
  }

  // A fleet with registered slots and zero beacons is a total-loss
  // condition, not an empty fleet — it must render a board of `noBeacon`
  // rows, the single most important thing this board can say, rather than
  // the "pair a drone" card.
  if (rows.length === 0 && fleetSlots.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto">
        <Page variant="wide" title={t("title")} help={t("subtitle")}>
          <div className="m-auto py-10 text-center">
            <p className="text-ui font-medium text-text-primary">{t("empty.title")}</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-text-tertiary">{t("empty.body")}</p>
            <Button variant="secondary" className="mt-3" onClick={onOpenPairing}>
              {t("empty.action")}
            </Button>
          </div>
        </Page>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <Page variant="wide" title={t("title")} help={t("subtitle")}>
        {sourceSilent && lastAnswerMs !== null && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-status-warning/10 px-3 py-2"
          >
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-status-warning" />
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium text-text-primary">
                {t("gsSilent.title")}
              </span>
              <span className="text-2xs text-text-secondary">
                {t("gsSilent.body", {
                  seconds: Math.round((now - lastAnswerMs) / 1000),
                })}
              </span>
            </div>
          </div>
        )}

        <SwarmSeverityStrip
          rows={rows}
          nodesBySlot={nodesBySlot}
          active={activeFilter}
          onToggle={(id) =>
            setActiveFilter((prev) => (prev === id ? null : id))
          }
        />

        <SwarmActionBar
          rows={rows}
          nodesBySlot={nodesBySlot}
          selectedSlots={selected}
          activeFilter={activeFilter}
          laneOptions={laneOptions}
          onClear={() => setSelected(new Set())}
        />

        {/* The slot table needs 1120 px for its state columns, so the map sits
            beside it only where both fit; elsewhere it goes below instead of
            hiding columns. */}
        <div
          data-testid="swarm-board-layout"
          className="flex flex-col gap-3 @min-[1540px]:flex-row"
        >
          <div className="min-w-0 flex-1">
            <SwarmBoardTable
              rows={rows}
              nodesBySlot={nodesBySlot}
              selected={selected}
              onToggleSlot={toggleSlot}
              onToggleAll={toggleAll}
              onOpenAgent={onOpenAgent}
              laneOptions={laneOptions}
              activeFilter={activeFilter}
              focus={focus}
            />
          </div>

          <SwarmFleetMap
            rows={rows}
            nodesBySlot={nodesBySlot}
            selected={selected}
            activeFilter={activeFilter}
            onSelectSlots={(slots) => setSelected(new Set(slots))}
          />
        </div>

        <SwarmVideoRail
          rows={rows}
          nodesBySlot={nodesBySlot}
          connected={connected}
          onOpenAgent={onOpenAgent}
          focus={focus}
        />
      </Page>
    </div>
  );
}
