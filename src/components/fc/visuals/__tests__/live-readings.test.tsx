/**
 * @description What the configuration drawings show of live messages: the
 * right output bank, the stick the pilot holds, the nearest aircraft and the
 * range the sensor itself reports.
 * @license GPL-3.0-only
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { mountLimits } from "../../gimbal/mount-limits";
import { silhouetteOf } from "../airframe-geometry";
import { packMarks } from "../BatteryVisual";
import { failsafeRows } from "../FailsafeVisual";
import { liveOutputs } from "../live";
import { outputMarks, outputSource } from "../OutputsVisual";
import { trafficAround } from "../RadarVisual";
import { RangeVisual } from "../RangeVisual";
import { rateAxes } from "../RateCurveVisual";
import { stickPositions } from "../SticksVisual";

const params = (entries: Record<string, number>) => new Map(Object.entries(entries));

afterEach(() => {
  cleanup();
  const { servoOutput, distanceSensor } = useTelemetryStore.getState();
  servoOutput.clear();
  distanceSensor.clear();
});

describe("outputs", () => {
  it("draws PX4's main, auxiliary and CAN outputs, each numbered from 1", () => {
    const marks = outputMarks(params({
      PWM_MAIN_FUNC1: 101, PWM_MAIN_MIN1: 1000, PWM_MAIN_FUNC2: 0, PWM_AUX_FUNC1: 102, PWM_AUX_MAX1: 1900, UAVCAN_EC_FUNC2: 103, UAVCAN_EC_MAX2: 8191,
    }));
    expect(marks.map((m) => [m.bank, m.n, m.min, m.max])).toEqual([["main", 1, 1000, undefined], ["aux", 1, undefined, 1900], ["can", 2, undefined, undefined]]);
  });

  it("draws ArduPilot's outputs above 16 and reads them from the second message", () => {
    const [mark] = outputMarks(params({ SERVO17_FUNCTION: 33 }));
    expect(mark.n).toBe(17);
    expect(outputSource(mark)).toEqual({ port: 1, index: 0 });
    expect(outputSource({ n: 16 })).toEqual({ port: 0, index: 15 });
    expect(outputSource({ n: 1, bank: "aux" })).toEqual({ port: 1, index: 0 });
    expect(outputSource({ n: 1, bank: "can" })).toBeNull();
  });

  it("keeps each bank's newest pulses while the banks arrive in turn", () => {
    const { servoOutput } = useTelemetryStore.getState();
    const timestamp = Date.now();
    servoOutput.push({ timestamp, port: 0, servos: [1100] });
    servoOutput.push({ timestamp, port: 1, servos: [1900] });
    expect(liveOutputs(0)?.servos).toEqual([1100]);
    expect(liveOutputs(1)?.servos).toEqual([1900]);
    expect(liveOutputs(2)).toBeNull();
  });
});

describe("sticks", () => {
  const forward = (values: Record<string, number>, firmware: string, us: number) => stickPositions(params(values), firmware, [1500, us, 1500, 1500]).pitch!;

  it("shows a long pitch pulse as stick back on ArduPilot, which answers it nose up", () => {
    expect(forward({}, "ardupilot-copter", 1900)).toBeLessThan(0);
    expect(forward({ RC2_REVERSED: 1 }, "ardupilot-copter", 1900)).toBeGreaterThan(0);
  });

  it("shows it as stick forward on PX4, unless the channel is reversed", () => {
    expect(forward({ RC2_REV: 1 }, "px4", 1900)).toBeGreaterThan(0);
    expect(forward({ RC2_REV: 0 }, "px4", 1900)).toBeGreaterThan(0);
    expect(forward({ RC2_REV: -1 }, "px4", 1900)).toBeLessThan(0);
  });
});

it("finds the nearest aircraft however late it is in the list", () => {
  const far = Array.from({ length: 30 }, (_, i) => ({ id: i, lat: 0.08, lon: 0 }));
  const around = trafficAround({ lat: 0, lon: 0 }, [...far, { id: 99, lat: 0.01, lon: 0 }, { id: 100, lat: 5, lon: 0 }], 10);
  expect(around[0].vehicle.id).toBe(99);
  expect(around).toHaveLength(31);
});

it("draws a copter's expo the way the firmware bends it", () => {
  const roll = rateAxes(params({ ACRO_RP_RATE: 200, ACRO_RP_EXPO: 0.5 }))[0];
  // (1 - e) x / (1 - e|x|) at half stick.
  expect(roll.rate(0.5)).toBeCloseTo((200 * 0.5 * 0.5) / 0.75);
  expect(roll.rate(-1)).toBeCloseTo(-200);
  // The firmware leaves the stick alone from 0.95 on.
  expect(rateAxes(params({ ACRO_RP_RATE: 200, ACRO_RP_EXPO: 0.95 }))[0].rate(0.5)).toBeCloseTo(100);
});

it("draws both kinds of tailsitter as one", () => {
  for (const enabled of [1, 2]) expect(silhouetteOf(params({ Q_TAILSIT_ENABLE: enabled, Q_ENABLE: 1 }), "vtol")).toBe("tailsitter");
  expect(silhouetteOf(params({ Q_TAILSIT_ENABLE: 0, Q_ENABLE: 1 }), "vtol")).toBe("vtol");
});

describe("mount limits", () => {
  it("knows PX4's only while it drives the servos itself", () => {
    const px4 = { MNT_MIN_PITCH: -90, MNT_MAX_PITCH: 30, MNT_RANGE_YAW: 200 };
    expect(mountLimits(params({ ...px4, MNT_MODE_OUT: 0 }), "pitch")).toEqual({ min: -90, max: 30 });
    expect(mountLimits(params({ ...px4, MNT_MODE_OUT: 0 }), "yaw")).toEqual({ min: -100, max: 100 });
    expect(mountLimits(params({ ...px4, MNT_MODE_OUT: 2 }), "pitch")).toBeNull();
  });
});

describe("range sensor", () => {
  it("does not take PX4's height limit for the sensor's reach, but what the sensor reports", async () => {
    const values = params({ EKF2_MIN_RNG: 0.1, EKF2_RNG_A_HMAX: 5 });
    renderWithIntl(<RangeVisual values={values} dirty={new Set()} set={() => {}} />);
    expect(screen.queryByText(/5\.0 m/)).toBeNull();
    useTelemetryStore.getState().distanceSensor.push({
      timestamp: Date.now(), currentDistance: 250, minDistance: 20, maxDistance: 1200, orientation: 25, id: 0, covariance: 0,
    });
    await waitFor(() => expect(screen.getByText(/12\.0 m/)).toBeTruthy(), { timeout: 3000 });
  });
});

describe("batteries", () => {
  it("draws the battery it is asked for", () => {
    const values = params({ BATT_LOW_VOLT: 21, BATT3_LOW_VOLT: 10.5, MOT_BAT_VOLT_MAX: 25.2 });
    expect(packMarks(values, "BATT3")).toMatchObject({ low: 10.5, full: null });
    expect(packMarks(values)).toMatchObject({ low: 21, full: 25.2 });
  });

  it("has no voltage failsafe with a wait of 0, and still one by used charge", () => {
    const low = (values: Record<string, number>) => failsafeRows(params({ BATT_FS_LOW_ACT: 2, BATT_LOW_VOLT: 14, ...values }), "copter").find((r) => r.id === "batteryLow")!;
    expect(low({ BATT_LOW_TIMER: 10 })).toMatchObject({ off: false, after: "14.0 V" });
    expect(low({ BATT_LOW_TIMER: 0 }).off).toBe(true);
    expect(low({ BATT_LOW_TIMER: 0, BATT_LOW_MAH: 500 })).toMatchObject({ off: false, after: "500 mAh" });
  });
});
