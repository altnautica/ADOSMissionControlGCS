/**
 * @module fc/pages/vtol
 * @description A plane that lifts on rotors: when it moves between hover and wing, and
 * what the rotors do while it does.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const TransitionVisual = dynamic(() => import("@/components/fc/visuals/TransitionVisual").then((m) => m.TransitionVisual), { ssr: false });

const lifts = (v: FcValues) => (v.get("Q_ENABLE") ?? 0) > 0;

export const vtolPage: FcPageSpec = {
  id: "vtol",
  title: "vtol",
  help: "vtolHelp",
  visual: TransitionVisual,
  visualWhen: lifts,
  search: ["quadplane", "transition", "tiltrotor", "tailsitter", "assist"],
  groups: [
    { id: "enable", title: "liftMotors", fields: fields("Q_ENABLE") },
    { id: "transition", title: "transition", showWhen: lifts, fields: fields("AIRSPEED_MIN", "Q_TRANSITION_MS", "Q_TRANS_DECEL", "Q_BACKTRANS_MS", "Q_TRANS_FAIL", "Q_TRANS_FAIL_ACT") },
    { id: "assist", title: "hoverAssist", help: "hoverAssistHelp", showWhen: lifts, match: /^Q_ASSIST_/ },
    { id: "forward", title: "forwardThrustHover", showWhen: lifts, match: /^Q_(FWD|VFWD)_/ },
    { id: "options", title: "vtolBehaviour", showWhen: lifts, fields: fields("Q_RTL_MODE", "Q_OPTIONS") },
    { id: "tilt", title: "tiltingRotors", showWhen: lifts, fields: fields("Q_TILT_ENABLE"), match: /^Q_TILT_/ },
    { id: "tailsitter", title: "tailsitter", showWhen: lifts, fields: fields("Q_TAILSIT_ENABLE"), match: /^Q_TAILSIT_/ },
  ],
};
