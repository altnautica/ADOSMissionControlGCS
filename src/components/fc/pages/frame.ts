/**
 * @module fc/pages/frame
 * @description What the vehicle is built like. ArduPilot names it by a class and a type,
 * PX4 by the number of a ready-made airframe.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";
import type { VehicleClass } from "@/lib/protocol/types";
import { HELI_CLASSES } from "@/components/fc/visuals/airframe-geometry";
import { getUniqueTypesForClass } from "@/lib/motor-layouts";

const FrameVisual = dynamic(() => import("@/components/fc/visuals/FrameVisual").then((m) => m.FrameVisual), { ssr: false });
const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });
const AirframePicker = dynamic(() => import("@/components/fc/frame/AirframePicker").then((m) => m.AirframePicker), { ssr: false });

const PLANES: VehicleClass[] = ["plane", "vtol"];

/** The types that change the motor order of a class; the others mean nothing to it. */
const typesOf = (classParam: string) => (v: FcValues) => {
  const types = getUniqueTypesForClass(v.get(classParam) ?? 0).flatMap((t) => t.duplicateTypes);
  return types.length > 0 ? { options: types } : {};
};

export const framePage: FcPageSpec = {
  id: "frame",
  title: "frame",
  help: "frameHelp",
  visual: FrameVisual,
  search: ["quad", "hexa", "octa", "motor order", "x frame"],
  groups: [
    {
      id: "frame", title: "frameLayout", vehicleClasses: ["copter", "rover"],
      fields: [
        ...fields("FRAME_CLASS"),
        { param: "FRAME_TYPE", label: "frameType", vehicleClasses: ["copter"], reads: typesOf("FRAME_CLASS"), showWhen: (v) => !HELI_CLASSES.includes(v.get("FRAME_CLASS") ?? 0) },
        { param: "FRAME_TYPE", vehicleClasses: ["rover"] },
      ],
    },
    {
      id: "quadplane", title: "liftMotors", help: "liftMotorsHelp", vehicleClasses: PLANES,
      fields: [
        ...fields("Q_ENABLE", "Q_FRAME_CLASS"),
        { param: "Q_FRAME_TYPE", label: "frameType", reads: typesOf("Q_FRAME_CLASS") },
      ],
    },
    { id: "sub", title: "frameLayout", vehicleClasses: ["sub"], fields: fields("FRAME_CONFIG") },
  ],
};

/** PX4 takes a whole airframe at once: its geometry, mixing and starting gains. */
export const px4FramePage: FcPageSpec = {
  id: "frame",
  title: "airframe",
  help: "airframeHelp",
  visual: AirframeVisual,
  search: ["airframe", "sys_autostart", "quad", "vtol"],
  groups: [
    { id: "airframe", title: "readyAirframes", body: AirframePicker, fields: fields("SYS_AUTOSTART", "SYS_AUTOCONFIG") },
  ],
};
