/**
 * @module fc/pages/payload
 * @description The gripper that holds and releases a load.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";

const GripperVisual = dynamic(() => import("@/components/fc/visuals/PayloadVisual").then((m) => m.GripperVisual), { ssr: false });

const on = (v: FcValues) => v.get("GRIP_ENABLE") === 1;
/** GRIP_TYPE 2 is an electro-permanent magnet on the CAN bus. */
const magnet = (v: FcValues) => on(v) && v.get("GRIP_TYPE") === 2;

export const payloadPage: FcPageSpec = {
  id: "payload",
  title: "gripper",
  help: "gripperHelp",
  visual: GripperVisual,
  search: ["payload", "drop", "release", "cargo", "epm", "magnet"],
  groups: [
    {
      id: "gripper", title: "gripper", help: "gripperRestartHelp",
      fields: [
        { param: "GRIP_ENABLE", label: "enabled" },
        { param: "GRIP_TYPE", label: "gripperType", showWhen: on },
        { param: "GRIP_AUTOCLOSE", label: "closesAfter", showWhen: on },
      ],
    },
    {
      id: "positions", title: "gripperPositions", showWhen: on,
      fields: [{ param: "GRIP_GRAB", label: "pulseClosed" }, { param: "GRIP_RELEASE", label: "pulseOpen" }, { param: "GRIP_NEUTRAL", label: "pulseRest" }],
    },
    {
      id: "magnet", title: "gripperMagnet", showWhen: magnet,
      fields: [{ param: "GRIP_CAN_ID", label: "canId" }, { param: "GRIP_REGRAB", label: "gripsAgainEvery" }],
    },
  ],
};
