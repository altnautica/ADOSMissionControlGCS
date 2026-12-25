/**
 * @module video/webrtc/recording
 * @description Local capture of what this browser is currently seeing:
 * MediaRecorder bindings plus a canvas still.
 *
 * One recording may span several files: a receive session that ends closes the
 * file it was filling, and the next session starts another, until the operator
 * stops or selects a different drone.
 *
 * This is deliberately the *smaller* of the two recording paths. It records
 * the decoded stream as displayed, so it inherits every downlink compromise
 * and stops the moment the tab does. A recording that has to survive belongs
 * on the node's own recorder.
 *
 * @license GPL-3.0-only
 */

import { useVideoStore } from "@/stores/video-store";
import { getTake, getVideoElement, setTake, type Take } from "./session-state";

/**
 * Container preference, most preferred first.
 *
 * MP4/AVC comes first because the received track is already H.264 on every
 * profile this GCS talks to, so an MP4 container is a remux rather than a
 * transcode, and the result opens in tools that will not touch a WebM. VP8
 * WebM is the fallback for a browser that can only mux WebM — it forces a
 * software VP8 encode of an H.264 stream, which is why it is not the default.
 *
 * The previous code passed `video/webm;codecs=vp8,opus` unconditionally with
 * no `isTypeSupported` guard, so on a browser without VP8 muxing the
 * `MediaRecorder` constructor threw and the REC button surfaced nothing.
 */
const MIME_PREFERENCE = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

/** File extension for a chosen container. */
function extensionFor(mimeType: string): string {
  return mimeType.startsWith("video/mp4") ? "mp4" : "webm";
}

/**
 * The first container this browser will actually mux, or `null` when it
 * supports none of them.
 *
 * Exported for the regression test: the failure this guards against is a
 * constructor throw, which is invisible until someone presses REC.
 */
export function pickRecordingMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const isSupported = MediaRecorder.isTypeSupported;
  if (typeof isSupported !== "function") {
    // No feature test available: the constructor is the only test left, so
    // let it decide rather than asserting a container it may not have.
    return null;
  }
  for (const candidate of MIME_PREFERENCE) {
    try {
      if (isSupported.call(MediaRecorder, candidate)) return candidate;
    } catch {
      // A browser that throws from the feature test itself. Try the next.
    }
  }
  return null;
}

/** Trigger a browser download for `blob`. */
function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // Revoking in the same task can cancel the download the click just
  // started — the URL has to outlive the navigation the click schedules.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What happened to a recording without the operator asking for it. */
export type RecordingEvent = "interrupted" | "resumed" | "failed";
let notifyRecording: (event: RecordingEvent) => void = () => {};

/** Set who tells the operator about a {@link RecordingEvent}. Returns the undo. */
export function setRecordingNotifier(fn: (event: RecordingEvent) => void): () => void {
  notifyRecording = fn;
  return () => {
    if (notifyRecording === fn) notifyRecording = () => {};
  };
}

/** Build a finished take's file and hand it to the browser. */
function saveTake({ recorder, chunks }: Take): Blob | null {
  if (chunks.length === 0) return null;
  try {
    const mimeType = recorder.mimeType || "video/webm";
    const blob = new Blob(chunks, { type: mimeType });
    download(blob, `altnautica-recording-${Date.now()}.${extensionFor(mimeType)}`);
    return blob;
  } catch (err) {
    console.warn("[webrtc-client] recording finalize failed", err);
    return null;
  }
}

/** Start one file off `stream`. Throws when the browser refuses the recorder. */
function beginTake(stream: MediaStream): void {
  const mimeType = pickRecordingMimeType();
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);
  // Each take keeps its own chunks: a stopped recorder still delivers its last
  // one, and that must land in its own file, not in the next take.
  const started: Take = { recorder, chunks: [] };

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) started.chunks.push(e.data);
  };
  recorder.onerror = (err) => console.warn("[webrtc-client] recorder error", err);
  // The recorder stops itself when it fails or the stream's tracks end: the
  // file is saved and the recording waits for the next session.
  recorder.onstop = () => {
    saveTake(started);
    if (getTake() !== started) return;
    setTake(null);
    markInterrupted();
  };

  recorder.start(1000); // 1-second chunks
  setTake(started);
}

/**
 * End the current file and resolve with its blob, or `null` when there is none.
 *
 * Resolves on the recorder's `stop` event, which the spec guarantees fires
 * *after* the final `dataavailable`; a blob built any earlier lacks the last
 * chunk. Never rejects: every caller runs this from a cleanup path or an
 * unawaited click handler, where a rejection would reach nobody.
 */
function endTake(): Promise<Blob | null> {
  const take = getTake();
  setTake(null);
  // An inactive recorder's own `stop` event saves its file.
  if (!take || take.recorder.state === "inactive") return Promise.resolve(null);

  const { promise, resolve } = Promise.withResolvers<Blob | null>();
  take.recorder.onstop = () => resolve(saveTake(take));
  try {
    take.recorder.stop();
  } catch (err) {
    console.warn("[webrtc-client] recorder stop failed", err);
    take.recorder.onstop = null;
    resolve(saveTake(take));
  }
  return promise;
}

function markInterrupted(): void {
  const store = useVideoStore.getState();
  if (store.videoRecording !== "recording") return;
  store.setVideoRecording("interrupted");
  notifyRecording("interrupted");
}

/** Start recording the displayed stream to a local file. */
export function startRecording(): void {
  const stream = getVideoElement()?.srcObject;
  if (!stream) {
    throw new Error("No active stream to record");
  }
  void endTake();
  beginTake(stream as MediaStream);
  useVideoStore.getState().setVideoRecording("recording");
}

/** Stop recording, download the file, and resolve with its blob. */
export function stopRecording(): Promise<Blob | null> {
  const saved = endTake();
  useVideoStore.getState().setVideoRecording("idle");
  return saved;
}

/**
 * The receive session is going away: save the file it was filling. The
 * operator's request stands, so {@link resumeRecording} starts the next file.
 */
export function interruptRecording(): void {
  void endTake();
  markInterrupted();
}

/** A receive session was installed: continue an interrupted recording in a new file. */
export function resumeRecording(stream: MediaStream): void {
  const store = useVideoStore.getState();
  if (store.videoRecording !== "interrupted") return;
  try {
    beginTake(stream);
  } catch (err) {
    console.warn("[webrtc-client] recording could not resume", err);
    store.setVideoRecording("idle");
    notifyRecording("failed");
    return;
  }
  store.setVideoRecording("recording");
  notifyRecording("resumed");
}

// Selecting another drone withdraws the request in the store. The file ends
// there and never runs on into the next drone's picture.
useVideoStore.subscribe((s, prev) => {
  if (s.videoRecording === "idle" && prev.videoRecording !== "idle") void endTake();
});

/**
 * Capture the current video frame as a PNG and download it.
 *
 * `toBlob`, not `toDataURL`: a 1080p frame base64-encodes to several
 * megabytes of string that is then parsed straight back into the same bytes,
 * which is a whole round trip to hand the download a Blob it could have had
 * directly.
 */
export function captureScreenshot(): Promise<Blob | null> {
  const el = getVideoElement();
  if (!el || el.readyState < 2) return Promise.resolve(null);

  const canvas = document.createElement("canvas");
  canvas.width = el.videoWidth;
  canvas.height = el.videoHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  ctx.drawImage(el, 0, 0);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => {
      if (blob) {
        download(blob, `altnautica-screenshot-${Date.now()}.png`);
      }
      resolve(blob);
    }, "image/png");
  });
}
