/**
 * Firmware facets of {@link DroneProtocol}: groups of operations that exist
 * only on some links. A link exposes a facet object when it can carry every
 * operation in it, and leaves the facet undefined otherwise, so a caller asks
 * one question (`protocol.facets.inav`) instead of probing each method.
 *
 * @module protocol/types/protocol/facets
 */

import type { CommandResult } from '../core';
import type { FtpDownloadProgressCallback } from '../mission';
import type {
  INavSafehome,
  INavGeozone,
  INavGeozoneVertex,
  INavActiveProfiles,
  INavMixer,
  INavServoConfig,
  INavTimerOutputModeEntry,
  INavOutputMappingExt2Entry,
  INavTempSensorConfigEntry,
  INavCalibrationData,
  INavOsdLayoutItem,
  INavLogicCondition,
  INavGvarStatus,
  INavProgrammingPid,
  INavProgrammingPidStatus,
  INavFwApproach,
  INavCustomOsdElement,
  INavCustomOsdElementsInfo,
  MotorMixerRule,
  INavServoMixerRule,
} from '../inav';
import type { MspSerialPort } from '../../msp/decoders/config/serial';
import type { MspOsdConfig, MspOsdGeneralConfig } from '../../msp/decoders/config/osd';
import type { BfRxConfig } from '../../msp/decoders/config/rx';
import type { DisplayPortOp } from '../../msp/decoders/config/displayport';
import type { SdCardSummary } from '../../msp/msp-blackbox';
import type { MspModeBox, MspModeRange, MspAdjustmentRange } from '../../msp/msp-decoders-status';
import type { BfProfileKind, BfProfiles, BfVtxTable, HsvColor, BfLedModeColor, StripLed, MspVtxTablePowerLevel } from '../betaflight';
import type { SettingsCapability, CliSettingsCapability } from '../settings';

/** One entry from a MAVLink FTP ListDirectory response. */
export interface FtpDirEntry {
  name: string;
  /** File size in bytes (0 for directories). */
  size: number;
  isDir: boolean;
}

/** What one slot of a flight controller's table is to hold. A slot is addressed by its number, so the others stay as they are. */
export interface SlotWrite<T> {
  index: number;
  rule: T;
}

/**
 * Operations every MSP link (Betaflight and iNav) carries. The writers change
 * the flight controller's memory only: a save ends with one
 * `commitParamsToFlash()`, whatever it wrote.
 */
export interface MspFacet {
  /**
   * Text-CLI settings surface. Defined only on firmwares whose full settings
   * are reachable solely over the CLI (Betaflight); undefined elsewhere.
   */
  readonly cliSettings?: CliSettingsCapability;

  /**
   * Bench-test every motor output at once: `throttlesPct[i]` percent for
   * output i in a single frame, idled by the adapter after `durationSeconds`.
   * An all-zero vector is the stop and is accepted even while armed; any other
   * vector needs a positive duration and a disarmed vehicle.
   */
  setMotorTestOutputs(throttlesPct: readonly number[], durationSeconds: number): Promise<CommandResult>;

  /**
   * Write several parameters at once: the ones that share a configuration
   * message go in one write of it. Answers for every name, with the value read
   * back in `value`. Refuses when the vehicle left the profile they were read under.
   */
  setParameters(values: ReadonlyMap<string, number>): Promise<ReadonlyMap<string, CommandResult>>;

