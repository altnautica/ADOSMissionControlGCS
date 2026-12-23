"use client";

/**
 * @module fc/inav/MotorProfiles
 * @description The two profiles iNav's motor settings come from: the idle
 * throttle belongs to the battery, the direction and the stop to the mixer.
 * @license GPL-3.0-only
 */

import type { FcActionsProps } from "@/components/fc/workbench/page-spec";
import { INavBatteryProfile, INavMixerProfile } from "@/components/fc/workbench/ProfilePicker";

export function MotorProfiles({ reload }: FcActionsProps) {
  return (
    <>
      <INavBatteryProfile reload={reload} />
      <INavMixerProfile reload={reload} />
    </>
  );
}
