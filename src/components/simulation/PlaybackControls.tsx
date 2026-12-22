/**
 * @module PlaybackControls
 * @description Transport bar for simulation playback: play/pause, step, scrubber, speed selector.
 * @license GPL-3.0-only
 */

"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSimulationStore } from "@/stores/simulation-store";
import { Button } from "@/components/ui/button";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Tooltip } from "@/components/ui/tooltip";
import { useThrottledElapsed } from "@/hooks/use-throttled-elapsed";
import { formatEta } from "@/lib/simulation-utils";
import { PLAYBACK_SPEEDS } from "@/lib/sim-clock";
import type { Waypoint } from "@/lib/types";

const SPEED_OPTIONS = PLAYBACK_SPEEDS.map((s) => ({
  value: String(s),
  label: `${s}×`,
}));

function TransportButton({
  label,
  icon,
  onClick,
  disabled,
  primary = false,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled: boolean;
  primary?: boolean;
}) {
  return (
    <Tooltip content={label} position="top">
      <Button
        variant={primary ? "primary" : "ghost"}
        size="icon"
        icon={icon}
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
      />
    </Tooltip>
  );
}

interface PlaybackControlsProps {
  waypoints: Waypoint[];
  totalDuration: number;
}

export function PlaybackControls({ waypoints, totalDuration }: PlaybackControlsProps) {
  const t = useTranslations("simulate");
  const playing = useSimulationStore((s) => s.playbackState === "playing");
  const playbackSpeed = useSimulationStore((s) => s.playbackSpeed);
  const elapsed = useThrottledElapsed();
  const play = useSimulationStore((s) => s.play);
  const pause = useSimulationStore((s) => s.pause);
  const seekToStart = useSimulationStore((s) => s.seekToStart);
  const seek = useSimulationStore((s) => s.seek);
  const stepForward = useSimulationStore((s) => s.stepForward);
  const stepBack = useSimulationStore((s) => s.stepBack);
  const setSpeed = useSimulationStore((s) => s.setSpeed);

  const disabled = waypoints.length < 2;
  const timeText = `${formatEta(elapsed)} / ${formatEta(totalDuration)}`;

  return (
    <FloatingPanel
      docked
      padded={false}
      className="flex max-w-full min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-2 py-1.5"
    >
      <div className="flex items-center gap-0.5">
        {/* Seeks to the start without stopping playback. */}
        <TransportButton label={t("skipToStart")} icon={<SkipBack size={14} />} onClick={seekToStart} disabled={disabled} />
        <TransportButton label={t("stepBackLeft")} icon={<ChevronLeft size={14} />} onClick={stepBack} disabled={disabled} />
        <TransportButton
          primary
          label={t("playPauseSpace")}
          icon={playing ? <Pause size={16} /> : <Play size={16} />}
          onClick={playing ? pause : play}
          disabled={disabled}
        />
        <TransportButton label={t("stepForwardRight")} icon={<ChevronRight size={14} />} onClick={stepForward} disabled={disabled} />
        <TransportButton label={t("skipToEndEnd")} icon={<SkipForward size={14} />} onClick={() => seek(totalDuration)} disabled={disabled} />
      </div>

      <span className="font-mono text-xs text-text-primary tabular-nums">{timeText}</span>

      <div className="w-44 min-w-16 shrink">
        <Slider
          label={t("scrubber")}
          valueText={timeText}
          value={elapsed}
          min={0}
          max={totalDuration || 1}
          step={Math.max(0.1, totalDuration / 1000)}
          onChange={seek}
          disabled={disabled}
        />
      </div>

      <div className="w-16 shrink-0">
        <Select
          ariaLabel={t("playbackSpeed")}
          compact
          value={String(playbackSpeed)}
          onChange={(v) => setSpeed(Number(v))}
          disabled={disabled}
          options={SPEED_OPTIONS}
        />
      </div>
    </FloatingPanel>
  );
}
