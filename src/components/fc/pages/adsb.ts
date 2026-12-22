/**
 * @module fc/pages/adsb
 * @description Crewed aircraft nearby: how they are heard, what this vehicle
 * says about itself, and what it does when one comes close.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";

const TrafficRadarVisual = dynamic(() => import("@/components/fc/visuals/RadarVisual").then((m) => m.TrafficRadarVisual), { ssr: false });

const listening = (v: FcValues) => v.get("ADSB_TYPE") !== 0;
const avoiding = (v: FcValues) => listening(v) && v.get("AVD_ENABLE") === 1;

export const adsbPage: FcPageSpec = {
  id: "adsb",
  title: "traffic",
  help: "trafficHelp",
  visual: TrafficRadarVisual,
  search: ["ads-b", "transponder", "avoidance", "aircraft", "squawk", "icao"],
  groups: [
    {
      id: "receiver", title: "trafficReceiver", help: "trafficReceiverHelp",
      fields: [
        { param: "ADSB_TYPE", label: "receiverType" },
        { param: "ADSB_LIST_RADIUS", label: "trafficWithin", showWhen: listening },
        { param: "ADSB_LIST_ALT", label: "trafficBelow", showWhen: listening },
        { param: "ADSB_LIST_MAX", label: "trafficMost", showWhen: listening },
        { param: "ADSB_LOG", label: "trafficLog", showWhen: listening },
      ],
    },
    {
      id: "avoid", title: "trafficAvoid", showWhen: listening,
      fields: [
        { param: "AVD_ENABLE", label: "enabled" },
        { param: "AVD_F_ACTION", label: "failsafeProcedure", showWhen: avoiding },
        { param: "AVD_F_RCVRY", label: "afterwards", showWhen: avoiding },
        { param: "AVD_F_DIST_XY", label: "distanceAcross", showWhen: avoiding },
        { param: "AVD_F_DIST_Z", label: "distanceHeight", showWhen: avoiding },
        { param: "AVD_F_TIME", label: "lookAheadTime", showWhen: avoiding },
        { param: "AVD_F_ALT_MIN", label: "notBelow", showWhen: avoiding },
        { param: "AVD_OBS_MAX", label: "trafficMost", showWhen: avoiding },
      ],
    },
    {
      id: "warn", title: "trafficWarn", help: "trafficWarnHelp", showWhen: avoiding,
      fields: [
        { param: "AVD_W_ACTION", label: "failsafeProcedure" },
        { param: "AVD_W_DIST_XY", label: "distanceAcross" },
        { param: "AVD_W_DIST_Z", label: "distanceHeight" },
        { param: "AVD_W_TIME", label: "lookAheadTime" },
      ],
    },
    {
      id: "identity", title: "transponder", help: "transponderHelp", showWhen: listening,
      fields: [
        { param: "ADSB_ICAO_ID", label: "icaoAddress" },
        { param: "ADSB_SQUAWK", label: "squawk" },
        { param: "ADSB_EMIT_TYPE", label: "aircraftKind" },
        { param: "ADSB_LEN_WIDTH", label: "aircraftSize" },
        { param: "ADSB_RF_SELECT", label: "transponderRadio" },
        { param: "ADSB_RF_CAPABLE", label: "transponderBands" },
        { param: "ADSB_OFFSET_LAT", label: "antennaSideways" },
        { param: "ADSB_OFFSET_LON", label: "antennaLengthways" },
        { param: "ADSB_OPTIONS", label: "options" },
      ],
    },
    { id: "more", title: "trafficMore", showWhen: listening, match: /^(ADSB|AVD)_/ },
  ],
};
