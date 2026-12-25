/**
 * MSP adapter: firmware configuration surfaces over the core link.
 * @module protocol/msp-adapter/adapter
 */

import type { DroneProtocol, CommandResult, LogDownloadProgressCallback, ProtocolFacets, MspFacet, InavFacet } from '../types'
import { formatErrorMessage } from '@/lib/utils'
import { MSP } from '../msp/msp-constants'
import * as cmds from './commands'
import * as inav from './inav'
import * as bf from './bf-config'
import * as profiles from './bf-profiles'
import * as vtx from './bf-vtx-table'
import * as ranges from './ranges'
import type { MspSerialPort } from '../msp/decoders/config/serial'
import type { BfRxConfig } from '../msp/decoders/config/rx'
import type { MspOsdConfig, MspOsdGeneralConfig } from '../msp/decoders/config/osd'
import type { HsvColor, BfLedModeColor, StripLed } from '@/lib/protocol/types/betaflight'
import { decodeMspDisplayPort, type DisplayPortOp } from '../msp/decoders/config/displayport'
import type { MspAdjustmentRange, MspModeBox, MspModeRange } from '../msp/msp-decoders-status'
import type { BfProfileKind, BfProfiles, BfVtxTable, MspVtxTablePowerLevel } from '@/lib/protocol/types/betaflight'
import { getFlashSummary, getSdCardSummary, type SdCardSummary, downloadBlackboxLog, eraseBlackboxFlash, type BlackboxDownloadProgress } from '../msp/msp-blackbox'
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
  MotorMixerRule,
  INavServoMixerRule,
  INavFwApproach,
  INavLogicCondition,
  INavProgrammingPid,
} from '@/lib/protocol/types/inav'
import type { SlotWrite } from '../types/protocol/facets'
import { INAV_LIMITS } from '../msp/decoders/inav/constants'
import { assertProfile } from '../msp/profile-guard'
import type { MspSerialQueue } from '../msp/msp-serial-queue'
import { MspAdapterCore } from './core'

/**
 * MSP adapter configuration surfaces: iNav navigation and tuning, mode and
 * adjustment ranges, logs, blackbox and Betaflight binary config.
 *
 * The writers here change the FC's RAM only. Whoever saves ends the whole save
 * with one `commitParamsToFlash()`, so a page of tables wears the flash once.
 */
export class MSPAdapter extends MspAdapterCore implements DroneProtocol, MspFacet, InavFacet {
  /**
   * Every MSP link carries the MSP facet; only an iNav flight controller
   * carries the iNav facet. Both are this adapter.
   */
  get facets(): ProtocolFacets {
    return { msp: this, inav: this.vehicleInfo?.firmwareType === 'inav' ? this : undefined }
  }

  // ── iNav-specific methods ────────────────────────────────────
  async downloadSafehomes(): Promise<INavSafehome[]> { return inav.inavDownloadSafehomes(this.queue) }
  async uploadSafehomes(safehomes: INavSafehome[]): Promise<CommandResult> { return inav.inavUploadSafehomes(this.queue, safehomes) }
  async downloadGeozones(): Promise<{ zones: INavGeozone[]; vertices: INavGeozoneVertex[] }> { return inav.inavDownloadGeozones(this.queue) }
  async uploadGeozones(zones: INavGeozone[], vertices: INavGeozoneVertex[]): Promise<CommandResult> { return inav.inavUploadGeozones(this.queue, zones, vertices) }

