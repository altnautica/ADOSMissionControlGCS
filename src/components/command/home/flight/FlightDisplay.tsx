"use client";

/**
 * @module home/flight/FlightDisplay
 * @description The primary flight display: the drone's live picture with the
 * flight symbology over it, or an artificial horizon while there is no picture
 * (or the operator prefers the horizon). It repaints when telemetry arrives,
 * at most once a frame, without a React render, and once a second so readings
 * whose stream stopped go dark.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Compass, Video, VideoOff } from "lucide-react";
import { VideoFeedCard } from "@/components/command/shared/VideoFeedCard";
import { VideoDiagnosisDialog } from "@/components/command/video-diagnosis";
import { useDemoFeedPlaying } from "@/components/cockpit/CockpitDemoStream";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { batteryBand, useBatteryThresholds } from "@/lib/battery-bands";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { cn } from "@/lib/utils";
import { useNodeHomePrefs, useNodeHomeStore } from "@/stores/node-home-store";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useVideoStore } from "@/stores/video-store";
import { drawFlightDisplay, stripHeights, type FlightDisplayLabels, type FlightDisplayPalette } from "./draw-flight-display";
import { readFlightDisplay } from "./read-flight-display";

function readPalette(el: HTMLElement): FlightDisplayPalette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    ink: v("--hud-ink"),
    muted: v("--hud-muted"),
    good: v("--hud-good"),
    warn: v("--hud-warn"),
    crit: v("--hud-crit"),
    accent: v("--hud-primary"),
    skyTop: v("--horizon-sky-top"),
    skyLow: v("--horizon-sky-low"),
    groundHigh: v("--horizon-ground-high"),
    groundLow: v("--horizon-ground-low"),
    box: v("--horizon-box"),
  };
}

/** Picture or horizon behind the symbology, kept per profile. */
export function HorizonToggle({ profile }: { profile: string }) {
  const t = useTranslations("nodeHome.flight");
  const horizon = useNodeHomePrefs(profile).horizon === true;
  const update = useNodeHomeStore((s) => s.update);
  return (
    <SegmentedControl
      size="sm"
      ariaLabel={t("background")}
      value={horizon ? "horizon" : "video"}
      onChange={(v) => update(profile, { horizon: v === "horizon" })}
      options={[
        { value: "video", label: t("video"), icon: <Video size={13} aria-hidden />, iconOnly: true, title: t("video") },
        { value: "horizon", label: t("horizon"), icon: <Compass size={13} aria-hidden />, iconOnly: true, title: t("horizon") },
      ]}
    />
  );
}

export function FlightDisplay({ droneId, profile, hasVideo }: {
  droneId: string;
  profile: string;
  /** The node has a companion computer that can send a picture. */
  hasVideo: boolean;
}) {
  const t = useTranslations("nodeHome.flight");
  const tFeed = useTranslations("command.videoFeedCard");
  const [diagnosing, setDiagnosing] = useState(false);
  const horizon = useNodeHomePrefs(profile).horizon === true;
  const demoFeed = useDemoFeedPlaying(droneId);
  const streaming = useVideoStore((s) => s.isStreaming);
  const picture = hasVideo && (streaming || demoFeed) && !horizon;
  const thresholds = useBatteryThresholds();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const labels: FlightDisplayLabels = {
      armed: t("armed"),
      disarmed: t("disarmed"),
      noAttitude: t("noAttitude"),
      noFix: t("noFix"),
      sats: t("sats"),
    };
    let palette = readPalette(canvas);
    let raf = 0;
    const paint = () => {
      raf = 0;
      const { clientWidth: w, clientHeight: h } = canvas;
      if (w === 0 || h === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const strips = stripHeights(w, h);
        canvas.parentElement?.style.setProperty("--strip-top", `${strips.top}px`);
        canvas.parentElement?.style.setProperty("--strip-bottom", `${strips.bottom}px`);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const frame = readFlightDisplay();
      drawFlightDisplay(ctx, w, h, frame, palette, labels, {
        overPicture: picture,
        batteryBand: batteryBand(frame.batteryPct, thresholds),
      });
    };
    const schedule = () => {
      if (raf === 0) raf = requestAnimationFrame(paint);
    };
    schedule();
    const offTelemetry = useTelemetryStore.subscribe(schedule);
    const ageing = setInterval(schedule, 1000);
    const resized = new ResizeObserver(schedule);
    resized.observe(canvas);
    const themed = new MutationObserver(() => {
      palette = readPalette(canvas);
      schedule();
    });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      cancelAnimationFrame(raf);
      offTelemetry();
      clearInterval(ageing);
      resized.disconnect();
      themed.disconnect();
    };
  }, [picture, thresholds, t]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-media">
      {hasVideo && (
        // Mounted while the horizon covers it, so the picture is there at once
        // when it starts or the operator asks for it.
        <div className={cn("absolute inset-x-0 bottom-[var(--strip-bottom,0px)] top-[var(--strip-top,0px)]", !picture && "invisible")}>
          <VideoFeedCard droneId={droneId} chrome="bare" caption={false} />
        </div>
      )}
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t("label")}
        data-testid="flight-display"
        data-background={picture ? "video" : "horizon"}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      {hasVideo && !horizon && !picture && (
        // The picture's own buttons are hidden with it, so this one opens the check.
        <button
          type="button"
          onClick={() => setDiagnosing(true)}
          className="focus-ring absolute left-1/2 top-[calc(var(--strip-top,0px)+0.375rem)] flex -translate-x-1/2 items-center gap-1 rounded bg-scrim/70 px-1.5 py-0.5 text-2xs text-text-secondary transition-colors hover:text-text-primary"
        >
          <VideoOff size={11} aria-hidden />
          <span>{t("noVideo")}</span>
          <span aria-hidden>·</span>
          <span className="underline underline-offset-2">{tFeed("diagnose")}</span>
        </button>
      )}
      {diagnosing && (
        <VideoDiagnosisDialog deviceId={deviceIdFromNodeId(droneId) ?? droneId} onClose={() => setDiagnosing(false)} />
      )}
    </div>
  );
}
