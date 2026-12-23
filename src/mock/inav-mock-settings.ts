/**
 * The demo iNav FC's configuration surface: the name-indexed settings, motor
 * and servo mixers, battery, control and mixer profiles, outputs, servos,
 * temperature sensors, calibration data, serial ports, DShot, the LED strip
 * and global variables. Every reader answers from instance state and
 * every writer mutates it, so a panel's save-then-reload round trip behaves
 * the same in demo mode as on hardware.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, SettingsCapability, MspSerialPort, HsvColor, BfLedModeColor } from "@/lib/protocol/types";
import type { StripLed } from "@/lib/protocol/types/betaflight";
import type {
  MotorMixerRule,
  INavServoMixerRule,
  INavActiveProfiles,
  INavMixer,
  INavServoConfig,
  INavGvarStatus,
  INavTimerOutputModeEntry,
  INavOutputMappingExt2Entry,
  INavTempSensorConfigEntry,
  INavCalibrationData,
} from "@/lib/protocol/types/inav";
import type { SlotWrite } from "@/lib/protocol/types/protocol/facets";
import { INAV_MSP } from "@/lib/protocol/msp/msp-decoders-inav";
import { MspErrorReply } from "@/lib/protocol/msp/msp-serial-queue";
import { SettingsError, SettingType, type SettingInfo } from "@/lib/protocol/msp/settings";
import { loadBundled } from "@/lib/protocol/param-metadata/bundled";
import { INavMockExtras } from "./inav-mock-extras";
import {
  ok,
  settingEntryToValue,
  seedSettings,
  seedMixerProfiles,
  seedLedStrip,
  seedLedModeColors,
  fillDefaultSettings,
  BATTERY_PROFILE_SEED,
  OUTPUT_MAPPING_SEED,
  TIMER_OUTPUT_MODE_SEED,
  SERVO_SLOT_COUNT,
  SERVO_CONFIG_DEFAULT,
  TEMP_SENSOR_SLOT_COUNT,
  TEMP_SENSOR_SEED,
  TEMP_SENSOR_EMPTY,
  SERIAL_PORT_SEED,
  LED_COLOR_SEED,
  GVAR_SEED,
  type SettingEntry,
  type INavMockDshotCommand,
  type INavVehicleClass,
} from "./inav-mock-seeds";

const QUAD_MOTOR_MIXER: readonly MotorMixerRule[] = [
  { throttle: 1, roll: -1, pitch: 1, yaw: -1 },
  { throttle: 1, roll: -1, pitch: -1, yaw: 1 },
  { throttle: 1, roll: 1, pitch: 1, yaw: 1 },
  { throttle: 1, roll: 1, pitch: -1, yaw: -1 },
];
const PLANE_MOTOR_MIXER: readonly MotorMixerRule[] = [{ throttle: 1, roll: 0, pitch: 0, yaw: 0 }];
/** Servo 1 and 2 ailerons, 3 elevator, 4 rudder; inputs 0 to 2 are the stabilized axes. */
const PLANE_SERVO_MIXER: readonly INavServoMixerRule[] = [
  { targetChannel: 1, inputSource: 0, rate: 100, speed: 0, conditionId: -1 },
  { targetChannel: 2, inputSource: 0, rate: 100, speed: 0, conditionId: -1 },
  { targetChannel: 3, inputSource: 1, rate: 100, speed: 0, conditionId: -1 },
  { targetChannel: 4, inputSource: 2, rate: 100, speed: 0, conditionId: -1 },
];

