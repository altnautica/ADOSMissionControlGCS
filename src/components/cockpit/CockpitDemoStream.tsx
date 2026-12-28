"use client";

/**
 * @module cockpit/CockpitDemoStream
 * @description Demo-only synthetic video for the cockpit stream switcher. In
 * demo mode there is no live WebRTC, so this paints a generated terrain
 * horizon per stream, each in its own tint, so switching the `1..N` tabs and
 * the PiP inset visibly change the picture without any hardware. The horizon
 * follows the demo aircraft's attitude and heading, so the HUD's own horizon
 * lies on it. It renders only in demo mode, carries a small "Demo" tag in its
 * top left corner (clear of the HUD's centre), and never renders for a real
 * node.
 *
 * {@link useDemoFeedActive} is the one answer to "is the demo feed the
 * picture": the video pane, the safety band's video cell and the top-right
 * stats all read it, so none of them reports NO VIDEO over a feed that is
 * visibly playing, and the pane does not dial real transports behind it.
 *
 * The palette comes from the cockpit's `--hud-*` roles, so the feed follows
 * the active theme (night vision included).
 *
 * Reused for both the main view (the active stream) and the PiP inset (a
 * specific stream id), and by the Overview video card.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";

import { useDemoMode } from "@/hooks/use-demo-mode";
import { streamDescriptorsFor } from "@/hooks/use-video-streams";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { PX_PER_DEG as PITCH_PX_PER_DEG } from "@/components/cockpit/AttitudeIndicator";
import { useSettingsStore } from "@/stores/settings-store";
import { useTelemetryStore } from "@/stores/telemetry-store";
import {
  useVideoStreamsStore,
  type StreamDescriptor,
  type StreamRole,
  streamRoleLabel,
} from "@/stores/video-streams-store";

/**
 * True when the cockpit for `droneId` shows the synthetic demo feed: demo
 * mode on and a demo node with at least one stream. False for an absent drone.
 */
export function useDemoFeedActive(droneId: string | undefined): boolean {
  const demo = useDemoMode();
  const count = useVideoStreamsStore((s) =>
    droneId ? (s.streamsByDrone[droneId]?.length ?? 0) : 0,
  );
  return demo && count > 0;
}

/**
 * {@link useDemoFeedActive} for a card with a transport menu: the demo feed is
 * the picture unless the operator switched video Off there.
 */
export function useDemoFeedPlaying(droneId: string | undefined): boolean {
  const off = useSettingsStore((s) => s.videoTransportMode === "off");
  return useDemoFeedActive(droneId) && !off;
}

/** The one stream a ground station republishes: the drone downlink it receives. */
const DEMO_DOWNLINK: StreamDescriptor[] = [
  { id: "downlink", index: 1, label: "downlink", kind: "concurrent" },
];

/**
 * In demo mode, list a node's streams for a surface that shows the demo feed
 * without the cockpit's stream switcher (which owns the list, and its
 * transport side effects, there), so {@link useDemoFeedActive} answers the
 * same on an Overview card as in the cockpit: the focused node's capability
 * roster, or with `downlink` the single relayed stream of a ground station.
 * A no-op outside demo mode.
 */
export function useDemoFeedRoster(droneId: string | undefined, downlink = false): void {
  const demo = useDemoMode();
  const cameras = useAgentCapabilitiesStore((s) => s.cameras);
  const videoStreams = useAgentCapabilitiesStore((s) => s.videoStreams);
  useEffect(() => {
    if (!demo || !droneId) return;
    useVideoStreamsStore
      .getState()
      .setStreams(droneId, downlink ? DEMO_DOWNLINK : streamDescriptorsFor(videoStreams, cameras));
  }, [demo, droneId, downlink, cameras, videoStreams]);
}

interface FeedPalette {
  /** Top of the sky, and the sky at the horizon. */
  sky: string;
  haze: string;
  far: string;
  near: string;
  ground: string;
  /** The ground at the bottom of the picture, and its furrow lines. */
  soil: string;
  line: string;
  ink: string;
}

