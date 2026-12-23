"use client";

/**
 * @module plugins/parameters/ParameterControl
 * @description Picks the control a declared parameter renders as, from its
 * schema and `ui.widget`. The control only stages and releases a value through
 * the panel; where the value goes is the panel's business.
 * @license GPL-3.0-only
 */

import { inferWidget, type ParameterWidget } from "@/lib/plugins/parameters/schema";

import { CardsControl, ListControl, PaletteControl, SegmentsControl } from "./controls/choice-controls";
import { AngleControl, NumberField, RangeControl, type ControlProps } from "./controls/number-controls";
import { BitsControl, CameraControl, SwitchControl, TextControl } from "./controls/other-controls";

/** Controls that need the whole row, under the label. */
const FULL_WIDTH: Partial<Record<ParameterWidget, true>> = { cards: true, palette: true };
/** Controls small enough to stay beside the label at any width. */
const SMALL: Partial<Record<ParameterWidget, true>> = { boolean: true, number: true, angle: true };

export type ControlSize = "small" | "wide" | "full";

export function controlSize(widget: ParameterWidget): ControlSize {
  return FULL_WIDTH[widget] ? "full" : SMALL[widget] ? "small" : "wide";
}

/** The widget to draw: a list declared through `options` alone is a list, and
 * a choice widget with nothing to choose from falls back to the plain field. */
export function controlWidget({ param }: Pick<ControlProps, "param">): ParameterWidget {
  const { schema, ui } = param;
  const widget = inferWidget(schema, ui);
  const hasOptions = (ui?.options?.length ?? 0) > 0 || (schema.enum?.length ?? 0) > 0;
  if (ui?.widget === undefined && ui?.options) return "enum";
  if (!hasOptions && (widget === "segmented" || widget === "cards" || widget === "palette" || widget === "enum")) {
    return inferWidget(schema);
  }
  return widget;
}

export function ParameterControl(props: ControlProps) {
  switch (controlWidget(props)) {
    case "boolean":
      return <SwitchControl {...props} />;
    case "number":
      return <NumberField {...props} className="w-28" />;
    case "range":
      return <RangeControl {...props} />;
    case "angle":
      return <AngleControl {...props} />;
    case "enum":
      return <ListControl {...props} />;
    case "segmented":
      return <SegmentsControl {...props} />;
    case "cards":
      return <CardsControl {...props} />;
    case "palette":
      return <PaletteControl {...props} />;
    case "bitmask":
      return <BitsControl {...props} />;
    case "camera":
      return <CameraControl {...props} />;
    default:
      return <TextControl {...props} />;
  }
}
