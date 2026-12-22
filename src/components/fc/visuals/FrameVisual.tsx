"use client";

/**
 * @module fc/visuals/FrameVisual
 * @description The airframe from above, or in 3D following the vehicle's own
 * attitude. The 3D scene is heavy, so it loads when it is asked for.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { getMotorLayout } from "@/lib/motor-layouts";
import { AirframeVisual } from "./AirframeVisual";
import { HELI_CLASSES } from "./airframe-geometry";
import type { FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { firstOf } from "./VisualFrame";

const MotorDiagram3D = dynamic(() => import("@/components/fc/motors/MotorDiagram3D").then((m) => m.MotorDiagram3D), { ssr: false });

/** Vehicles whose frame class is a motor layout. */
const MULTIROTORS = ["copter", "plane", "vtol"];

export function FrameVisual(props: FcVisualProps) {
  const t = useTranslations("fcVisuals.airframe");
  const { vehicleClass } = useVehicle();
  const [solid, setSolid] = useState(false);
  const { values } = props;
  const frameClass = MULTIROTORS.includes(vehicleClass ?? "") ? firstOf(values, "FRAME_CLASS", "Q_FRAME_CLASS")?.value : undefined;
  const layout = frameClass === undefined ? null : getMotorLayout(frameClass, firstOf(values, "FRAME_TYPE", "Q_FRAME_TYPE")?.value ?? 0);
  return (
    <div className="relative grid min-h-0">
      {solid && layout ? <MotorDiagram3D layout={layout} /> : <AirframeVisual {...props} />}
      {frameClass !== undefined && frameClass > 0 && !layout && !HELI_CLASSES.includes(frameClass) && (
        <p role="status" className="absolute inset-x-0 bottom-0 rounded-md bg-bg-tertiary/80 px-2 py-1.5 text-center text-xs text-text-secondary">
          {t("noLayout")}
        </p>
      )}
      {layout && (
        <Button variant="secondary" size="sm" className="absolute top-0 right-0" aria-pressed={solid} onClick={() => setSolid((on) => !on)}>
          {solid ? t("flat") : t("solid")}
        </Button>
      )}
    </div>
  );
}