  // ── Binary config (Betaflight) ────────────────────────────
  /** Read the per-UART serial-port configuration. */
  getSerialConfig(): Promise<MspSerialPort[]>;
  /** Write the per-UART serial-port configuration. */
  setSerialConfig(ports: MspSerialPort[]): Promise<CommandResult>;
  /** The function bits a port can take on this flight controller, from the last serial read; 0 before one. */
  serialFunctionBits(): number;
  /** Send a DShot special command to an ESC (beacon / spin direction / 3D / save). Disarmed-only. */
  sendDshotCommand(commandType: number, motorIndex: number, commands: number[]): Promise<CommandResult>;
  /** Read the OSD config: video system, alarms, per-element positions. */
  getOsdConfig(): Promise<MspOsdConfig>;
  /** The size of the OSD's character canvas; null on firmware that does not report it. */
  getOsdCanvas(): Promise<{ cols: number; rows: number } | null>;
  /** Write the OSD layout: optional general settings, then each element position. */
  writeOsdLayout(items: Array<{ index: number; position: number }>, general?: MspOsdGeneralConfig): Promise<CommandResult>;
  /** Upload a MAX7456 character font, one glyph per MSP_OSD_CHAR_WRITE. */
  uploadOsdFont(glyphs: Uint8Array[], onProgress?: (done: number, total: number) => void): Promise<CommandResult>;
  /** Read the onboard blackbox flash summary: total and used bytes, ready state. */
  getDataflashSummary(): Promise<{ totalSize: number; usedSize: number; ready: boolean }>;
  /** What is in the SD card slot; null when the board has none. */
  getSdCardSummary(): Promise<SdCardSummary | null>;
  /** Download the logged part of the onboard blackbox flash; empty when nothing is logged. */
  downloadBlackbox(onProgress?: (p: { percentComplete: number }) => void): Promise<Uint8Array>;
  /** Erase the onboard blackbox flash, resolving once the FC reports it empty. */
  eraseDataflash(): Promise<void>;
  /** Read every slot of the LED strip. */
  getLedStripConfig(): Promise<StripLed[]>;
  /** Write the given LEDs and leave the other slots alone. */
  setLedStripConfig(leds: readonly { index: number; led: StripLed }[]): Promise<CommandResult>;
  /** Read the 16-entry configurable HSV colour palette. */
  getLedColors(): Promise<HsvColor[]>;
  /** Write the 16-entry HSV colour palette. */
  setLedColors(colors: HsvColor[]): Promise<CommandResult>;
  /** Read the mode/special/aux colour assignments. */
  getLedStripModeColors(): Promise<BfLedModeColor[]>;
  /** Set mode colours by (mode, function). */
  setLedStripModeColors(entries: BfLedModeColor[]): Promise<CommandResult>;
  /** Subscribe to pushed MSP DisplayPort OSD frames. */
  onDisplayPort(cb: (op: DisplayPortOp) => void): () => void;
  /** Read the receiver config: provider, stick range, deadband. */
  getRxConfig(): Promise<BfRxConfig>;
  /** Write the receiver config. */
  setRxConfig(cfg: BfRxConfig): Promise<CommandResult>;
  /** Read the RC channel map. */
  getRxMap(): Promise<number[]>;
  /** Write the RC channel map. */
  setRxMap(map: number[]): Promise<CommandResult>;
  /** The PID and rate profiles in use (MSP_STATUS_EX). Betaflight only. */
  getProfiles(): Promise<BfProfiles>;
  /** Switch the PID or rate profile (MSP_SELECT_SETTING). Betaflight only. */
  selectProfile(kind: BfProfileKind, index: number): Promise<CommandResult>;
  /** The name of the profile in use; null on firmware that does not name them. */
  getProfileName(kind: BfProfileKind): Promise<string | null>;
  /** Name the profile in use, up to eight characters. Refuses when the vehicle left the profile the name was read of. */
  setProfileName(kind: BfProfileKind, name: string): Promise<CommandResult>;
  /** Overwrite profile `to` with profile `from`, both counted from 0. */
  copyProfile(kind: BfProfileKind, from: number, to: number): Promise<CommandResult>;
  /** The VTX table, its bands in the order the band setting numbers them, from 1; null when the firmware keeps no table of its own. */
  getVtxTable(): Promise<BfVtxTable | null>;
  /** Write what differs between the two tables. */
  setVtxTable(table: BfVtxTable, saved: BfVtxTable): Promise<CommandResult>;
  /** Read the VTX table power levels; `BF_VTX_POWER` indexes them from 1. Empty without a VTX table. */
  getVtxPowerLevels(): Promise<MspVtxTablePowerLevel[]>;

