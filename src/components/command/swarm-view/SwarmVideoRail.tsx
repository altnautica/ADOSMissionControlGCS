"use client";

/**
 * @module command/swarm-view/SwarmVideoRail
 * @description Band five, and deliberately the smallest: this is a state board
 * first and a video wall second.
 *
 * The pane is `VideoFeedCard`, unchanged: the same singleton WebRTC surface the
 * Fly view drives, showing the drone this session is connected to. The rail
 * does not open a second set of per-drone sessions beside the fleet grid's. The
 * strip below carries each slot's state, its Focus and the way to open it.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Expand, Video } from "lucide-react";

import { cn } from "@/lib/utils";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { formatCommandAge } from "@/hooks/use-command-agent-fleet";
import { StatusDot } from "@/components/ui/status-dot";
import { VideoFeedCard } from "@/components/command/shared/VideoFeedCard";
import type { SwarmBeaconRow } from "@/stores/swarm-beacon-store";
import { SwarmFocusToggle } from "./SwarmFocusToggle";
import {
  SWARM_SEVERITY_LEVEL,
  SWARM_SEVERITY_SHAPE,
  swarmRowDeviceId,
  swarmRowName,
  type SwarmSlotRow,
} from "./swarm-rows";
import type { SwarmFocus } from "./use-swarm-focus";
import { useSwarmSlotRows } from "./use-swarm-slot-rows";

export interface SwarmVideoRailProps {
  rows: readonly SwarmBeaconRow[];
  nodesBySlot: ReadonlyMap<number, FleetNodeEntry>;
  /** The drone, or the ground station relaying one, this session is connected to. */
  connected: FleetNodeEntry | null;
  onOpenAgent: (deviceId: string) => void;
  /** The drones in focus, shared with the table. */
  focus: SwarmFocus;
}

export function SwarmVideoRail({ rows, nodesBySlot, connected, onOpenAgent, focus }: SwarmVideoRailProps) {
  const t = useTranslations("swarmView.video");
  const slotRows = useSwarmSlotRows(rows, nodesBySlot);

  return (
    <section className="rounded-lg border border-border-default bg-bg-secondary">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2">
        <div className="flex items-center gap-1.5 text-ui font-medium text-text-primary">
          <Video size={13} className="text-text-tertiary" />
          {t("title")}
        </div>
        <span className="text-2xs text-text-tertiary">{t("inFocus", { count: focus.held.size })}</span>
      </div>

      <div className="p-3">
        {connected ? (
          <>
            {/* Height-clamped on purpose: this is a state board first and a video
                wall second. The width follows the picture's shape, so the clamp
                never cuts the picture. */}
            <div className="mx-auto aspect-video h-[300px] max-w-full overflow-hidden rounded-md">
              <VideoFeedCard
                droneId={connected._id}
                downlink={connected.profile === "ground-station"}
                chrome="bare"
              />
            </div>
            <p className="mt-1 text-2xs text-text-tertiary">{t("showingConnected")}</p>
          </>
        ) : (
          <p className="py-6 text-center text-xs text-text-tertiary">{t("openADrone")}</p>
        )}

        {slotRows.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {slotRows.map((row) => (
              <SwarmThumbnailTile key={row.slot} row={row} focus={focus} onOpenAgent={onOpenAgent} openLabel={t("open")} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * One slot's tile. The chrome is the fleet grid's: same rounded card, same
 * liveness dot, same `opacity-0 group-hover:opacity-100` action reveal.
 */
function SwarmThumbnailTile({
  row,
  focus,
  onOpenAgent,
  openLabel,
}: {
  row: SwarmSlotRow;
  focus: SwarmFocus;
  onOpenAgent: (deviceId: string) => void;
  openLabel: string;
}) {
  const deviceId = swarmRowDeviceId(row);
  const inFocus = deviceId !== null && focus.held.has(deviceId);
  const name = swarmRowName(row, `#${row.slot}`);

  return (
    <article
      className={cn(
        "group relative w-[170px] shrink-0 overflow-hidden rounded-lg border bg-bg-primary transition-colors",
        inFocus
          ? "border-accent-primary"
          : "border-border-default hover:border-accent-primary/50",
        row.beacon ? "" : "opacity-60",
      )}
    >
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <StatusDot
          status={SWARM_SEVERITY_LEVEL[row.severity]}
          shape={SWARM_SEVERITY_SHAPE[row.severity]}
          size="xs"
          label={name}
        />
        <span className="min-w-0 flex-1 truncate text-2xs text-text-primary">
          {name}
        </span>
        <span className="font-mono text-2xs tabular-nums text-text-tertiary">
          {row.slot}
        </span>
      </div>

      <div className="flex items-center justify-between border-t border-border-default px-2 py-1">
        <span className="font-mono text-2xs text-text-tertiary">
          {formatCommandAge(row.summary?.lastSeen ?? null)}
        </span>

        <div className="flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
          <SwarmFocusToggle deviceId={deviceId} focus={focus} />
          <button
            type="button"
            onClick={() => deviceId && onOpenAgent(deviceId)}
            disabled={deviceId === null}
            title={openLabel}
            className="rounded bg-accent-primary p-1 text-bg-primary hover:opacity-90 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
          >
            <Expand size={12} />
            <span className="sr-only">{openLabel}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
