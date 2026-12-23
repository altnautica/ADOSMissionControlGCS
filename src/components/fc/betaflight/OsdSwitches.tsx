"use client";

/**
 * @module fc/betaflight/OsdSwitches
 * @description The warnings Betaflight's on-screen display may show, and what it
 * lists after a flight. Releases number the warnings differently.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { FcVehicle, FcVisualProps } from "@/components/fc/workbench/page-spec";
import { API_2025_12, API_2026_6, API_4_4, API_4_5, apiAtLeast } from "@/components/fc/pages/bf-api";
import { MoreSettings } from "@/components/fc/msp/MoreSettings";
import { BF_OSD_STATS } from "@/lib/protocol/param-metadata/bf-virtual";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { MaskCard } from "./MaskCard";

const CLI_NAMES = ["osd_displayport_device", "osd_logo_on_arming", "osd_menu_background", "osd_profile_1_name"];

/** `osdWarnings_e` of the vehicle's release, by bit. */
export function osdWarnings(vehicle: FcVehicle): Readonly<Record<number, string>> {
  const since = (minor: number) => apiAtLeast(vehicle, minor);
  return Object.fromEntries([
    "Why it cannot arm", "Battery not full", "Battery low", "Battery critical", "Beeper", "Crash flip", "Speed controller failed", "Processor too hot",
    ...(since(API_2025_12) ? [] : ["Stick smoothing failed"]),
    "Failsafe", "Launch control", "GPS rescue not available", since(API_2026_6) ? "GPS rescue failing" : "GPS rescue switched off",
    "Weak signal", "Low link quality", "Weak signal in dBm", "Capacity used up",
    ...(since(API_4_4) ? ["Low signal to noise"] : []),
    ...(since(API_4_5) ? ["Processor load"] : []),
    ...(since(API_2025_12) ? ["Position hold failed"] : []),
    ...(since(API_2026_6) ? ["Autopilot stopped"] : []),
  ].entries());
}

export function OsdSwitches({ values, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  return (
    <div className="flex flex-col gap-3">
      <MaskCard title={t("osdWarnings")} param="BF_OSD_WARNINGS" bits={osdWarnings(vehicle)} values={values} set={set} />
      <MaskCard title={t("osdStatistics")} param="BF_OSD_STATS" bits={BF_OSD_STATS} values={values} set={set} />
      <MoreSettings page="bf-settings" names={CLI_NAMES} />
    </div>
  );
}
