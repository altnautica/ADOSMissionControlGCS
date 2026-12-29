/**
 * The output pulses a demo vehicle reports: each output carries what the
 * function assigned to it in the vehicle's own parameters would be sending.
 *
 * @license GPL-3.0-only
 */

import type { MockProtocol } from "./mock-protocol";

/** What the vehicle is doing, for the pulses. All zero on the ground. */
export interface MockOutputState {
  /** 0 to 1. */
  throttle: number;
  /** m/s. */
  speed: number;
  /** Degrees. */
  roll: number;
  pitch: number;
  /** Turn rate, degrees per second. */
  turn: number;
}

export const IDLE_OUTPUT_STATE: MockOutputState = { throttle: 0, speed: 0, roll: 0, pitch: 0, turn: 0 };

const OUTPUTS_PER_MESSAGE = 16;
const NEUTRAL = 1500;
const STOPPED = 1000;
/** A VTOL faster than this flies on its wing, with the lift motors off. */
const WINGBORNE_MPS = 12;

type Param = (name: string) => number | undefined;

const jitter = (us: number): number => us + (Math.random() - 0.5) * 20;
const running = (throttle: number): number => (throttle > 0 ? jitter(STOPPED + throttle * 1000) : STOPPED);

/** ArduPilot numbers motors 1 to 8 from function 33, and 9 to 12 from 82. */
function ardupilotMotor(fn: number): number | null {
  if (fn >= 33 && fn <= 40) return fn - 32;
  return fn >= 82 && fn <= 85 ? fn - 73 : null;
}

function ardupilotPulse(param: Param, vehicleClass: string, n: number, state: MockOutputState): number {
  const fn = param(`SERVO${n}_FUNCTION`) ?? 0;
  if (fn === 0) return 0;
  const { throttle, speed, roll, pitch, turn } = state;
  const wingborne = speed > WINGBORNE_MPS;
  const motor = ardupilotMotor(fn);
  if (motor !== null) {
    // A thruster turns both ways, so it rests in the middle.
    if (vehicleClass === "sub") return throttle > 0 ? jitter(NEUTRAL + speed * 60) : NEUTRAL;
    // A helicopter's motors 1 to 4 are its swashplate and tail servos.
    if (param("FRAME_CLASS") === 6) return throttle > 0 ? jitter(NEUTRAL + (motor === 4 ? turn : roll) * 4) : NEUTRAL;
    if (param("Q_ENABLE") === 1 && wingborne) {
      const pulls = param("Q_TAILSIT_ENABLE") === 1 || ((param("Q_TILT_MASK") ?? 0) & (1 << (motor - 1))) !== 0;
      return pulls ? running(throttle) : STOPPED;
    }
    return running(throttle);
  }
  switch (fn) {
    case 4: return jitter(NEUTRAL + roll * 6); // Aileron
    case 19: return jitter(NEUTRAL + pitch * 6); // Elevator
    case 21: return jitter(NEUTRAL + turn * 4); // Rudder
    case 26: return throttle > 0 ? jitter(NEUTRAL + turn * 8) : NEUTRAL; // GroundSteering
    case 31: return throttle > 0 ? STOPPED + 10 * (param("H_RSC_SETPOINT") ?? 0) : STOPPED; // HeliRSC
    // Throttle, ThrottleLeft, ThrottleRight. A rover's rests in the middle and reverses below it.
    case 70: case 73: case 74: return vehicleClass === "rover" ? NEUTRAL + speed * 60 : running(throttle);
    // The elevons move together to pitch and against each other to roll.
    case 77: return jitter(NEUTRAL + (pitch + roll) * 6); // ElevonLeft
    case 78: return jitter(NEUTRAL + (pitch - roll) * 6); // ElevonRight
    default: return param(`SERVO${n}_TRIM`) ?? NEUTRAL;
  }
}

function px4Pulse(param: Param, name: string, state: MockOutputState): number {
  const fn = param(name) ?? 0;
  // Motors count from 101, servos from 201.
  if (fn > 100 && fn <= 112) {
    const pusher = param(`CA_ROTOR${fn - 101}_AX`) === 1;
    const vtol = param("VT_TYPE") !== undefined;
    return !vtol || pusher === (state.speed > WINGBORNE_MPS) ? running(state.throttle) : STOPPED;
  }
  if (fn <= 200) return 0;
  // The two ailerons move against each other.
  return jitter(NEUTRAL + state.roll * (fn % 2 === 1 ? 6 : -6));
}

/** SERVO_OUTPUT_RAW: the vehicle's first sixteen outputs, and PX4's auxiliary
 * bank in a message of its own. */
export function emitMockServoOutputs(protocol: MockProtocol, timestamp: number, state: MockOutputState): void {
  const { firmwareType, vehicleClass } = protocol.getVehicleInfo();
  const param: Param = (name) => protocol.peekParameter(name);
  const pulse = (port: number, index: number): number => {
    if (firmwareType === "px4") return px4Pulse(param, `PWM_${port === 0 ? "MAIN" : "AUX"}_FUNC${index + 1}`, state);
    // An MSP board reports its four motors.
    if (protocol.facets.msp) return index < 4 ? running(state.throttle) : 0;
    return ardupilotPulse(param, vehicleClass, index + 1, state);
  };
  for (const port of firmwareType === "px4" ? [0, 1] : [0]) {
    const servos = Array.from({ length: OUTPUTS_PER_MESSAGE }, (_, index) => {
      const us = pulse(port, index);
      return us === 0 ? 0 : Math.round(Math.max(STOPPED, Math.min(2000, us)));
    });
    protocol.emitServoOutput({ timestamp, port, servos });
  }
}
