/**
 * MAVLink adapter commands: arm, modes, navigation and guided flight.
 * @module protocol/mavlink-adapter-commands/flight
 */

import type { CommandResult, FirmwareType, UnifiedFlightMode, GuidedGotoOptions } from '../../types'
import { encodeSetGpsGlobalOrigin } from '../../encoders'
import type { CommandContext } from './context'
import { MAV_FRAME_GLOBAL, MAV_FRAME_GLOBAL_RELATIVE_ALT_INT } from './context'

export function cmdArm(ctx: CommandContext): Promise<CommandResult> {
  return ctx.sendCommandLong(400, [1, 0, 0, 0, 0, 0, 0])
}

export function cmdDisarm(ctx: CommandContext): Promise<CommandResult> {
  return ctx.sendCommandLong(400, [0, 0, 0, 0, 0, 0, 0])
}

export function cmdSetFlightMode(ctx: CommandContext, mode: UnifiedFlightMode): Promise<CommandResult> {
  if (!ctx.firmwareHandler) {
    return Promise.resolve({ success: false, resultCode: -1, message: 'No firmware handler' })
  }
  const { baseMode, customMode } = ctx.firmwareHandler.encodeFlightMode(mode)
  // PX4 reads DO_SET_MODE with the two mode levels de-packed: param2 = main_mode,
  // param3 = sub_mode. It casts the low byte of param2 to the main mode, so the
  // packed custom_mode value would be read as main 0 and rejected. The packed
  // layout (main in bits 16-23, sub in bits 24-31) is only for the custom_mode
  // field (HEARTBEAT / SET_MODE), not this command. ArduPilot keeps the flat
  // custom_mode number in param2.
  if (ctx.firmwareHandler.firmwareType === 'px4') {
    const mainMode = (customMode >>> 16) & 0xff
    const subMode = (customMode >>> 24) & 0xff
    return ctx.sendCommandLong(176, [baseMode, mainMode, subMode, 0, 0, 0, 0])
  }
  return ctx.sendCommandLong(176, [baseMode, customMode, 0, 0, 0, 0, 0])
}

export function cmdReturnToLaunch(ctx: CommandContext): Promise<CommandResult> {
  return ctx.sendCommandLong(20, [0, 0, 0, 0, 0, 0, 0])
}

/**
 * MAV_CMD_NAV_LAND (21).
 *
 * `at` rides in x/y of a COMMAND_INT, but it is not a landing target the
 * autopilot will fly to: ArduCopter handles this command by switching to LAND
 * mode, which descends at the vehicle's current position and ignores x/y. A
 * caller that wants to land somewhere else has to reposition first and send
 * this only once the vehicle is holding over the point (the map's "Land Here"
 * sequence does exactly that).
 */
export function cmdLand(ctx: CommandContext, at?: { lat: number; lon: number }): Promise<CommandResult> {
  if (!at) return ctx.sendCommandLong(21, [0, 0, 0, 0, 0, 0, 0])
  return ctx.sendCommandInt(21, [0, 0, 0, 0], Math.round(at.lat * 1e7), Math.round(at.lon * 1e7), 0, 3)
}

/**
 * A height above home as the AMSL altitude PX4 takes, or null before the
 * vehicle has reported its home position. PX4 copies the altitude of a
 * takeoff, reposition or orbit without reading the frame and flies it as AMSL.
 */
function px4AmslAltitude(ctx: CommandContext, relAlt: number): number | null {
  return ctx.homeAltitudeAmsl === null ? null : ctx.homeAltitudeAmsl + relAlt
}

function refuseHomeUnknown(what: string): Promise<CommandResult> {
  return Promise.resolve({
    success: false,
    resultCode: -1,
    message: `${what} refused: PX4 takes an AMSL altitude and the vehicle has not reported its home position yet`,
  })
}

/** z and frame of a guided target `relAlt` metres above home, or null when home is needed and unknown. */
function guidedAltitude(ctx: CommandContext, relAlt: number): { z: number; frame: number } | null {
  if (ctx.firmwareHandler?.firmwareType !== 'px4') return { z: relAlt, frame: MAV_FRAME_GLOBAL_RELATIVE_ALT_INT }
  const z = px4AmslAltitude(ctx, relAlt)
  return z === null ? null : { z, frame: MAV_FRAME_GLOBAL }
}

/**
 * MAV_CMD_NAV_TAKEOFF (22) to `altitude` metres above home.
 *
 * ArduPilot reads param7 as a height above home. PX4 stores param7 verbatim
 * as an AMSL altitude and refuses to descend to one below the vehicle, so a
 * height above home sent as-is takes off to the current altitude instead.
 * For PX4 the height is converted with the home altitude, and param4-6 are
 * NaN: "no yaw" and "take off from the current position".
 */