  // ── Mode and adjustment ranges ────────────────────────────
  /** The modes the FC offers, by permanent box id (MSP_BOXNAMES + MSP_BOXIDS). */
  getModeBoxes(): Promise<MspModeBox[]>;
  /** Every mode-range slot in slot order, empty ones included (start >= end). */
  getModeRanges(): Promise<MspModeRange[]>;
  /**
   * Write the given slots and no other: a range whose mode is not active reads
   * as mode 0, ARM, and must never be written back. Stops at the first refusal.
   */
  setModeRanges(changes: readonly SlotWrite<MspModeRange>[]): Promise<CommandResult>;
  /** Every adjustment-range slot in slot order, empty ones included. */
  getAdjustmentRanges(): Promise<MspAdjustmentRange[]>;
  /** Write the given slots and no other. */
  setAdjustmentRanges(changes: readonly SlotWrite<MspAdjustmentRange>[]): Promise<CommandResult>;
}

/** Operations only an iNav flight controller carries. The writers change its memory only, as in {@link MspFacet}. */
export interface InavFacet {
  /** Name-indexed settings surface (MSP2_COMMON_SETTING); undefined until the link is up. */
  readonly settings?: SettingsCapability;

  // ── Navigation features ───────────────────────────────────
  /** Write the given safehomes to their own slots (`index`), keeping each slot's landing approach. */
  uploadSafehomes(safehomes: INavSafehome[]): Promise<CommandResult>;
  downloadSafehomes(): Promise<INavSafehome[]>;
  /** Write the given zones to their own slots (`number`); one without vertices clears its slot. */
  uploadGeozones(zones: INavGeozone[], vertices: INavGeozoneVertex[]): Promise<CommandResult>;
  downloadGeozones(): Promise<{ zones: INavGeozone[]; vertices: INavGeozoneVertex[] }>;

  // ── Configuration ─────────────────────────────────────────
  selectBatteryProfile(idx: number): Promise<CommandResult>;
  /** The control, battery and mixer profiles the FC is flying (MSP2_INAV_STATUS). */
  getActiveProfiles(): Promise<INavActiveProfiles>;
  /** Switch the control profile (MSP_SELECT_SETTING); the FC refuses while armed. */
  selectControlProfile(idx: number): Promise<CommandResult>;
  getMixerConfig(): Promise<INavMixer>;
  /** Switch the mixer profile. The vehicle's class follows it: read `getVehicleInfo()` again. */
  selectMixerProfile(idx: number): Promise<CommandResult>;
  getOutputMapping(): Promise<INavOutputMappingExt2Entry[]>;
  getTimerOutputModes(): Promise<INavTimerOutputModeEntry[]>;
  /** Set the given timers' output modes. */
  setTimerOutputMode(entries: INavTimerOutputModeEntry[]): Promise<CommandResult>;
  getServoConfigs(): Promise<INavServoConfig[]>;
  setServoConfigs(changes: readonly SlotWrite<INavServoConfig>[]): Promise<CommandResult>;
  getTempSensorConfigs(): Promise<INavTempSensorConfigEntry[]>;
  /** Write the whole sensor table, as long as it was read. */
  setTempSensorConfigs(sensors: readonly INavTempSensorConfigEntry[]): Promise<CommandResult>;
  /** Live temperature per sensor slot in tenths of a degree C; null = no valid reading. */
  getTemperatures(): Promise<(number | null)[]>;
  /** Accelerometer six-point progress and compass offsets (MSP_CALIBRATION_DATA). */
  getCalibrationData(): Promise<INavCalibrationData>;
  getFwApproach(): Promise<INavFwApproach[]>;
  setFwApproach(a: INavFwApproach): Promise<CommandResult>;
  /** The packed position of every OSD element, by layout. */
  getOsdLayouts(): Promise<number[][]>;
  /** Place OSD elements; an index the flight controller does not have refuses all of them. */
  setOsdLayoutItems(changes: readonly INavOsdLayoutItem[]): Promise<CommandResult>;
  /** The feature mask, one bit per part that can be switched off. A change takes effect after a restart. */
  getFeatures(): Promise<number>;
  setFeatures(mask: number): Promise<CommandResult>;
  getCustomOsdElements(): Promise<{ info: INavCustomOsdElementsInfo; elements: INavCustomOsdElement[] }>;
  setCustomOsdElement(el: INavCustomOsdElement): Promise<CommandResult>;

