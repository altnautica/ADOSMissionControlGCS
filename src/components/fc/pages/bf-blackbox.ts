/**
 * @module fc/pages/bf-blackbox
 * @description Betaflight's flight log settings, beside the storage they fill.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
const BlackboxVisual = dynamic(() => import("@/components/fc/visuals/BlackboxVisual").then((m) => m.BlackboxVisual), { ssr: false });

export const bfBlackboxPage: FcPageSpec = {
  id: "blackbox",
  title: "blackbox",
  help: "blackboxHelp",
  visual: BlackboxVisual,
  search: ["flight log", "logging", "dataflash", "sd card"],
  groups: [
    { id: "recording", title: "logRecording", fields: [{ param: "BF_BLACKBOX_DEVICE", label: "logDevice" }] },
    {
      id: "rate", title: "logRate",
      fields: [{ param: "BF_BLACKBOX_SAMPLE_RATE", label: "sampleShare" }],
    },
  ],
};
