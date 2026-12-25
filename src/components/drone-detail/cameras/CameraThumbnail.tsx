"use client";

/**
 * @module drone-detail/cameras/CameraThumbnail
 * @description A small live preview for one camera, on its own WHEP
 * connection so it never touches the shared cockpit session. While there is no
 * live picture (no URL, no WebRTC, a feed that dropped or froze) it shows nothing and
 * the card's static placeholder stays visible behind it.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useConnectedWhepKey } from "@/hooks/use-whep-key";
import { createWhepPlayer } from "@/lib/video/whep-player";

export function CameraThumbnail({
  whepUrl,
  className,
}: {
  /** Fully-resolved WHEP URL, or null/undefined when none is known. */
  whepUrl?: string | null;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  // Only open the WHEP peer connection once the card is on-screen, so a long
  // roster does not eagerly spin up N RTCPeerConnections for cards the operator
  // never scrolls to. Once visible it stays open. Falls open where the observer
  // is unavailable (test / older runtimes).
  const [visible, setVisible] = useState(false);
  const apiKey = useConnectedWhepKey(whepUrl);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: "150px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!visible || !whepUrl || !video || typeof RTCPeerConnection === "undefined") return;
    const player = createWhepPlayer({
      whepUrl,
      apiKey,
      video,
      onChange: ({ state }) => setPlaying(state === "live"),
    });
    player.start();
    return () => {
      player.stop();
      setPlaying(false);
    };
  }, [whepUrl, visible, apiKey]);

  return (
    <video
      ref={videoRef}
      muted
      autoPlay
      playsInline
      aria-hidden
      className={cn(
        "h-full w-full object-cover transition-opacity",
        playing ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}