/** Settings every battery profile has its own copy of. */
const BATTERY_SETTING = /^(bat_cells$|battery_capacity|vbat_(cell_detect|max|min|warning)_|limit_(cont|burst)_|throttle_(idle|scale)$|failsafe_throttle$|nav_mc_hover_thr$|nav_fw_(cruise|min|max|launch|launch_idle)_thr$|nav_fw_pitch2thr$)/;
/** Settings every control profile has its own copy of. */
const CONTROL_SETTING = /^((mc|fw)_[pidf]+_|mc_cd_|(manual_)?(rc_(yaw_)?expo|(roll|pitch|yaw)_rate)|thr_|tpa_|rate_dynamics_|dterm_|yaw_lpf_|ez_|nav_(mc|fw)_(pos|vel)_|nav_(mc|fw)_heading_)/;
/** Settings every mixer profile has its own copy of. */
const MIXER_SETTING = /^(motor_direction_inverted|motorstop_on_low|platform_type|has_flaps|model_preview_type|mixer_(control_profile_linking|automated_switch|switch_trans_timer))$/;
/** iNav's MAX_PROFILE_COUNT and MAX_BATTERY_PROFILE_COUNT. */
const CONTROL_PROFILES = 3;
const BATTERY_PROFILES = 3;

export abstract class INavMockSettings extends INavMockExtras {
  protected settingStore: Map<string, SettingEntry>;
  private motorMixerRules: MotorMixerRule[];
  private servoMixerRules: INavServoMixerRule[];
  private activeBatteryProfile = 0;
  private activeControlProfile = 0;
  private mixerProfiles: INavMixer[];
  private activeMixerProfile = 0;
  private outputMapping: INavOutputMappingExt2Entry[] = OUTPUT_MAPPING_SEED.map((e) => ({ ...e }));
  private timerOutputModes: INavTimerOutputModeEntry[] = TIMER_OUTPUT_MODE_SEED.map((e) => ({ ...e }));
  private servoConfigs: INavServoConfig[] =
    Array.from({ length: SERVO_SLOT_COUNT }, () => ({ ...SERVO_CONFIG_DEFAULT }));
  private tempSensorConfigs: INavTempSensorConfigEntry[] =
    Array.from({ length: TEMP_SENSOR_SLOT_COUNT }, (_, i) => {
      const seed = TEMP_SENSOR_SEED[i] ?? TEMP_SENSOR_EMPTY;
      return { ...seed, address: [...seed.address] };
    });
  private serialPorts: MspSerialPort[] = SERIAL_PORT_SEED.map((p) => ({ ...p }));
  /** Accelerometer six-point flags: the demo board starts calibrated. */
  protected accPositionFlags = 0x3f;
  protected magZero: [number, number, number] = [-42, 118, -63];
  /** Null until the first read, then true: iNav 7 answers the 32-bit MSP2 config. */
  private ledStrip: StripLed[] = seedLedStrip();
  private ledColors: HsvColor[] = LED_COLOR_SEED.map((c) => ({ ...c }));
  private ledModeColors: BfLedModeColor[] = seedLedModeColors();
  private gvarValues: number[] = [...GVAR_SEED];
  private _lastDshotCommand: INavMockDshotCommand | null = null;

  protected constructor(vehicleClass: INavVehicleClass) {
    super();
    this.settingStore = seedSettings(vehicleClass);
    this.mixerProfiles = seedMixerProfiles(vehicleClass);
    const plane = vehicleClass === "plane";
    this.motorMixerRules = (plane ? PLANE_MOTOR_MIXER : QUAD_MOTOR_MIXER).map((r) => ({ ...r }));
    this.servoMixerRules = plane ? PLANE_SERVO_MIXER.map((r) => ({ ...r })) : [];
  }

  /** The rest of the firmware's settings, from its bundled metadata. */
  protected async loadDefaultSettings(): Promise<void> {
    fillDefaultSettings(this.settingStore, await loadBundled("inav"));
  }

  // ── Settings (iNav name-based system) ──────────────────────

  /** The profile a setting's value belongs to; both 0 for one the whole vehicle shares. */
  private profileOf(name: string): Pick<SettingInfo, "profileCurrent" | "profileCount"> {
    if (BATTERY_SETTING.test(name)) return { profileCurrent: this.activeBatteryProfile, profileCount: BATTERY_PROFILES };
    if (CONTROL_SETTING.test(name)) return { profileCurrent: this.activeControlProfile, profileCount: CONTROL_PROFILES };
    if (MIXER_SETTING.test(name)) return { profileCurrent: this.activeMixerProfile, profileCount: this.mixerProfiles.length };
    return { profileCurrent: 0, profileCount: 0 };
  }

