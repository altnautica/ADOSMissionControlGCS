/**
 * @module command/shared/VideoFeedOverlay
 * @description The cover a video tile shows while it has no picture: an icon,
 * a title, one line of detail and an optional action. It sits below the
 * transport switcher and the action buttons, which stay usable.
 *
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { CameraOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type OverlayTone = "muted" | "busy" | "warning" | "error";

const ICON_TONE: Record<OverlayTone, string> = {
  muted: "text-text-tertiary",
  busy: "text-accent-primary animate-spin",
  warning: "text-status-warning",
  error: "text-status-error",
};

export function VideoFeedOverlay({
  tone,
  title,
  body,
  children,
}: {
  tone: OverlayTone;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  const Icon = tone === "busy" ? Loader2 : CameraOff;
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-bg-primary p-4 text-center">
      <Icon className={cn("h-7 w-7", ICON_TONE[tone])} aria-hidden />
      <p className={cn("text-xs", tone === "error" ? "text-status-error" : "text-text-secondary")}>{title}</p>
      {body && <p className="max-w-72 text-2xs text-text-tertiary">{body}</p>}
      {children}
    </div>
  );
}
