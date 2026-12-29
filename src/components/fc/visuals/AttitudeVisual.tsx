"use client";

/**
 * @module fc/visuals/AttitudeVisual
 * @description How the vehicle sits now: a horizon that tilts with it, its
 * heading, and which way the flight controller is mounted in the frame.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { silhouetteOf } from "./airframe-geometry";
import { useOptionName } from "./use-option-name";
import { live, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { VehicleAbove } from "./vehicle-outlines";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const R = 92;
const PX_PER_DEG = 2;

/** Stored steps to a degree of board yaw, on firmware that keeps an angle. */
const YAW_STEPS_PER_DEGREE: Readonly<Record<string, number>> = { align_board_yaw: 10, BF_ALIGN_BOARD_YAW: 1 };
/** With the board also tipped over, a turn seen from above is not how it sits. */
const TIPPED = ["align_board_roll", "align_board_pitch", "BF_ALIGN_BOARD_ROLL", "BF_ALIGN_BOARD_PITCH"];

/** How the board is mounted, in words, and its turn seen from above; null where that alone does not describe it. */
export function boardMounting(values: FcValues, optionName: (param: string, value: number) => string | undefined): { label: string | null; yaw: number | null } {
  const mount = firstOf(values, "AHRS_ORIENTATION", "SENS_BOARD_ROT", ...Object.keys(YAW_STEPS_PER_DEGREE));
  if (!mount) return { label: null, yaw: null };
  const steps = YAW_STEPS_PER_DEGREE[mount.name];
  if (steps !== undefined) {
    const yaw = mount.value / steps;
    return { label: shown(yaw, "°", Number.isInteger(yaw) ? 0 : 1), yaw: TIPPED.some((name) => values.get(name)) ? null : yaw };
  }
  const label = optionName(mount.name, mount.value) ?? String(mount.value);
  // The named rotations that are only a turn about the vertical can be drawn.
  const turn = /^yaw\s*(\d+)$/i.exec(label.trim())?.[1];
  return { label, yaw: mount.value === 0 ? 0 : turn ? Number(turn) : null };
}

export function AttitudeVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.attitude");
  const optionName = useOptionName();
  const world = useRef<SVGGElement>(null);
  const roll = useRef<SVGTextElement>(null);
  const pitch = useRef<SVGTextElement>(null);
  const heading = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const a = live("attitude");
    if (note.current) note.current.hidden = a !== null;
    show(world.current, a !== null);
    if (a) world.current?.setAttribute("transform", `rotate(${-a.roll}) translate(0 ${a.pitch * PX_PER_DEG})`);
    write(roll.current, shown(a?.roll, "°", 1));
    write(pitch.current, shown(a?.pitch, "°", 1));
    write(heading.current, shown(a ? (a.yaw + 360) % 360 : null, "°"));
  });

  const { label: mounted, yaw } = boardMounting(values, optionName);
  const shape = silhouetteOf(values, useVehicle().vehicleClass);

  return (
    <VisualFrame label={t("label")} note={note}>
      <defs>
        <clipPath id="fc-attitude"><circle r={R} /></clipPath>
      </defs>
      <g transform="translate(130 130)">
        <circle r={R} className="fill-bg-tertiary" />
        <g clipPath="url(#fc-attitude)">
          <g ref={world} style={{ display: "none" }}>
            <rect x={-300} y={-600} width={600} height={600} style={{ fill: "var(--horizon-sky-low)" }} />
            <rect x={-300} y={0} width={600} height={600} style={{ fill: "var(--horizon-ground-high)" }} />
            <path d="M-300 0H300" className="stroke-white" strokeWidth={1.5} />
            {[-30, -20, -10, 10, 20, 30].map((d) => (
              <path key={d} d={`M${d % 20 === 0 ? -22 : -12} ${-d * PX_PER_DEG}h${d % 20 === 0 ? 44 : 24}`} className="stroke-white/80" strokeWidth={1.2} />
            ))}
          </g>
        </g>
        <circle r={R} className="fill-none stroke-border-strong" strokeWidth={2} />
        {/* White on a dark edge, so the vehicle shows on the sky and on the ground. */}
        <path d="M-46 0h30M16 0h30M-9 6l9 -6l9 6" className="fill-none stroke-black/70" strokeWidth={6.5} strokeLinecap="round" />
        <path d="M-46 0h30M16 0h30M-9 6l9 -6l9 6" className="fill-none stroke-white" strokeWidth={3.5} strokeLinecap="round" />
      </g>
      {([["roll", roll], ["pitch", pitch], ["heading", heading]] as const).map(([key, ref], i) => (
        <g key={key} transform={`translate(${50 + i * 80} 252)`}>
          <Label x={0} y={0} tone="ink" size={15} bold textRef={ref} />
          <Label x={0} y={18}>{t(key)}</Label>
        </g>
      ))}
      <g transform="translate(318 126)">
        <g className="fill-bg-tertiary stroke-border-strong"><VehicleAbove shape={shape} /></g>
        <g transform={`rotate(${yaw ?? 0})`} className={yaw === null ? "opacity-50" : undefined}>
          <rect x={-16} y={-16} width={32} height={32} rx={4} className="fill-accent-primary/25 stroke-accent-primary" strokeWidth={1.5} />
          {yaw !== null && <path d="M0 10V-8M-5 -3l5 -7l5 7" className="fill-none stroke-accent-primary" strokeWidth={2.5} strokeLinecap="round" />}
        </g>
      </g>
      <Label x={318} y={252} tone="ink" size={13} bold>{mounted ?? "—"}</Label>
      <Label x={318} y={270}>{t("mounting")}</Label>
    </VisualFrame>
  );
}
