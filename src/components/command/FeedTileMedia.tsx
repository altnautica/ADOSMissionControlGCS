"use client";

/**
 * @module FeedTileMedia
 * @description What a fleet tile shows when it has no picture: a flight
 * controller's attitude and heading, or a host's CPU and memory history. Both
 * fill the tile's media zone, so every tile keeps one shape.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { NO_VALUE } from "@/components/ui/stat";
import { freshOnly } from "@/lib/telemetry/freshness";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { Sparkline } from "./shared/Sparkline";
import { useNodeLoadHistoryStore } from "./fleet/node-load-history";

/** Pixels the horizon moves per degree of pitch. */
const PITCH_PX = 1.1;
/** Pixels per degree of heading on the compass tape, labelled every 30°. */
const TAPE_PX = 1.6;
const TAPE_LABELS = ["N", "30", "60", "E", "120", "150", "S", "210", "240", "W", "300", "330"];

/** Live attitude and heading, drawn from the drone's own telemetry record
 * through refs: a frame costs three transforms and no React render. */
export function AttitudeTile({ droneId }: { droneId: string }) {
  const t = useTranslations("commandFleet");
  const horizonRef = useRef<SVGGElement>(null);
  const tapeRef = useRef<SVGGElement>(null);
  const headingRef = useRef<SVGTextElement>(null);
  const rootRef = useRef<SVGSVGElement>(null);
  const emptyRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let raf = 0;
    let shown: string | null = null;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const sample = freshOnly(
        useTelemetryStore.getState().byDrone.get(droneId)?.rings.attitude.latest(),
        Date.now(),
      );
      const key = sample ? `${sample.roll.toFixed(1)}/${sample.pitch.toFixed(1)}/${sample.yaw.toFixed(0)}` : "";
      if (key === shown) return;
      shown = key;
      rootRef.current?.toggleAttribute("data-live", sample !== undefined);
      if (emptyRef.current) emptyRef.current.hidden = sample !== undefined;
      if (!sample) return;
      const heading = ((sample.yaw % 360) + 360) % 360;
      horizonRef.current?.setAttribute(
        "transform",
        `rotate(${-sample.roll} 160 90) translate(0 ${sample.pitch * PITCH_PX})`,
      );
      tapeRef.current?.setAttribute("transform", `translate(${160 - heading * TAPE_PX} 0)`);
      if (headingRef.current) headingRef.current.textContent = heading.toFixed(0).padStart(3, "0");
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [droneId]);

  return (
    <div className="absolute inset-0 overflow-hidden">
      <svg
        ref={rootRef}
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label={t("attitude")}
        className="h-full w-full [&:not([data-live])_[data-reading]]:hidden"
      >
        <g data-reading>
          <g ref={horizonRef}>
            <rect x={-240} y={-310} width={800} height={400} fill="var(--alt-accent-primary)" opacity={0.12} />
            <rect x={-240} y={90} width={800} height={400} fill="var(--alt-text-tertiary)" opacity={0.14} />
            <line x1={-240} x2={560} y1={90} y2={90} stroke="var(--alt-text-secondary)" strokeWidth={1} />
            {[-20, -10, 10, 20].map((deg) => (
              <line
                key={deg}
                x1={deg % 20 === 0 ? 140 : 148}
                x2={deg % 20 === 0 ? 180 : 172}
                y1={90 + deg * PITCH_PX}
                y2={90 + deg * PITCH_PX}
                stroke="var(--alt-text-tertiary)"
                strokeWidth={1}
              />
            ))}
          </g>
          <rect x={0} y={158} width={320} height={22} fill="var(--alt-bg-primary)" opacity={0.7} />
          <g ref={tapeRef} fontSize={9} fill="var(--alt-text-tertiary)" textAnchor="middle">
            {[-1, 0, 1].flatMap((turn) =>
              TAPE_LABELS.map((label, i) => (
                <text key={`${turn}-${label}`} x={(turn * 360 + i * 30) * TAPE_PX} y={173}>
                  {label}
                </text>
              )),
            )}
          </g>
        </g>
        {/* The aircraft: fixed, the world moves behind it. */}
        <g stroke="var(--alt-text-primary)" strokeWidth={2} fill="none" strokeLinecap="round" opacity={0.9}>
          <path d="M118 90h24l6 6M202 90h-24l-6 6" />
          <circle cx={160} cy={90} r={1.5} fill="var(--alt-text-primary)" />
        </g>
        <g data-reading>
          <rect x={144} y={140} width={32} height={16} rx={3} fill="var(--alt-bg-tertiary)" />
          <text
            ref={headingRef}
            x={160}
            y={152}
            fontSize={11}
            textAnchor="middle"
            fill="var(--alt-text-primary)"
            className="font-mono"
          />
        </g>
      </svg>
      <p
        ref={emptyRef}
        className="absolute inset-x-0 bottom-3 text-center text-2xs text-text-tertiary"
      >
        {t("noAttitude")}
      </p>
    </div>
  );
}

const NO_SAMPLES: readonly number[] = [];

/** Two lines of load for a node that has no picture and no attitude. A sample
 * is one status report of the node. */
export function LoadTile({ deviceId, live }: { deviceId: string; live: boolean }) {
  const t = useTranslations("commandFleet");
  const cpu = useCommandFleetStore((s) => s.nodeStatuses[deviceId]?.cpuPercent ?? null);
  const memory = useCommandFleetStore((s) => s.nodeStatuses[deviceId]?.memoryPercent ?? null);
  const reportedAt = useCommandFleetStore((s) => s.nodeStatuses[deviceId]?.updatedAt ?? null);
  const history = useNodeLoadHistoryStore((s) => s.byDevice[deviceId]);
  const record = useNodeLoadHistoryStore((s) => s.record);
  useEffect(() => {
    if (reportedAt !== null) record(deviceId, reportedAt, cpu, memory);
  }, [record, deviceId, reportedAt, cpu, memory]);

  const lines = [
    { key: "cpu", values: history?.cpu ?? NO_SAMPLES, now: cpu, tone: "text-accent-primary" },
    { key: "memory", values: history?.memory ?? NO_SAMPLES, now: memory, tone: "text-text-secondary" },
  ] as const;
  return (
    <div className="absolute inset-0 flex flex-col justify-end gap-2 px-3 pt-13 pb-3">
      {lines.map((line) => (
        <div key={line.key} className="flex min-h-0 flex-1 flex-col">
          <div className="flex justify-between text-2xs text-text-tertiary">
            <span>{t(line.key)}</span>
            <span className="font-mono tabular-nums">
              {live && line.now !== null ? `${line.now.toFixed(0)}%` : NO_VALUE}
            </span>
          </div>
          <Sparkline
            values={line.values}
            label={t(`${line.key}History`)}
            className={`min-h-0 flex-1 ${live ? line.tone : "text-text-tertiary"}`}
          />
        </div>
      ))}
    </div>
  );
}
