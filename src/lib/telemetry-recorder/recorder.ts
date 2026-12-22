import { set as idbSet } from "idb-keyval";
import { chunkKey } from "./chunks";
import { indexOpenRecording, indexRecording, reportRecordingStorageFailure } from "./storage";
import {
  LIVE_FLUSH_FRAMES,
  LIVE_FLUSH_MS,
  type RecorderSlot,
  type TelemetryFrame,
  type TelemetryRecording,
} from "./types";

/**
 * Per-channel max sample rate in Hz. Frames received above this rate are
 * silently dropped to keep IndexedDB payloads under control.
 *
 * Channels not listed here use {@link DEFAULT_RATE_HZ}. Channels listed in
 * {@link CAP_BYPASS_CHANNELS} are exempt entirely.
 */
const CHANNEL_RATE_LIMIT_HZ: Record<string, number> = {
  attitude: 50,
  position: 10,
  globalPosition: 10,
  localPosition: 10,
  gps: 5,
  vfr: 10,
  vibration: 20,
  servoOutput: 20,
  rc: 10,
  radio: 5,
  battery: 5,
  sysStatus: 5,
  ekf: 5,
  wind: 2,
  terrain: 2,
  gimbal: 10,
  obstacle: 5,
  scaledImu: 50,
  homePosition: 1,
  powerStatus: 1,
  distanceSensor: 10,
  fenceStatus: 2,
  estimatorStatus: 5,
  cameraTrigger: 20,
  navController: 5,
  debug: 20,
};

const DEFAULT_RATE_HZ = 20;

/** Channels that bypass rate limiting (e.g. high-rate IMU). */
const CAP_BYPASS_CHANNELS = new Set<string>(["imu_highrate"]);

const _slots = new Map<string, RecorderSlot>();
/** Mirror slot keys fed by a drone's frame stream, keyed by drone id. */
const _mirrors = new Map<string, Set<string>>();

function newSlot(droneId?: string, droneName?: string): RecorderSlot {
  const startTime = Date.now();
  const slot: RecorderSlot = {
    startTime,
    frames: [],
    channels: new Set(),
    recordingId: `rec-${startTime}-${Math.random().toString(36).slice(2, 8)}`,
    droneId,
    droneName,
    markers: [],
    lastWriteAt: new Map(),
    lastFlushAt: startTime,
    chunkCount: 0,
    storedFrames: 0,
    flushing: Promise.resolve(),
  };
  slot.flushing = indexProgress(slot);
  return slot;
}

/** The slot's index entry: what is stored of it now. */
function recordingEntry(slot: RecorderSlot, endTime: number): TelemetryRecording {
  return {
    id: slot.recordingId,
    name: `Recording ${new Date(slot.startTime).toLocaleString()}`,
    startTime: slot.startTime,
    endTime,
    durationMs: endTime - slot.startTime,
    frameCount: slot.storedFrames,
    channels: Array.from(slot.channels),
    droneId: slot.droneId,
    droneName: slot.droneName,
    // Omitted entirely when none were placed, so the stored shape stays minimal.
    markers: slot.markers.length > 0 ? slot.markers.map((m) => ({ ...m })) : undefined,
    chunkCount: slot.chunkCount,
    ...(slot.truncatedAtMs !== undefined ? { truncatedAtMs: slot.truncatedAtMs } : {}),
  };
}

/**
 * Update the entry of a recording in progress. The frames are already safe
 * when this fails, and the next chunk writes the entry again.
 */
async function indexProgress(slot: RecorderSlot, stored = { chunks: 0, endTime: slot.startTime }): Promise<void> {
  try {
    await indexOpenRecording({ ...recordingEntry(slot, stored.endTime), chunkCount: stored.chunks, open: true });
  } catch (err) {
    console.warn("[telemetry-recorder] the recording's index entry could not be written", err);
  }
}

// ── Per-drone API ────────────────────────────────────────────

/**
 * Start a recording for a specific drone slot. Independent from any other
 * drone's slot. Returns the recording id.
 *
 * @throws if a recording is already in progress for this drone.
 */
export function startRecordingFor(droneId: string, droneName?: string): string {
  if (_slots.has(droneId)) {
    throw new Error(`Already recording for drone ${droneId}`);
  }
  const slot = newSlot(droneId, droneName);
  _slots.set(droneId, slot);
  return slot.recordingId;
}

/**
 * Append a telemetry frame to the recording for {@link droneId}.
 * Noop if no recording is active for that drone. Rate-limited per channel
 * (see {@link CHANNEL_RATE_LIMIT_HZ}).
 */
export function recordFrameFor(droneId: string, channel: string, data: unknown): void {
  const slot = _slots.get(droneId);
  if (slot) appendFrame(slot, channel, data);
  const mirrors = _mirrors.get(droneId);
  if (!mirrors) return;
  for (const key of mirrors) {
    const mirror = _slots.get(key);
    if (mirror) appendFrame(mirror, channel, data);
  }
}

function appendFrame(slot: RecorderSlot, channel: string, data: unknown): void {
  if (slot.truncatedAtMs !== undefined) return;

  const now = Date.now();
  if (!CAP_BYPASS_CHANNELS.has(channel)) {
    const rateHz = CHANNEL_RATE_LIMIT_HZ[channel] ?? DEFAULT_RATE_HZ;
    const minIntervalMs = 1000 / rateHz;
    const last = slot.lastWriteAt.get(channel) ?? 0;
    if (now - last < minIntervalMs) return;
    slot.lastWriteAt.set(channel, now);
  }

  slot.channels.add(channel);
  slot.frames.push({
    offsetMs: now - slot.startTime,
    channel,
    data,
  });
  if (slot.frames.length >= LIVE_FLUSH_FRAMES || now - slot.lastFlushAt >= LIVE_FLUSH_MS) flushChunk(slot);
}

