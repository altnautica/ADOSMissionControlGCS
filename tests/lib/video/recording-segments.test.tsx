/**
 * @license GPL-3.0-only
 *
 * A recording outlives the video session it started on: each session's end
 * saves its own file, the next session starts another, the operator is told,
 * and the video leg is shown apart from the telemetry log that kept running.
 */

import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "../../helpers/intl-wrapper";
import messages from "../../../locales/en.json";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/use-drone-clock-offset", () => ({ useDroneClockOffset: () => {} }));
vi.mock("@/lib/telemetry-recorder", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isRecordingFor: () => true,
}));

import { VideoSessionBridge } from "@/components/command/VideoSessionBridge";
import { RecLegs } from "@/components/cockpit/RecLegs";
import { startRecording, stopRecording } from "@/lib/video/webrtc-client";
import {
  acquireSession,
  installSession,
  releaseSession,
  resetSessionStateForTest,
  setVideoElementRef,
  whepSessionKey,
} from "@/lib/video/webrtc/session-state";
import { useVideoStore } from "@/stores/video-store";

const KEY = whepSessionKey("http://192.168.1.50:8080/whep");
const KEY_IR = whepSessionKey("http://192.168.1.50:8080/whep?camera=ir");

let recorders: FakeRecorder[] = [];
let refuseRecorder = false;

/** Fires the last `dataavailable` and then `stop` after `stop()` returns. */
class FakeRecorder {
  static isTypeSupported = () => true;
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  readonly mimeType = "video/mp4";

  constructor(readonly stream: MediaStream) {
    if (refuseRecorder) throw new Error("refused");
    recorders.push(this);
  }
  start(): void {
    this.state = "recording";
  }
  emit(text: string): void {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
  stop(): void {
    this.state = "inactive";
    queueMicrotask(() => {
      this.emit("-end");
      this.onstop?.();
    });
  }
}

function fakeStream(): MediaStream {
  const track = { kind: "video", readyState: "live" };
  return { getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
}

function fakePc(): RTCPeerConnection {
  return {
    connectionState: "connected",
    getReceivers: () => [],
    getSenders: () => [],
    close: () => {},
  } as unknown as RTCPeerConnection;
}

/** Bring up a session for `key` the way a WHEP negotiation does. */
async function connect(key = KEY): Promise<MediaStream> {
  const stream = fakeStream();
  await act(async () => {
    await acquireSession(key, undefined, async () => {
      installSession(key, fakePc(), stream);
      return stream;
    });
  });
  setVideoElementRef({ srcObject: stream } as unknown as HTMLVideoElement);
  return stream;
}

async function disconnect(): Promise<void> {
  await act(async () => {
    releaseSession();
  });
}

let files: Blob[] = [];
const savedTexts = () => Promise.all(files.map((f) => f.text()));
const legState = (leg: string) =>
  screen.getByTestId("rec-legs").querySelector(`[data-leg="${leg}"]`)!.getAttribute("data-state");
const text = messages.toast.recording;

beforeEach(() => {
  resetSessionStateForTest();
  recorders = [];
  files = [];
  refuseRecorder = false;
  toast.mockReset();
  useVideoStore.getState().setVideoRecording("idle");
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    files.push(blob as Blob);
    return "blob:stub";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  renderWithIntl(
    <>
      <VideoSessionBridge />
      <RecLegs droneId="d1" />
    </>,
  );
});

afterEach(() => {
  cleanup();
  resetSessionStateForTest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a reconnect while recording", () => {
  it("saves two files, tells the operator, and shows the legs apart", async () => {
    await connect();
    act(() => startRecording());
    recorders[0].emit("first");
    expect(legState("video")).toBe("recording");

    await disconnect();
    expect(await savedTexts()).toEqual(["first-end"]);
    expect(toast).toHaveBeenLastCalledWith(text.interrupted, "warning");
    expect(legState("video")).toBe("interrupted");
    expect(legState("telemetry")).toBe("recording");
    expect(useVideoStore.getState().recordingStartedAt).toBeNull();

    const next = await connect();
    expect(recorders[1].stream).toBe(next);
    expect(toast).toHaveBeenLastCalledWith(text.resumed, "info");
    expect(legState("video")).toBe("recording");

    recorders[1].emit("second");
    await act(async () => {
      await stopRecording();
    });
    expect(await savedTexts()).toEqual(["first-end", "second-end"]);
    expect(legState("video")).toBe("idle");
  });

  it("starts the new file on the stream that displaced the old one", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await connect();
    act(() => startRecording());
    recorders[0].emit("eo");
    const ir = await connect(KEY_IR);
    expect(recorders.map((r) => r.state)).toEqual(["inactive", "recording"]);
    expect(recorders[1].stream).toBe(ir);
    expect(await savedTexts()).toEqual(["eo-end"]);
  });

  it("says so when the next session cannot be recorded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await connect();
    act(() => startRecording());
    await disconnect();
    refuseRecorder = true;
    await connect();
    expect(toast).toHaveBeenLastCalledWith(text.failed, "error");
    expect(legState("video")).toBe("idle");
  });
});

describe("a recording that is over", () => {
  it("does not start again after the operator stopped it while it waited", async () => {
    await connect();
    act(() => startRecording());
    await disconnect();
    act(() => void stopRecording());
    await connect();
    expect(recorders).toHaveLength(1);
  });

  it("ends with the drone it was started on", async () => {
    await connect();
    act(() => startRecording());
    recorders[0].emit("d1");
    await act(async () => useVideoStore.getState().clearForSelection());
    expect(await savedTexts()).toEqual(["d1-end"]);
    await disconnect();
    await connect();
    expect(recorders).toHaveLength(1);
    expect(toast).not.toHaveBeenCalled();
  });
});