/** A theme colour, read off the canvas's cockpit ancestor. */
function hudColour(style: CSSStyleDeclaration, role: string): string {
  return style.getPropertyValue(`--hud-${role}`).trim();
}

/**
 * A distinct tint per stream from the theme's HUD roles, so each feed reads
 * differently: thermal warm (the warn role), wide EO the good role, EO the
 * primary role. Mixed into black so the picture stays dark under the HUD.
 */
function paletteFor(
  el: HTMLElement,
  role: StreamRole | undefined,
  index: number,
): FeedPalette {
  const style = getComputedStyle(el);
  const accents = ["primary", "good", "warn", "lock"];
  const accentRole =
    role === "ir"
      ? "warn"
      : role === "eo_wide"
        ? "good"
        : role === "eo"
          ? "primary"
          : accents[(index - 1 + accents.length) % accents.length];
  const accent = hudColour(style, accentRole);
  const ink = hudColour(style, "ink");
  const tint = (pct: number) => `color-mix(in oklch, ${accent} ${pct}%, black)`;
  return {
    sky: tint(16),
    haze: tint(46),
    far: tint(34),
    near: tint(24),
    ground: tint(20),
    soil: tint(8),
    line: `color-mix(in oklch, ${accent} 30%, transparent)`,
    ink: `color-mix(in oklch, ${ink} 92%, transparent)`,
  };
}

/**
 * Canvas 2D does not parse `color-mix()`. Resolve a CSS colour through an
 * element's computed style, which serialises it as an rgb()/color() value.
 * The probe's transitions are switched off first: under reduced motion every
 * element gets a near-zero `transition: all`, and a running colour transition
 * makes the computed value the previous colour instead of the one just set.
 */
function resolveColour(probe: HTMLElement, css: string): string {
  probe.style.setProperty("transition", "none", "important");
  probe.style.color = css;
  return getComputedStyle(probe).color;
}

/** The demo camera's horizontal field of view. */
const FOV_DEG = 70;
/** Ground passing under the camera, in furrow spacings per second. */
const GROUND_RATE = 0.35;
const FURROWS = 14;

/** A ridge line's height at a compass bearing, 0..1: whole-number harmonics,
 *  so the skyline closes on itself through north. */
function ridge(bearingDeg: number, seed: number): number {
  const a = (bearingDeg * Math.PI) / 180;
  return (
    0.5 +
    0.24 * Math.sin(5 * a + seed) +
    0.16 * Math.sin(13 * a + 2.1 * seed) +
    0.1 * Math.sin(29 * a + 3.7 * seed)
  );
}

interface Attitude {
  roll: number;
  pitch: number;
  yaw: number;
}

/** Sky, two ridges and furrowed ground, seen at an attitude (degrees). */
function drawTerrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: FeedPalette,
  att: Attitude,
  t: number,
): void {
  const pxPerDeg = w / FOV_DEG;
  // Half the diagonal: the scene still fills the frame when it is banked.
  const r = Math.hypot(w, h) / 2 + Math.abs(att.pitch) * PITCH_PX_PER_DEG;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-att.roll * Math.PI) / 180);
  ctx.translate(0, att.pitch * PITCH_PX_PER_DEG);

  const sky = ctx.createLinearGradient(0, -h * 0.7, 0, 0);
  sky.addColorStop(0, pal.sky);
  sky.addColorStop(1, pal.haze);
  ctx.fillStyle = sky;
  ctx.fillRect(-r, -r, 2 * r, r);

  for (const [colour, scale, seed] of [
    [pal.far, 0.13, 1.3],
    [pal.near, 0.07, 4.2],
  ] as const) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(-r, 1);
    for (let x = -r; x <= r; x += 6) ctx.lineTo(x, -ridge(att.yaw + x / pxPerDeg, seed) * h * scale);
    ctx.lineTo(r, 1);
    ctx.fill();
  }

  const ground = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  ground.addColorStop(0, pal.ground);
  ground.addColorStop(1, pal.soil);
  ctx.fillStyle = ground;
  ctx.fillRect(-r, 0, 2 * r, r);

  // Furrows across the track, closing up toward the horizon.
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const phase = (t * GROUND_RATE) % 1;
  for (let k = 0; k < FURROWS; k++) {
    const y = (h * 0.6) / (k + 1 - phase);
    if (y > r) continue;
    ctx.moveTo(-r, y);
    ctx.lineTo(r, y);
  }
  ctx.stroke();
  ctx.restore();
}

