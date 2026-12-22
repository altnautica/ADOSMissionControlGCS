/**
 * @module fc/pages/bf-vtx
 * @description Betaflight's video transmitter. The channel and power table are drawn
 * beside the switches.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
const VtxVisual = dynamic(() => import("@/components/fc/visuals/VtxVisual").then((m) => m.VtxVisual), { ssr: false });

export const bfVtxPage: FcPageSpec = {
  id: "vtx",
  title: "vtx",
  help: "vtxHelp",
  visual: VtxVisual,
  search: ["video transmitter", "band", "channel", "smartaudio", "tramp", "pit mode"],
  groups: [
    {
      id: "channel", title: "vtxChannel", help: "vtxFrequencyHelp",
      fields: [{ param: "BF_VTX_TYPE", label: "vtxDevice", kind: "enum" }, { param: "BF_VTX_BAND", label: "vtxBand" }, { param: "BF_VTX_CHANNEL", label: "vtxChannel" }, { param: "BF_VTX_FREQUENCY", label: "vtxFrequency", unit: "MHz" }],
    },
    {
      id: "power", title: "vtxPower", help: "vtxPowerHelp",
      fields: [{ param: "BF_VTX_POWER", label: "vtxPowerLevel" }, { param: "BF_VTX_LOW_POWER_DISARM", label: "vtxDisarmedPower" }, { param: "BF_VTX_PIT_MODE", label: "vtxPitMode" }],
    },
  ],
};
