"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSurfaceGate } from "@/hooks/use-surface-gate";
import { useVideoStore } from "@/stores/video-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { CAMERA_RECOVERY_ACTIVE_STATES } from "@/lib/agent/camera-recovery";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
// Static import for webrtc-client. Dynamic
// imports inside useEffect were causing Turbopack to HMR-reload the
// module on every unrelated edit, wiping module-level stats state and
// orphaning the active RTCPeerConnection. Static import puts the module
// in the parent's import graph so HMR only invalidates it on direct
// edits to webrtc-client.ts itself.
import { setVideoElement } from "@/lib/video/webrtc-client";
// Shared singleton-video connection brain (gate + cascade + retry + stall).
// The Fly pane uses the exact same hook so the two surfaces can't diverge.
import { useSingletonAgentVideo } from "@/hooks/use-singleton-agent-video";
import { VideoDegradedBand } from "@/components/flight/VideoDegradedBand";
import { VideoTransportSwitcher } from "./VideoTransportSwitcher";
import { VideoStatsStrip } from "./VideoStatsStrip";
import { VideoFeedActions } from "./VideoFeedActions";
import { VideoFeedOverlay } from "./VideoFeedOverlay";
import { useVideoLatencyPoll } from "@/hooks/use-video-latency-poll";
import { useResolvedAgentVideo } from "@/hooks/use-resolved-agent-video";
import { CockpitDemoStream, useDemoFeedPlaying, useDemoFeedRoster } from "@/components/cockpit/CockpitDemoStream";
import { VideoDiagnosisDialog } from "@/components/command/video-diagnosis";
import { openVideoPopout } from "@/lib/video/popout";
import { useFleetMember } from "@/stores/ground-station/fleet-members-store";

interface VideoFeedCardProps {
  className?: string;
  /** The node shown; in demo mode its synthetic feed plays here as in the cockpit. */
  droneId?: string;
  /** The node is a ground station: its demo feed is the one drone downlink it relays. */
  downlink?: boolean;
  /**
   * `card` is a tile of its own: border, radius and a 16:9 floor. `bare` fills
   * whatever holds it, with no border, radius or height of its own.
   */
  chrome?: "card" | "bare";
  /** False where something drawn over the picture would lie on the demo feed's name. */
  caption?: boolean;
}

