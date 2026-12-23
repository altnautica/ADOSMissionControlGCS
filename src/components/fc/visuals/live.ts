"use client";

/**
 * @module fc/visuals/live
 * @description Live motion for the configuration drawings without a React
 * render per sample. One animation frame serves every mounted drawing: it runs
 * when telemetry arrived, at most once a frame, and once a second so a reading
 * whose stream stopped goes dark. Each drawing writes what moved to its own
 * elements.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { isFresh } from "@/lib/telemetry/freshness";
import { useTelemetryStore } from "@/stores/telemetry-store";

type TelemetryState = ReturnType<typeof useTelemetryStore.getState>;

/** Rings whose samples carry a timestamp. */
export type LiveChannel =
  | "attitude" | "position" | "vfr" | "battery" | "gps" | "rc" | "servoOutput" | "ekf" | "vibration"
  | "wind" | "radio" | "distanceSensor" | "obstacle" | "gimbal" | "scaledImu" | "estimatorStatus" | "homePosition";

type Sample<K extends LiveChannel> = NonNullable<ReturnType<TelemetryState[K]["latest"]>>;

/** The newest sample of a channel, or null when none is current. */
export function live<K extends LiveChannel>(channel: K): Sample<K> | null {
  const sample = useTelemetryStore.getState()[channel].latest() as Sample<K> | undefined;
  return sample && isFresh(sample.timestamp, Date.now()) ? sample : null;
}

/** The newest output pulses of one bank: a vehicle sends each bank as a message of its own, one after another. */
export function liveOutputs(port: number): Sample<"servoOutput"> | null {
  const { servoOutput } = useTelemetryStore.getState();
  const now = Date.now();
  for (let i = servoOutput.length - 1; i >= 0; i--) {
    const sample = servoOutput.get(i)!;
    if (!isFresh(sample.timestamp, now)) return null;
    if (sample.port === port) return sample;
  }
  return null;
}

const AGEING_MS = 1000;
const painters = new Set<() => void>();
let raf = 0;
let stop: (() => void) | null = null;

function schedule() {
  if (raf !== 0) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    for (const paint of painters) paint();
  });
}

function join(paint: () => void): () => void {
  painters.add(paint);
  if (!stop) {
    const off = useTelemetryStore.subscribe(schedule);
    const ageing = setInterval(schedule, AGEING_MS);
    stop = () => {
      off();
      clearInterval(ageing);
      cancelAnimationFrame(raf);
      raf = 0;
    };
  }
  schedule();
  return () => {
    painters.delete(paint);
    if (painters.size === 0) {
      stop?.();
      stop = null;
    }
  };
}

/** Calls `paint` on every live frame while mounted, always the latest closure. */
export function useLive(paint: () => void): void {
  const latest = useRef(paint);
  useEffect(() => {
    latest.current = paint;
    schedule();
  });
  useEffect(() => join(() => latest.current()), []);
}

/** Shows or hides an element without leaving its last position on screen. */
export function show(el: Element | null, visible: boolean): void {
  if (el) (el as SVGElement).style.display = visible ? "" : "none";
}

export function write(el: Element | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** RC and servo pulses span 1000 to 2000 µs. */
export const pulse01 = (us: number) => clamp01((us - 1000) / 1000);
