/**
 * @module video/webrtc/stats-tracker
 * @description The shared cockpit session's 1 Hz `pc.getStats()` sweep. It
 * publishes fps, network RTT, jitter-buffer wait, codec, bitrate and packet
 * loss to the video store, and runs the receiver's jitter-buffer controller on
 * the same reading. The counters, the rates and the controller are the shared
 * ones (`./video-stats`, `./jitter`).
 *
 * The previous reading lives in `useVideoStore._pollState` so Turbopack HMR
 * re-evaluating this module does not reset the rates mid-session.
 *
 * The frozen-stream watchdog also lives here, and it is armed in every
 * build. A silent stall is the one video failure that reports healthy on
 * every surface, so the recovery path for it must also be the one that runs
 * during development.
 *
 * @license GPL-3.0-only
 */

import { useVideoStore } from "@/stores/video-store";
import { JitterTuner } from "./jitter";
import { getPc } from "./session-state";
import { inboundVideoCounters, videoStatsBetween, type VideoStatsSample } from "./video-stats";
import { VIDEO_DECODE_STALL_MS, VIDEO_NO_FRAME_MS } from "./video-transport";

let statsInterval: ReturnType<typeof setInterval> | null = null;

/** The polled session's jitter-buffer controller. A new session starts a new
 *  one: a depth learnt on the previous link says nothing about this one. */
let tuner: JitterTuner | null = null;

/** The jitter-buffer floor the receiver last took from the loop, in ms. */
export function currentJitterTargetMs(): number {
  return tuner?.floorMs ?? 0;
}

// When the page is hidden the browser legitimately pauses frame
// production for a backgrounded <video>. We reset the progress baseline on
// every visibility change so the watchdog never fires for a tab the user
// simply switched away from. Registered once per polling session.
let visibilityHandler: (() => void) | null = null;

function armVisibilityReset(): void {
  if (typeof document === "undefined" || visibilityHandler) return;
  visibilityHandler = () => {
    useVideoStore.getState().setPollState({ lastProgressTime: Date.now() });
  };
  document.addEventListener("visibilitychange", visibilityHandler);
}

function disarmVisibilityReset(): void {
  if (typeof document === "undefined" || !visibilityHandler) return;
  document.removeEventListener("visibilitychange", visibilityHandler);
  visibilityHandler = null;
}

/**
 * Stop polling, tear down the active stream, and raise the stall signal
 * so the owning video surface re-fetches the offer. Mirrors the
 * "failed"-path teardown in the per-flow modules (setStreaming(false) +
 * stopStatsPolling) and adds the one-way stall edge that the cascade hook
 * watches.
 */
function handleFrozenStream(): void {
  const store = useVideoStore.getState();
  stopStatsPolling();
  store.setVideoDegraded("no-progress");
  store.setStreaming(false);
  store.updateStats(null, null);
  store.signalVideoStall();
}

/** The selected pair's network round trip (browser to media server), or null
 *  while none has been measured. */
function roundTripMs(report: RTCStatsReport): number | null {
  let rtt: number | null = null;
  report.forEach((entry: RTCIceCandidatePairStats) => {
    if (entry.type !== "candidate-pair" || entry.state !== "succeeded" || !entry.nominated) return;
    if (entry.currentRoundTripTime !== undefined) rtt = Math.round(entry.currentRoundTripTime * 1000);
  });
  return rtt;
}

/** The video codec's short name ("H264" of "video/H264"), or "". */
function videoCodec(report: RTCStatsReport): string {
  let codecId: string | undefined;
  report.forEach((entry: RTCInboundRtpStreamStats) => {
    if (entry.type === "inbound-rtp" && entry.kind === "video") codecId = entry.codecId;
  });
  const mime = codecId ? ((report.get(codecId) as { mimeType?: string } | undefined)?.mimeType ?? "") : "";
  return mime.slice(mime.indexOf("/") + 1);
}

/** Publish one reading of the session: its rates since the previous one, and
 *  the frame progress the watchdog judges. */
