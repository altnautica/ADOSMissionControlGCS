/**
 * @module fc/pages/ap-relay
 * @description Pins the flight controller switches on and off.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { numbered } from "./fields";

const RelayVisual = dynamic(() => import("@/components/fc/visuals/RelayVisual").then((m) => m.RelayVisual), { ssr: false });

export const relayPage: FcPageSpec = {
  id: "ap-relay",
  title: "relays",
  help: "relaysHelp",
  visual: RelayVisual,
  search: ["switch", "pin", "gpio", "on off"],
  groups: [
    {
      id: "relays", title: "relays", help: "relaysRestartHelp",
      fields: numbered(1, 16, (n) => ["FUNCTION", "PIN", "DEFAULT", "INVERTED"].map((column) => `RELAY${n}_${column}`)),
      table: {
        parse: /^RELAY(?<row>\d+)_(?<col>\w+)$/, row: "relayN",
        columns: [{ col: "FUNCTION", label: "function" }, { col: "PIN", label: "pin" }, { col: "DEFAULT", label: "atStart" }, { col: "INVERTED", label: "signal" }],
      },
    },
  ],
};
