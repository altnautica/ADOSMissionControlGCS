/**
 * The demo's answers to the bench commands, by the rules each ArduPilot
 * vehicle applies to them.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, VehicleInfo } from "@/lib/protocol/types";
import { acceptsServoCommand } from "@/lib/servo-command-outputs";

const ACCEPTED: CommandResult = { success: true, resultCode: 0, message: "OK" };
const FAILED: CommandResult = { success: false, resultCode: 4, message: "Command failed" };

export interface BenchContext {
  info: VehicleInfo;
  param(name: string): number | undefined;
  armed: boolean;
  emitStatusText(severity: number, text: string): void;
  /** Runs `done` once after `ms`; a later test replaces it. */
  schedule(done: () => void, ms: number): void;
}

/** The last test ArduRover knows by command: the right throttle. */
const LAST_ROVER_TEST = 4;

/** DO_MOTOR_TEST. `position` is a place in the vehicle's test order, not a motor number. */
export function mockMotorTest(ctx: BenchContext, position: number, durationS: number): CommandResult {
  const { firmwareType } = ctx.info;
  const refuse = (severity: number, text: string): CommandResult => {
    ctx.emitStatusText(severity, text);
    return FAILED;
  };
  if (firmwareType === "ardupilot-sub") return refuse(4, "motor test initialization failed!");
  if (firmwareType === "ardupilot-rover" && position > LAST_ROVER_TEST) return refuse(2, `Motor Test: invalid motor (${position})`);
  if (firmwareType === "ardupilot-plane") {
    if (!ctx.param("Q_ENABLE")) return FAILED;
    if (ctx.armed) return refuse(6, "Must be disarmed for motor test");
  }
  if (firmwareType === "ardupilot-copter") {
    if (ctx.armed) return refuse(2, "Motor Test: vehicle not landed");
    ctx.emitStatusText(6, "starting motor test");
    ctx.schedule(() => ctx.emitStatusText(6, "finished motor test"), durationS * 1000);
  }
  return ACCEPTED;
}

/** DO_SET_SERVO: refused for an output that already has a job. */
export function mockSetServo(ctx: BenchContext, output: number): CommandResult {
  if (!ctx.info.firmwareType.startsWith("ardupilot-")) return ACCEPTED;
  const fn = ctx.param(`SERVO${output}_FUNCTION`);
  if (fn === undefined) return FAILED;
  if (acceptsServoCommand(fn)) return ACCEPTED;
  ctx.emitStatusText(6, `ServoRelayEvent: Channel ${output} is already in use`);
  return FAILED;
}
