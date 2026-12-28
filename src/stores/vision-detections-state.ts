/**
 * The vision detections store's state, and the helpers over its per-drone feed
 * maps: bounding a drone's streams and forgetting a drone.
 *
 * @license GPL-3.0-only
 */

import type { RingBuffer } from "@/lib/ring-buffer";
import type { WholeFrame } from "@/lib/vision/crop-hold";
import type { VisionDetectionBatch } from "./vision-detections-store";

export interface VisionDetectionsState {
  /** Latest batch per drone (keyed by drone/device id), across every stream —
   * the simple "what did this drone see most recently" view the cockpit
   * overlay + chip read. For a single-detector drone this is the one stream. */
  batches: Record<string, VisionDetectionBatch>;
  /** Latest batch per drone, split by (model, camera) STREAM, so the vision
   * hub can show every pipeline's output separately instead of the newest one
   * clobbering the rest. Keyed `droneId -> streamKey -> batch`. */
  streams: Record<string, Record<string, VisionDetectionBatch>>;
  /** Per-drone rolling ring buffer of batch receipt timestamps (epoch ms),
   * feeding the live throughput (batches/sec) readout. Ring-buffered so it
   * never grows unbounded (bounded memory). Not part of the reactive render path — read
   * on a tick via {@link receiptTimes}. */
  rateWindows: Record<string, RingBuffer<number>>;
  /** Per-stream (receipt − tsMs) window, keyed `droneId -> streamKey`. Not
   * part of the reactive render path. */
  offsetWindows: Record<string, Record<string, RingBuffer<number>>>;
  /** Per-stream span start + connection epoch, keyed `droneId -> streamKey`,
   * for telling an agent restart from a late frame. Not reactive. */
  streamClocks: Record<string, Record<string, StreamClock>>;
  /** Per-drone connection epoch, bumped by {@link markReconnect}. */
  connectionEpochs: Record<string, number>;
  /** Drones whose agent reported its vision engine unreachable
   * (`available:false` in the detection socket's close reason), so a surface can say "vision not running" instead of reading an
   * empty feed as "nothing detected". Absent = not reported. The next batch
   * clears it. */
  visionUnavailable: Record<string, true>;
  /** Drones whose agent sent a detection batch at a wire version this GCS
   * does not speak (the batch is dropped), keyed to that version, so a
   * surface can tell the operator to update. A batch clears it. */
  outdatedDetectionVersion: Record<string, number>;
  /** Record that `droneId` sent an unsupported detection wire version. */
  setOutdatedDetectionVersion: (droneId: string, version: number) => void;
  /** Replace the latest batch for a drone (and its stream). `receivedAt` is
   * stamped here so callers do not have to. A batch taken before the one its
   * stream already shows is dropped while that one is still fresh.
   * `fullFrame` is a whole-frame batch that came with a crop-only one (its
   * `full_frame`); its boxes are held like the stream's own
   * ({@link holdOutsideCrop}). */
  setBatch: (
    droneId: string,
    batch: Omit<VisionDetectionBatch, "receivedAt" | "wholeFrame">,
    fullFrame?: WholeFrame,
  ) => void;
  /** Record the agent's engine-availability report for a drone. `false`
   * drops the drone's batches (there is no live feed) and flags it; `true`
   * clears the flag. */
  setVisionAvailable: (droneId: string, available: boolean) => void;
  /** Record that a drone's detection connection dropped: the next batch on
   * it comes over a new connection, so a backward frame time is a restart. */
  markReconnect: (droneId: string) => void;
  /** Receipt timestamps (epoch ms, oldest first) of a drone's recent batches,
   * for computing live throughput over a rolling window. Empty when no feed. */
  receiptTimes: (droneId: string) => number[];
  /** Every current stream for a drone (one per model×camera), newest first. */
  streamsForDrone: (droneId: string) => VisionDetectionBatch[];
  /** Forget a drone (on disconnect, feed stop or leaving the fleet). */
  clearBatch: (droneId: string) => void;
  /** Reset everything. */
  clear: () => void;
}

/**
 * Ceiling on concurrent detection STREAMS tracked per drone.
 *
 * A stream is keyed `modelId::cameraId`, both supplied by the agent's vision
 * engine, so the key space is open: a plugin that rotates model ids (a version
 * suffix, a per-run identifier) added a permanent entry per rotation and the
 * map only ever shrank on `clearBatch`. A rig runs a handful of pipelines; 32
 * is far past any real fan-out. When full, the stream whose last batch is
 * oldest is evicted — the ones actively producing survive.
 */
const MAX_STREAMS_PER_DRONE = 32;

/**
 * Insert `batch` under `key`, evicting the stalest stream once the per-drone
 * ceiling is reached.
 */
export function withStream(
  streams: Record<string, VisionDetectionBatch>,
  key: string,
  batch: VisionDetectionBatch,
): Record<string, VisionDetectionBatch> {
  const next = { ...streams, [key]: batch };
  const keys = Object.keys(next);
  if (keys.length <= MAX_STREAMS_PER_DRONE) return next;
  let stalest = keys[0];
  for (const k of keys) {
    if (k !== key && next[k].receivedAt < next[stalest].receivedAt) stalest = k;
  }
  if (stalest !== key) delete next[stalest];
  return next;
}

/** What a stream's clock-restart check needs: the first `tsMs` seen since its
 * clock offset was last learned (the start of its observed span) and the
 * connection epoch it was learned on. */
export interface StreamClock {
  firstTsMs: number;
  epoch: number;
}

export type FeedMaps = Pick<
  VisionDetectionsState,
  "batches" | "streams" | "rateWindows" | "offsetWindows" | "streamClocks"
>;

/** A drone's feed maps with its entry removed. */
export function withoutDrone(state: FeedMaps, droneId: string): FeedMaps {
  const out: FeedMaps = {
    batches: { ...state.batches },
    streams: { ...state.streams },
    rateWindows: { ...state.rateWindows },
    offsetWindows: { ...state.offsetWindows },
    streamClocks: { ...state.streamClocks },
  };
  for (const map of Object.values(out)) delete map[droneId];
  return out;
}

/** `map` limited to the keys `keep` has; the same reference when nothing
 * is dropped, so an unchanged map costs no render. */
export function keepKeys<T>(
  map: Record<string, T> | undefined,
  keep: Record<string, unknown>,
): Record<string, T> | undefined {
  if (!map || Object.keys(map).every((k) => k in keep)) return map;
  return Object.fromEntries(Object.entries(map).filter(([k]) => k in keep));
}

/** Whether a drone has any feed state left. Reads the feed maps by name: the
 * store state passed in also carries non-feed records keyed by drone. */
export function hasFeed(state: FeedMaps, droneId: string): boolean {
  return (
    droneId in state.batches ||
    droneId in state.streams ||
    droneId in state.rateWindows ||
    droneId in state.offsetWindows ||
    droneId in state.streamClocks
  );
}
