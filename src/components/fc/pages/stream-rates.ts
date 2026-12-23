/**
 * @module fc/pages/stream-rates
 * @description How often each group of telemetry goes out on each link.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";

const LinkVisual = dynamic(() => import("@/components/fc/visuals/LinkVisual").then((m) => m.LinkVisual), { ssr: false });
const StreamRateOwner = dynamic(() => import("@/components/fc/streams/StreamRateOwner").then((m) => m.StreamRateOwner), { ssr: false });

const GROUPS = [
  ["RAW_SENS", "rateSensors"], ["EXT_STAT", "rateStatus"], ["RC_CHAN", "rateRadio"], ["RAW_CTRL", "rateControl"], ["POSITION", "ratePosition"],
  ["EXTRA1", "rateAttitude"], ["EXTRA2", "rateHud"], ["EXTRA3", "rateOther"], ["PARAMS", "rateParams"], ["ADSB", "rateTraffic"],
] as const;

export const streamRatesPage: FcPageSpec = {
  id: "stream-rates",
  title: "streamRates",
  help: "streamRatesHelp",
  visual: LinkVisual,
  tools: StreamRateOwner,
  search: ["telemetry rate", "bandwidth", "sr1", "hz"],
  groups: [
    {
      id: "rates", title: "messageRates", help: "messageRatesHelp",
      match: /^MAV\d+_(RAW_SENS|EXT_STAT|RC_CHAN|RAW_CTRL|POSITION|EXTRA[123]|PARAMS|ADSB)$/,
      table: {
        parse: /^MAV(?<row>\d+)_(?<col>\w+)$/, row: "linkN",
        columns: GROUPS.map(([col, label]) => ({ col, label })),
      },
    },
    {
      id: "options", title: "linkOptions", help: "linkOptionsHelp", match: /^MAV\d+_OPTIONS$/,
      table: { parse: /^MAV(?<row>\d+)_(?<col>\w+)$/, row: "linkN", columns: [{ col: "OPTIONS", label: "options" }] },
    },
  ],
};
