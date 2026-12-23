/**
 * @module fc/pages/bf-receiver
 * @description The settings Betaflight's receiver page shows beside the
 * receiver's own configuration.
 * @license GPL-3.0-only
 */

import type { FcPageSpec } from "@/components/fc/workbench/page-spec";

export const bfReceiverPage: FcPageSpec = {
  id: "receiver",
  title: "receiver",
  help: "receiverHelp",
  search: ["crsf", "elrs", "sbus", "serial rx", "rssi", "deadband", "dead band", "channel map", "smoothing"],
  groups: [
    {
      id: "deadband", title: "deadband", help: "deadbandHelp",
      fields: [
        { param: "BF_RC_DEADBAND", label: "rollPitchDeadband", unit: "µs", step: 1 },
        { param: "BF_RC_YAW_DEADBAND", label: "yawDeadband", unit: "µs", step: 1 },
        { param: "BF_POSHOLD_DEADBAND", label: "holdDeadband", unit: "%", step: 1 },
        { param: "BF_3D_DEADBAND_THROTTLE", label: "reverseDeadband", unit: "µs", step: 1 },
      ],
    },
    { id: "rssi", title: "signalStrength", fields: [{ param: "BF_RSSI_CHANNEL", label: "rssiChannel", step: 1 }] },
  ],
};