function publish(report: RTCStatsReport): void {
  const inbound = inboundVideoCounters(report);
  if (!inbound) return;
  tuner?.step(inbound);

  const store = useVideoStore.getState();
  const { sample: prev, lastProgressTime } = store._pollState;
  const sample: VideoStatsSample = { at: Date.now(), presentedFrames: null, inbound };
  const rates = prev ? videoStatsBetween(prev, sample) : null;
  const fps = rates?.decodedFps ?? null;
  const holdMs = rates?.jitterBufferMs ?? null;
  const rttMs = roundTripMs(report);
  const rtpJitterMs = Math.round(inbound.jitter * 1000);

  // Roll-up latency = network RTT + jitter-buffer wait, unknown until both are
  // measured. The breakdown gives the popover what it needs to attribute it.
  store.updateStats(
    fps === null ? null : Math.round(fps),
    rttMs === null || holdMs === null ? null : Math.round(rttMs + holdMs),
  );
  store.setReceiveLatency({
    rttMs: rttMs ?? undefined,
    jitterBufferMs: holdMs === null ? undefined : Math.round(holdMs),
    rtpJitterMs,
    framesDecoded: inbound.framesDecoded,
    framesDropped: inbound.framesDropped,
  });
  store.setVideoMetrics({
    codec: videoCodec(report),
    bitrateKbps: Math.round(rates?.kbps ?? 0),
    packetsLost: inbound.packetsLost,
    jitterMs: rtpJitterMs > 0 ? rtpJitterMs : Math.round(holdMs ?? 0),
  });
  // Only a newly decoded frame is progress for the watchdog. Bytes are not: a
  // wedged decoder keeps receiving them.
  const progressed = inbound.framesDecoded > (prev?.inbound?.framesDecoded ?? 0);
  store.setPollState({ sample, lastProgressTime: progressed ? sample.at : lastProgressTime });
}

/**
 * The frozen-stream watchdog. The native pc.onconnectionstatechange handler
 * detects transport-level disconnects, but a decoder wedge or a silently
 * frozen transport keeps connectionState at "connected" over a frozen last
 * frame. `disconnected` is judged too: that is exactly the state where the
 * picture freezes with everything else still reporting healthy.
 *
 * A hidden tab legitimately pauses frame production, so it is not judged;
 * a poll tick can race the visibilitychange baseline reset.
 */
function judgeProgress(pc: RTCPeerConnection): void {
  const judgeable = pc.connectionState === "connected" || pc.connectionState === "disconnected";
  if ((typeof document !== "undefined" && document.hidden) || !judgeable) return;
  const { _pollState, degradedReason, setVideoDegraded } = useVideoStore.getState();
  const stalledFor = Date.now() - _pollState.lastProgressTime;
  if (stalledFor >= VIDEO_DECODE_STALL_MS) handleFrozenStream();
  else if (stalledFor >= VIDEO_NO_FRAME_MS) {
    // A lost link already names the cause.
    if (degradedReason === null) setVideoDegraded("no-progress");
  } else if (degradedReason === "no-progress") setVideoDegraded(null);
}

/** Begin the 1 Hz stats poll. Idempotent. */
export function startStatsPolling(): void {
  if (statsInterval) return;

  // Reset polling state in the HMR-safe Zustand store
  useVideoStore.getState().resetPollState();
  useVideoStore.getState().setPollState({ lastProgressTime: Date.now() });
  armVisibilityReset();

  const interval = setInterval(async () => {
    const pc = getPc();
    if (!pc) return;
    const report = await pc.getStats();
    // Polling stopped or another connection took over while the report was
    // being gathered: these counters describe a session that is gone.
    if (statsInterval !== interval || pc !== getPc()) return;
    tuner ??= new JitterTuner(pc);
    publish(report);
    judgeProgress(pc);
  }, 1000);
  statsInterval = interval;
}

export function stopStatsPolling(): void {
  if (statsInterval) {
    clearInterval(statsInterval);
    statsInterval = null;
  }
  tuner = null;
  disarmVisibilityReset();
}
