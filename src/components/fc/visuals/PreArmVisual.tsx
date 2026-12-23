"use client";

/**
 * @module fc/visuals/PreArmVisual
 * @description What stops the vehicle from arming now: its own answer to a check, and the
 * health it reports for each sensor.
 * @license GPL-3.0-only
 */

import { PreArmChecks } from "@/components/indicators/PreArmChecks";
import { SensorHealthGrid } from "@/components/indicators/SensorHealthGrid";


export function PreArmVisual() {
  return (
    <div data-list className="flex min-w-0 flex-col gap-4">
      <PreArmChecks />
      <SensorHealthGrid />
    </div>
  );
}
