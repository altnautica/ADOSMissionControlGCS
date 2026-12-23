/**
 * @module fc/pages/ap-network
 * @description A flight controller with Ethernet or a PPP link: its address
 * and the serial ports it opens over the network.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const NetworkVisual = dynamic(() => import("@/components/fc/visuals/NetworkVisual").then((m) => m.NetworkVisual), { ssr: false });
const OwnAddress = dynamic(() => import("@/components/fc/comms/NetworkFields").then((m) => m.OwnAddress), { ssr: false });
const HardwareAddress = dynamic(() => import("@/components/fc/comms/NetworkFields").then((m) => m.HardwareAddress), { ssr: false });
const TestAddress = dynamic(() => import("@/components/fc/comms/NetworkFields").then((m) => m.TestAddress), { ssr: false });
const NetworkPorts = dynamic(() => import("@/components/fc/comms/NetworkFields").then((m) => m.NetworkPorts), { ssr: false });

const on = (v: FcValues) => v.get("NET_ENABLE") === 1;
const bytes = (base: string, count = 4) => fields(...Array.from({ length: count }, (_, i) => `${base}${i}`));

export const networkPage: FcPageSpec = {
  id: "ap-network",
  title: "network",
  help: "networkHelp",
  visual: NetworkVisual,
  search: ["ethernet", "ip address", "udp", "tcp", "ppp", "dhcp"],
  groups: [
    {
      id: "network", title: "network", help: "networkRestartHelp",
      fields: [
        { param: "NET_ENABLE", label: "enabled" },
        { param: "NET_DHCP", label: "addressByNetwork", showWhen: on },
        { param: "NET_OPTIONS", label: "options", showWhen: on },
        { param: "NET_TESTS", advanced: true, showWhen: on },
      ],
    },
    {
      id: "address", title: "ownAddress", showWhen: (v) => on(v) && v.get("NET_DHCP") !== 1, body: OwnAddress,
      fields: [...bytes("NET_IPADDR"), ...bytes("NET_GWADDR"), ...fields("NET_NETMASK")],
    },
    {
      id: "ports", title: "networkPorts", help: "networkPortsHelp", showWhen: on, body: NetworkPorts,
      fields: [1, 2, 3, 4].flatMap((n) => [...fields(`NET_P${n}_TYPE`, `NET_P${n}_PROTOCOL`, `NET_P${n}_PORT`), ...bytes(`NET_P${n}_IP`)]),
    },
    { id: "hardware", title: "networkHardware", showWhen: on, body: HardwareAddress, fields: bytes("NET_MACADDR", 6) },
    { id: "test", title: "networkTest", showWhen: on, body: TestAddress, fields: bytes("NET_TEST_IP") },
    { id: "more", title: "networkMore", showWhen: on, match: /^NET_/ },
  ],
};
