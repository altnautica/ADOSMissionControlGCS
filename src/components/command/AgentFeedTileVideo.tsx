"use client";

/**
 * @module AgentFeedTileVideo
 * @description A wall tile's live picture. A drone reached through a ground
 * station plays the station's stream for it; a node paired with this browser
 * plays from its own address. Either one reports its figures to the wall.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { FleetMemberVideo } from "@/components/video/FleetMemberVideo";
import { DetectionOverlay } from "@/components/vision/DetectionOverlay";
import { useAgentVideoSession } from "@/hooks/use-agent-video-session";
import { usePairedWhepKey } from "@/hooks/use-whep-key";
import { cn } from "@/lib/utils";
import type { PlaybackStats } from "@/lib/video/playback-stats";
import { useFleetFocusLease } from "@/stores/fleet-focus-store";
import { memberOf, type FleetMemberRef } from "@/stores/ground-station/fleet-members-store";
import { useTickDerived } from "./video-wall/use-tick-derived";
import { useWallPlaybackStore } from "./video-wall/wall-playback-store";

/** The parts of a member the player reads: the table is a new object every
 * poll, and only a changed stream is a reason to render. */
const sameStream = (a: FleetMemberRef | null, b: FleetMemberRef | null) =>
  a?.ctx === b?.ctx &&
  a?.member.video.grid_path === b?.member.video.grid_path &&
  a?.member.video.main_path === b?.member.video.main_path;

/** A line over the foot of the picture. */
function FootNote({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <p
      role="status"
      className={cn(
        "absolute bottom-2 left-1/2 z-20 max-w-[calc(100%-1rem)] -translate-x-1/2 truncate rounded-sm bg-scrim/70 px-1.5 py-0.5 text-2xs",
        tone,
      )}
    >
      {children}
    </p>
  );
}

/** Plays while mounted; the enlarged one in full quality. */
export function StationTileVideo({ deviceId, enlarged }: { deviceId: string; enlarged: boolean }) {
  const t = useTranslations("commandFleet");
  const ref = useTickDerived(() => memberOf(deviceId), sameStream);
  // The enlarged tile asks the station for the full-quality stream and gives it
  // back when it shrinks, scrolls away or unmounts.
  const lease = useFleetFocusLease(deviceId, ref?.ctx, enlarged);
  const onStats = useCallback(
    (stats: PlaybackStats) => useWallPlaybackStore.getState().report(deviceId, stats),
    [deviceId],
  );
  if (!ref) return null;
  const refused = lease?.granted === false;
  return (
    <>
      <FleetMemberVideo
        ctx={ref.ctx}
        member={ref.member}
        focused={enlarged && !refused}
        paused={false}
        onStats={onStats}
      />
      {refused && (
        <FootNote tone="text-status-warning">
          {lease.reason ? t("highQualityRefused", { reason: lease.reason }) : t("highQualityUnavailable")}
        </FootNote>
      )}
    </>
  );
}

/** Plays while mounted. `standIn` shows until there is a picture. */
export function NodeTileVideo({
  deviceId,
  nodeId,
  whepUrl,
  lastIp,
  standIn,
}: {
  deviceId: string;
  nodeId: string;
  whepUrl: string | null;
  lastIp: string | undefined;
  standIn: ReactNode;
}) {
  const t = useTranslations("commandFleet");
  const tVideo = useTranslations("cockpit.video");
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const apiKey = usePairedWhepKey(deviceId, whepUrl, lastIp);
  const { state, error, stats } = useAgentVideoSession({ whepUrl, apiKey, enabled: true, videoEl });
  useEffect(() => useWallPlaybackStore.getState().report(deviceId, stats), [deviceId, stats]);

  const picture = state === "connected" || state === "frozen";
  return (
    <div className={cn("absolute inset-0", picture && "bg-media")}>
      {!picture && standIn}
      <video
        ref={setVideoEl}
        autoPlay
        muted
        playsInline
        className={cn("absolute inset-0 h-full w-full object-cover", !picture && "invisible")}
      />
      {picture && <DetectionOverlay droneId={nodeId} fit="cover" />}
      {state === "connecting" && (
        <FootNote tone="text-on-media">
          <Loader2 size={11} className="mr-1 inline animate-spin" aria-hidden />
          {t("connecting")}
        </FootNote>
      )}
      {state === "failed" && (
        <FootNote tone="text-status-error">
          <span title={error ?? undefined}>{t("videoFailed")}</span>
        </FootNote>
      )}
      {state === "frozen" && <FootNote tone="text-status-error">{tVideo("frozenNoFrames")}</FootNote>}
    </div>
  );
}
