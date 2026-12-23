/**
 * @module fc/pages/px4-safety
 * @description PX4's failure detector, which stops the motors of a craft that tipped
 * over, and the way it flies home and lands.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";
import { labelled } from "./fields";
import { px4LimitOrder } from "./ordered";

/** PX4's circuit breakers: each turns one check off, and only at a number of its own. */
const BREAKERS: Readonly<Record<string, { key: number; label: string; vtol?: true }>> = {
  CBRK_FLIGHTTERM: { key: 121212, label: "breakerTermination" },
  CBRK_SUPPLY_CHK: { key: 894281, label: "breakerSupply" },
  CBRK_USB_CHK: { key: 197848, label: "breakerUsb" },
  CBRK_IO_SAFETY: { key: 22027, label: "breakerSafetySwitch" },
  CBRK_UAVCAN_FW: { key: 5318008, label: "breakerCanFirmware" },
  CBRK_VTOLARMING: { key: 159753, label: "breakerWingArming", vtol: true },
  CBRK_BUZZER: { key: 782097, label: "breakerBuzzer" },
};
const breakers = Object.entries(BREAKERS).map(([param, { key, label, vtol }]): FcFieldSpec => ({
  param, label, kind: "toggle", onValue: key, ...(vtol && { vehicleClasses: ["vtol"] }),
}));

const ReturnVisual = dynamic(() => import("@/components/fc/visuals/ReturnVisual").then((m) => m.ReturnVisual), { ssr: false });

export const px4SafetyPage: FcPageSpec = {
  id: "px4-safety",
  title: "px4Safety",
  help: "px4SafetyHelp",
  visual: ReturnVisual,
  search: ["rtl", "return to launch", "landing speed", "flip", "failure detector", "parachute", "kill switch", "flight termination", "circuit breaker", "ads-b", "traffic", "buzzer"],
  problem: px4LimitOrder,
  confirm: (v, changed) => {
    const off = Object.entries(BREAKERS).filter(([param, { key }]) => changed.has(param) && v.get(param) === key).map(([param]) => param);
    return off.length === 0 ? null : {
      key: "breakerConfirm",
      values: Object.fromEntries(Object.keys(BREAKERS).map((param) => [param, off.includes(param) ? "off" : "on"])),
    };
  },
  groups: [
    { id: "return", title: "returnHome", fields: fields("RTL_TYPE", "RTL_RETURN_ALT", "RTL_CONE_ANG", "RTL_MIN_DIST", "RTL_DESCEND_ALT", "RTL_LAND_DELAY") },
    {
      id: "landing", title: "landing", help: "landingStepsHelp", vehicleClasses: ["copter", "vtol"],
      fields: fields("MPC_Z_V_AUTO_DN", "MPC_LAND_ALT1", "MPC_LAND_ALT2", "MPC_LAND_SPEED", "MPC_LAND_ALT3", "MPC_LAND_CRWL"),
    },
    { id: "return-more", title: "returnMore", match: /^RTL_/ },
    { id: "attitude", title: "tipOver", help: "tipOverHelp", fields: fields("FD_FAIL_R", "FD_FAIL_R_TTRI", "FD_FAIL_P", "FD_FAIL_P_TTRI") },
    { id: "motors", title: "motorFailure", match: /^FD_/ },
    { id: "emergency", title: "emergencyStop", help: "emergencyStopHelp", fields: labelled({ RC_MAP_TERM_SW: "terminationSwitch", COM_KILL_DISARM: "killDisarm", COM_PARACHUTE: "parachuteSystem" }) },
    {
      id: "traffic", title: "airTraffic", help: "airTrafficHelp",
      fields: [
        ...labelled({ NAV_TRAFF_AVOID: "failsafeProcedure" }),
        ...labelled({ NAV_TRAFF_A_HOR: "distanceAcross", NAV_TRAFF_A_VER: "distanceHeight", NAV_TRAFF_COLL_T: "lookAheadTime" }, { showWhen: (v) => v.get("NAV_TRAFF_AVOID") !== 0 }),
      ],
    },
    { id: "breakers", title: "breakers", help: "breakersHelp", fields: breakers },
  ],
};
