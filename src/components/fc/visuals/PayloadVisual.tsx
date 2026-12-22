"use client";

/**
 * @module fc/visuals/PayloadVisual
 * @description The outputs that move a load, live: the gripper with its open,
 * rest and closed pulses, and the winch.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { OutputBarsDrawing, outputMarks, type OutputMarks } from "./OutputsVisual";
import type { FcValues, FcVisualProps } from "./types";

/** SERVOn_FUNCTION values. */
const GRIPPER = 28;
const WINCH = 88;
const WINCH_CLUTCH = 133;

const drivenAs = (values: FcValues, ...functions: number[]): OutputMarks[] =>
  outputMarks(values).filter(({ n }) => functions.includes(values.get(`SERVO${n}_FUNCTION`) ?? 0));

export function GripperVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.outputs");
  const grab = values.get("GRIP_GRAB");
  const release = values.get("GRIP_RELEASE");
  const known = grab !== undefined && release !== undefined;
  return (
    <OutputBarsDrawing
      none={t("noGripper")}
      outputs={drivenAs(values, GRIPPER).map(({ n, min, max }) => ({
        n,
        min: known ? Math.min(grab, release) : min,
        trim: values.get("GRIP_NEUTRAL"),
        max: known ? Math.max(grab, release) : max,
      }))}
    />
  );
}

export function WinchVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.outputs");
  return <OutputBarsDrawing none={t("noWinch")} outputs={drivenAs(values, WINCH, WINCH_CLUTCH)} />;
}
