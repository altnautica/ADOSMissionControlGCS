/**
 * @module fc/pages/gps
 * @description Satellite receivers: which are fitted, which satellites they use, how two
 * are combined and where their antennas sit.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered } from "./fields";

const GpsVisual = dynamic(() => import("@/components/fc/visuals/GpsVisual").then((m) => m.GpsVisual), { ssr: false });

const AXES = [{ col: "X", label: "forward" }, { col: "Y", label: "right" }, { col: "Z", label: "down" }];

export const gpsPage: FcPageSpec = {
  id: "gps-config",
  title: "gps",
  help: "gpsHelp",
  visual: GpsVisual,
  search: ["gnss", "satellite", "galileo", "glonass", "beidou", "rtk", "antenna", "moving baseline"],
  groups: [
    { id: "two", title: "twoReceivers", help: "twoReceiversHelp", fields: fields("GPS_AUTO_SWITCH", "GPS_PRIMARY", "GPS_BLEND_MASK") },
    { id: "receiver", title: "receiverSetup", fields: fields("GPS_AUTO_CONFIG", "GPS_NAVFILTER", "GPS_SBAS_MODE", "GPS_MIN_ELEV", "GPS_DRV_OPTIONS", "GPS_SAVE_CFG", "GPS_INJECT_TO", "GPS_RAW_DATA") },
    {
      id: "receivers", title: "receivers", help: "constellationsHelp",
      fields: numbered(1, 2, (n) => ["TYPE", "GNSS_MODE", "RATE_MS", "MB_TYPE"].map((c) => `GPS${n}_${c}`)),
      table: {
        parse: /^GPS(?<row>\d)_(?<col>TYPE|GNSS_MODE|RATE_MS|MB_TYPE)$/, row: "receiverN", wide: true,
        columns: [
          { col: "TYPE", label: "sensorModel" }, { col: "GNSS_MODE", label: "constellations" },
          { col: "RATE_MS", label: "updateInterval" }, { col: "MB_TYPE", label: "headingBase", wide: true },
        ],
      },
    },
    {
      id: "antennas", title: "antennaPositions", help: "antennaPositionsHelp",
      fields: numbered(1, 2, (n) => ["X", "Y", "Z"].map((axis) => `GPS${n}_POS_${axis}`)),
      table: { parse: /^GPS(?<row>\d)_POS_(?<col>[XYZ])$/, row: "receiverN", columns: AXES },
    },
  ],
};

export const px4GpsPage: FcPageSpec = {
  id: "gps-config",
  title: "gps",
  help: "gpsHelp",
  visual: GpsVisual,
  search: ["gnss", "satellite", "galileo", "glonass", "beidou", "rtk", "antenna", "u-blox"],
  groups: [
    { id: "ublox", title: "ublox", fields: fields("GPS_UBX_MODE", "GPS_UBX_DYNMODEL", "GPS_UBX_BAUD2", "GPS_UBX_CFG_INTF", "GPS_YAW_OFFSET", "GPS_SAT_INFO") },
    { id: "blend", title: "twoReceivers", help: "twoReceiversHelp", fields: fields("SENS_GPS_MASK", "SENS_GPS_PRIME", "SENS_GPS_TAU") },
    {
      id: "antenna", title: "antennaPositions", help: "antennaPositionsHelp",
      fields: [
        { param: "SENS_GPS0_OFFX", label: "forward" }, { param: "SENS_GPS0_OFFY", label: "right" }, { param: "SENS_GPS0_OFFZ", label: "down" },
      ],
    },
    {
      id: "receivers", title: "receivers", help: "constellationsHelp",
      fields: numbered(1, 2, (n) => ["PROTOCOL", "GNSS"].map((c) => `GPS_${n}_${c}`)),
      table: {
        parse: /^GPS_(?<row>\d)_(?<col>\w+)$/, row: "receiverN",
        columns: [{ col: "PROTOCOL", label: "protocol" }, { col: "GNSS", label: "constellations" }],
      },
    },
  ],
};