export function cmdTakeoff(ctx: CommandContext, altitude: number): Promise<CommandResult> {
  if (ctx.firmwareHandler?.firmwareType === 'px4') {
    const amsl = px4AmslAltitude(ctx, altitude)
    if (amsl === null) return refuseHomeUnknown('Takeoff')
    return ctx.sendCommandLong(22, [0, 0, 0, Number.NaN, Number.NaN, Number.NaN, amsl])
  }
  return ctx.sendCommandLong(22, [0, 0, 0, 0, 0, 0, altitude])
}

/** COMPONENT_ARM_DISARM param2 that disarms in flight too, on ArduPilot and PX4. */
const FORCE_DISARM = 21196

/**
 * The emergency motor cut: a forced disarm (MAV_CMD_COMPONENT_ARM_DISARM).
 * The motors stop at once and an airborne vehicle falls.
 *
 * Not MAV_CMD_DO_FLIGHTTERMINATION: ArduPlane refuses that unless its advanced
 * failsafe is set up, and PX4 answers it with a termination state that stays
 * armed and takes no further command.
 *
 * The protocol layer will not guess whether an operator meant it, so the
 * confirmation is the CALLER's job and this signature makes that explicit
 * rather than accepting a bare click. `confirmed` must come from a real
 * operator confirmation (the armed-write confirm dialog), never a default.
 */
export function cmdKillSwitch(ctx: CommandContext, confirmed: boolean): Promise<CommandResult> {
  if (!confirmed) {
    return Promise.resolve({
      success: false,
      resultCode: -1,
      message: 'The motor cut requires explicit confirmation',
    })
  }
  return ctx.sendCommandLong(400, [0, FORCE_DISARM, 0, 0, 0, 0, 0])
}

/** MAV_CMD_DO_REPOSITION (192) to a point `alt` metres above home. */
export function cmdGuidedGoto(
  ctx: CommandContext,
  lat: number,
  lon: number,
  alt: number,
  options?: GuidedGotoOptions,
): Promise<CommandResult> {
  if (!ctx.transport?.isConnected) {
    return Promise.resolve({ success: false, resultCode: -1, message: 'Not connected' })
  }
  const target = guidedAltitude(ctx, alt)
  if (!target) return refuseHomeUnknown('Reposition')
  // MAV_CMD_DO_REPOSITION (192) as a COMMAND_INT so lat/lon keep 1e7 integer
  // precision. It used to be a raw transport write that reported success on
  // the WRITE, so a rejected or unsupported reposition read as accepted; it is
  // ack-tracked now like every other flight-affecting command.
  // param2 bit 0 is MAV_DO_REPOSITION_FLAGS_CHANGE_MODE: set, the autopilot
  // enters its guided mode from whatever mode it is in. A streaming caller
  // clears it after the first reposition so it cannot override a mode change.
  // param3 (plane loiter radius) and param4 (yaw) are NaN: the spec reads NaN
  // as "keep the current behaviour", while 0 is a real yaw (north) that PX4
  // turns the aircraft to on arrival.
  const changeMode = options?.changeMode ?? true
  return ctx.sendCommandInt(
    192,
    [-1, changeMode ? 1 : 0, Number.NaN, Number.NaN],
    Math.round(lat * 1e7),
    Math.round(lon * 1e7),
    target.z,
    target.frame,
  )
}

/** Firmware that has no pause inside a mission: it flies on after DO_PAUSE_CONTINUE. */
const NO_MISSION_PAUSE: Partial<Record<FirmwareType, true>> = {
  'ardupilot-plane': true,
  'ardupilot-rover': true,
  'ardupilot-sub': true,
  px4: true,
}

/**
 * MAV_CMD_DO_PAUSE_CONTINUE (193). Among the autopilots only ArduCopter acts on
 * it. For firmware known not to, the answer is given here without sending, so
 * the caller changes the mode at once instead of waiting for the refusal.
 */
function pauseContinue(ctx: CommandContext, go: 0 | 1): Promise<CommandResult> {
  const firmware = ctx.firmwareHandler?.firmwareType
  if (firmware && NO_MISSION_PAUSE[firmware]) {
    return Promise.resolve({
      success: false,
      resultCode: 3, // MAV_RESULT_UNSUPPORTED
      message: `${firmware} has no pause inside a mission`,
    })
  }
  return ctx.sendCommandLong(193, [go, 0, 0, 0, 0, 0, 0])
}

export function cmdPauseMission(ctx: CommandContext): Promise<CommandResult> {
  return pauseContinue(ctx, 0)
}

