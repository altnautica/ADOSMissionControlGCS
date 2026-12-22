/**
 * @module fc/pages/inav-receiver
 * @description iNav's radio receiver: what it speaks, when a pulse counts, and how
 * its signal strength is read.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { hertz, percent, pulse } from "./inav-units";
const SticksVisual = dynamic(() => import("@/components/fc/visuals/SticksVisual").then((m) => m.SticksVisual), { ssr: false });

export const inavReceiverPage: FcPageSpec = {
  id: "receiver",
  title: "receiver",
  help: "receiverHelp",
  visual: SticksVisual,
  search: ["crsf", "sbus", "serial rx", "rssi", "deadband", "radio"],
  groups: [
    {
      id: "input", title: "receiverInput", help: "receiverInputHelp",
      fields: [
        { param: "receiver_type", label: "receiverType" }, { param: "serialrx_provider", label: "receiverProtocol" },
        { param: "serialrx_inverted", label: "signalInverted" }, { param: "serialrx_halfduplex", label: "halfDuplex" },
        { param: "spektrum_sat_bind", label: "spektrumBind" }, { param: "sbus_sync_interval", label: "sbusSync", unit: "µs", step: 100 },
      ],
    },
    {
      id: "sticks", title: "sticks",
      fields: [
        pulse("min_check", "stickLow"), pulse("max_check", "stickHigh"),
        { param: "deadband", label: "rollPitchDeadband", unit: "µs" }, { param: "yaw_deadband", label: "yawDeadband", unit: "µs" },
        { param: "alt_hold_deadband", label: "throttleDeadband", unit: "µs" },
        pulse("rx_min_usec", "shortestPulse"), pulse("rx_max_usec", "longestPulse"),
      ],
    },
    { id: "rssi", title: "signalStrength", fields: [{ param: "rssi_source", label: "rssiSource" }, { param: "rssi_channel", label: "rssiChannel" }, percent("rssi_min", "rssiAtZero"), percent("rssi_max", "rssiAtFull")] },
    { id: "smoothing", title: "stickSmoothing", fields: [{ param: "rc_filter_auto", label: "automatic" }, { param: "rc_filter_smoothing_factor", label: "smoothing" }, hertz("rc_filter_lpf_hz", "mainCutoff")] },
    { id: "srxl2", title: "srxl2", match: /^srxl2_/, strip: /^srxl2_/ },
  ],
};
