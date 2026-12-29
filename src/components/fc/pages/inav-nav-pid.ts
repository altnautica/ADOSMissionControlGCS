/**
 * @module fc/pages/inav-nav-pid
 * @description The gains of iNav's position, altitude and heading controllers.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { createElement } from "react";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec, FcVisualProps } from "@/components/fc/workbench/page-spec";
import { INavControlProfile } from "@/components/fc/workbench/ProfilePicker";
import { COPTERS, PLANES } from "./inav-units";

const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });
/** The measured turn rates alone: the rate gains are on another page. */
const Motion = (props: FcVisualProps) => createElement(ResponseVisual, { ...props, showGains: false });

const LABELS = { p: "gainP", i: "gainI", d: "gainD", ff: "gainFf" } as const;
const gains = (base: string, terms: (keyof typeof LABELS)[]): FcFieldSpec[] => terms.map((term) => ({ param: `${base}_${term}`, label: LABELS[term] }));

const copter = (id: string, title: string, fields: FcFieldSpec[]): FcGroupSpec => ({ id, title, vehicleClasses: COPTERS, fields });
const plane = (id: string, title: string, fields: FcFieldSpec[]): FcGroupSpec => ({ id, title, vehicleClasses: PLANES, fields });

export const inavNavPidPage: FcPageSpec = {
  id: "inav-nav-pid",
  title: "navGains",
  help: "navGainsHelp",
  visual: Motion,
  actions: INavControlProfile,
  search: ["position hold", "altitude hold", "navigation pid"],
  groups: [
    copter("mc-pos-xy", "holdPosition", gains("nav_mc_pos_xy", ["p"])),
    copter("mc-vel-xy", "holdSpeed", gains("nav_mc_vel_xy", ["p", "i", "d", "ff"])),
    copter("mc-pos-z", "holdHeight", gains("nav_mc_pos_z", ["p"])),
    copter("mc-vel-z", "climbRate", gains("nav_mc_vel_z", ["p", "i", "d"])),
    copter("mc-heading", "heading", gains("nav_mc_heading", ["p"])),
    { id: "mc-damping", title: "speedDamping", vehicleClasses: COPTERS, match: /^nav_mc_vel_xy_dterm_/, strip: /^nav_mc_vel_xy_dterm_/ },
    plane("fw-pos-xy", "trackPosition", gains("nav_fw_pos_xy", ["p", "i", "d"])),
    plane("fw-pos-z", "holdHeight", gains("nav_fw_pos_z", ["p", "i", "d", "ff"])),
    plane("fw-pos-hdg", "trackHeading", [...gains("nav_fw_pos_hdg", ["p", "i", "d"]), { param: "nav_fw_pos_hdg_pidsum_limit", label: "outputLimit" }]),
    plane("fw-heading", "heading", gains("nav_fw_heading", ["p"])),
  ],
};
