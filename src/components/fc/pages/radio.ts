/**
 * @module fc/pages/radio
 * @description The telemetry radio and how this vehicle names itself on it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered } from "./fields";

const LinkVisual = dynamic(() => import("@/components/fc/visuals/LinkVisual").then((m) => m.LinkVisual), { ssr: false });
const RadioStatusCard = dynamic(() => import("@/components/fc/comms/RadioStatusCard").then((m) => m.RadioStatusCard), { ssr: false });

/** SERIALn_PROTOCOL values that carry MAVLink: the ports a telemetry radio can be on. */
const MAVLINK = [1, 2];

export const radioPage: FcPageSpec = {
  id: "radio",
  title: "telemetryRadio",
  help: "telemetryRadioHelp",
  visual: LinkVisual,
  tools: RadioStatusCard,
  search: ["telemetry", "sik", "system id", "sysid", "baud", "rssi"],
  groups: [
    { id: "identity", title: "vehicleIdentity", help: "vehicleIdentityHelp", firmware: ["ardupilot", "other"], fields: fields("MAV_SYSID", "MAV_GCS_SYSID", "MAV_GCS_SYSID_HI", "MAV_OPTIONS", "MAV_TELEM_DELAY") },
    {
      id: "ports", title: "telemetryPorts", help: "telemetryPortsHelp", firmware: ["ardupilot", "other"],
      fields: numbered(1, 9, (n) => ["BAUD", "OPTIONS"].map((column): FcFieldSpec => ({
        param: `SERIAL${n}_${column}`,
        ...(column === "BAUD" ? { kind: "enum" } : {}),
        showWhen: (v) => MAVLINK.includes(v.get(`SERIAL${n}_PROTOCOL`) ?? 0),
      }))),
      table: {
        parse: /^SERIAL(?<row>\d)_(?<col>\w+)$/, row: "serialPortN",
        columns: [{ col: "BAUD", label: "baudRate" }, { col: "OPTIONS", label: "options" }],
      },
    },
    { id: "px4-identity", title: "vehicleIdentity", help: "vehicleIdentityHelp", firmware: ["px4"], fields: fields("MAV_SYS_ID", "MAV_COMP_ID", "MAV_PROTO_VER", "MAV_TYPE") },
    { id: "px4-radio", title: "telemetryRadio", firmware: ["px4"], fields: fields("MAV_SIK_RADIO_ID", "MAV_RADIO_TOUT", "MAV_FWDEXTSP") },
  ],
};
