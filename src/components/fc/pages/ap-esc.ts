/**
 * @module fc/pages/ap-esc
 * @description Digital speed controllers: how the flight controller talks to them and what
 * they report back.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const OutputsVisual = dynamic(() => import("@/components/fc/visuals/OutputsVisual").then((m) => m.OutputsVisual), { ssr: false });

export const escPage: FcPageSpec = {
  id: "ap-esc",
  title: "esc",
  help: "escHelp",
  visual: OutputsVisual,
  search: ["blheli", "dshot", "bidirectional", "esc telemetry", "rpm", "poles", "robotis", "volz"],
  groups: [
    { id: "dshot", title: "dshot", fields: fields("SERVO_DSHOT_RATE", "SERVO_DSHOT_ESC", "SERVO_BLH_BDMASK", "SERVO_BLH_3DMASK", "SERVO_BLH_RVMASK") },
    { id: "telemetry", title: "escTelemetry", help: "escTelemetryHelp", fields: fields("SERVO_BLH_TRATE", "SERVO_BLH_POLES") },
    { id: "passthrough", title: "escPassthrough", help: "escPassthroughHelp", match: /^SERVO_BLH_/ },
    { id: "fettec", title: "fettec", match: /^SERVO_FTW_/ },
    { id: "servos", title: "serialServos", match: /^SERVO_(ROB|VOLZ|SBUS)_/ },
  ],
};