  // Profile selects are saved to EEPROM by the FC itself.
  async selectBatteryProfile(idx: number): Promise<CommandResult> { return inav.inavSelectBatteryProfile(this.queue, idx) }
  async getActiveProfiles(): Promise<INavActiveProfiles> { return inav.inavGetActiveProfiles(this.queue) }
  async selectControlProfile(idx: number): Promise<CommandResult> { return inav.inavSelectControlProfile(this.queue, idx) }
  async getMixerConfig(): Promise<INavMixer> { return inav.inavGetMixerConfig(this.queue) }
  async selectMixerProfile(idx: number): Promise<CommandResult> {
    const result = await inav.inavSelectMixerProfile(this.queue, idx)
    if (!result.success) return result
    // The other profile may be another kind of aircraft: a VTOL's hover and cruise.
    try {
      await this.refreshAirframe()
      return result
    } catch (err) {
      return { success: false, resultCode: -1, message: `${result.message}, but its aircraft type could not be read: ${formatErrorMessage(err)}` }
    }
  }
  async getOutputMapping(): Promise<INavOutputMappingExt2Entry[]> { return inav.inavGetOutputMapping(this.queue) }
  async getTimerOutputModes(): Promise<INavTimerOutputModeEntry[]> { return inav.inavGetTimerOutputModes(this.queue) }
  async setTimerOutputMode(entries: INavTimerOutputModeEntry[]): Promise<CommandResult> {
    for (const entry of entries) {
      const r = await inav.inavSetTimerOutputMode(this.queue, entry)
      if (!r.success) return r
    }
    return { success: true, resultCode: 0, message: `${entries.length} timer output modes written` }
  }
  async getServoConfigs(): Promise<INavServoConfig[]> { return inav.inavGetServoConfigs(this.queue) }
  async setServoConfigs(changes: readonly SlotWrite<INavServoConfig>[]): Promise<CommandResult> {
    return this.writeSlots('Servo', changes, (index, cfg) => inav.inavSetServoConfig(this.queue, index, cfg))
  }
  async getTempSensorConfigs(): Promise<INavTempSensorConfigEntry[]> { return inav.inavGetTempSensorConfigs(this.queue) }
  async setTempSensorConfigs(sensors: readonly INavTempSensorConfigEntry[]): Promise<CommandResult> { return inav.inavSetTempSensorConfigs(this.queue, sensors) }
  async getTemperatures(): Promise<(number | null)[]> { return inav.inavGetTemperatures(this.queue) }
  async getCalibrationData(): Promise<INavCalibrationData> { return inav.inavGetCalibrationData(this.queue) }
  async getFwApproach(): Promise<INavFwApproach[]> {
    const approaches: INavFwApproach[] = []
    for (let i = 0; i < INAV_LIMITS.FW_APPROACHES; i++) {
      approaches.push(await inav.inavGetFwApproach(this.queue, i))
    }
    return approaches
  }
  async setFwApproach(a: Parameters<typeof inav.inavSetFwApproach>[1]) { return inav.inavSetFwApproach(this.queue, a) }
  async getCustomOsdElements() { return inav.inavGetCustomOsdElements(this.queue) }
  async setCustomOsdElement(el: Parameters<typeof inav.inavSetCustomOsdElement>[1]) { return inav.inavSetCustomOsdElement(this.queue, el) }
  async getOsdLayouts(): Promise<number[][]> { return inav.inavGetOsdLayouts(this.queue) }
  async setOsdLayoutItems(changes: readonly INavOsdLayoutItem[]): Promise<CommandResult> { return inav.inavSetOsdLayoutItems(this.queue, changes) }
  async getFeatures(): Promise<number> { return inav.inavGetFeatures(this.queue) }
  async setFeatures(mask: number): Promise<CommandResult> { return inav.inavSetFeatures(this.queue, mask) }
  async downloadLogicConditions() { return inav.inavDownloadLogicConditions(this.queue) }
  async uploadLogicConditions(changes: readonly SlotWrite<INavLogicCondition>[]): Promise<CommandResult> {
    return this.writeSlots('Logic condition', changes, (index, rule) => inav.inavUploadLogicCondition(this.queue, index, rule))
  }
  async downloadLogicConditionsStatus() { return inav.inavDownloadLogicConditionsStatus(this.queue) }
  async downloadGvarStatus() { return inav.inavDownloadGvarStatus(this.queue) }
  // A live runtime value, not stored config: no EEPROM write.
  async setGvar(index: number, value: number) { return inav.inavSetGvar(this.queue, index, value) }
  async downloadProgrammingPids() { return inav.inavDownloadProgrammingPids(this.queue) }
  async uploadProgrammingPids(changes: readonly SlotWrite<INavProgrammingPid>[]): Promise<CommandResult> {
    return this.writeSlots('Programming PID', changes, (index, pid) => inav.inavUploadProgrammingPid(this.queue, index, pid))
  }
  /** Write the given slots one by one; the first refused one stops the write and is named. */
  private async writeSlots<T>(what: string, changes: readonly SlotWrite<T>[], write: (index: number, rule: T) => Promise<CommandResult>): Promise<CommandResult> {
    for (const { index, rule } of changes) {
      const r = await write(index, rule)
      if (!r.success) return { ...r, message: `${what} ${index}: ${r.message}` }
    }
    return { success: true, resultCode: 0, message: `${what}: ${changes.length} written` }
  }
  async downloadProgrammingPidStatus() { return inav.inavDownloadProgrammingPidStatus(this.queue) }
  /** The mixer profile the mixer tables were last read under. A mission or a switch can change it. */
  private mixerReadUnder: number | undefined
  private async activeMixerProfile(): Promise<number> { return (await inav.inavGetActiveProfiles(this.queue)).mixerProfile ?? 0 }
  async downloadMotorMixer(): Promise<MotorMixerRule[]> {
    this.mixerReadUnder = await this.activeMixerProfile()
    return inav.inavDownloadMotorMixer(this.queue)
  }
  async uploadMotorMixer(rules: MotorMixerRule[]): Promise<void> {
    assertProfile(this.mixerReadUnder, await this.activeMixerProfile())
    return inav.inavUploadMotorMixer(this.queue, rules)
  }
  async downloadServoMixer(): Promise<INavServoMixerRule[]> {
    this.mixerReadUnder = await this.activeMixerProfile()
    return inav.inavDownloadServoMixer(this.queue)
  }
  async uploadServoMixer(rules: INavServoMixerRule[]): Promise<void> {
    assertProfile(this.mixerReadUnder, await this.activeMixerProfile())
    return inav.inavUploadServoMixer(this.queue, rules)
  }

