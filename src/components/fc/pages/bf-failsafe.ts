/**
 * @module fc/pages/bf-failsafe
 * @description What Betaflight does when the radio signal is lost.
 * @license GPL-3.0-only
 */

import { createElement } from "react";
import dynamic from "next/dynamic";
import { MoreSettings } from "@/components/fc/msp/MoreSettings";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { BF_RC_CHANNELS } from "@/lib/protocol/msp/virtual-params/entries-hardware";
import { API_2025_12, apiAtLeast } from "./bf-api";
const FailsafeVisual = dynamic(() => import("@/components/fc/visuals/FailsafeVisual").then((m) => m.FailsafeVisual), { ssr: false });

/** `RX_FAILSAFE_MODE_SET`. */
const SET_PULSE = 2;
const CHANNELS = Array.from({ length: BF_RC_CHANNELS }, (_, i) => `BF_RXFAIL${i + 1}`);

/** Betaflight keeps these times in tenths of a second. */
const tenths = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.1, step: 0.1, unit: "s" });

export const bfFailsafePage: FcPageSpec = {
  id: "bf-failsafe",
  title: "failsafe",
  help: "failsafeHelp",
  visual: FailsafeVisual,
  search: ["signal loss", "gps rescue", "drop", "link lost", "rxfail", "hold", "recovery delay"],
  tools: () => createElement(MoreSettings, { page: "bf-settings", names: ["failsafe_recovery_delay", "failsafe_stick_threshold"] }),
  groups: [
    {
      id: "action", title: "failsafeAction",
      fields: [
        { param: "BF_FS_PROCEDURE", label: "failsafeProcedure" },
        { param: "BF_FS_THROTTLE", label: "landingThrottle", unit: "µs", step: 10, showWhen: (v) => v.get("BF_FS_PROCEDURE") === 0 },
        {
          param: "BF_FS_OFF_DELAY", label: "motorsOffDelay", unit: "s", showWhen: (v) => v.get("BF_FS_PROCEDURE") === 0,
          // Whole seconds since the setting became `failsafe_landing_time`.
          reads: (_, vehicle) => (apiAtLeast(vehicle, API_2025_12) ? { scale: 1, step: 1 } : { scale: 0.1, step: 0.1 }),
        },
      ],
    },
    {
      id: "trigger", title: "failsafeTrigger", help: "failsafeTriggerHelp",
      fields: [tenths("BF_FS_DELAY", "signalLossDelay"), { param: "BF_FS_SWITCH_MODE", label: "failsafeSwitch" }, tenths("BF_FS_THROTTLE_LOW_DELAY", "throttleLowDelay")],
    },
    {
      id: "channels", title: "channelFailsafe", help: "channelFailsafeHelp",
      fields: CHANNELS.flatMap((channel) => [
        { param: `${channel}_MODE` },
        { param: `${channel}_PULSE`, unit: "µs", step: 25, showWhen: (v) => v.get(`${channel}_MODE`) === SET_PULSE },
      ]),
      table: { parse: /^BF_RXFAIL(?<row>\d+)_(?<col>MODE|PULSE)$/, row: "channelRow", columns: [{ col: "MODE", label: "withoutSignal" }, { col: "PULSE", label: "pulseSent" }] },
    },
  ],
};
