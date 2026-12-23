/**
 * @module fc/pages/px4-dds
 * @description The bridge that carries PX4's topics to ROS 2 on a companion
 * computer.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields, labelled } from "./fields";

const DdsAgentAddress = dynamic(() => import("@/components/fc/px4/DdsAgentAddress").then((m) => m.DdsAgentAddress), { ssr: false });

/** UXRCE_DDS_CFG for a bridge over Ethernet. A board without port settings does not say. */
const ETHERNET = 1000;
const overNetwork = (v: FcValues) => (v.get("UXRCE_DDS_CFG") ?? ETHERNET) === ETHERNET;
const overSerial = (v: FcValues) => !overNetwork(v) && v.get("UXRCE_DDS_CFG") !== 0;

export const px4DdsPage: FcPageSpec = {
  id: "px4-dds",
  title: "dds",
  help: "ddsHelp",
  search: ["ros", "ros 2", "uxrce", "micro xrce", "companion computer", "domain id"],
  groups: [
    {
      id: "bridge", title: "ddsBridge", help: "ddsBridgeHelp",
      fields: [
        ...labelled({ UXRCE_DDS_CFG: "ddsPort", UXRCE_DDS_DOM_ID: "ddsDomain", UXRCE_DDS_NS_IDX: "ddsNamespace", UXRCE_DDS_KEY: "ddsKey", UXRCE_DDS_PTCFG: "ddsParticipant" }),
        ...labelled({ UXRCE_DDS_FLCTRL: "flowControl" }, { showWhen: overSerial }),
      ],
    },
    { id: "network", title: "ddsAgent", showWhen: overNetwork, body: DdsAgentAddress, fields: fields("UXRCE_DDS_AG_IP", "UXRCE_DDS_PRT") },
    { id: "time", title: "ddsTime", fields: labelled({ UXRCE_DDS_SYNCT: "ddsSync", UXRCE_DDS_SYNCC: "ddsClock" }) },
    { id: "link", title: "ddsLink", help: "ddsLinkHelp", fields: labelled({ UXRCE_DDS_RX_TO: "ddsReceiveWait", UXRCE_DDS_TX_TO: "ddsSendWait" }) },
  ],
};
