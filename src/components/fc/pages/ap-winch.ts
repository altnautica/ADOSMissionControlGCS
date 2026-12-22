/**
 * @module fc/pages/ap-winch
 * @description A winch that lowers a load on a line.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";

const WinchVisual = dynamic(() => import("@/components/fc/visuals/PayloadVisual").then((m) => m.WinchVisual), { ssr: false });

const fitted = (v: FcValues) => v.get("WINCH_TYPE") !== 0;

export const winchPage: FcPageSpec = {
  id: "ap-winch",
  title: "winch",
  help: "winchHelp",
  visual: WinchVisual,
  search: ["line", "lower", "daiwa", "delivery"],
  groups: [
    {
      id: "winch", title: "winch",
      fields: [
        { param: "WINCH_TYPE", label: "winchType" },
        { param: "WINCH_RC_FUNC", label: "switchFunction", showWhen: fitted },
        { param: "WINCH_OPTIONS", label: "options", showWhen: fitted },
      ],
    },
    {
      id: "speed", title: "winchSpeed", showWhen: fitted,
      fields: [
        { param: "WINCH_RATE_MAX", label: "lineSpeed" },
        { param: "WINCH_RATE_UP", label: "lineIn" },
        { param: "WINCH_RATE_DN", label: "lineOut" },
        { param: "WINCH_POS_P", label: "positionP" },
      ],
    },
  ],
};