interface CockpitDemoStreamProps {
  droneId: string;
  /** Render this specific stream (the PiP inset). Omit for the active stream. */
  streamId?: string;
  /** False where the surface names the picture, and says it is a demo, itself. */
  caption?: boolean;
}

export function CockpitDemoStream({ droneId, streamId, caption = true }: CockpitDemoStreamProps) {
  const active = useDemoFeedActive(droneId);
  const streams = useVideoStreamsStore((s) => s.streamsByDrone[droneId]);
  const activeId = useVideoStreamsStore((s) => s.activeStreamIdByDrone[droneId]);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const inset = streamId != null;
  const list = streams ?? [];
  const target =
    streamId != null
      ? list.find((s) => s.id === streamId)
      : (list.find((s) => s.id === activeId) ?? list[0]);

  // The effect reads only these primitives (not the descriptor object) so it
  // re-runs on an actual stream change, not on every store snapshot.
  const count = list.length;
  const targetId = target?.id;
  const targetIndex = target?.index ?? 0;
  const targetLabel = target?.label ?? "";
  const targetRole = target?.role;

  useEffect(() => {
    if (!active || targetId == null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const tag = `Demo ${targetIndex}/${count}`;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    let raf = 0;
    let start: number | null = null;
    let theme: string | null = null;
    let pal: FeedPalette | null = null;
    let labelTop = 0;

    const draw = (ts: number) => {
      // Re-read the palette when the theme changes under a running feed.
      const current = document.documentElement.dataset.theme ?? "";
      if (pal === null || current !== theme) {
        theme = current;
        const raw = paletteFor(canvas, targetRole, targetIndex);
        pal = {
          sky: resolveColour(canvas, raw.sky),
          haze: resolveColour(canvas, raw.haze),
          far: resolveColour(canvas, raw.far),
          near: resolveColour(canvas, raw.near),
          ground: resolveColour(canvas, raw.ground),
          soil: resolveColour(canvas, raw.soil),
          line: resolveColour(canvas, raw.line),
          ink: resolveColour(canvas, raw.ink),
        };
        // The flight screen's main picture runs under the top bar: the tag
        // starts below it. An inset has its own box.
        labelTop = inset ? 0 : parseFloat(getComputedStyle(canvas).getPropertyValue("--fs-bar-b")) || 0;
      }
      if (start == null) start = ts;
      const t = (ts - start) / 1000;
      const w = (canvas.width = canvas.clientWidth || 640);
      const h = (canvas.height = canvas.clientHeight || 360);

      const att = useTelemetryStore.getState().attitude.latest();
      drawTerrain(ctx, w, h, pal, { roll: att?.roll ?? 0, pitch: att?.pitch ?? 0, yaw: att?.yaw ?? 0 }, still ? 0 : t);

      if (caption) {
        ctx.textAlign = "left";
        ctx.fillStyle = pal.ink;
        ctx.font = "600 13px system-ui, sans-serif";
        ctx.fillText(streamRoleLabel(targetRole) ?? targetLabel, 12, labelTop + 24);
        ctx.font = "500 11px system-ui, sans-serif";
        ctx.fillText(tag, 12, labelTop + 39);
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, targetId, targetIndex, targetLabel, targetRole, count, inset, caption]);

  if (!active || !target) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}
