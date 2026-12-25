"use client";

/**
 * @module cockpit/RecLegs
 * @description The two legs of a flight recording, each with its own state: the
 * video (recording, waiting for its picture, or not recorded) and the telemetry
 * log. A running log therefore never stands in for a video file that ended.
 *
 * @license GPL-3.0-only
 */

import { Activity, Video, VideoOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { useClockTick } from "@/lib/agent/freshness";
import { useFlightRecordingLegs } from "@/hooks/use-flight-recording";

const VIDEO_KEY = {
  recording: "videoRecording",
  interrupted: "videoInterrupted",
  idle: "videoOff",
} as const;

export function RecLegs({ droneId, words = false }: { droneId: string; words?: boolean }) {
  const t = useTranslations("cockpit.rec");
  useClockTick();
  const { video, telemetry } = useFlightRecordingLegs(droneId);
  const VideoIcon = video === "recording" ? Video : VideoOff;
  const videoText = t(VIDEO_KEY[video]);
  const telemetryText = t(telemetry ? "telemetryRecording" : "telemetryOff");
  return (
    <span className="fs-rec-legs" data-testid="rec-legs" data-words={words || undefined}>
      <span className="fs-rec-leg" data-leg="video" data-state={video} title={videoText}>
        <VideoIcon size={12} aria-hidden="true" />
        <span className={words ? undefined : "sr-only"}>{videoText}</span>
      </span>
      <span className="fs-rec-leg" data-leg="telemetry" data-state={telemetry ? "recording" : "idle"} title={telemetryText}>
        <Activity size={12} aria-hidden="true" />
        <span className={words ? undefined : "sr-only"}>{telemetryText}</span>
      </span>
    </span>
  );
}
