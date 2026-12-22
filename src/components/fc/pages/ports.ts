/**
 * @module fc/pages/ports
 * @description What is connected to each serial port. ArduPilot gives every
 * port a protocol; PX4 gives every service a port.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { PX4_PORTS } from "@/lib/fc/px4-board-params";
import { numbered } from "./fields";

const PortsVisual = dynamic(() => import("@/components/fc/visuals/PortsVisual").then((m) => m.PortsVisual), { ssr: false });
const Px4PortsVisual = dynamic(() => import("@/components/fc/visuals/PortsVisual").then((m) => m.Px4PortsVisual), { ssr: false });

export const portsPage: FcPageSpec = {
  id: "ports",
  title: "ports",
  help: "portsHelp",
  visual: PortsVisual,
  search: ["serial", "uart", "telemetry", "baud", "protocol", "usb"],
  groups: [
    {
      id: "serial", title: "serialPorts", help: "serialPortsHelp",
      fields: numbered(0, 9, (n) => ["PROTOCOL", "BAUD", "OPTIONS"].map((column) => ({
        param: `SERIAL${n}_${column}`,
        // A speed is picked from the list the port supports, not typed.
        ...(column === "BAUD" ? { kind: "enum" as const } : {}),
      }))).filter(({ param }) => param !== "SERIAL0_OPTIONS"),
      table: {
        parse: /^SERIAL(?<row>\d)_(?<col>\w+)$/, row: "serialPortN",
        columns: [{ col: "PROTOCOL", label: "protocol" }, { col: "BAUD", label: "baudRate" }, { col: "OPTIONS", label: "options" }],
      },
    },
    {
      id: "passthrough", title: "serialPassthrough", help: "serialPassthroughHelp",
      fields: [{ param: "SERIAL_PASS1", label: "passFrom" }, { param: "SERIAL_PASS2", label: "passTo" }, { param: "SERIAL_PASSTIMO", label: "passTimeout" }],
    },
  ],
};

export const px4PortsPage: FcPageSpec = {
  id: "ports",
  title: "ports",
  help: "portsHelp",
  visual: Px4PortsVisual,
  search: ["serial", "uart", "telemetry", "baud", "gps", "mavlink"],
  groups: [
    {
      id: "services", title: "portServices", help: "portServicesHelp",
      fields: [
        { param: "MAV_0_CONFIG", label: "mavlink1" }, { param: "MAV_1_CONFIG", label: "mavlink2" }, { param: "MAV_2_CONFIG", label: "mavlink3" },
        { param: "GPS_1_CONFIG", label: "gps1" }, { param: "GPS_2_CONFIG", label: "gps2" },
      ],
    },
    {
      id: "speeds", title: "portSpeeds",
      fields: PX4_PORTS.map(({ name, baud }) => ({ param: baud, short: name, kind: "enum" as const })),
    },
  ],
};
