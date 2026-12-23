"use client";

/**
 * @module plugins/parameters/drawings/SectionDrawing
 * @description The drawing a settings section declares.
 * @license GPL-3.0-only
 */

import type { ComponentType } from "react";

import type { BoundVisualKind, SettingsVisual } from "@/lib/plugins/parameters/settings";

import type { PanelModel } from "../panel-model";
import { DiagramDrawing, StepsDrawing } from "./authored-drawings";
import { FramePointDrawing, PaletteDrawing } from "./frame-drawings";
import { CameraConeDrawing, OrbitDrawing, SideViewDrawing } from "./position-drawings";
import type { BoundDrawingProps } from "./roles";
import { BandDrawing, GaugeDrawing, TravelLimitsDrawing } from "./scale-drawings";

const DRAWINGS: Readonly<Record<BoundVisualKind, ComponentType<BoundDrawingProps>>> = {
  orbit: OrbitDrawing,
  "side-view": SideViewDrawing,
  "camera-cone": CameraConeDrawing,
  "travel-limits": TravelLimitsDrawing,
  band: BandDrawing,
  palette: PaletteDrawing,
  "frame-point": FramePointDrawing,
  gauge: GaugeDrawing,
};

/** Whether the drawing has anything to show: one of its settings is on screen. */
export function hasDrawing(visual: SettingsVisual | undefined, panel: PanelModel): boolean {
  if (!visual) return false;
  return !("bind" in visual) || Object.values(visual.bind).some((key) => panel.shown(key));
}

export function SectionDrawing({ panel, sectionId, visual }: { panel: PanelModel; sectionId: string; visual: SettingsVisual }) {
  if (visual.kind === "steps") return <StepsDrawing panel={panel} visual={visual} />;
  if (visual.kind === "diagram") return <DiagramDrawing panel={panel} visual={visual} />;
  const Drawing = DRAWINGS[visual.kind];
  return <Drawing panel={panel} sectionId={sectionId} visual={visual} />;
}
