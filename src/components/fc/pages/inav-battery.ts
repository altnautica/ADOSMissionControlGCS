/**
 * @module fc/pages/inav-battery
 * @description iNav's battery settings. The cell voltages and capacities belong to
 * the profile picked in the title row; the sensors serve all of them.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavBatteryProfile } from "@/components/fc/workbench/ProfilePicker";
const BatteryVisual = dynamic(() => import("@/components/fc/visuals/BatteryVisual").then((m) => m.BatteryVisual), { ssr: false });

/** Counted in charge or in energy, by a setting of its own. */
const capacity = (param: string, label: string): FcFieldSpec => ({
  param, label, step: 50, reads: (v) => ({ unit: v.get("battery_capacity_unit") === 1 ? "mWh" : "mAh" }),
});
const cellVolts = (param: string, label: string) => ({ param, label, scale: 0.01, step: 0.01, unit: "V" });

export const inavBatteryPage: FcPageSpec = {
  id: "inav-battery-profile",
  title: "batteryProfiles",
  help: "batteryProfilesHelp",
  visual: BatteryVisual,
  actions: INavBatteryProfile,
  search: ["voltage", "mah", "lipo", "current sensor", "cells"],
  groups: [
    {
      id: "cells", title: "cellVoltages",
      fields: [
        { param: "bat_cells", label: "cellCount" },
        cellVolts("vbat_max_cell_voltage", "cellFull"),
        cellVolts("vbat_warning_cell_voltage", "cellWarning"),
        cellVolts("vbat_min_cell_voltage", "cellEmpty"),
        cellVolts("vbat_cell_detect_voltage", "cellDetect"),
      ],
    },
    {
      id: "capacity", title: "batteryCapacity", help: "batteryCapacityHelp",
      fields: [
        { param: "battery_capacity_unit", label: "capacityUnit" },
        capacity("battery_capacity", "batteryCapacity"),
        capacity("battery_capacity_warning", "capacityWarning"),
        capacity("battery_capacity_critical", "capacityCritical"),
        { param: "rth_energy_margin", label: "returnMargin", unit: "%" },
      ],
    },
    {
      id: "sensor", title: "powerSensor", help: "powerSensorHelp",
      fields: [
        { param: "vbat_meter_type", label: "voltageSensor" },
        { param: "vbat_scale", label: "voltageScale" },
        { param: "bat_voltage_src", label: "voltageUsed" },
        { param: "current_meter_type", label: "currentSensor" },
        { param: "current_meter_scale", label: "currentScale" },
        { param: "current_meter_offset", label: "currentOffset", unit: "mV" },
      ],
    },
    { id: "limits", title: "powerLimits", match: /^limit_/, strip: /^limit_/ },
  ],
};