  // ── Mode and adjustment ranges (Betaflight / iNav) ───────────
  private get isBetaflight(): boolean { return this.vehicleInfo?.firmwareType === 'betaflight' }
  private get isINav(): boolean { return this.vehicleInfo?.firmwareType === 'inav' }
  async getModeBoxes(): Promise<MspModeBox[]> { return ranges.mspGetModeBoxes(this.queue, this.isBetaflight) }
  private get overrideFlying(): boolean { return this.lastArmed && this.rcOverride?.isHolding === true }
  /** The ranges every mode command and the RC override go by; null when they are not known. */
  private useModeRanges(known: MspModeRange[] | null): void {
    this.modeRanges = known ?? []
    this.rcOverride?.setModeRanges(known)
  }
  async getModeRanges(): Promise<MspModeRange[]> {
    let slots: MspModeRange[]
    try {
      slots = await ranges.mspGetModeRanges(this.queue, this.isBetaflight)
    } catch (err) {
      // An aircraft flying on these frames keeps the ranges it armed with:
      // nothing rewrites them in flight, and going quiet would be a lost radio.
      if (!this.overrideFlying) this.useModeRanges(null)
      throw err
    }
    this.useModeRanges(slots.filter((m) => m.rangeStart < m.rangeEnd))
    return slots
  }
  async setModeRanges(changes: readonly SlotWrite<MspModeRange>[]): Promise<CommandResult> {
    if (this.overrideFlying) {
      return { success: false, resultCode: -1, message: 'Mode ranges cannot change while the aircraft is flying on this link' }
    }
    // Until they are read back a resting switch may sit inside a range just written.
    this.useModeRanges(null)
    const result = await ranges.mspSetModeRanges(this.queue, changes, this.isBetaflight)
    await this.getModeRanges()
    return result
  }
  async getAdjustmentRanges(): Promise<MspAdjustmentRange[]> { return ranges.mspGetAdjustmentRanges(this.queue) }
  async setAdjustmentRanges(changes: readonly SlotWrite<MspAdjustmentRange>[]): Promise<CommandResult> { return ranges.mspSetAdjustmentRanges(this.queue, changes) }

