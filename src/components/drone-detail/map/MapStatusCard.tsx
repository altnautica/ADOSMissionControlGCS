"use client";

/**
 * @module drone-detail/map/MapStatusCard
 * @description The Map tab's status card for Navigation's `map_status`:
 * sweep points, area, pose health, compute placement, the compute node the
 * live map streams from (streamed placement), memory against its budget,
 * voxel size, the pose provider and the FC IMU feed. The empty and stale
 * states are explicit; a stale card keeps its last values, marked stale.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import type { NavHealth } from "@/lib/hud/nav-types";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { reading } from "@/lib/reading";
import { specString } from "@/lib/cockpit/spec-strings";
import {
  IMU_FEED_KEY,
  PLACEMENT_KEY,
  PROVIDER_KEY,
  type MapStatusView,
  type MapTone,
} from "@/components/drone-detail/map/map-status-view";
import type { WorldStreamState } from "@/lib/api/reconstruct/world-stream";

/** The compute node's live stream, while the drone has one. */
export interface MapStreamSource {
  /** The node's name, or its device id. */
  node: string;
  state: WorldStreamState;
}

interface MapStatusCardProps {
  view: MapStatusView;
  /** Pose health from the nav feed while fresh, else null. */
  poseHealth: NavHealth | null;
  stream?: MapStreamSource | null;
}

const STREAM_TONE: Record<WorldStreamState, StatTone> = {
  live: "default",
  connecting: "warning",
  unreachable: "warning",
};

const STREAM_KEY = {
  live: "streamLive",
  connecting: "streamConnecting",
  unreachable: "streamUnreachable",
} as const satisfies Record<WorldStreamState, string>;

const HEALTH_TONE: Record<NavHealth, StatTone> = { good: "default", degraded: "warning", lost: "error" };

const TONE: Record<MapTone, StatTone> = { ok: "default", warn: "warning", crit: "error" };

export function MapStatusCard({ view, poseHealth, stream = null }: MapStatusCardProps) {
  const t = useTranslations("hud.mapTab");
  const tq = useTranslations("hud.nav.q");
  const s = view.status;
  const stale = view.state === "stale";
  const hasMemory = s != null && s.memoryUsedMb !== null && s.memoryBudgetMb !== null;

  return (
    <Card
      title={t("status")}
      state={!s ? "empty" : stale ? "stale" : "ready"}
      emptyText={t("noData")}
      trailing={
        stale && (
          <span className="text-2xs text-status-warning" role="status">
            {specString("map.panel.stale", { s: view.ageS ?? 0 })}
          </span>
        )
      }
    >
      {s && (
        <>
          <StatRow label={specString("map.status.sweep_points")} value={s.sweepPoints?.toLocaleString()} />
          <StatRow label={specString("map.status.area")} value={reading(s.areaM2, "m²", 1)} />
          <StatRow
            text
            label={t("health")}
            value={poseHealth ? tq(poseHealth) : t("noPose")}
            tone={poseHealth ? HEALTH_TONE[poseHealth] : "muted"}
          />
          <StatRow
            text
            label={specString("map.status.placement")}
            value={s.placement && specString(PLACEMENT_KEY[s.placement])}
          />
          {stream && (
            <StatRow
              text
              label={t("streamSource")}
              value={
                <span data-stream-state={stream.state}>
                  {t(STREAM_KEY[stream.state], { node: stream.node })}
                </span>
              }
              tone={STREAM_TONE[stream.state]}
            />
          )}
          <StatRow
            label={specString("map.status.memory")}
            value={
              hasMemory && (
                <span data-tone={view.memoryTone}>
                  {t("memoryValue", { used: Math.round(s.memoryUsedMb!), budget: Math.round(s.memoryBudgetMb!) })}
                </span>
              )
            }
            tone={TONE[view.memoryTone]}
          />
          {view.memoryFraction !== null && (
            <Meter
              bare
              className="pb-1"
              label={specString("map.status.memory")}
              value={view.memoryFraction * 100}
              stale={stale}
            />
          )}
          <StatRow
            label={specString("map.status.voxel_size")}
            value={s.voxelM === null ? null : reading(s.voxelM * 100, "cm")}
          />
          <StatRow
            text
            label={specString("map.status.pose_provider")}
            value={s.poseProvider && specString(PROVIDER_KEY[s.poseProvider])}
          />
          {s.imuFeed && (
            <StatRow
              text
              label={specString("map.status.imu_feed")}
              value={
                <span data-tone={view.imuTone}>
                  {specString(IMU_FEED_KEY[s.imuFeed.state])}
                  {s.imuFeed.rateHz !== null ? ` · ${Math.round(s.imuFeed.rateHz)} Hz` : ""}
                </span>
              }
              tone={TONE[view.imuTone]}
            />
          )}
        </>
      )}
    </Card>
  );
}
