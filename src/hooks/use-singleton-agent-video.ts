"use client";

/**
 * @module use-singleton-agent-video
 * @description The one connection brain for the singleton agent-video surfaces
 * (the focused drone's Agent-tab feed and the Overview "Fly" pane). Both render
 * the same single WebRTC session, so they MUST gate, retry, and self-heal
 * identically — otherwise one surface streams while the other sticks on a
 * placeholder (exactly the Fly-tab-vs-Agent-tab divergence this hook removes).
 *
 * Wraps {@link useVideoTransportCascade} and adds:
 * - a synchronous enable gate (a ~9 s grace on `agentVideoState` leaving
 *   "running", during which the last URL is held too) so a single flaky agent
 *   poll can't tear down a healthy session, and so the gate is `true` on the first render when video is already
 *   running (a deferred effect-based gate was the bug — it missed the first
 *   cascade pass);
 * - indefinite fixed-interval auto-retry while the agent reports the video
 *   service running, so the feed self-heals whenever the link recovers;
 * - a stall re-cascade driven by the frozen-stream watchdog and by a peer
 *   connection that was lost.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { VIDEO_NOT_RUNNING_GRACE_MS } from "@/lib/video/webrtc-constants";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useDroneManager } from "@/stores/drone-manager";
import { useVideoStore } from "@/stores/video-store";
import {
  useVideoTransportCascade,
  type CascadeResult,
} from "@/hooks/use-video-transport-cascade";

type TransportMode = "auto" | "lan-whep" | "off";

/**
 * Auto-recovery interval, fixed.
 *
 * Not exponential, and with no attempt cap. The previous loop doubled 3 s to
 * a 30 s ceiling, which on a link that flaps for a minute leaves the operator
 * waiting half a minute for a reconnect that would have succeeded
 * immediately. A recovery loop on an aircraft has one job — keep trying at a
 * rate that is cheap and predictable — and any ceiling, cap, or terminal
 * failed state is a state that needs a human to clear.
 */
const RETRY_DELAY_SEC = 3;

interface SingletonAgentVideoOpts {
  /** Effective LAN WHEP URL to dial (a manual override URL wins over the
   *  auto-discovered agent URL; the caller resolves which). */
  whepUrl: string | null;
  /** User transport preference (auto / pinned / off). */
  transportMode: TransportMode;
  /** The bound <video> element (callback-ref'd so the cascade re-runs on mount). */
  videoEl: HTMLVideoElement | null;
  /** The agent's reported video state for the source being dialled, as
   *  resolved by {@link useResolvedAgentVideo} (singleton store, else the
   *  funnelled fleet-status row). The enable, retry and stall gates key off
   *  it, so it must describe the same source as `whepUrl`. */
  agentVideoState: string;
  /** Force the session enabled even when the agent does not report video
   *  running — used for a manual override (e.g. a SITL/Gazebo URL) that has no
   *  agent video state but must still connect. */
  forceEnabled?: boolean;
  /** Keep every transport idle: something else (the demo feed) is the
   *  picture, so nothing real is dialled behind it. */
  suspended?: boolean;
}

export interface SingletonAgentVideoResult {
  /** The URL being dialled: the caller's, or the node's last one while its
   *  agent briefly reports none. */
  whepUrl: string | null;
  state: CascadeResult["state"];
  activeTransport: CascadeResult["activeTransport"];
  error: string | null;
  /** Manual reconnect: re-runs the cascade immediately. */
  retry: () => void;
  /** Seconds until the next automatic retry (0 when not waiting). */
  retryDelaySec: number;
}

