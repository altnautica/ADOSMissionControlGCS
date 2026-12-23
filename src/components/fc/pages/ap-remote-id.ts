/**
 * @module fc/pages/ap-remote-id
 * @description Broadcasting who the vehicle is, through a Remote ID transmitter
 * on a serial port or the CAN bus.
 * @license GPL-3.0-only
 */

import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { labelled } from "./fields";

const on = (v: FcValues) => v.get("DID_ENABLE") === 1;

export const remoteIdPage: FcPageSpec = {
  id: "ap-remote-id",
  title: "remoteId",
  help: "remoteIdHelp",
  search: ["opendroneid", "odid", "broadcast", "identification", "transmitter"],
  groups: [
    {
      id: "transmitter", title: "remoteIdTransmitter", help: "remoteIdRestartHelp",
      fields: [
        ...labelled({ DID_ENABLE: "enabled" }),
        ...labelled({ DID_MAVPORT: "remoteIdPort", DID_CANDRIVER: "remoteIdCan", DID_OPTIONS: "options", DID_BARO_ACC: "baroAccuracy" }, { showWhen: on }),
      ],
    },
  ],
};
