"use client";

/**
 * @module LcdPagePreview
 * @description Shows a 240x160 thumbnail of whatever the agent's local
 * LCD is rendering right now. Polls the snapshot URL at 1 Hz, cache-busts
 * on every poll, and falls back to a placeholder when the agent has not
 * shipped a snapshot endpoint or the request 404s. Lazy-loads the image
 * once the card scrolls into view so off-screen instances do not burn
 * heartbeats.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Monitor, Loader2, ImageOff } from "lucide-react";
import { Card } from "@/components/ui/card";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";

const POLL_INTERVAL_MS = 1000;
const PREVIEW_W = 240;
const PREVIEW_H = 160;

export function LcdPagePreview({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const display = caps?.display;
  const loaded = caps?.loaded ?? false;
  const agentUrl = useNodeDirectAgent(nodeDeviceId)?.agentUrl;
  const t = useTranslations("hardware.lcdPagePreview");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [errored, setErrored] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Lazy mount: only start polling once the card scrolls into view.
  // Falls back to immediate visibility when IntersectionObserver is
  // missing (older browsers, some test environments).
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !containerRef.current) {
      setVisible(true);
      return;
    }
    const el = containerRef.current;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            obs.disconnect();
            return;
          }
        }
      },
      { rootMargin: "100px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const url = display?.snapshotUrl ?? null;
  /** A snapshot is on its way; the next one waits for it. */
  const pendingRef = useRef(false);

  // 1 Hz polling. The src is recomputed on every tick so the browser
  // refetches the framebuffer thumbnail. A snapshot slower than the poll is
  // left to finish, or it would be replaced before it ever showed. Pauses
  // while the tab is hidden and tears down on unmount.
  useEffect(() => {
    if (!visible || !loaded) return;
    pendingRef.current = false;
    if (!url) {
      setSrc(null);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      if (cancelled || pendingRef.current) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const cacheBust = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
      // Re-arm the image before each poll. onError unmounts the <img> (the
      // render gate is `src && !errored`), and onLoad is the only place that
      // clears `errored` — so without resetting it here a single transient
      // 404/blip would freeze the placeholder for the rest of the session
      // even after the endpoint recovers. Clearing it lets the <img> remount
      // against the fresh URL and retry every second.
      pendingRef.current = true;
      setErrored(false);
      setSrc(cacheBust);
    };

    tick();
    timer = setInterval(tick, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) tick();
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [visible, loaded, url]);

  // Don't render if the agent has no display bound. The Hardware
  // page already hides the parent wrapper in that case, but this
  // keeps the component a no-op when used elsewhere.
  if (!loaded || !display || display.type === "none") {
    return null;
  }

  const hostname = (() => {
    if (!agentUrl) return "agent";
    try {
      const u = new URL(agentUrl);
      return u.hostname.replace(/\.local$/, "");
    } catch {
      return "agent";
    }
  })();
  const activePage = display.activePage ?? "-";

  return (
    <Card
      title={t("title")}
      icon={Monitor}
      trailing={
        refreshing && (
          <Loader2 size={12} className="animate-spin text-text-tertiary" aria-label={t("refresh")} role="status" />
        )
      }
    >
      <div ref={containerRef} className="m-auto flex flex-col items-center gap-2 py-2">
        <div
          className="flex items-center justify-center overflow-hidden rounded-md bg-bg-tertiary"
          style={{ width: PREVIEW_W, height: PREVIEW_H }}
        >
          {src && !errored ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={t("title")}
              width={PREVIEW_W}
              height={PREVIEW_H}
              className="h-full w-full object-contain"
              loading="lazy"
              onLoadStart={() => setRefreshing(true)}
              onLoad={() => {
                pendingRef.current = false;
                setRefreshing(false);
                setErrored(false);
              }}
              onError={() => {
                pendingRef.current = false;
                setRefreshing(false);
                setErrored(true);
              }}
            />
          ) : (
            <div className="flex flex-col items-center gap-1 text-text-tertiary">
              <ImageOff size={20} />
              <span className="text-2xs">
                {t("noSnapshot")}
              </span>
            </div>
          )}
        </div>
        <p className="font-mono text-2xs text-text-tertiary">
          {t("captionDevice", { host: hostname, page: activePage })}
        </p>
      </div>
    </Card>
  );
}