  async resetParametersToDefault() { return cmds.mspResetParametersToDefault() }
  async getLogList() { return cmds.mspGetLogList() }
  async downloadLog(id: number, onProgress?: LogDownloadProgressCallback) { return cmds.mspDownloadLog(id, onProgress) }
  async eraseAllLogs() { return cmds.mspEraseAllLogs() }
  cancelLogDownload(): void { /* no-op */ }
  // ── Blackbox (onboard-flash logging) ─────────────────────────
  /** Read the onboard-flash summary (total/used bytes + ready state). */
  async getDataflashSummary(): Promise<{ totalSize: number; usedSize: number; ready: boolean }> {
    if (!this.queue) throw new Error('Not connected to flight controller')
    const s = await getFlashSummary(this.queue)
    return { totalSize: s.totalSize, usedSize: s.usedSize, ready: s.ready }
  }

  /** What is in the SD card slot; null when the board has none. */
  async getSdCardSummary(): Promise<SdCardSummary | null> {
    if (!this.queue) throw new Error('Not connected to flight controller')
    return getSdCardSummary(this.queue)
  }

  /**
   * Download the raw blackbox log from onboard flash. Sizes the transfer from
   * the flash summary, then chunk-reads the used region via MSP_DATAFLASH_READ.
   * Returns the raw `.bbl` bytes with no decode (empty when the flash is not
   * ready or holds no data).
   */
  async downloadBlackbox(onProgress?: (p: BlackboxDownloadProgress) => void): Promise<Uint8Array> {
    if (!this.queue) throw new Error('Not connected to flight controller')
    const summary = await getFlashSummary(this.queue)
    if (!summary.ready || summary.usedSize <= 0) return new Uint8Array(0)
    return downloadBlackboxLog(this.queue, 0, summary.usedSize, onProgress)
  }

  /** Erase all onboard-flash blackbox logs (polls until the flash reports empty). */
  async eraseDataflash(): Promise<void> {
    if (!this.queue) throw new Error('Not connected to flight controller')
    await eraseBlackboxFlash(this.queue)
  }

  // ── Betaflight binary config (serial, OSD, LED strip, receiver) ──
  /** How the last serial read was answered; writes go back the same way. */
  private _serial: { model: bf.BfSerialModel; functions: number } = { model: 'mask32', functions: 0 }

  async getSerialConfig(): Promise<MspSerialPort[]> {
    if (this.isINav) {
      const ports = await bf.inavGetSerialConfig(this.queue)
      this._serial = { model: 'mask32', functions: 0xffffffff }
      return ports
    }
    const { ports, model, functions } = await bf.bfGetSerialConfig(this.queue)
    this._serial = { model, functions }
    return ports
  }
  serialFunctionBits(): number { return this._serial.functions }
  async setSerialConfig(ports: MspSerialPort[]): Promise<CommandResult> {
    return this.isINav ? bf.inavSetSerialConfig(this.queue, ports) : bf.bfSetSerialConfig(this.queue, ports, this._serial.model)
  }
  async sendDshotCommand(commandType: number, motorIndex: number, commands: number[]): Promise<CommandResult> { return bf.bfSendDshotCommand(this.queue, commandType, motorIndex, commands) }
  async getOsdConfig(): Promise<MspOsdConfig> { return bf.bfGetOsdConfig(this.queue) }
  async getOsdCanvas() { return bf.bfGetOsdCanvas(this.queue) }
  async writeOsdLayout(items: Array<{ index: number; position: number }>, general?: MspOsdGeneralConfig): Promise<CommandResult> { return bf.bfWriteOsdLayout(this.queue, items, general) }
  async uploadOsdFont(glyphs: Uint8Array[], onProgress?: (done: number, total: number) => void): Promise<CommandResult> { return bf.bfUploadOsdFont(this.queue, glyphs, onProgress) }
  async getLedStripConfig(): Promise<StripLed[]> { return bf.mspGetLedStrip(this.queue, this.isINav) }
  async setLedStripConfig(leds: readonly { index: number; led: StripLed }[]): Promise<CommandResult> { return bf.mspSetLedStrip(this.queue, leds, this.isINav) }
  async getLedColors(): Promise<HsvColor[]> { return bf.bfGetLedColors(this.queue) }
  async setLedColors(colors: HsvColor[]): Promise<CommandResult> { return bf.bfSetLedColors(this.queue, colors) }
  async getLedStripModeColors(): Promise<BfLedModeColor[]> { return bf.bfGetLedStripModeColors(this.queue) }
  async setLedStripModeColors(entries: BfLedModeColor[]): Promise<CommandResult> { return bf.bfSetLedStripModeColors(this.queue, entries) }

