/**
 * @module fc/pages/inav-vtx
 * @description iNav's video transmitter settings.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
const VtxVisual = dynamic(() => import("@/components/fc/visuals/VtxVisual").then((m) => m.VtxVisual), { ssr: false });

export const inavVtxPage: FcPageSpec = {
  id: "vtx",
  title: "vtx",
  help: "vtxHelp",
  visual: VtxVisual,
  search: ["video transmitter", "band", "channel", "smartaudio", "tramp"],
  groups: [
    {
      id: "channel", title: "vtxChannel",
      fields: [
        { param: "vtx_frequency_group", label: "vtxGroup" },
        { param: "vtx_band", label: "vtxBand" },
        { param: "vtx_channel", label: "vtxChannel" },
        { param: "vtx_pit_mode_chan", label: "vtxPitChannel" },
      ],
    },
    {
      id: "power", title: "vtxPower", help: "vtxPowerHelp",
      fields: [
        { param: "vtx_power", label: "vtxPowerLevel" },
        { param: "vtx_low_power_disarm", label: "vtxDisarmedPower" },
        { param: "vtx_max_power_override", label: "vtxMaxPower", unit: "mW" },
      ],
    },
    { id: "link", title: "vtxLink", match: /^vtx_(halfduplex|smartaudio_|softserial_)/, strip: /^vtx_/ },
  ],
};
