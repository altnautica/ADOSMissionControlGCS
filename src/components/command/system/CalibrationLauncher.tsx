/**
 * Sensor calibration quick-launch row inside the System tab Hardware
 * section. Each tile switches this node's detail view to the Configure tab
 * with the Calibration panel open, in place: the live MAVLink and agent
 * sessions stay up, which a full page navigation would tear down.
 *
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import { Activity, Compass, Radio, RotateCw, Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";

/** The node-detail tab that hosts the FC panels, and the panel id
 * `FcPanelRouter` renders the calibration wizards for. */
const CONFIGURE_TAB = "configure";
const CALIBRATE_PANEL = "calibrate";

/** Each `key` is its `command.calibrationLauncher.*` label. */
const CALIBRATION_TILES = [
  { key: "accelerometer", icon: Activity },
  { key: "compass", icon: Compass },
  { key: "gyroscope", icon: RotateCw },
  { key: "levelHorizon", icon: Ruler },
  { key: "rcInput", icon: Radio },
] as const;

export function CalibrationLauncher() {
  const tk = useTranslations("command.calibrationLauncher");
  const setLastActivePanel = useSettingsStore((s) => s.setLastActivePanel);
  const setPendingDetailTab = useUiStore((s) => s.setPendingDetailTab);

  const openCalibration = () => {
    // The Configure tab opens on the last active FC panel, so the panel is
    // chosen before the tab switch mounts it.
    setLastActivePanel(CALIBRATE_PANEL);
    setPendingDetailTab(CONFIGURE_TAB);
  };

  return (
    <Card title={tk("sensorCalibration")} help={tk("opensTheCalibrationWizardsIn")}>
      <div className="flex flex-wrap gap-2">
        {CALIBRATION_TILES.map(({ key, icon: Icon }) => (
          <Button key={key} variant="secondary" icon={<Icon size={12} />} onClick={openCalibration}>
            {tk(key)}
          </Button>
        ))}
      </div>
    </Card>
  );
}
