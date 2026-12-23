/**
 * @module fc/pages/inav-motors
 * @description iNav's motor settings: the ESC signal, idle and direction, beside
 * the bench test.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { MotorProfiles } from "@/components/fc/inav/MotorProfiles";
const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });
const MotorBench = dynamic(() => import("@/components/fc/motors/MotorBench").then((m) => m.MotorBench), { ssr: false });

/** `motor_pwm_protocol` values from here on are DShot, which has no update rate. */
const FIRST_DSHOT = 4;

export const inavMotorsPage: FcPageSpec = {
  id: "bf-motors",
  title: "motors",
  help: "motorsHelp",
  visual: AirframeVisual,
  actions: MotorProfiles,
  tools: MotorBench,
  search: ["esc", "dshot", "idle", "motor test"],
  groups: [
    {
      id: "signal", title: "escSignal",
      fields: [
        { param: "motor_pwm_protocol", label: "escProtocol" },
        { param: "motor_pwm_rate", label: "motorPwmRate", unit: "Hz", showWhen: (v) => (v.get("motor_pwm_protocol") ?? 0) < FIRST_DSHOT },
        { param: "esc_sensor_listen_only", label: "escListenOnly" },
      ],
    },
    {
      id: "behaviour", title: "motorBehaviour",
      fields: [
        { param: "throttle_idle", label: "idleThrottle", unit: "%", step: 0.5 },
        { param: "throttle_scale", label: "throttleScale", scale: 100, step: 1, unit: "%" },
        { param: "min_command", label: "disarmedPulse", unit: "µs", step: 10 },
        { param: "motorstop_on_low", label: "stopOnLowThrottle" },
        { param: "motor_direction_inverted", label: "motorsReversed" },
        { param: "motor_poles", label: "motorPoles" },
      ],
    },
  ],
};
