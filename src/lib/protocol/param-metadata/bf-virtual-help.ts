/**
 * What the less obvious Betaflight parameters do, for the info icon beside
 * them. Written here because the messages they come from carry no text.
 *
 * @module protocol/param-metadata/bf-virtual-help
 * @license GPL-3.0-only
 */

const D2 = "Betaflight uses two D gains: a lower one while the craft flies steadily and a higher one in quick moves. Up to 4.5 this is the lower one, since 2025.12 the higher one. 0 uses the other gain all the time.";
const RXFAIL_MODE = "Automatic centres the sticks and closes the throttle. Hold keeps the last position. Set sends the pulse chosen beside it.";

export const BF_HELP: Readonly<Record<string, string>> = {
  BF_MIXER: "Which motor pushes where. A frame that does not match the build flips the craft at takeoff.",
  BF_MIXER_YAW_REVERSED: "The motors turn the other way round from the usual direction, propellers out.",
  BF_ALIGN_BOARD_ROLL: "How far the flight controller is turned about the axis that points forward.",
  BF_ALIGN_BOARD_PITCH: "How far the flight controller is turned nose up or down.",
  BF_ALIGN_BOARD_YAW: "How far the flight controller is turned clockwise, seen from above.",
  BF_ALIGN_MAG: "How the compass is turned against the arrow on the flight controller. Custom uses the three angles below it.",
  BF_VBAT_SCALE: "Raise it when the shown voltage is lower than a meter reads, lower it when it is higher.",
  BF_CURRENT_SCALE: "Millivolts the sensor gives per ampere. The maker of the board or speed controller lists it.",
  BF_CURRENT_OFFSET: "Added to every reading, to show 0 while the motors stand still.",
  BF_VIRTUAL_CURRENT_SCALE: "What full throttle adds to the estimate, for a craft without a current sensor.",
  BF_VIRTUAL_CURRENT_OFFSET: "The estimate with the motors stopped: what the electronics draw.",
  BF_RC_DEADBAND: "Stick movement around the centre that counts as none. Raise it only when a stick does not come back to its centre.",
  BF_RSSI_CHANNEL: "The channel the receiver reports its signal strength on. 0 when it reports it another way.",
  BF_3D_DEADBAND_THROTTLE: "Around the middle of the throttle in 3D mode, where the motors neither push up nor down.",
  BF_ANGLE_LIMIT: "The furthest the craft leans with full stick while it levels itself.",
  BF_ANTI_GRAVITY_GAIN: "Raises the I gain while the throttle moves quickly, so the nose stays where it points.",
  BF_ITERM_RELAX: "Stops I from building up in quick moves, which would bounce the craft back at the end of a flip.",
  BF_ITERM_RELAX_TYPE: "What tells a quick move: the gyro, or the sticks.",
  BF_ITERM_RELAX_CUTOFF: "Lower holds I back for longer. Around 15 suits a 5-inch quad, less a heavy one.",
  BF_THROTTLE_BOOST: "Adds to quick throttle changes, so the motors answer sooner.",
  BF_PID_ROLL_D2: D2,
  BF_PID_PITCH_D2: D2,
  BF_PID_YAW_D2: D2,
  BF_PID_D2_GAIN: "How easily a move brings in the higher D gain.",
  BF_PID_D2_ADVANCE: "Brings the higher D gain in earlier, from the sticks rather than the gyro.",
  BF_MOTOR_OUTPUT_LIMIT: "Caps every motor in this profile, for a battery with more cells than the motors like.",
  BF_AUTO_PROFILE_CELLS: "Plugging in a battery of this many cells switches to this profile. 0 leaves the choice to you, -1 keeps this profile with any battery.",
  BF_DYN_IDLE_MIN_RPM: "Keeps each motor turning at least this fast. It needs motor speed telemetry. 0 turns it off.",
  BF_TPA_MODE: "Which gains are lowered at high throttle.",
  BF_TPA_RATE: "How much the gains drop at full throttle. It calms a craft that shakes only when it is flown hard.",
  BF_TPA_BREAKPOINT: "The throttle from where the gains start to drop.",
  BF_RATES_TPA_RATE: "How much the gains drop at full throttle. It calms a craft that shakes only when it is flown hard.",
  BF_RATES_TPA_BREAKPOINT: "The throttle from where the gains start to drop.",
  BF_SIMPLIFIED_PIDS_MODE: "While on, a change to a slider replaces the gains of these axes.",
  BF_SIMPLIFIED_DTERM_FILTER: "While on, a change to a slider replaces the D-term low-pass cutoffs.",
  BF_SIMPLIFIED_GYRO_FILTER: "While on, a change to a slider replaces the gyro low-pass cutoffs.",
  BF_SIMPLIFIED_DTERM_FILTER_MULTIPLIER: "Lower filters more and answers later. Higher lets more noise reach the motors.",
  BF_SIMPLIFIED_GYRO_FILTER_MULTIPLIER: "Lower filters more and answers later. Higher lets more noise reach the motors.",
  BF_BEEPER_DSHOT_TONE: "The motors can beep through their speed controllers. A higher number is a higher tone.",
  BF_OSD_ALTITUDE_ALARM: "In the units chosen above.",
  BF_OSD_PROFILE: "The set of elements the pilot sees. A switch can change it in flight.",
  BF_OSD_STICK_OVERLAY: "Which stick of the overlay is throttle, as on the transmitter.",
  ...Object.fromEntries(Array.from({ length: 18 }, (_, i) => [`BF_RXFAIL${i + 1}_MODE`, RXFAIL_MODE])),
};
