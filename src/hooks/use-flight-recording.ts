"use client";

/**
 * @module hooks/use-flight-recording
 * @description One "flight recording" control that captures the video stream and
 * the telemetry log together. The cockpit surfaces a single REC button backed by
 * this hook instead of the two independent recorders.
 *
 * Telemetry uses the PER-DRONE recorder slot (`startRecordingFor`/
 * `recordFrameFor`/`stopRecordingFor`) — the one the telemetry bridge actually
 * feeds. That slot may already be running because of the connect/arm auto-record
 * settings; in that case the REC button leaves it to the auto lifecycle and only
 * drives the video. When auto-record is off, the button starts a per-drone
 * telemetry recording itself and downloads it as CSV on stop. Video is
 * opportunistic: recorded when a live stream is present, so an FC-only drone
 * yields a telemetry-only flight recording, and the button says so. Anything
 * asked for that did not start is reported. A video session that ends saves its
 * file and the next one starts another, so the two legs are reported apart
 * (`useFlightRecordingLegs`): telemetry can run while the video waits.
 *
 * Start times live in stores, never in component state: the video start stamp
 * in the video store, the button-started telemetry stamp in the small store
 * below. Switching away from the cockpit and back therefore never resets the
 * timer, and the hook itself never ticks — the elapsed display is `RecTimer`'s
 * job, so a running recording does not re-render the surface that owns the
 * button.
 *
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { create } from "zustand";
import { specString } from "@/lib/cockpit/spec-strings";
import {
  startRecording as startVideoRecording,
  stopRecording as stopVideoRecording,
} from "@/lib/video/webrtc-client";
import {
  startRecordingFor,
  stopRecordingFor,
  isRecordingFor,
} from "@/lib/telemetry-recorder";
import { downloadTelemetryCSV } from "@/lib/telemetry-export";
import { useVideoStore, type VideoRecordingState } from "@/stores/video-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useToast } from "@/components/ui/toast";

interface ButtonTelemetryState {
  /** droneId → `Date.now()` when the REC button started that drone's
   *  telemetry recording. Absent when the button did not start one (the
   *  auto-recorder may still own the slot). */
  startedAt: Record<string, number>;
  mark: (droneId: string, at: number) => void;
  clear: (droneId: string) => void;
}

/** Button-started telemetry recordings. Module scope so it outlives the cockpit. */
export const useButtonTelemetryRecordingStore = create<ButtonTelemetryState>((set) => ({
  startedAt: {},
  mark: (droneId, at) => set((s) => ({ startedAt: { ...s.startedAt, [droneId]: at } })),
  clear: (droneId) =>
    set((s) => {
      if (!(droneId in s.startedAt)) return s;
      const next = { ...s.startedAt };
      delete next[droneId];
      return { startedAt: next };
    }),
}));

export interface FlightRecording {
  /** True while the button would stop something: the video is recording or
   *  waiting for its picture, or a button-started telemetry recording runs. */
  isRecording: boolean;
  /** The video leg alone. */
  video: VideoRecordingState;
  /** `Date.now()` of the earliest leg being written; `null` while none is. */
  startedAt: number | null;
  /** Start both if idle, stop both if recording. */
  toggle: () => void;
}

/**
 * The start stamp of the flight recording for `droneId`, or `null` when idle.
 * A button-started telemetry stamp whose recorder has since been torn down
 * (disconnect, auto lifecycle) does not count as recording.
 */
export function useFlightRecordingStartedAt(droneId: string): number | null {
  const videoStartedAt = useVideoStore((s) => s.recordingStartedAt);
  const telemetryStamp = useButtonTelemetryRecordingStore((s) => s.startedAt[droneId] ?? null);
  const telemetryStartedAt =
    telemetryStamp !== null && isRecordingFor(droneId) ? telemetryStamp : null;
  if (videoStartedAt === null) return telemetryStartedAt;
  if (telemetryStartedAt === null) return videoStartedAt;
  return Math.min(videoStartedAt, telemetryStartedAt);
}

export interface FlightRecordingLegs {
  video: VideoRecordingState;
  /** The drone's telemetry is being logged, whoever started it. */
  telemetry: boolean;
}

/** Which legs are being written now. The telemetry recorder has no change
 *  signal, so a caller re-reads it on the shared clock. */
export function useFlightRecordingLegs(droneId: string): FlightRecordingLegs {
  const video = useVideoStore((s) => s.videoRecording);
  return { video, telemetry: isRecordingFor(droneId) };
}

export function useFlightRecording(droneId: string): FlightRecording {
  const { toast } = useToast();
  const video = useVideoStore((s) => s.videoRecording);
  const telemetryStamp = useButtonTelemetryRecordingStore((s) => s.startedAt[droneId] ?? null);
  const startedAt = useFlightRecordingStartedAt(droneId);
  const telemetryActive = telemetryStamp !== null && isRecordingFor(droneId);
  const isRecording = video !== "idle" || telemetryActive;

  const start = useCallback(() => {
    let failed = false;
    // No live stream leaves nothing to record; with one, a refusal is a failure.
    const hasVideo = useVideoStore.getState().isStreaming;
    if (hasVideo) {
      try {
        startVideoRecording();
      } catch {
        failed = true;
      }
    }
    // Telemetry: only start our own per-drone recording when one isn't already
    // running (the auto-recorder owns the slot otherwise).
    const alreadyLogging = isRecordingFor(droneId);
    if (!alreadyLogging) {
      try {
        const drone = useDroneManager.getState().drones.get(droneId);
        startRecordingFor(droneId, drone?.name);
        useButtonTelemetryRecordingStore.getState().mark(droneId, Date.now());
      } catch {
        failed = true;
      }
    }
    if (failed) toast(specString("cockpit.toast.recording_failed"), "error");
    else if (!hasVideo) {
      toast(specString(alreadyLogging ? "cockpit.toast.recording_no_video" : "cockpit.toast.recording_telemetry_only"), "info");
    }
  }, [droneId, toast]);

  const stop = useCallback(async () => {
    let failed = false;
    if (useVideoStore.getState().videoRecording !== "idle") {
      try {
        await stopVideoRecording(); // downloads the file being written
      } catch {
        failed = true;
      }
    }
    // Only stop + export the telemetry recording if the button started it; a
    // recording owned by the auto lifecycle keeps running.
    const store = useButtonTelemetryRecordingStore.getState();
    if (droneId in store.startedAt) {
      store.clear(droneId);
      if (isRecordingFor(droneId)) {
        try {
          const recording = await stopRecordingFor(droneId);
          if (recording && recording.frameCount > 0) {
            await downloadTelemetryCSV(recording);
          }
        } catch {
          failed = true;
        }
      }
    }
    if (failed) toast(specString("cockpit.toast.recording_failed"), "error");
  }, [droneId, toast]);

  const toggle = useCallback(() => {
    if (isRecording) void stop();
    else start();
  }, [isRecording, start, stop]);

  return { isRecording, video, startedAt, toggle };
}
