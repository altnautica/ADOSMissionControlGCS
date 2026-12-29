/**
 * @description What the configuration drawings show of live messages: the
 * right output bank, the stick the pilot holds, the nearest aircraft and the
 * range the sensor itself reports.
 * @license GPL-3.0-only
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { mountLimits } from "../../gimbal/mount-limits";
import { silhouetteOf } from "../airframe-geometry";
import { AirframeVisual } from "../AirframeVisual";
import { packMarks } from "../BatteryVisual";
import { CameraVisual } from "../CameraVisual";
import { failsafeRows } from "../FailsafeVisual";
import { FenceVisual } from "../FenceVisual";
import { liveOutputs } from "../live";
import { motorSource, outputMarks, outputSource } from "../OutputsVisual";
import { trafficAround } from "../RadarVisual";
import { RangeVisual } from "../RangeVisual";
import { rateAxes } from "../RateCurveVisual";
import { ReturnVisual } from "../ReturnVisual";
import { stickPositions } from "../SticksVisual";

const params = (entries: Record<string, number>) => new Map(Object.entries(entries));

const vehicle = vi.hoisted((): { firmware: string | null; vehicleClass: string | null } => ({ firmware: null, vehicleClass: null }));
vi.mock("../use-vehicle", () => ({ useVehicle: () => vehicle }));

const flyAt = (relativeAlt: number) =>
  useTelemetryStore.getState().position.push({ timestamp: Date.now(), lat: 12.9, lon: 77.6, alt: 900, relativeAlt, heading: 0, groundSpeed: 0, airSpeed: 0, climbRate: 0 });

afterEach(() => {
  cleanup();
  Object.assign(vehicle, { firmware: null, vehicleClass: null });
  const { servoOutput, distanceSensor, position } = useTelemetryStore.getState();
  position.clear();
  servoOutput.clear();
  distanceSensor.clear();
});

describe("motor signals", () => {
  /** A quadplane: surfaces and throttle on outputs 1 to 4, lift motors on 5 to 8. */
  const VTOL = {
    Q_ENABLE: 1, Q_FRAME_CLASS: 1, Q_FRAME_TYPE: 1,
    SERVO1_FUNCTION: 4, SERVO2_FUNCTION: 19, SERVO3_FUNCTION: 70, SERVO4_FUNCTION: 21,
    SERVO5_FUNCTION: 33, SERVO6_FUNCTION: 34, SERVO7_FUNCTION: 35, SERVO8_FUNCTION: 36,
  };
  /** How full the ring of each motor is, by motor number; null while it shows no signal. */
  const rings = () => Object.fromEntries([1, 2, 3, 4].map((n) => {
    const ring = screen.getByText(String(n)).parentElement!.querySelector<SVGCircleElement>("circle[stroke-dasharray]")!;
    const round = Number(ring.getAttribute("stroke-dasharray"));
    return [n, ring.style.display === "none" ? null : Math.round((1 - Number(ring.style.strokeDashoffset) / round) * 100)];
  }));
  const draw = (values: Record<string, number>, servos: number[]) => {
    useTelemetryStore.getState().servoOutput.push({ timestamp: Date.now(), port: 0, servos });
    renderWithIntl(<AirframeVisual values={params(values)} dirty={new Set()} set={() => {}} />);
  };

  it("fills each lift motor's ring from the output it is assigned to", async () => {
    draw(VTOL, [1500, 1500, 1500, 1500, 1200, 1300, 1400, 1600]);
    await waitFor(() => expect(rings()).toEqual({ 1: 20, 2: 30, 3: 40, 4: 60 }));
  });

  it("never shows an aileron's signal on motor 1", async () => {
    draw({ ...VTOL, SERVO5_FUNCTION: 0 }, [1500, 1500, 1500, 1500, 1200, 1300, 0, 1600]);
    await waitFor(() => expect(rings()).toEqual({ 1: null, 2: 30, 3: null, 4: 60 }));
  });

  it("follows motors 9 to 12, and PX4's own output functions", () => {
    expect(motorSource(params({ SERVO1_FUNCTION: 4, SERVO17_FUNCTION: 82, SERVO3_FUNCTION: 85 }), 9)).toEqual({ port: 1, index: 0 });
    expect(motorSource(params({ SERVO1_FUNCTION: 4, SERVO3_FUNCTION: 85 }), 12)).toEqual({ port: 0, index: 2 });
    expect(motorSource(params({ PWM_MAIN_FUNC1: 201, PWM_AUX_FUNC2: 101 }), 1)).toEqual({ port: 1, index: 1 });
    expect(motorSource(params({ PWM_MAIN_FUNC1: 201, UAVCAN_EC_FUNC1: 101 }), 1)).toBeNull();
  });

  it("counts by motor number only where outputs have no functions", () => {
    expect(motorSource(params({ BF_MIXER: 3 }), 2)).toEqual({ port: 0, index: 1 });
    expect(motorSource(params({ SERVO1_FUNCTION: 0 }), 1)).toBeNull();
  });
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

describe("a plane whose firmware names no frame", () => {
  const draw = (servos: number[]) => {
    Object.assign(vehicle, { firmware: "inav", vehicleClass: "plane" });
    useTelemetryStore.getState().servoOutput.push({ timestamp: Date.now(), port: 0, servos });
    renderWithIntl(<AirframeVisual values={params({})} dirty={new Set()} set={() => {}} />);
  };

  it("has a nose propeller for its one motor", async () => {
    draw([1000, 0, 0, 0]);
    expect(await screen.findByRole("img", { name: /1 motor$/ })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says that the places of two motors are not known", async () => {
    draw([1000, 1000, 0, 0]);
    expect((await screen.findByRole("status")).textContent).toMatch(/not known/);
  });
});

describe("drawings that follow the height", () => {
  const props = { dirty: new Set<string>(), set: () => {} };

  it("marks the camera's example height as one, without denying the live position", async () => {
    flyAt(0);
    renderWithIntl(<CameraVisual values={params({ CAM1_VFOV: 44 })} {...props} />);
    await screen.findByText("example, at 50 m");
    expect(screen.getByText("No live data").hidden).toBe(true);
  });

  it("claims no height for the camera of a vehicle that does not fly", () => {
    vehicle.vehicleClass = "sub";
    renderWithIntl(<CameraVisual values={params({ CAM1_HFOV: 62, CAM1_TRIGG_DIST: 15 })} {...props} />);
    expect(screen.getByText("62°")).toBeTruthy();
    expect(screen.getByText("A photo every 15.0 m")).toBeTruthy();
    expect(screen.queryByText(/at \d+ m/)).toBeNull();
  });

  it("puts a submarine's depth limit under the water, and no ceiling in the air", () => {
    vehicle.vehicleClass = "sub";
    renderWithIntl(<FenceVisual values={params({ FENCE_TYPE: 9, FENCE_ALT_MAX: 100, FENCE_ALT_MIN: -10 })} {...props} />);
    const y = (text: string) => Number(screen.getByText(text).getAttribute("y"));
    expect(y("Floor -10 m")).toBeGreaterThan(y("Water"));
    expect(screen.queryByText(/Ceiling/)).toBeNull();
  });

  it("puts the vehicle above the way home when it is higher and will descend to it", async () => {
    flyAt(120);
    renderWithIntl(<ReturnVisual values={params({ RTL_ALTITUDE: 100, AIRSPEED_CRUISE: 22, LAND_FLARE_ALT: 3 })} {...props} />);
    const now = await screen.findByText("Now");
    expect(Number(now.getAttribute("y"))).toBeLessThan(Number(screen.getByText("back to home").getAttribute("y")));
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
