/**
 * @module fc/pages/inav-blackbox
 * @description iNav's flight log settings, beside the storage they fill.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
const BlackboxVisual = dynamic(() => import("@/components/fc/visuals/BlackboxVisual").then((m) => m.BlackboxVisual), { ssr: false });

export const inavBlackboxPage: FcPageSpec = {
  id: "blackbox",
  title: "blackbox",
  help: "blackboxHelp",
  visual: BlackboxVisual,
  search: ["flight log", "logging", "dataflash", "sd card"],
  groups: [
    {
      id: "recording", title: "logRecording",
      fields: [
        { param: "blackbox_device", label: "logDevice" },
        { param: "blackbox_arm_control", label: "logAfterDisarm", unit: "s" },
      ],
    },
    {
      id: "rate", title: "logRate", help: "logRateHelp",
      fields: [
        { param: "blackbox_rate_num", label: "logRateNumerator" },
        { param: "blackbox_rate_denom", label: "logRateDenominator" },
      ],
    },
  ],
};
