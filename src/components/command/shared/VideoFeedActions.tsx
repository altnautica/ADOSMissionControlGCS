"use client";

/**
 * @module command/shared/VideoFeedActions
 * @description The buttons over a video tile: snapshot, record,
 * picture-in-picture and fullscreen while there is a picture, and reconnect
 * and pop-out always, because reconnect is needed in the states without one.
 *
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import {
  Camera,
  Circle,
  ExternalLink,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  RefreshCw,
  Square,
  Stethoscope,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { captureScreenshot, startRecording, stopRecording } from "@/lib/video/webrtc-client";

/** Run a browser media action; a refusal is logged and leaves the picture alone. */
async function attempt(label: string, action: () => unknown) {
  try {
    await action();
  } catch (err) {
    console.warn(`[VideoFeedCard] ${label} failed`, err);
  }
}

function ActionButton({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn(
        "focus-ring rounded-md bg-scrim/50 p-1.5 transition-colors hover:bg-scrim/70 [&_svg]:size-3.5",
        active ? "text-status-error" : "text-text-secondary hover:text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

/** `isRecording` stays true while a recording waits for its picture, so Stop stays on screen. */
export function VideoFeedActions({
  videoEl,
  container,
  hasVideo,
  isRecording,
  isFullscreen,
  onReconnect,
  onDiagnose,
  onPopOut,
}: {
  videoEl: HTMLVideoElement | null;
  container: () => HTMLElement | null;
  hasVideo: boolean;
  isRecording: boolean;
  isFullscreen: boolean;
  onReconnect: () => void;
  /** Absent when no node is known to ask. */
  onDiagnose?: () => void;
  onPopOut?: () => void;
}) {
  const t = useTranslations("command.videoFeedCard");
  const toggleFullscreen = () =>
    attempt("fullscreen", () =>
      document.fullscreenElement ? document.exitFullscreen() : container()?.requestFullscreen?.(),
    );
  const togglePip = () =>
    attempt("picture-in-picture", () =>
      document.pictureInPictureElement
        ? document.exitPictureInPicture()
        : videoEl?.requestPictureInPicture?.(),
    );
  // The dialog renders on the page body, which a full-screen tile covers.
  const diagnose = async () => {
    if (document.fullscreenElement) await attempt("fullscreen", () => document.exitFullscreen());
    onDiagnose?.();
  };

  return (
    <div className="absolute right-2 top-2 z-20 flex items-center gap-1">
      {hasVideo && (
        <ActionButton label={t("captureScreenshot")} onClick={() => void attempt("snapshot", captureScreenshot)}>
          <Camera />
        </ActionButton>
      )}
      {(hasVideo || isRecording) && (
        <ActionButton
          label={isRecording ? t("stopRecording") : t("startRecording")}
          active={isRecording}
          onClick={() => void attempt("record", isRecording ? stopRecording : startRecording)}
        >
          {isRecording ? <Square className="fill-current" /> : <Circle />}
        </ActionButton>
      )}
      {hasVideo && (
        <>
          <ActionButton label={t("pictureInPicture")} onClick={() => void togglePip()}>
            <PictureInPicture2 />
          </ActionButton>
          <ActionButton
            label={isFullscreen ? t("exitFullscreen") : t("enterFullscreen")}
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? <Minimize2 /> : <Maximize2 />}
          </ActionButton>
        </>
      )}
      <ActionButton label={t("reconnectVideo")} onClick={onReconnect}>
        <RefreshCw />
      </ActionButton>
      {onDiagnose && (
        <ActionButton label={t("diagnose")} onClick={() => void diagnose()}>
          <Stethoscope />
        </ActionButton>
      )}
      {onPopOut && (
        <ActionButton label={t("popOutVideo")} onClick={onPopOut}>
          <ExternalLink />
        </ActionButton>
      )}
    </div>
  );
}
