/**
 * @module fc/pages/arming
 * @description What the vehicle checks before the motors may start.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { field, fields } from "./field-labels";
import { labelled } from "./fields";

const PreArmVisual = dynamic(() => import("@/components/fc/visuals/PreArmVisual").then((m) => m.PreArmVisual), { ssr: false });

export const apArmingPage: FcPageSpec = {
  id: "ap-arming",
  title: "arming",
  help: "armingHelp",
  visual: PreArmVisual,
  search: ["pre-arm", "rudder arming", "skip checks", "safety switch", "disarm after landing"],
  groups: [
    { id: "checks", title: "armingChecks", help: "armingSkipHelp", fields: fields("ARMING_SKIPCHK") },
    // Up to ArduPilot 4.6 the list is the other way round: the checks to make.
    { id: "checks-older", title: "armingChecks", help: "armingCheckHelp", fields: [field("ARMING_CHECK", { label: "checksMade", kind: "bitmask" })] },
    {
      id: "how", title: "armingHow",
      fields: [
        field("ARMING_RUDDER", { vehicleClasses: ["copter", "plane", "vtol", "rover"] }),
        field("ARMING_REQUIRE", { vehicleClasses: ["plane", "vtol", "rover"] }),
        ...labelled({ DISARM_DELAY: "disarmAfterLanding" }, { vehicleClasses: ["copter"] }),
        ...fields("ARMING_MIS_ITEMS", "ARMING_OPTIONS"),
      ],
    },
    {
      id: "switch", title: "safetySwitch", help: "safetySwitchHelp", match: /^BRD_SAFETY/,
      fields: labelled({ BRD_SAFETY_DEFLT: "safetyAtStart", BRD_SAFETYOPTION: "safetyButton", BRD_SAFETY_MASK: "safetyIgnoredBy" }),
    },
    { id: "more", title: "armingLimits", match: /^ARMING_/ },
  ],
};

export const px4ArmingPage: FcPageSpec = {
  id: "px4-arming",
  title: "arming",
  help: "armingHelp",
  visual: PreArmVisual,
  search: ["preflight", "arm without gps", "disarm after landing"],
  groups: [
    { id: "needs", title: "armingChecks", fields: fields("COM_ARM_WO_GPS", "COM_ARM_BAT_MIN", "COM_ARM_MIS_REQ", "COM_ARM_SDCARD", "COM_ARM_CHK_ESCS", "COM_ARM_ODID") },
    { id: "how", title: "armingHow", fields: [...labelled({ MAN_ARM_GESTURE: "rudderArming" }), ...fields("COM_ARM_SWISBTN", "COM_PREARM_MODE", "COM_DISARM_LAND", "COM_DISARM_PRFLT", "COM_DISARM_MAN")] },
    { id: "sensors", title: "armingLimits", help: "armingAgreementHelp", fields: fields("COM_ARM_IMU_ACC", "COM_ARM_IMU_GYR", "COM_ARM_MAG_ANG", "COM_ARM_MAG_STR") },
    { id: "more", title: "armingMore", match: /^COM_ARM/ },
  ],
};