  /** Build a SettingInfo for a stored (or absent) setting. */
  private synthSettingInfo(name: string, index = 0): SettingInfo {
    const entry = this.settingStore.get(name);
    const type = entry?.type ?? SettingType.UINT8;
    return {
      name, pgId: 0, type, section: 0, mode: 0,
      min: entry?.min ?? 0,
      max: entry?.max ?? (type === SettingType.STRING ? 0 : 0xffffffff),
      index, ...this.profileOf(name),
      ...(type === SettingType.STRING ? { text: String(entry?.value ?? "") } : { value: Number(entry?.value ?? 0) }),
    };
  }

  /**
   * Name-indexed settings surface (`DroneProtocol.settings`).
   *
   * Reads/writes the in-memory seed map with no MSP round-trip. A name outside
   * the seed REJECTS with the refusal real iNav answers MSP2_COMMON_SETTING
   * with, wrapped as the settings client wraps it: a page tells a setting this
   * firmware lacks from a read that failed by that.
   */
  settings: SettingsCapability = {
    getSetting: async (name) => {
      const entry = this.settingStore.get(name);
      if (!entry) throw new SettingsError(`Failed to read setting "${name}"`, name, new MspErrorReply(INAV_MSP.MSP2_COMMON_SETTING));
      return settingEntryToValue(entry);
    },
    setSetting: async (name, value) => {
      const existing = this.settingStore.get(name);
      const type = existing?.type ?? SettingType.UINT8;
      const coerced = type === SettingType.STRING ? String(value) : Number(value);
      if (typeof coerced === "number" && existing?.max !== undefined && coerced > existing.max) {
        return { success: false, resultCode: 1, message: `${name} is above its maximum ${existing.max}` };
      }
      this.settingStore.set(name, { ...existing, type, value: coerced });
      return ok(`${name} set`);
    },
    getSettingInfo: async (name) => {
      if (!this.settingStore.has(name)) throw new SettingsError(`Failed to get info for setting "${name}"`, name, new MspErrorReply(INAV_MSP.MSP2_COMMON_SETTING_INFO));
      return this.synthSettingInfo(name);
    },
    enumerate: async () => {
      let i = 0;
      return [...this.settingStore.keys()].map((name) => this.synthSettingInfo(name, i++));
    },
  };


  // ── Motor and servo mixer CRUD ──────────────────────────────

  async downloadMotorMixer(): Promise<MotorMixerRule[]> {
    await new Promise<void>((r) => setTimeout(r, 120));
    return this.motorMixerRules.map((r) => ({ ...r }));
  }

  async uploadMotorMixer(rules: MotorMixerRule[]): Promise<void> {
    await new Promise<void>((r) => setTimeout(r, 180));
    this.motorMixerRules = rules.slice(0, 16).map((r) => ({ ...r }));
  }

  async downloadServoMixer(): Promise<INavServoMixerRule[]> {
    await new Promise<void>((r) => setTimeout(r, 120));
    return this.servoMixerRules.map((r) => ({ ...r }));
  }

  async uploadServoMixer(rules: INavServoMixerRule[]): Promise<void> {
    await new Promise<void>((r) => setTimeout(r, 180));
    this.servoMixerRules = rules.slice(0, 32).map((r) => ({ ...r }));
  }

  // ── Battery and control profiles ────────────────────────────────────────

  async selectBatteryProfile(idx: number): Promise<CommandResult> {
    if (!Number.isInteger(idx) || idx < 0 || idx >= BATTERY_PROFILE_SEED.length) {
      return {
        success: false, resultCode: 1,
        message: `Battery profile out of range (0-${BATTERY_PROFILE_SEED.length - 1})`,
      };
    }
    this.swapProfile("battery", BATTERY_SETTING, this.activeBatteryProfile, idx);
    this.activeBatteryProfile = idx;
    return ok(`Battery profile ${idx} selected`);
  }

