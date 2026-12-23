/**
 * @module fc/pages/bf-motors
 * @description Betaflight's motor outputs: the ESC signal, throttle limits and loop
 * rates, with the bench test and DShot commands below.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcValues, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { API_4_2, apiAtLeast } from "./bf-api";
const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });
const MotorBench = dynamic(() => import("@/components/fc/motors/MotorBench").then((m) => m.MotorBench), { ssr: false });

/** `motor_pwm_protocol` 0 to 4 are analog pulses, which have an update rate. */
const analog = (v: FcValues) => (v.get("BF_MOTOR_PWM_PROTOCOL") ?? 0) <= 4;
/** Firmware that starts motors from the idle throttle alone reports the minimum as 0 and ignores a write. */
const minThrottle = (v: FcValues) => analog(v) && v.get("BF_MOTOR_MIN_THROTTLE") !== 0;

export const bfMotorsPage: FcPageSpec = {
  id: "bf-motors",
  title: "motors",
  help: "motorsHelp",
  visual: AirframeVisual,
  tools: MotorBench,
  search: ["esc", "dshot", "idle", "motor test", "spin direction", "pid loop"],
  groups: [
    {
      id: "signal", title: "escSignal",
      fields: [
        { param: "BF_MIXER", label: "frame" },
        { param: "BF_MIXER_YAW_REVERSED", label: "yawReversed" },
        { param: "BF_MOTOR_PWM_PROTOCOL", label: "escProtocol" },
        { param: "BF_MOTOR_PWM_RATE", label: "motorPwmRate", unit: "Hz", step: 10, showWhen: analog },
        { param: "BF_MOTOR_USE_DSHOT_TELEMETRY", label: "motorTelemetry", showWhen: (v) => !analog(v) },
        { param: "BF_MOTOR_POLES", label: "motorPoles" },
      ],
    },
    {
      id: "throttle", title: "motorBehaviour",
      fields: [
        { param: "BF_MOTOR_IDLE_PCT", label: "idleThrottle", scale: 0.01, step: 0.1, unit: "%" },
        { param: "BF_MOTOR_MIN_COMMAND", label: "disarmedPulse", unit: "µs", step: 10, showWhen: analog },
        { param: "BF_MOTOR_MIN_THROTTLE", label: "minThrottle", unit: "µs", step: 10, showWhen: minThrottle },
        { param: "BF_MOTOR_MAX_THROTTLE", label: "maxThrottle", unit: "µs", step: 10, showWhen: analog },
      ],
    },
    // Newer firmware always runs the gyro at its full rate.
    { id: "loops", title: "loopRates", help: "loopRatesHelp", fields: [{ param: "BF_GYRO_SYNC_DENOM", label: "gyroDivider", showWhen: (_, vehicle) => !apiAtLeast(vehicle, API_4_2) }, { param: "BF_PID_PROCESS_DENOM", label: "pidDivider" }] },
  ],
};
