/**
 * @license GPL-3.0-only
 *
 * The REC button says what it did not record: a refused recorder is an error,
 * and a drone without live video is told that only telemetry is kept.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  startVideo: vi.fn(),
  stopVideo: vi.fn(),
  startTelemetry: vi.fn(),
  logging: false,
}));

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/lib/video/webrtc-client", () => ({ startRecording: h.startVideo, stopRecording: h.stopVideo }));
vi.mock("@/lib/telemetry-export", () => ({ downloadTelemetryCSV: vi.fn() }));
vi.mock("@/lib/telemetry-recorder", () => ({
  startRecordingFor: h.startTelemetry,
  stopRecordingFor: vi.fn(),
  isRecordingFor: () => h.logging,
}));

import { useButtonTelemetryRecordingStore, useFlightRecording } from "../use-flight-recording";
import { specString } from "@/lib/cockpit/spec-strings";
import { useVideoStore } from "@/stores/video-store";

function press() {
  const { result } = renderHook(() => useFlightRecording("d1"));
  act(() => result.current.toggle());
}

beforeEach(() => {
  h.toast.mockReset();
  h.startVideo.mockReset();
  h.stopVideo.mockReset();
  h.startTelemetry.mockReset();
  h.logging = false;
});

afterEach(() => {
  useVideoStore.setState({ isStreaming: false, videoRecording: "idle", recordingStartedAt: null });
  useButtonTelemetryRecordingStore.setState({ startedAt: {} });
});

describe("starting a flight recording", () => {
  it("reports a recorder that refuses a live stream", () => {
    useVideoStore.setState({ isStreaming: true });
    h.startVideo.mockImplementation(() => {
      throw new Error("not supported");
    });
    press();
    expect(h.startTelemetry).toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledWith(specString("cockpit.toast.recording_failed"), "error");
  });

  it("says telemetry alone is recorded without live video", () => {
    press();
    expect(h.startVideo).not.toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledWith(specString("cockpit.toast.recording_telemetry_only"), "info");
  });

  it("says there is nothing to start when telemetry is already recorded", () => {
    h.logging = true;
    press();
    expect(h.startTelemetry).not.toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledWith(specString("cockpit.toast.recording_no_video"), "info");
  });

  it("stays quiet when both start", () => {
    useVideoStore.setState({ isStreaming: true });
    press();
    expect(h.toast).not.toHaveBeenCalled();
  });
});

describe("a flight recording whose video was interrupted", () => {
  it("still reads as recording, without a running timer, and the button stops it", () => {
    h.logging = true;
    useVideoStore.getState().setVideoRecording("recording");
    useVideoStore.getState().setVideoRecording("interrupted");
    const { result } = renderHook(() => useFlightRecording("d1"));
    expect(result.current).toMatchObject({ isRecording: true, video: "interrupted", startedAt: null });
    act(() => result.current.toggle());
    expect(h.stopVideo).toHaveBeenCalledTimes(1);
    expect(h.startVideo).not.toHaveBeenCalled();
  });
});