  /** The store holds the active profile's settings; the others wait here. */
  private shelved = new Map<string, Map<string, SettingEntry>>(
    BATTERY_PROFILE_SEED.map((seed, i) => [`battery${i}`, new Map(Object.entries(seed).map(([name, value]) => [name, { type: SettingType.UINT32, value }]))]),
  );

  private swapProfile(kind: string, belongs: RegExp, from: number, to: number): void {
    this.shelved.set(`${kind}${from}`, new Map([...this.settingStore].filter(([name]) => belongs.test(name))));
    for (const [name, entry] of this.shelved.get(`${kind}${to}`) ?? []) this.settingStore.set(name, entry);
  }

  async getActiveProfiles(): Promise<INavActiveProfiles> {
    return {
      controlProfile: this.activeControlProfile,
      batteryProfile: this.activeBatteryProfile,
      mixerProfile: this.activeMixerProfile,
    };
  }

  async selectControlProfile(idx: number): Promise<CommandResult> {
    if (!Number.isInteger(idx) || idx < 0 || idx > 2) {
      return { success: false, resultCode: 1, message: "Control profile out of range (0-2)" };
    }
    this.swapProfile("control", CONTROL_SETTING, this.activeControlProfile, idx);
    this.activeControlProfile = idx;
    return ok(`Control profile ${idx + 1} selected`);
  }

  // ── Mixer profiles ──────────────────────────────────────────

  protected get activeMixer(): INavMixer { return this.mixerProfiles[this.activeMixerProfile]; }

  async getMixerConfig(): Promise<INavMixer> {
    return { ...this.activeMixer };
  }

  async selectMixerProfile(idx: number): Promise<CommandResult> {
    if (!Number.isInteger(idx) || idx < 0 || idx >= this.mixerProfiles.length) {
      return {
        success: false, resultCode: 1,
        message: `Mixer profile out of range (0-${this.mixerProfiles.length - 1})`,
      };
    }
    this.swapProfile("mixer", MIXER_SETTING, this.activeMixerProfile, idx);
    this.activeMixerProfile = idx;
    this.settingStore.set("platform_type", { type: SettingType.UINT8, value: this.mixerProfiles[idx].platformType });
    return ok(`Mixer profile ${idx} selected`);
  }

  // ── Outputs, servos, temperature sensors ────────────────────

  async getOutputMapping(): Promise<INavOutputMappingExt2Entry[]> {
    return this.outputMapping.map((e) => ({ ...e }));
  }

  async getTimerOutputModes(): Promise<INavTimerOutputModeEntry[]> {
    return this.timerOutputModes.map((e) => ({ ...e }));
  }

  async setTimerOutputMode(entries: INavTimerOutputModeEntry[]): Promise<CommandResult> {
    // A real FC ignores a timer id its target does not have, so only the
    // timers this board reports move.
    for (const entry of entries) {
      const slot = this.timerOutputModes.find((t) => t.timerId === entry.timerId);
      if (slot) slot.mode = entry.mode;
    }
    return ok("Timer output modes saved");
  }

  async getServoConfigs(): Promise<INavServoConfig[]> {
    return this.servoConfigs.map((s) => ({ ...s }));
  }

  async setServoConfigs(changes: readonly SlotWrite<INavServoConfig>[]): Promise<CommandResult> {
    const missing = changes.find(({ index }) => !this.servoConfigs[index]);
    if (missing) return { success: false, resultCode: 1, message: `This flight controller has ${this.servoConfigs.length} servos; there is no servo ${missing.index}` };
    for (const { index, rule } of changes) this.servoConfigs[index] = { ...rule };
    return ok(`${changes.length} servo configs written`);
  }

  async getTempSensorConfigs(): Promise<INavTempSensorConfigEntry[]> {
    return this.tempSensorConfigs.map((s) => ({ ...s, address: [...s.address] }));
  }

