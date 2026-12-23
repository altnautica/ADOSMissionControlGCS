/**
 * @module fc/pages/airspeed
 * @description The airspeed sensor and the speeds the wing may fly.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";
import { airspeedOrder } from "./ordered";

const SpeedEnvelopeVisual = dynamic(() => import("@/components/fc/visuals/SpeedEnvelopeVisual").then((m) => m.SpeedEnvelopeVisual), { ssr: false });

export const airspeedPage: FcPageSpec = {
  id: "airspeed",
  title: "airspeed",
  help: "airspeedHelp",
  visual: SpeedEnvelopeVisual,
  search: ["pitot", "stall speed", "cruise speed"],
  problem: airspeedOrder,
  groups: [
    { id: "speeds", title: "speedLimits", help: "speedLimitsHelp", fields: fields("AIRSPEED_STALL", "AIRSPEED_MIN", "AIRSPEED_CRUISE", "AIRSPEED_MAX") },
    { id: "sensor", title: "airspeedSensor", help: "airspeedSensorHelp", fields: fields("ARSPD_ENABLE", "ARSPD_TYPE", "ARSPD_USE", "ARSPD_RATIO", "ARSPD_AUTOCAL", "ARSPD_OFFSET", "ARSPD_PIN", "ARSPD_BUS", "ARSPD_TUBE_ORDR", "ARSPD_SKIP_CAL") },
    { id: "checks", title: "airspeedChecks", help: "airspeedChecksHelp", fields: fields("ARSPD_OPTIONS", "ARSPD_WIND_MAX", "ARSPD_WIND_WARN", "ARSPD_WIND_GATE", "ARSPD_OFF_PCNT") },
    { id: "second", title: "airspeedSensor2", fields: fields("ARSPD_PRIMARY"), match: /^ARSPD2_(?!DEVID)/ },
  ],
};
