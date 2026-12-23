/**
 * @module fc/pages/bf-config
 * @description Betaflight's features, arming limits and beeper sounds.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
const AttitudeVisual = dynamic(() => import("@/components/fc/visuals/AttitudeVisual").then((m) => m.AttitudeVisual), { ssr: false });
const FeatureSwitches = dynamic(() => import("@/components/fc/betaflight/FeatureSwitches").then((m) => m.FeatureSwitches), { ssr: false });

const drawnBelow = () => false;

export const bfConfigPage: FcPageSpec = {
  id: "bf-config",
  title: "configuration",
  help: "configurationHelp",
  visual: AttitudeVisual,
  tools: FeatureSwitches,
  search: ["features", "beeper", "airmode", "motor stop", "small angle", "auto disarm", "dshot beacon"],
  groups: [
    {
      id: "arming", title: "arming", help: "bfArmingHelp",
      fields: [
        { param: "BF_SMALL_ANGLE", label: "armingAngle", unit: "°", step: 1 },
        { param: "BF_AUTO_DISARM_DELAY", label: "autoDisarm", unit: "s", step: 1 },
      ],
    },
    { id: "beacon", title: "motorBeacon", help: "motorBeaconHelp", fields: [{ param: "BF_BEEPER_DSHOT_TONE", label: "beaconTone" }] },
    {
      id: "masks", title: "features",
      // One bit each, switched in the cards below.
      fields: [
        { param: "BF_FEATURE_MASK", label: "features", showWhen: drawnBelow }, { param: "BF_BEEPER_DISABLED_MASK", label: "mutedSounds", showWhen: drawnBelow },
        { param: "BF_BEEPER_DSHOT_CONDITIONS_MASK", label: "mutedMotorSounds", showWhen: drawnBelow },
      ],
    },
  ],
};
