"use client";

/**
 * @module video/FleetMemberVideo
 * @description One drone's live picture through its ground station, with its
 * detection boxes. It plays the drone's always-on stream and, while `focused`,
 * its full-quality stream, swapping without a black frame or a layout shift
 * (`lib/video/tier-swap-player`). It fills its container, takes no focus lease
 * of its own, and closes every connection while `paused` and on unmount. In
 * demo mode it plays the synthetic feed.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CockpitDemoStream, useDemoFeedRoster } from "@/components/cockpit/CockpitDemoStream";
import { DetectionOverlay } from "@/components/vision/DetectionOverlay";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { cn } from "@/lib/utils";
import { fleetWhepUrl } from "@/lib/video/fleet-whep-url";
import type { PlaybackStats } from "@/lib/video/playback-stats";
import { createTierSwapPlayer, type SwapView, type TierSwapPlayer } from "@/lib/video/tier-swap-player";

export interface FleetMemberVideoProps {
  /** The ground station that carries the drone. */
  ctx: RequestContext;
  member: FleetMember;
  /** Show the full-quality stream. */
  focused: boolean;
  /** Play nothing. */
  paused: boolean;
  /** The visible stream's figures, once a second. */
  onStats?: (stats: PlaybackStats) => void;
  className?: string;
}

const NOTHING_PLAYS: SwapView = { feed: null, quality: "grid" };

/** Both videos fill the same box, so a swap moves nothing. */
const LAYER = "absolute inset-0 h-full w-full object-cover";

export function FleetMemberVideo({ ctx, member, focused, paused, onStats, className }: FleetMemberVideoProps) {
  const demo = useDemoMode();
  const droneId = nodeIdForDevice(member.device_id);
  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-media", className)}>
      {!paused &&
        (demo ? (
          <DemoFeed droneId={droneId} />
        ) : (
          <StationFeed
            apiKey={ctx.apiKey}
            grid={fleetWhepUrl(ctx, member.video.grid_path)}
            main={fleetWhepUrl(ctx, member.video.main_path)}
            focused={focused}
            onStats={onStats}
          />
        ))}
      {!paused && <DetectionOverlay droneId={droneId} fit="cover" />}
    </div>
  );
}

function DemoFeed({ droneId }: { droneId: string }) {
  useDemoFeedRoster(droneId, true);
  return <CockpitDemoStream droneId={droneId} caption={false} />;
}

function StationFeed({
  apiKey,
  grid,
  main,
  focused,
  onStats,
}: {
  apiKey: string | null;
  grid: string | null;
  main: string | null;
  focused: boolean;
  onStats?: (stats: PlaybackStats) => void;
}) {
  const t = useTranslations("fleetVideo");
  const firstRef = useRef<HTMLVideoElement>(null);
  const secondRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<TierSwapPlayer | null>(null);
  const [view, setView] = useState(NOTHING_PLAYS);
  const onStatsRef = useRef(onStats);
  useEffect(() => {
    onStatsRef.current = onStats;
  });

  useEffect(() => {
    if (!firstRef.current || !secondRef.current) return;
    const player = createTierSwapPlayer({
      elements: [firstRef.current, secondRef.current],
      apiKey,
      onView: setView,
      onStats: (stats) => onStatsRef.current?.(stats),
    });
    playerRef.current = player;
    return () => {
      playerRef.current = null;
      player.stop();
      setView(NOTHING_PLAYS);
    };
  }, [apiKey]);

  // Declared after the effect that makes the player, so a new one is told at
  // once what to play.
  useEffect(() => {
    playerRef.current?.update({ grid, main, focused });
  }, [apiKey, grid, main, focused]);

  const picture = view.feed === "live" || view.feed === "frozen";
  return (
    <>
      {/* The player sets which of the two is visible, in the same frame the new
          picture arrives in; a render would come later. */}
      <video ref={firstRef} autoPlay muted playsInline aria-hidden className={LAYER} />
      <video ref={secondRef} autoPlay muted playsInline aria-hidden className={LAYER} />
      {!picture && (
        <p role="status" className="absolute inset-0 flex items-center justify-center text-xs text-text-tertiary">
          {t(view.feed === "connecting" ? "connecting" : "noVideo")}
        </p>
      )}
      {picture && (view.feed === "frozen" || view.quality === "unavailable") && (
        <p
          role="status"
          className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-scrim/70 px-1.5 py-0.5 text-2xs text-status-warning"
        >
          {t(view.feed === "frozen" ? "frozen" : "mainUnavailable")}
        </p>
      )}
    </>
  );
}
