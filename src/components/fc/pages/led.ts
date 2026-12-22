/**
 * @module fc/pages/led
 * @description ArduPilot's status lights, buzzer and small screen.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";

const StatusLightsVisual = dynamic(() => import("@/components/fc/visuals/StatusLightsVisual").then((m) => m.StatusLightsVisual), { ssr: false });

/** Bits of NTF_LED_TYPES that drive a string of lights, and OreoLED's own. */
const STRING_LEDS = (1 << 8) | (1 << 9) | (1 << 12);
const OREO = 1 << 4;
const has = (bits: number) => (v: FcValues) => ((v.get("NTF_LED_TYPES") ?? 0) & bits) !== 0;

export const lightsPage: FcPageSpec = {
  id: "led",
  title: "lights",
  help: "lightsHelp",
  visual: StatusLightsVisual,
  search: ["led", "neopixel", "buzzer", "beep", "brightness", "oled", "display"],
  groups: [
    {
      id: "lights", title: "lights", help: "lightsRestartHelp",
      fields: [
        { param: "NTF_LED_TYPES", label: "lightsFitted" },
        { param: "NTF_LED_BRIGHT", label: "brightness" },
        { param: "NTF_LED_LEN", label: "lightsInString", showWhen: has(STRING_LEDS) },
        { param: "NTF_LED_OVERRIDE", label: "colorsFrom" },
        { param: "NTF_OREO_THEME", label: "oreoTheme", showWhen: has(OREO) },
      ],
    },
    {
      id: "buzzer", title: "buzzer",
      fields: [
        { param: "NTF_BUZZ_TYPES", label: "buzzersFitted" },
        { param: "NTF_BUZZ_VOLUME", label: "volume" },
        { param: "NTF_BUZZ_PIN", label: "pin" },
        { param: "NTF_BUZZ_ON_LVL", label: "polarity" },
      ],
    },
    { id: "screen", title: "onboardScreen", fields: [{ param: "NTF_DISPLAY_TYPE", label: "screenType" }] },
  ],
};
