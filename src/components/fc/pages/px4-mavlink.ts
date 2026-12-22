/**
 * @module fc/pages/px4-mavlink
 * @description PX4's three MAVLink links: the port each runs on, what it
 * sends and how fast.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec, FcTableSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { numbered } from "./fields";

const Px4PortsVisual = dynamic(() => import("@/components/fc/visuals/PortsVisual").then((m) => m.Px4PortsVisual), { ssr: false });

/** MAV_n_CONFIG for a link over Ethernet. */
const ETHERNET = 1000;
const OVER_NETWORK = (v: FcValues) => [0, 1, 2].some((n) => v.get(`MAV_${n}_CONFIG`) === ETHERNET);
const links = (...columns: string[]): FcFieldSpec[] => numbered(0, 2, (n) => columns.map((column) => `MAV_${n}_${column}`));
const table = (columns: FcTableSpec["columns"]): FcTableSpec => ({ parse: /^MAV_(?<row>[012])_(?<col>\w+)$/, row: "linkN", offset: 1, columns });

export const px4MavlinkPage: FcPageSpec = {
  id: "px4-mavlink",
  title: "mavlinkLinks",
  help: "mavlinkLinksHelp",
  visual: Px4PortsVisual,
  search: ["mavlink", "telemetry", "forwarding", "udp", "ethernet", "iridium"],
  groups: [
    {
      id: "links", title: "mavlinkLinks", help: "mavlinkLinksRestartHelp",
      fields: links("CONFIG", "MODE", "RATE", "FORWARD"),
      table: table([{ col: "CONFIG", label: "port" }, { col: "MODE", label: "sends" }, { col: "RATE", label: "sendsUpTo" }, { col: "FORWARD", label: "passesOn" }]),
    },
    {
      id: "serial", title: "linkTuning",
      fields: links("RADIO_CTL", "FLOW_CTRL", "HL_FREQ"),
      table: table([{ col: "RADIO_CTL", label: "slowsForRadio" }, { col: "FLOW_CTRL", label: "flowControl" }, { col: "HL_FREQ", label: "satelliteRate" }]),
    },
    {
      id: "network", title: "linkNetwork", showWhen: OVER_NETWORK,
      fields: links("UDP_PRT", "REMOTE_PRT", "BROADCAST"),
      table: table([{ col: "UDP_PRT", label: "localPort" }, { col: "REMOTE_PRT", label: "remotePort" }, { col: "BROADCAST", label: "announces" }]),
    },
  ],
};