/**
 * Hand the slot's buffered frames to IndexedDB as its next chunk. Writes run
 * in order. A failed write stops the recording at the start of that chunk:
 * later frames are discarded and the operator is told.
 */
function flushChunk(slot: RecorderSlot): void {
  const chunk = slot.frames;
  const index = slot.chunkCount;
  const flushedAt = Date.now();
  slot.frames = [];
  slot.lastFlushAt = flushedAt;
  slot.chunkCount = index + 1;
  slot.flushing = slot.flushing.then(async () => {
    if (slot.truncatedAtMs !== undefined) return;
    try {
      await idbSet(chunkKey(slot.recordingId, index), chunk);
      slot.storedFrames += chunk.length;
    } catch (err) {
      slot.truncatedAtMs = chunk[0]?.offsetMs ?? Date.now() - slot.startTime;
      slot.chunkCount = index;
      slot.frames = [];
      reportRecordingStorageFailure(err);
      return;
    }
    await indexProgress(slot, { chunks: index + 1, endTime: flushedAt });
  });
}

/**
 * Start a recording in its own slot (`slotKey`) that is fed from
 * {@link droneId}'s frame stream, independent of that drone's own slot. Used
 * for recordings a plugin starts: stopping it never touches the drone's
 * flight recording, and the flight recording never stops it. The recording
 * carries {@link droneId} as its drone. Stop it with `stopRecordingFor(slotKey)`.
 *
 * @throws if a recording is already in progress for this slot.
 */
export function startMirrorRecording(slotKey: string, droneId: string, droneName?: string): string {
  if (_slots.has(slotKey)) {
    throw new Error(`Already recording for ${slotKey}`);
  }
  const slot = newSlot(droneId, droneName);
  _slots.set(slotKey, slot);
  const mirrors = _mirrors.get(droneId) ?? new Set<string>();
  mirrors.add(slotKey);
  _mirrors.set(droneId, mirrors);
  return slot.recordingId;
}

/**
 * Place a timeline marker on the active recording for {@link droneId}.
 *
 * Appends a marker at the current offset (`Date.now() - slot.startTime`).
 * Returns true if a recording was active for that drone, false otherwise so
 * a caller can surface "not recording" without throwing.
 */
export function markRecording(
  droneId: string,
  label: string,
  data?: Record<string, unknown>,
): boolean {
  const slot = _slots.get(droneId);
  if (!slot) return false;
  slot.markers.push({
    offsetMs: Date.now() - slot.startTime,
    label,
    ...(data !== undefined ? { data } : {}),
  });
  return true;
}

/**
 * Stop the recording for {@link droneId} and persist it. Returns metadata or
 * null if no active recording.
 */
export async function stopRecordingFor(droneId: string): Promise<TelemetryRecording | null> {
  const slot = _slots.get(droneId);
  if (!slot) return null;
  return await finalizeSlot(droneId, slot);
}

/** True if a recording is active for the given drone. */
export function isRecordingFor(droneId: string): boolean {
  return _slots.has(droneId);
}

/**
 * The recording currently capturing {@link droneId}'s frames, if any.
 * `truncatedAtMs` is set once storage failed and capture stopped.
 */
export function activeRecordingFor(
  droneId: string,
): { recordingId: string; startTime: number; truncatedAtMs?: number } | undefined {
  const slot = _slots.get(droneId);
  return slot
    ? { recordingId: slot.recordingId, startTime: slot.startTime, truncatedAtMs: slot.truncatedAtMs }
    : undefined;
}

/** True while any slot of this page is capturing {@link recordingId}. */
export function isCapturing(recordingId: string): boolean {
  for (const slot of _slots.values()) if (slot.recordingId === recordingId) return true;
  return false;
}

/**
 * Store everything {@link droneId}'s running recording has captured so far and
 * return its entry. The recording keeps running. Null when none is active.
 */
export async function flushRecordingFor(droneId: string): Promise<TelemetryRecording | null> {
  const slot = _slots.get(droneId);
  if (!slot) return null;
  if (slot.truncatedAtMs === undefined && slot.frames.length > 0) flushChunk(slot);
  const queued = slot.chunkCount;
  await slot.flushing;
  const entry = recordingEntry(slot, slot.lastFlushAt);
  return { ...entry, chunkCount: Math.min(queued, slot.chunkCount) };
}

// ── Internal: persist a slot ─────────────────────────────────

async function finalizeSlot(slotKey: string, slot: RecorderSlot): Promise<TelemetryRecording> {
  // Leave the slot map before the first await: the drone is no longer
  // recording, so a re-arm during the IndexedDB writes starts a fresh slot
  // instead of being mistaken for this one.
  _slots.delete(slotKey);
  if (slot.droneId !== undefined) {
    const mirrors = _mirrors.get(slot.droneId);
    mirrors?.delete(slotKey);
    if (mirrors?.size === 0) _mirrors.delete(slot.droneId);
  }

  const endTime = Date.now();
  if (slot.truncatedAtMs === undefined && (slot.frames.length > 0 || slot.chunkCount === 0)) {
    flushChunk(slot);
  }
  await slot.flushing;
  const recording = recordingEntry(slot, endTime);
  await indexRecording(recording);
  return recording;
}