export function VideoFeedCard({ className, droneId, downlink = false, chrome = "card", caption = true }: VideoFeedCardProps) {
  const tq = useTranslations("command.videoFeedCard");
  const isStreaming = useVideoStore((s) => s.isStreaming);
  const videoRecording = useVideoStore((s) => s.videoRecording);
  const nodeDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);

  // A drone reached through a paired ground station has an empty singleton
  // store; the shared resolver falls back to the station's stream of it for
  // both the URL and the reported state.
  const { whepUrl: agentWhepUrl, videoState: agentVideoState, fleet } =
    useResolvedAgentVideo(deviceIdFromNodeId(droneId) ?? nodeDeviceId);
  // Live air-side camera state for the focused drone (distinct from the
  // static capability catalog). "missing" means the agent's video
  // pipeline found no primary camera right now; the recovery block, when
  // in an active state, means a self-heal is in flight.
  const liveCameraState = useAgentCapabilitiesStore((s) => s.cameraState);
  const cameraUsbRecovery = useAgentCapabilitiesStore(
    (s) => s.cameraUsbRecovery,
  );
  // User transport preference (persisted to IndexedDB)
  const transportMode = useSettingsStore((s) => s.videoTransportMode);
  // The demo node's synthetic feed is the picture unless video is switched
  // Off; nothing real is dialled behind it, so the switcher below gets no
  // "agent video stopped" state from the demo fleet rows while it plays.
  useDemoFeedRoster(droneId, downlink);
  const demoFeed = useDemoFeedPlaying(droneId);

  // Air-side SEI poll (1Hz). Idle while video isn't running; synthesises
  // values in demo mode so the popover always renders.
  useVideoLatencyPoll();

  // Callback ref for the video element. The previous useRef-only pattern
  // caused the cascade hook to receive `videoEl: null` on first render
  // and never re-trigger when the ref attached, because refs don't cause
  // re-renders. The callback ref calls setState when the element mounts,
  // which DOES trigger a re-render and lets the cascade hook see the
  // element on the next pass.
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const setVideoRef = useCallback((el: HTMLVideoElement | null) => {
    setVideoEl(el);
  }, []);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const diagnosedId = droneId ? (deviceIdFromNodeId(droneId) ?? droneId) : nodeDeviceId;
  // The pop-out plays through a ground station, so only its drones have one.
  const member = useFleetMember(diagnosedId);

  // Listen for fullscreenchange events so we keep our state in sync if the
  // user presses ESC or otherwise exits fullscreen outside our buttons.
  useEffect(() => {
    function onFullscreenChange() {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // Bind the video element to the webrtc-client helper
  // (used by snapshot/recording). Re-binds when the element changes.
  useEffect(() => {
    setVideoElement(videoEl);
    return () => setVideoElement(null);
  }, [videoEl]);

  // Live-edge catch-up removed: WebRTC manages its own playout timing via
  // the jitter buffer. The previous timer did video.currentTime seeks and
  // playbackRate changes that broke the H.264 decoder chain, causing video
  // freezes. mediamtx's built-in test page (no catchup logic) streams
  // indefinitely without issues — confirming the timer was the problem.

  // The shared singleton-video brain owns the enable gate + transport cascade
  // + indefinite retry + stall recovery. The Fly pane uses the identical hook,
  // so the two surfaces can never diverge.
  const {
    whepUrl: dialledUrl,
    state: cascadeState,
    activeTransport,
    error: cascadeError,
    retry: handleRetry,
    retryDelaySec,
    bridging,
  } = useSingletonAgentVideo({
    whepUrl: agentWhepUrl,
    transportMode,
    videoEl,
    agentVideoState,
    suspended: demoFeed,
    fleet,
  });

  const hasVideo = isStreaming;
  // Any picture on screen, the demo feed included, covers every placeholder.
  const covered = hasVideo || demoFeed;
  const cameraGate = useSurfaceGate("capability:camera");
  const noCamera = cameraGate.mode === "capability-missing";
  const tLink = useTranslations("linkUp");
  const showConnecting = cascadeState === "connecting" || bridging || agentVideoState === "starting";
  // Live air-side states, distinct from the static capability catalog.
  // A camera the agent reports missing right now (vs. a board the catalog
  // says never had one), and an in-flight self-heal. The recovering case
  // wins over the plain "missing" case so the operator sees the agent is
  // already acting on it.
  const airCameraRecovering =
    cameraUsbRecovery != null &&
    CAMERA_RECOVERY_ACTIVE_STATES.has(cameraUsbRecovery.state);
  const airCameraMissing = liveCameraState === "missing";
  const showAirSideCamera =
    (airCameraMissing || airCameraRecovering) && !covered;
  const showNoSignal =
    !covered &&
    !showConnecting &&
    cascadeState !== "failed" &&
    !noCamera &&
    !showAirSideCamera;
  const error = cascadeState === "failed" ? cascadeError : null;
  const framed = chrome === "card" && !isFullscreen;

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-media",
        framed && "rounded-lg border border-border-default",
        className,
      )}
    >
      {/* A card is 16:9 on its own; a taller neighbour stretches it and the
          picture is letterboxed. Bare, the container alone sets the size. */}
      <div className={cn("relative min-h-0 w-full flex-1", framed && "aspect-video")}>
        {/* Video element (always rendered, hidden when no signal) */}
        <video
          ref={setVideoRef}
          autoPlay
          muted
          playsInline
          className={cn(
            "absolute inset-0 w-full h-full object-contain bg-media",
            !hasVideo && (bridging ? "opacity-40" : "hidden")
          )}
        />
        {demoFeed && droneId && <CockpitDemoStream droneId={droneId} caption={caption} />}

        {/* Interactive transport switcher (always rendered, not gated on
            hasVideo so users can pin a mode before video starts). Surfaces
            agentVideoState so the dropdown can show "Agent video stopped"
            instead of a misleading mode label. Surfaces retryDelaySec so
            the pill can show "retrying in Xs" instead of flickering between
            FAILED and CONNECTING. */}
        <VideoTransportSwitcher
          activeTransport={activeTransport}
          cascadeState={cascadeState}
          cascadeError={cascadeError}
          onRetry={handleRetry}
          hasLanWhep={!!dialledUrl}
          agentVideoState={demoFeed ? "unknown" : agentVideoState}
          retryDelaySec={retryDelaySec}
        />

        {hasVideo && <VideoStatsStrip />}
        <VideoDegradedBand className="top-9" />

        {showNoSignal && <VideoFeedOverlay tone="muted" title={tq("noSignal")} />}

        {/* The board has no camera: attach one, there is no link to debug. The
            live air-side overlay wins, so the two never stack. */}
        {noCamera && !covered && !showAirSideCamera && (
          <VideoFeedOverlay tone="muted" title={tLink("no-camera.title")} body={tLink("no-camera.body")} />
        )}

        {/* The agent reports its camera missing now, or is bringing it back. */}
        {showAirSideCamera &&
          (airCameraRecovering ? (
            <VideoFeedOverlay tone="busy" title={tLink("no-camera.recovering.title")} />
          ) : (
            <VideoFeedOverlay
              tone="warning"
              title={tLink("no-camera.air-side.title")}
              body={tLink("no-camera.air-side.body")}
            />
          ))}

        {showConnecting && !covered && <VideoFeedOverlay tone="busy" title={tq("connecting")} />}

        {error && !covered && (
          <VideoFeedOverlay tone="error" title={error}>
            <Button size="sm" variant="secondary" icon={<RefreshCw size={12} />} onClick={handleRetry}>
              {tq("retry")}
            </Button>
          </VideoFeedOverlay>
        )}
      </div>

      {/* REC indicator (top-center, inside the video frame). It stays while the
          recording waits for the picture to come back. */}
      {videoRecording !== "idle" && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-scrim/70 backdrop-blur-sm">
          <span className={cn("w-2 h-2 rounded-full", videoRecording === "recording" ? "bg-status-error animate-pulse" : "border border-status-error")} />
          <span className="text-2xs font-mono font-semibold text-status-error tracking-widest">
            {videoRecording === "recording" ? "REC" : tq("recordingWaiting")}
          </span>
        </div>
      )}

      <VideoFeedActions
        videoEl={videoEl}
        container={() => containerRef.current}
        hasVideo={hasVideo}
        isRecording={videoRecording !== "idle"}
        isFullscreen={isFullscreen}
        onReconnect={handleRetry}
        onDiagnose={diagnosedId ? () => setDiagnosing(true) : undefined}
        onPopOut={
          member && (member.member.video.grid_path || member.member.video.main_path)
            ? () => openVideoPopout(member.member.device_id)
            : undefined
        }
      />
      {diagnosing && diagnosedId && (
        <VideoDiagnosisDialog deviceId={diagnosedId} onClose={() => setDiagnosing(false)} />
      )}
    </div>
  );
}