  /**
   * Subscribe to MSP DisplayPort (182) OSD frames the FC pushes. Fires only if
   * the FC is configured to output OSD over MSP DisplayPort on this connection.
   */
  onDisplayPort(cb: (op: DisplayPortOp) => void): () => void {
    if (!this.queue) return () => {}
    return this.queue.onUnsolicited((frame) => {
      if (frame.command === MSP.MSP_DISPLAYPORT) {
        const p = frame.payload
        cb(decodeMspDisplayPort(new DataView(p.buffer, p.byteOffset, p.byteLength)))
      }
    })
  }

  async getRxConfig(): Promise<BfRxConfig> { return bf.bfGetRxConfig(this.queue) }
  async setRxConfig(cfg: BfRxConfig): Promise<CommandResult> { return bf.bfSetRxConfig(this.queue, cfg) }
  async getRxMap(): Promise<number[]> { return bf.bfGetRxMap(this.queue) }
  async setRxMap(map: number[]): Promise<CommandResult> { return bf.bfSetRxMap(this.queue, map) }
  private get link(): MspSerialQueue {
    if (!this.queue) throw new Error('Not connected to flight controller')
    return this.queue
  }
  async getProfiles(): Promise<BfProfiles> { return profiles.bfGetProfiles(this.link) }
  async selectProfile(kind: BfProfileKind, index: number): Promise<CommandResult> {
    const result = await profiles.bfSelectProfile(this.link, kind, index)
    // Everything a profile holds now reads differently.
    this.blocks?.clear()
    return result
  }
  /** The profile each name was last read of: a name belongs to the one in use. */
  private namedUnder: Partial<Record<BfProfileKind, number>> = {}
  async getProfileName(kind: BfProfileKind): Promise<string | null> {
    this.namedUnder[kind] = (await this.getProfiles())[kind]
    return profiles.bfGetProfileName(this.link, kind)
  }
  async setProfileName(kind: BfProfileKind, name: string): Promise<CommandResult> {
    assertProfile(this.namedUnder[kind], (await this.getProfiles())[kind])
    return profiles.bfSetProfileName(this.link, kind, name)
  }
  async copyProfile(kind: BfProfileKind, from: number, to: number): Promise<CommandResult> {
    const result = await profiles.bfCopyProfile(this.link, kind, from, to)
    this.blocks?.clear()
    return result
  }
  /** iNav keeps no table of its own. */
  async getVtxTable(): Promise<BfVtxTable | null> { return this.isBetaflight ? vtx.bfGetVtxTable(this.link) : null }
  async setVtxTable(table: BfVtxTable, saved: BfVtxTable): Promise<CommandResult> {
    const result = await vtx.bfSetVtxTable(this.link, table, saved)
    this.blocks?.clear()
    return result
  }
  async getVtxPowerLevels(): Promise<MspVtxTablePowerLevel[]> { return vtx.mspGetVtxPowerLevels(this.link, this.isBetaflight) }
}
