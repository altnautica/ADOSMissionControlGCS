"use client";

/**
 * @module flight/VideoDegradedBand
 * @description The band across the top of a picture that stopped: the receive
 * path is still installed and the last frame is still on screen, but nothing
 * new is shown. Drawn by every surface of the focused drone's feed except the
 * cockpit, which has its own banner.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useVideoStore } from "@/stores/video-store";

/** `className` moves the band clear of the surface's own top controls. */
export function VideoDegradedBand({ className }: { className?: string }) {
  const t = useTranslations("cockpit.video");
  const reason = useVideoStore((s) => (s.isStreaming ? s.degradedReason : null));
  if (reason === null) return null;
  return (
    <div
      className={cn(
        "absolute inset-x-0 top-0 z-10 flex items-center justify-center bg-status-error/85 px-2 py-1 text-center",
        className,
      )}
      data-video-degraded={reason}
      role="status"
    >
      <span className="text-2xs font-mono font-semibold text-on-status">
        {reason === "ice-disconnect" ? t("frozenLinkLost") : t("frozenNoFrames")}
      </span>
    </div>
  );
}