export function cmdResumeMission(ctx: CommandContext): Promise<CommandResult> {
  return pauseContinue(ctx, 1)
}
/**
 * MAV_CMD_DO_SET_HOME (179) as an ack-tracked COMMAND_INT, so the location
 * keeps 1e7 integer precision. `alt` is AMSL (MAV_FRAME_GLOBAL). ArduPilot and
 * PX4 both accept an explicit location (param1 = 0); param4 is the home yaw
 * on PX4, where NaN leaves it unset rather than pointing home north.
 */
export function cmdSetHome(ctx: CommandContext, useCurrent: boolean, lat = 0, lon = 0, alt = 0): Promise<CommandResult> {
  if (useCurrent) {
    return ctx.sendCommandInt(179, [1, 0, 0, Number.NaN], 0, 0, 0, MAV_FRAME_GLOBAL)
  }
  return ctx.sendCommandInt(179, [0, 0, 0, Number.NaN], Math.round(lat * 1e7), Math.round(lon * 1e7), alt, MAV_FRAME_GLOBAL)
}

export function cmdChangeSpeed(ctx: CommandContext, speedType: number, speed: number): Promise<CommandResult> {
  return ctx.sendCommandLong(178, [speedType, speed, -1, 0, 0, 0, 0])
}

export function cmdSetYaw(ctx: CommandContext, angle: number, speed: number, direction: number, relative: boolean): Promise<CommandResult> {
  return ctx.sendCommandLong(115, [angle, speed, direction, relative ? 1 : 0, 0, 0, 0])
}

export function cmdSetGeoFenceEnabled(ctx: CommandContext, enabled: boolean): Promise<CommandResult> {
  return ctx.sendCommandLong(207, [enabled ? 1 : 0, 0, 0, 0, 0, 0, 0])
}
export function cmdEnableFence(ctx: CommandContext, enable: boolean): Promise<CommandResult> {
  // One implementation, one command number. This used to send 217, which is
  // not in the MAV_CMD enum at all, while cmdSetGeoFenceEnabled sent the real
  // MAV_CMD_DO_FENCE_ENABLE (207) for the same operator intent.
  return cmdSetGeoFenceEnabled(ctx, enable)
}

export function cmdDoLandStart(ctx: CommandContext): Promise<CommandResult> {
  return ctx.sendCommandLong(189, [0, 0, 0, 0, 0, 0, 0])
}
/**
 * MAV_CMD_DO_ORBIT (34) — orbit a GPS coordinate, `alt` metres above home.
 *
 * Ack-tracked COMMAND_INT, for the same reason as the ROI command above: an
 * orbit the vehicle refused used to report "Orbit command sent".
 */
export function cmdOrbit(ctx: CommandContext, radius: number, velocity: number, yawBehavior: number, lat: number, lon: number, alt: number): Promise<CommandResult> {
  if (!ctx.transport?.isConnected) {
    return Promise.resolve({ success: false, resultCode: -1, message: 'Not connected' })
  }
  const target = guidedAltitude(ctx, alt)
  if (!target) return refuseHomeUnknown('Orbit')
  // yawBehavior (ORBIT_YAW_BEHAVIOUR): 0=HOLD_FRONT_TO_CIRCLE_CENTER,
  // 1=HOLD_INITIAL_HEADING, 2=UNCONTROLLED, 3=HOLD_FRONT_TANGENT_TO_CIRCLE,
  // 4=RC_CONTROLLED, 5=UNCHANGED
  return ctx.sendCommandInt(
    34,
    [radius, velocity, yawBehavior, 0],
    Math.round(lat * 1e7),
    Math.round(lon * 1e7),
    target.z,
    target.frame,
  )
}

/**
 * SET_GPS_GLOBAL_ORIGIN (message 48) — set the EKF origin.
 *
 * 48 is a MAVLink message, not a MAV_CMD, so the flight controller adopts the
 * origin on receipt without returning a COMMAND_ACK. The result reports only
 * whether the message left the transport; there is no confirmation that the
 * origin was accepted.
 */
export function cmdSetEkfOrigin(ctx: CommandContext, lat: number, lon: number, alt: number): CommandResult {
  if (!ctx.transport?.isConnected) {
    return { success: false, resultCode: -1, message: 'Not connected' }
  }
  const frame = encodeSetGpsGlobalOrigin(
    ctx.targetSysId,
    Math.round(lat * 1e7), Math.round(lon * 1e7), Math.round(alt * 1000),
    ctx.sysId, ctx.compId,
  )
  try {
    ctx.transport.send(frame)
  } catch (err) {
    return { success: false, resultCode: -1, message: `Send failed: ${err instanceof Error ? err.message : String(err)}` }
  }
  return { success: true, resultCode: 0, message: 'EKF origin sent (unconfirmed; no ACK for this message)' }
}
