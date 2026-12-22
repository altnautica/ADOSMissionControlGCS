/**
 * @module ReplayPlaybackBar
 * @description Transport controls for flight replay: play/pause, step, scrubber, speed, time display.
 * Subscribes to telemetry-player state. No props needed.
 * @license GPL-3.0-only
 */
"use client";

import { useTranslations } from "next-intl";
import { useState, useEffect, useCallback } from "react";
import {
  play, pause, resume, seek, setSpeed,
  getPlaybackState, onPlaybackChange,
  type PlaybackStatus, type PlaybackSpeed,
} from "@/lib/telemetry-player";
import {
  Play, Pause, SkipBack, SkipForward, ChevronLeft, ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { CHART_ERROR, CHART_WARNING, SERIES_COLORS } from "@/lib/theme/chart-palette";
import type { FlightEvent } from "@/lib/types";
import { formatErrorMessage } from "@/lib/utils";
import { useFindingText } from "./use-finding-text";

const SPEED_OPTIONS = [
  { value: "0.25", label: "0.25x" },
  { value: "0.5", label: "0.5x" },
  { value: "1", label: "1x" },
  { value: "2", label: "2x" },
  { value: "4", label: "4x" },
  { value: "8", label: "8x" },
];

const STEP_MS = 5000; // 5 second step

const eventColor: Record<FlightEvent["severity"], string> = {
  info: SERIES_COLORS[0],
  warning: CHART_WARNING,
  error: CHART_ERROR,
};

function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

interface ReplayPlaybackBarProps {
  events?: FlightEvent[];
}

export function ReplayPlaybackBar({ events = [] }: ReplayPlaybackBarProps = {}) {
  const tq = useTranslations("history.replayPlaybackBar");
  const findings = useFindingText();
  const [status, setStatus] = useState<PlaybackStatus>(getPlaybackState());
  // Play, resume and seek refuse (throw) while a vehicle is connected or no
  // recording is loaded; the refusal is shown in the bar.
  const [error, setError] = useState<string | null>(null);
  const run = useCallback((action: () => void) => {
    try {
      action();
      setError(null);
    } catch (err) {
      setError(formatErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    const unsub = onPlaybackChange(setStatus);
    return unsub;
  }, []);

  // Update display at 4Hz for smooth scrubber
  useEffect(() => {
    if (status.state !== "playing") return;
    const timer = setInterval(() => {
      setStatus(getPlaybackState());
    }, 250);
    return () => clearInterval(timer);
  }, [status.state]);

  const handlePlayPause = useCallback(() => {
    if (status.state === "playing") run(pause);
    else if (status.state === "paused") run(resume);
    else run(play);
  }, [status.state, run]);

  const handleSkipStart = useCallback(() => run(() => seek(0)), [run]);
  const handleSkipEnd = useCallback(() => run(() => seek(status.totalDurationMs)), [status.totalDurationMs, run]);
  const handleStepBack = useCallback(
    () => run(() => seek(Math.max(0, status.currentTimeMs - STEP_MS))),
    [status.currentTimeMs, run],
  );
  const handleStepForward = useCallback(
    () => run(() => seek(Math.min(status.totalDurationMs, status.currentTimeMs + STEP_MS))),
    [status.currentTimeMs, status.totalDurationMs, run],
  );

  const handleSpeedChange = useCallback((value: string) => {
    setSpeed(Number(value) as PlaybackSpeed);
  }, []);

  const timeText = `${formatTime(status.currentTimeMs)} / ${formatTime(status.totalDurationMs)}`;

  const isPlaying = status.state === "playing";

  return (
    <div className="flex items-center gap-3 border-t border-border-default bg-bg-secondary px-3 py-1.5">
      <div className="flex items-center gap-0.5">
        <Button variant="ghost" size="icon" icon={<SkipBack size={14} />} onClick={handleSkipStart} aria-label={tq("skipToStart")} title={tq("skipToStart")} />
        <Button variant="ghost" size="icon" icon={<ChevronLeft size={14} />} onClick={handleStepBack} aria-label={tq("stepBack5s")} title={tq("stepBack5s")} />
        <Button
          size="icon"
          icon={isPlaying ? <Pause size={16} /> : <Play size={16} />}
          onClick={handlePlayPause}
          aria-label={tq(isPlaying ? "pause" : "play")}
          title={tq(isPlaying ? "pause" : "play")}
        />
        <Button variant="ghost" size="icon" icon={<ChevronRight size={14} />} onClick={handleStepForward} aria-label={tq("stepForward5s")} title={tq("stepForward5s")} />
        <Button variant="ghost" size="icon" icon={<SkipForward size={14} />} onClick={handleSkipEnd} aria-label={tq("skipToEnd")} title={tq("skipToEnd")} />
      </div>

      <div className="flex-1 relative">
        {/* Event ticks (above the range track) */}
        {status.totalDurationMs > 0 && events.length > 0 && (
          <div className="absolute top-0 left-0 right-0 z-10 h-2 pointer-events-none">
            {events.map((e, i) => {
              const pct = (e.t / status.totalDurationMs) * 100;
              if (pct < 0 || pct > 100) return null;
              const name = `${findings.event(e)} @ ${formatTime(e.t)}`;
              return (
                <button
                  key={`${e.type}-${i}`}
                  type="button"
                  className="absolute top-0 w-[3px] h-2 -translate-x-1/2 cursor-pointer pointer-events-auto rounded-sm"
                  style={{ left: `${pct}%`, backgroundColor: eventColor[e.severity] }}
                  aria-label={name}
                  title={name}
                  onClick={() => run(() => seek(e.t))}
                />
              );
            })}
          </div>
        )}
        <Slider
          label={tq("position")}
          valueText={timeText}
          value={status.currentTimeMs}
          min={0}
          max={Math.max(1, status.totalDurationMs)}
          step={100}
          onChange={(ms) => run(() => seek(ms))}
        />
      </div>

      {/* Time display */}
      <span className="shrink-0 text-xs font-mono text-text-secondary tabular-nums">{timeText}</span>

      {error && (
        <span role="alert" className="text-2xs text-status-error max-w-[16rem] truncate" title={error}>
          {error}
        </span>
      )}

      {/* Speed selector */}
      <Select
        ariaLabel={tq("speed")}
        value={String(status.playbackSpeed)}
        onChange={handleSpeedChange}
        options={SPEED_OPTIONS}
      />
    </div>
  );
}