  async setTempSensorConfigs(sensors: readonly INavTempSensorConfigEntry[]): Promise<CommandResult> {
    if (sensors.length !== this.tempSensorConfigs.length) return { success: false, resultCode: -1, message: "MSP error for command 8221" };
    this.tempSensorConfigs = sensors.map((s) => ({ ...s, address: [...s.address], label: s.label.toUpperCase() }));
    return ok("Temperature sensors written");
  }

  /** Configured sensors read about 28 °C with a little drift; empty slots have no reading. */
  async getTemperatures(): Promise<(number | null)[]> {
    return this.tempSensorConfigs.map((s, i) => (s.type === 0 ? null : 280 + i * 15 + Math.round(Math.random() * 6)));
  }

  async getCalibrationData(): Promise<INavCalibrationData> {
    return { accPositionFlags: this.accPositionFlags, magZero: [...this.magZero] };
  }

  // ── MC braking ──────────────────────────────────────────────

  // ── Serial ports ────────────────────────────────────────────

  async getSerialConfig(): Promise<MspSerialPort[]> {
    return this.serialPorts.map((p) => ({ ...p }));
  }

  serialFunctionBits(): number { return 0xffffffff; }

  async setSerialConfig(ports: MspSerialPort[]): Promise<CommandResult> {
    this.serialPorts = ports.map((p) => ({ ...p }));
    return ok("Serial config saved");
  }

  // ── DShot ───────────────────────────────────────────────────

  /**
   * Fire-and-forget like the real adapter: the FC acts on a DShot special
   * command only while disarmed and never replies.
   */
  async sendDshotCommand(commandType: number, motorIndex: number, commands: number[]): Promise<CommandResult> {
    this._lastDshotCommand = { commandType, motorIndex, commands: [...commands] };
    return ok("DShot command sent");
  }

  /** Last DShot special command handed to this mock, or null if none. */
  getLastDshotCommand(): INavMockDshotCommand | null {
    if (!this._lastDshotCommand) return null;
    return { ...this._lastDshotCommand, commands: [...this._lastDshotCommand.commands] };
  }

  // ── LED strip ───────────────────────────────────────────────

  async getLedStripConfig(): Promise<StripLed[]> { return this.ledStrip.map((l) => ({ ...l })); }

  async setLedStripConfig(leds: readonly { index: number; led: StripLed }[]): Promise<CommandResult> {
    if (leds.some(({ index }) => index < 0 || index >= this.ledStrip.length)) return { success: false, resultCode: -1, message: "No such LED" };
    for (const { index, led } of leds) this.ledStrip[index] = { ...led };
    return ok(`${leds.length} LEDs saved`);
  }

  async getLedColors(): Promise<HsvColor[]> { return this.ledColors.map((c) => ({ ...c })); }

  async setLedColors(colors: HsvColor[]): Promise<CommandResult> {
    this.ledColors = colors.map((c) => ({ ...c }));
    return ok("LED palette saved");
  }

  async getLedStripModeColors(): Promise<BfLedModeColor[]> {
    return this.ledModeColors.map((m) => ({ ...m }));
  }

  async setLedStripModeColors(entries: BfLedModeColor[]): Promise<CommandResult> {
    for (const { mode, fun, color } of entries) {
      const slot = this.ledModeColors.find((m) => m.mode === mode && m.fun === fun);
      if (slot) slot.color = color;
      else this.ledModeColors.push({ mode, fun, color });
    }
    return ok(`${entries.length} mode colours saved`);
  }

  // ── Programming global variables ────────────────────────────

  async downloadGvarStatus(): Promise<INavGvarStatus> { return { values: [...this.gvarValues] }; }
  /** A live runtime value: no EEPROM write, as on the FC. */
  async setGvar(index: number, value: number): Promise<CommandResult> {
    if (index < 0 || index >= this.gvarValues.length) return { success: false, resultCode: -1, message: `No global variable ${index}` };
    this.gvarValues[index] = value;
    return ok(`GVAR ${index} = ${value}`);
  }
}
