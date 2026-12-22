/**
 * Telemetry recording system.
 *
 * Captures telemetry frames per drone with timestamps to IndexedDB for
 * later replay, export, and analysis. Recordings persist across sessions.
 *
 * Frames are stored in chunks: a live recording writes one every few seconds
 * and lists itself in the index from its start, so a crash or a storage
 * failure loses at most the chunk being written. When a write fails the recording stops capturing, keeps what was
 * stored, and is marked with `truncatedAtMs`.
 *
 * @module telemetry-recorder
 * @license GPL-3.0-only
 */

export type { TelemetryFrame, RecordingMarker, TelemetryRecording } from "./types";
export { LIVE_FLUSH_FRAMES, LIVE_FLUSH_MS, RECORDING_CHUNK_FRAMES, MAX_UNREFERENCED_LIVE_RECORDINGS } from "./types";
export {
  onRecordingStorageFailure,
  reportRecordingStorageFailure,
  indexRecording,
  closeRecordings,
  setRecordingFromFrames,
  listRecordings,
  loadRecordingFrames,
  deleteRecording,
} from "./storage";
export {
  startRecordingFor,
  recordFrameFor,
  startMirrorRecording,
  markRecording,
  stopRecordingFor,
  isRecordingFor,
  activeRecordingFor,
  isCapturing,
  flushRecordingFor,
} from "./recorder";
