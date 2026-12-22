// Sensor panel parameter names and option arrays

import { withPreviousNames } from "@/lib/fc/param-renames";

// ArduPilot supports up to 10 rangefinders: RNGFND1..RNGFND9 then RNGFNDA.
// Instance 1 is handled inline (with live distance); 2..A are the extra
// instances rendered on demand.
export const RNGFND_EXTRA_INSTANCES = ["2", "3", "4", "5", "6", "7", "8", "9", "A"] as const;
const RNGFND_INSTANCE_FIELDS = ["TYPE", "PIN", "MIN", "MAX", "ORIENT"] as const;

/** ArduPilot. All optional: a board without a driver compiled in lacks its parameters. */
export const AP_SENSOR_PARAMS = withPreviousNames([
  "BARO1_GND_PRESS", "BARO_GND_TEMP", "BARO_PRIMARY",
  ...["1", ...RNGFND_EXTRA_INSTANCES].flatMap((n) => RNGFND_INSTANCE_FIELDS.map((f) => `RNGFND${n}_${f}`)),
  "FLOW_TYPE", "FLOW_FXSCALER", "FLOW_FYSCALER", "FLOW_ORIENT_YAW",
  "ARSPD_TYPE", "ARSPD_USE", "ARSPD_OFFSET", "ARSPD_RATIO",
]);

/** PX4 rangefinder drivers. Each one exists only on a build that has the driver,
 *  and names the connected model, not just on or off. */
export const PX4_RANGEFINDER_DRIVERS: readonly { param: string; label: string; values: ReadonlyMap<number, string> }[] = [
  { param: "SENS_EN_MB12XX", label: "MaxBotix I2C", values: new Map([[0, "Disabled"], [1, "Enabled"]]) },
  { param: "SENS_EN_LL40LS", label: "LidarLite", values: new Map([[0, "Disabled"], [1, "PWM"], [2, "I2C"]]) },
  {
    param: "SENS_EN_SF1XX",
    label: "LightWare",
    values: new Map([
      [0, "Disabled"], [1, "SF10/a"], [2, "SF10/b"], [3, "SF10/c"], [4, "SF11/c"], [5, "SF/LW20/b"], [6, "SF/LW20/c"], [7, "SF/LW30/d"],
      [8, "GRF250"], [9, "GRF500"],
    ]),
  },
];

export const PX4_SENSOR_PARAMS = [
  ...PX4_RANGEFINDER_DRIVERS.map((d) => d.param),
  "EKF2_RNG_CTRL", "EKF2_RNG_A_HMAX", "EKF2_RNG_NOISE", "EKF2_MIN_RNG",
];