  // ── Programming framework ─────────────────────────────────
  /** Every logic condition slot the flight controller has. */
  downloadLogicConditions(): Promise<INavLogicCondition[]>;
  uploadLogicConditions(changes: readonly SlotWrite<INavLogicCondition>[]): Promise<CommandResult>;
  /** Live value of every logic condition, by slot. */
  downloadLogicConditionsStatus(): Promise<number[]>;
  downloadGvarStatus(): Promise<INavGvarStatus>;
  /** Set one global variable's live runtime value. */
  setGvar(index: number, value: number): Promise<CommandResult>;
  downloadProgrammingPids(): Promise<INavProgrammingPid[]>;
  uploadProgrammingPids(changes: readonly SlotWrite<INavProgrammingPid>[]): Promise<CommandResult>;
  downloadProgrammingPidStatus(): Promise<INavProgrammingPidStatus[]>;
  downloadMotorMixer(): Promise<MotorMixerRule[]>;
  uploadMotorMixer(rules: MotorMixerRule[]): Promise<void>;
  downloadServoMixer(): Promise<INavServoMixerRule[]>;
  uploadServoMixer(rules: INavServoMixerRule[]): Promise<void>;
}

/** MAVLink FTP: the vehicle's file system. Transport-agnostic, MAVLink only. */
export interface FtpFacet {
  /** Download a file. Returns the raw file bytes. */
  downloadFileViaFtp(path: string, onProgress?: FtpDownloadProgressCallback): Promise<Uint8Array>;
  /** Upload `bytes` to `path` (create/overwrite). A deliberate operator action (e.g. Lua script upload). */
  uploadFileViaFtp(path: string, bytes: Uint8Array, onProgress?: (written: number, total: number) => void): Promise<void>;
  /** List a directory. */
  listDirectoryViaFtp(path: string): Promise<FtpDirEntry[]>;
  /** Remove a file. */
  removeFileViaFtp(path: string): Promise<void>;
}

/** MAVLink camera, gimbal and region-of-interest commands. */
export interface CameraFacet {
  controlVideo(params: { cameraId: number; transmission: number; channel: number; recording: number }): Promise<CommandResult>;
  setGimbalMode(mode: number): Promise<CommandResult>;
  setGimbalROI(lat: number, lon: number, alt: number): Promise<CommandResult>;
  setRoiLocation(lat: number, lon: number, alt: number): Promise<CommandResult>;
  clearRoi(): Promise<CommandResult>;
  /**
   * One still image (MAV_CMD_IMAGE_START_CAPTURE), sent to the camera that
   * advertised itself in CAMERA_INFORMATION, else to the autopilot.
   */
  imageStartCapture(): Promise<CommandResult>;
  /** One zoom step in (1) or out (-1) (MAV_CMD_SET_CAMERA_ZOOM: a continuous-zoom pulse, then rate 0), same target. */
  setCameraZoom(step: 1 | -1): Promise<CommandResult>;
}

/** The facets a link carries; an absent facet means the link has none of its operations. */
export interface ProtocolFacets {
  readonly msp?: MspFacet;
  readonly inav?: InavFacet;
  readonly ftp?: FtpFacet;
  readonly camera?: CameraFacet;
}
