/**
 * The dropped-frame share and decoder kind the video wall protects itself by.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlaybackMeter, decoderKind, NO_PLAYBACK_STATS } from "../playback-stats";
import type { VideoStats } from "../webrtc/video-stats";

const sample = (over: Partial<VideoStats> = {}): VideoStats => ({
  receivedFps: 30,
  decodedFps: 28,
  shownFps: 28,
  droppedFrames: 3,
  interFrameMs: null,
  interFrameSdMs: null,
  jitterBufferMs: null,
  kbps: 800,
  decoder: null,
  codec: null,
  frameWidth: null,
  frameHeight: null,
  ...over,
});

describe("createPlaybackMeter", () => {
  it("divides the drops by the frames received over the real interval", () => {
    let t = 0;
    const meter = createPlaybackMeter(() => t);
    expect(meter(sample()).droppedPct).toBeNull();
    t = 1000;
    expect(meter(sample()).droppedPct).toBeCloseTo(10);
    // A stretched interval received twice the frames for the same drops.
    t = 3000;
    expect(meter(sample()).droppedPct).toBeCloseTo(5);
  });

  it("reports nothing while nothing plays and starts its interval over", () => {
    let t = 0;
    const meter = createPlaybackMeter(() => t);
    meter(sample());
    expect(meter(null)).toEqual(NO_PLAYBACK_STATS);
    t = 60_000;
    expect(meter(sample()).droppedPct).toBeNull();
  });

  it("has no share when no frame arrived or the counter restarted", () => {
    let t = 0;
    const meter = createPlaybackMeter(() => t);
    meter(sample());
    t = 1000;
    expect(meter(sample({ receivedFps: 0 })).droppedPct).toBeNull();
    t = 2000;
    expect(meter(sample({ droppedFrames: null })).droppedPct).toBeNull();
  });
});

describe("the decoder of a stream the browser does not name", () => {
  const H264 = "video/H264;packetization-mode=1;profile-level-id=42e01f";
  /** A new stream shape per test: answers are kept for the page's life. */
  let height = 100;
  const stream = (over: Partial<VideoStats> = {}) =>
    sample({ codec: H264, frameWidth: 848, frameHeight: height, receivedFps: 14.6, ...over });
  const answer = vi.fn();
  /** Let every answer asked for so far arrive. */
  const settle = async () => {
    await Promise.allSettled(answer.mock.results.map((r) => r.value));
    await Promise.resolve();
  };
  beforeEach(() => {
    height += 1;
    answer.mockReset();
    vi.stubGlobal("navigator", { mediaCapabilities: { decodingInfo: answer } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [{ supported: true, powerEfficient: true }, "hardware"],
    [{ supported: true, powerEfficient: false }, "software"],
    [{ supported: false, powerEfficient: false }, "unknown"],
  ] as const)("reads %o as %s", async (info, kind) => {
    answer.mockResolvedValue(info);
    const meter = createPlaybackMeter();
    expect(meter(stream()).decoder).toBe("unknown");
    await settle();
    expect(meter(stream()).decoder).toBe(kind);
    expect(answer).toHaveBeenCalledExactlyOnceWith({
      type: "webrtc",
      video: { contentType: H264, width: 848, height, bitrate: 800_000, framerate: 15 },
    });
  });

  it("asks once for all the players of one kind of stream", async () => {
    answer.mockResolvedValue({ supported: true, powerEfficient: true });
    for (let i = 0; i < 24; i++) createPlaybackMeter()(stream({ receivedFps: 14 + i / 24, kbps: 700 + i }));
    await settle();
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("keeps the last answer while a new shape is asked about", async () => {
    answer.mockResolvedValue({ supported: true, powerEfficient: true });
    const meter = createPlaybackMeter();
    meter(stream());
    await settle();
    meter(stream());
    expect(meter(stream({ receivedFps: 29 })).decoder).toBe("hardware");
  });

  it("believes the name where there is one, and asks nothing", () => {
    expect(createPlaybackMeter()(stream({ decoder: "FFmpeg" })).decoder).toBe("software");
    expect(answer).not.toHaveBeenCalled();
  });

  it("does not know when the browser refuses the question or has no such question", async () => {
    answer.mockRejectedValue(new TypeError("webrtc"));
    const meter = createPlaybackMeter();
    meter(stream());
    await settle();
    expect(meter(stream()).decoder).toBe("unknown");
    vi.stubGlobal("navigator", {});
    height += 1;
    meter(stream());
    await settle();
    expect(meter(stream()).decoder).toBe("unknown");
  });
});

describe("decoderKind", () => {
  it.each([
    ["VideoToolbox", "hardware"],
    ["ExternalDecoder (D3D11VideoDecoder)", "hardware"],
    ["FFmpeg", "software"],
    ["ExternalDecoder (FFmpegVideoDecoder)", "software"],
    ["FFmpeg (fallback from: ExternalDecoder)", "software"],
    ["something new", "unknown"],
    [null, "unknown"],
  ] as const)("reads %s as %s", (name, kind) => {
    expect(decoderKind(name)).toBe(kind);
  });
});
