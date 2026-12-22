"use client";

/**
 * @module command/shared/VideoStatsStrip
 * @description The bottom strip over a live picture: frame rate, latency with
 * its breakdown popover, resolution, codec, bitrate and packet loss. The
 * latency colour follows the largest leg, so an unhealthy air leg cannot hide
 * behind a healthy link leg.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useVideoStore } from "@/stores/video-store";
import { VideoLatencyBreakdown } from "./VideoLatencyBreakdown";

function latencyClass(worstMs: number): string {
  if (worstMs === 0) return "text-text-tertiary";
  if (worstMs < 100) return "text-status-success";
  if (worstMs < 300) return "text-status-warning";
  if (worstMs < 600) return "text-status-serious";
  return "text-status-error";
}

/** A positive latency leg in whole milliseconds, or null when unmeasured. */
function leg(ms: number | null | undefined): number | null {
  return ms != null && ms > 0 ? Math.round(ms) : null;
}

export function VideoStatsStrip() {
  const t = useTranslations("command.videoFeedCard");
  const fps = useVideoStore((s) => s.fps);
  const link = useVideoStore((s) => leg(s.latencyMs));
  const air = useVideoStore((s) => leg(s.latency.airLatencyMs));
  const glassToGlass = useVideoStore((s) => leg(s.latency.trueG2GMs));
  const resolution = useVideoStore((s) => s.resolution);
  const codec = useVideoStore((s) => s.codec);
  const bitrateKbps = useVideoStore((s) => s.bitrateKbps);
  const packetsLost = useVideoStore((s) => s.packetsLost);
  const colour = latencyClass(Math.max(link ?? 0, air ?? 0, glassToGlass ?? 0));

  return (
    <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 bg-scrim/60 px-2 py-1 font-mono text-2xs text-text-secondary backdrop-blur-sm">
      <span>{t("frameRate", { fps: fps !== null && fps > 0 ? fps : "--" })}</span>
      <VideoLatencyBreakdown
        className={cn(
          "-mx-1 inline-flex items-center gap-1.5 rounded-sm px-1 transition-colors hover:bg-on-media/5",
          colour,
        )}
      >
        <span>{link !== null ? t("latencyLink", { ms: link }) : t("latencyLinkUnknown")}</span>
        {air !== null && <span>· {t("latencyAir", { ms: air })}</span>}
        {glassToGlass !== null && <span>· {t("latencyGlass", { ms: glassToGlass })}</span>}
      </VideoLatencyBreakdown>
      <span>{resolution || "--\u00D7--"}</span>
      {codec && <span className="text-text-tertiary">{codec}</span>}
      {bitrateKbps > 0 && (
        <span className="text-text-tertiary">
          {bitrateKbps >= 1000 ? `${(bitrateKbps / 1000).toFixed(1)} Mbps` : `${bitrateKbps} kbps`}
        </span>
      )}
      {packetsLost > 0 && (
        <span className="text-status-serious">{t("packetsLost", { count: packetsLost })}</span>
      )}
    </div>
  );
}
