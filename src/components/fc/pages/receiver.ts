/**
 * @module fc/pages/receiver
 * @description The pilot's radio: which channel is which stick, what each channel's travel
 * is, and what its switches do.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered, on } from "./fields";

const SticksVisual = dynamic(() => import("@/components/fc/visuals/SticksVisual").then((m) => m.SticksVisual), { ssr: false });
const ReceiverTools = dynamic(() => import("@/components/fc/receiver/ReceiverTools").then((m) => m.ReceiverTools), { ssr: false });

const channelColumns = [
  { col: "MIN", label: "minimum" }, { col: "TRIM", label: "centre" }, { col: "MAX", label: "maximum" }, { col: "DZ", label: "deadzone" },
];

export const receiverPage: FcPageSpec = {
  id: "receiver",
  title: "receiver",
  help: "receiverHelp",
  visual: SticksVisual,
  tools: ReceiverTools,
  search: ["rc", "channel map", "rssi", "crsf", "sbus", "elrs", "trim", "calibrate radio"],
  groups: [
    {
      id: "sticks", title: "stickChannels", help: "stickChannelsHelp", firmware: ["ardupilot", "other"],
      fields: [...fields("RCMAP_ROLL", "RCMAP_PITCH", "RCMAP_THROTTLE", "RCMAP_YAW"), ...on(["sub"], "RCMAP_FORWARD", "RCMAP_LATERAL")],
    },
    { id: "input", title: "receiverInput", help: "receiverInputHelp", firmware: ["ardupilot", "other"], fields: fields("RC_PROTOCOLS", "RC_OPTIONS") },
    {
      id: "rssi", title: "signalStrength", firmware: ["ardupilot", "other"],
      fields: [
        { param: "RSSI_TYPE" },
        ...["RSSI_ANA_PIN", "RSSI_PIN_LOW", "RSSI_PIN_HIGH"].map((param): FcFieldSpec => ({ param, showWhen: (v) => [1, 4].includes(v.get("RSSI_TYPE") ?? 0) })),
        ...["RSSI_CHANNEL", "RSSI_CHAN_LOW", "RSSI_CHAN_HIGH"].map((param): FcFieldSpec => ({ param, showWhen: (v) => v.get("RSSI_TYPE") === 2 })),
      ],
    },
    {
      id: "channels", title: "channels", help: "channelsHelp", firmware: ["ardupilot", "other"],
      fields: numbered(1, 16, (n) => ["OPTION", "MIN", "TRIM", "MAX", "DZ", "REVERSED"].map((c) => `RC${n}_${c}`)),
      table: {
        parse: /^RC(?<row>\d+)_(?<col>[A-Z]+)$/, row: "channelN",
        columns: [{ col: "OPTION", label: "switchFunction", wide: true }, ...channelColumns, { col: "REVERSED", label: "reversed" }],
      },
    },

    { id: "px4-sticks", title: "stickChannels", help: "stickChannelsHelp", firmware: ["px4"], fields: fields("RC_MAP_ROLL", "RC_MAP_PITCH", "RC_MAP_THROTTLE", "RC_MAP_YAW", "RC_MAP_FLAPS") },
    {
      id: "px4-switches", title: "switchChannels", help: "switchChannelsHelp", firmware: ["px4"],
      fields: [
        ...fields("RC_MAP_ARM_SW", "RC_MAP_KILL_SW", "RC_MAP_RETURN_SW", "RC_MAP_LOITER_SW", "RC_MAP_OFFB_SW", "RC_MAP_GEAR_SW", "RC_MAP_PAY_SW"),
        ...on(["vtol"], "RC_MAP_TRANS_SW"),
      ],
    },
    { id: "px4-passthrough", title: "passthroughChannels", firmware: ["px4"], match: /^RC_MAP_(AUX|PARAM)\d$/ },
    { id: "px4-input", title: "receiverInput", firmware: ["px4"], fields: fields("COM_RC_IN_MODE", "COM_RC_OVERRIDE", "COM_RC_STICK_OV", "MAN_OVERRIDE_SPD", "MAN_DEADZONE", "RC_RSSI_PWM_CHAN", "RC_RSSI_PWM_MIN", "RC_RSSI_PWM_MAX") },
    {
      id: "px4-channels", title: "channels", help: "channelsHelp", firmware: ["px4"],
      fields: numbered(1, 18, (n) => [
        ...["MIN", "TRIM", "MAX", "DZ"].map((c) => `RC${n}_${c}`),
        { param: `RC${n}_REV`, valueLabels: { [-1]: "reversed", 1: "notReversed" } },
      ]),
      table: {
        parse: /^RC(?<row>\d+)_(?<col>[A-Z]+)$/, row: "channelN",
        columns: [...channelColumns, { col: "REV", label: "direction" }],
      },
    },
  ],
};
