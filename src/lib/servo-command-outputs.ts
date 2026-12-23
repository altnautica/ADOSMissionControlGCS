/**
 * @module servo-command-outputs
 * @description Which outputs ArduPilot moves on a DO_SET_SERVO command. It
 * refuses one that already has a job (a control surface, a motor, a mount), so
 * a flight function is never overridden from the ground.
 * @license GPL-3.0-only
 */

/** Disabled, manual pass-through, sprayer pump and spinner, gripper. */
const FREE_FUNCTIONS: ReadonlySet<number> = new Set([0, 1, 22, 23, 28]);

export function acceptsServoCommand(fn: number): boolean {
  // 51-66 pass a receiver channel through; 140-155 are the scaled ones.
  return FREE_FUNCTIONS.has(fn) || (fn >= 51 && fn <= 66) || (fn >= 140 && fn <= 155);
}
