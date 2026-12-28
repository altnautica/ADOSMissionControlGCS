/**
 * @module video/playback-stats
 * @description What one playing picture costs this computer, from the player's
 * once-a-second receiver counters (`webrtc/video-stats`): the rates a tile
 * shows, the share of received frames this browser dropped, and whether the
 * decoder is hardware or software.
 * @license GPL-3.0-only
 */

import type { VideoStats } from "./webrtc/video-stats";

export type DecoderKind = "hardware" | "software" | "unknown";

export interface PlaybackStats {
  fps: number | null;
  kbps: number | null;
  /** Frames dropped over frames received since the last sample, 0-100. */
  droppedPct: number | null;
  decoder: DecoderKind;
}

/** Nothing plays, or nothing has been measured yet. */
export const NO_PLAYBACK_STATS: PlaybackStats = Object.freeze({
  fps: null,
  kbps: null,
  droppedPct: null,
  decoder: "unknown",
});

const SOFTWARE = /ffmpeg|libvpx|libaom|dav1d|openh264/i;
const HARDWARE = /external|videotoolbox|vaapi|v4l2|d3d|dxva|mediacodec|mediafoundation|nvdec|vdpau/i;

/** The kind of decoder a browser names in `decoderImplementation`; "unknown"
 * when it names none or one not listed here. */
export function decoderKind(implementation: string | null): DecoderKind {
  if (!implementation) return "unknown";
  // "FFmpeg (fallback from: ExternalDecoder)": only the first one is decoding.
  const active = implementation.split("(fallback from")[0];
  // Tested first: a wrapper may name the software decoder inside it.
  if (SOFTWARE.test(active)) return "software";
  return HARDWARE.test(active) ? "hardware" : "unknown";
}

/** Answers by stream shape; null while the browser is still working one out. */
const usualDecoders = new Map<string, DecoderKind | null>();

/**
 * The kind of decoder this browser uses for a stream like this one, for a page
 * that is not told which one runs. It is what the browser is able to do: it does
 * not show that one stream fell back to software. Null while it is being asked.
 */
function usualDecoder({ codec, frameWidth, frameHeight, receivedFps, kbps }: VideoStats): DecoderKind | null {
  if (!codec || !frameWidth || !frameHeight || !receivedFps || !kbps) return null;
  // The measured rate wavers around the camera's, so it is asked in steps.
  const framerate = Math.ceil(receivedFps / 15) * 15;
  const shape = `${codec} ${frameWidth}x${frameHeight}@${framerate}`;
  const known = usualDecoders.get(shape);
  if (known !== undefined) return known;
  usualDecoders.set(shape, null);
  const video = { contentType: codec, width: frameWidth, height: frameHeight, bitrate: Math.ceil(kbps * 1000), framerate };
  void (async () => {
    let kind: DecoderKind = "unknown";
    try {
      const info = await navigator.mediaCapabilities.decodingInfo({ type: "webrtc", video });
      if (info.supported) kind = info.powerEfficient ? "hardware" : "software";
    } catch {
      // A browser that cannot answer for WebRTC streams throws: not known.
    }
    usualDecoders.set(shape, kind);
  })();
  return null;
}

/**
 * Turns a player's `onStats` samples into {@link PlaybackStats}. One meter per
 * player. It times the samples itself because the counters carry a dropped
 * count but a received rate, and a busy page stretches the interval, which is
 * exactly when the share matters.
 */
export function createPlaybackMeter(
  now: () => number = () => performance.now(),
): (stats: VideoStats | null) => PlaybackStats {
  let lastAt: number | null = null;
  let usual: DecoderKind = "unknown";
  return (stats) => {
    if (!stats) {
      lastAt = null;
      usual = "unknown";
      return NO_PLAYBACK_STATS;
    }
    const at = now();
    const seconds = lastAt === null ? null : (at - lastAt) / 1000;
    lastAt = at;
    const received = seconds === null || stats.receivedFps === null ? null : stats.receivedFps * seconds;
    const named = decoderKind(stats.decoder);
    // An answer still under way leaves the last one standing.
    if (named === "unknown") usual = usualDecoder(stats) ?? usual;
    return {
      fps: stats.decodedFps,
      kbps: stats.kbps,
      droppedPct:
        received && stats.droppedFrames !== null ? Math.min(100, (stats.droppedFrames / received) * 100) : null,
      decoder: named === "unknown" ? usual : named,
    };
  };
}