export function useSingletonAgentVideo({
  whepUrl,
  transportMode,
  videoEl,
  agentVideoState,
  forceEnabled = false,
  suspended = false,
}: SingletonAgentVideoOpts): SingletonAgentVideoResult {
  const videoStallSignal = useVideoStore((s) => s.videoStallSignal);

  const [retryKey, setRetryKey] = useState(0);
  const [retryDelaySec, setRetryDelaySec] = useState(0);

  const handleRetry = useCallback(() => {
    setRetryDelaySec(0);
    setRetryKey((k) => k + 1);
  }, []);

  // Stabilise the enabled flag: the agent must report video as not running
  // for the whole grace window before the session is disabled, so a single
  // transient poll doesn't kill a healthy WebRTC session, and the gate is
  // already true on the first render when video is running. A manual override
  // forces it on regardless of the agent's reported state. Measured in time,
  // not in renders: a steady "stopped" report never changes the prop.
  const liveGate = forceEnabled || agentVideoState === "running";
  const [stableEnabled, setStableEnabled] = useState(true);
  useEffect(() => {
    if (liveGate) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStableEnabled(true);
      return;
    }
    const handle = setTimeout(() => setStableEnabled(false), VIDEO_NOT_RUNNING_GRACE_MS);
    return () => clearTimeout(handle);
  }, [liveGate]);

  // An agent whose video is not running advertises no URL, and the URL is what
  // the session is keyed by. The node's last one is held for the same grace,
  // so the connection, not one status poll, decides when a session ends. A
  // manual override is the operator's own and is not held once removed.
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const nodeDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const [held, setHeld] = useState({ url: forceEnabled ? null : whepUrl, selectedDroneId, nodeDeviceId });
  const sameNode = held.selectedDroneId === selectedDroneId && held.nodeDeviceId === nodeDeviceId;
  const dialledUrl = whepUrl ?? (sameNode && stableEnabled ? held.url : null);
  const nextHeld = forceEnabled ? null : dialledUrl;
  if (!sameNode || held.url !== nextHeld) {
    setHeld({ url: nextHeld, selectedDroneId, nodeDeviceId });
  }

  const cascade = useVideoTransportCascade({
    agentWhepUrl: dialledUrl,
    transportMode,
    videoEl,
    retryKey,
    enabled: stableEnabled && !suspended,
    // The hero hold outlives a "not running" stretch: that stretch is often
    // the encoder respawning, and releasing here would demote the drone.
    holdHero: !suspended,
  });

  // A healthy connect stops any pending countdown display.
  useEffect(() => {
    if (cascade.state === "connected") setRetryDelaySec(0);
  }, [cascade.state]);

  // The stall edge: the frozen-stream watchdog saw no decoded frame, or the
  // peer connection was lost. Re-cascade so the WHEP offer is re-fetched (WHEP
  // cannot renegotiate in place). A stall raised while the agent reports no
  // video waits for it to report video again; once the session has been
  // disabled there is nothing left to redial.
  const lastHandledStallRef = useRef(videoStallSignal);
  useEffect(() => {
    if (videoStallSignal === lastHandledStallRef.current) return;
    if (stableEnabled && !liveGate) return;
    lastHandledStallRef.current = videoStallSignal;
    if (!stableEnabled) return;
    setRetryDelaySec(0);
    setRetryKey((k) => k + 1);
  }, [videoStallSignal, liveGate, stableEnabled]);

  // Indefinite fixed-interval auto-retry while the agent reports the video
  // service running (or a manual override is forcing the session) — the feed
  // self-heals whenever the link recovers, at the same predictable rate on
  // attempt one and attempt one thousand.
  useEffect(() => {
    if (cascade.state !== "failed" || !liveGate) return;
    setRetryDelaySec(RETRY_DELAY_SEC);
    const handle = setTimeout(() => {
      setRetryDelaySec(0);
      setRetryKey((k) => k + 1);
    }, RETRY_DELAY_SEC * 1000);
    return () => clearTimeout(handle);
  }, [cascade.state, liveGate]);

  return {
    whepUrl: dialledUrl,
    state: cascade.state,
    activeTransport: cascade.activeTransport,
    error: cascade.error,
    retry: handleRetry,
    retryDelaySec,
  };
}
