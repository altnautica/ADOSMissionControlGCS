/**
 * Demo-mode Betaflight OSD config and onboard blackbox flash, with the same
 * contracts as the MSP adapter: reads return the stored layout, writes update
 * it; the flash reports its used size, downloads that many bytes and erases
 * to empty. Also the DisplayPort OSD push a canvas OSD preview renders.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, MspOsdConfig, MspOsdGeneralConfig } from "@/lib/protocol/types";
import type { BfProfileKind, BfProfiles, BfVtxTable, MspVtxTableBand, MspVtxTablePowerLevel } from "@/lib/protocol/types/betaflight";
import type { SdCardSummary } from "@/lib/protocol/msp/msp-blackbox";
import type { DisplayPortOp } from "@/lib/protocol/msp/decoders/config/displayport";
import { DEMO_DRONES, demoPackVoltage } from "./drones";

/** Demo VTX table: a four-level SmartAudio power table. */
const DEMO_VTX_POWER_LEVELS: MspVtxTablePowerLevel[] = [
  { powerNumber: 1, powerValue: 14, powerLabel: "25 " },
  { powerNumber: 2, powerValue: 23, powerLabel: "200" },
  { powerNumber: 3, powerValue: 27, powerLabel: "500" },
  { powerNumber: 4, powerValue: 29, powerLabel: "800" },
];

/** The five bands of the table a SmartAudio transmitter usually ships with. */
const DEMO_VTX_BANDS: MspVtxTableBand[] = [
  { name: "BOSCAM_A", letter: "A", mhz: [5865, 5845, 5825, 5805, 5785, 5765, 5745, 5725] },
  { name: "BOSCAM_B", letter: "B", mhz: [5733, 5752, 5771, 5790, 5809, 5828, 5847, 5866] },
  { name: "BOSCAM_E", letter: "E", mhz: [5705, 5685, 5665, 0, 5885, 5905, 0, 0] },
  { name: "FATSHARK", letter: "F", mhz: [5740, 5760, 5780, 5800, 5820, 5840, 5860, 5880] },
  { name: "RACEBAND", letter: "R", mhz: [5658, 5695, 5732, 5769, 5806, 5843, 5880, 5917] },
].map(({ name, letter, mhz }, i) => ({ bandNumber: i + 1, bandName: name, bandLetter: letter, isFactoryBand: true, frequencies: mhz }));

/** OSD_ITEM_COUNT of the demo firmware. */
const OSD_ITEM_COUNT = 80;
const PROFILE_1 = 1 << 11;

/** osd.h OSD_POS(x, y) for an SD canvas, visible in OSD profile 1 when `shown`. */
function position(x: number, y: number, shown: boolean): number {
  return (x & 0x1f) | ((y & 0x1f) << 5) | (shown ? PROFILE_1 : 0);
}

/** Demo layout: RSSI, battery, crosshairs, flight mode, mAh drawn and warnings shown. */
const DEMO_VISIBLE: Record<number, [number, number]> = {
  0: [8, 1], 1: [12, 1], 2: [13, 6], 7: [13, 11], 12: [1, 12], 21: [9, 10],
};

const FLASH_TOTAL = 16 * 1024 * 1024;

export class MockBfStorage {
  private items = Array.from({ length: OSD_ITEM_COUNT }, (_, id) => {
    const xy = DEMO_VISIBLE[id];
    return { position: xy ? position(xy[0], xy[1], true) : position(1, 1, false) };
  });
  private general: MspOsdGeneralConfig = {
    videoSystem: 1, units: 1, rssiAlarm: 20, capacityWarning: 2200, altAlarm: 100, enabledWarnings: 0xffff,
  };
  private flashUsed = 768 * 1024;

  async getOsdConfig(): Promise<MspOsdConfig> {
    return {
      flags: 0x01,
      ...this.general,
      itemCount: this.items.length,
      osdProfileCount: 3,
      osdProfileIndex: 1,
      items: this.items.map((i) => ({ ...i })),
    };
  }

  async writeOsdLayout(items: Array<{ index: number; position: number }>, general?: MspOsdGeneralConfig): Promise<CommandResult> {
    if (general) this.general = { ...general };
    for (const it of items) {
      if (it.index >= 0 && it.index < this.items.length) this.items[it.index] = { position: it.position };
    }
    return { success: true, resultCode: 0, message: `${items.length} OSD elements saved` };
  }

  /** The canvas follows the video system, as on a board without a digital link. */
  async getOsdCanvas(): Promise<{ cols: number; rows: number }> {
    if (this.general.videoSystem === 3) return { cols: 53, rows: 20 };
    return { cols: 30, rows: this.general.videoSystem === 2 ? 13 : 16 };
  }

  private table: BfVtxTable = { channels: 8, bands: DEMO_VTX_BANDS, powerLevels: DEMO_VTX_POWER_LEVELS };
  async getVtxTable(): Promise<BfVtxTable> { return structuredClone(this.table); }
  async setVtxTable(table: BfVtxTable): Promise<CommandResult> {
    this.table = structuredClone(table);
    return { success: true, resultCode: 0, message: "VTX table written" };
  }

  async getSdCardSummary(): Promise<SdCardSummary> { return { state: "ready", freeBytes: 29 * 1024 ** 3, totalBytes: 32 * 1024 ** 3 }; }

  async getDataflashSummary(): Promise<{ totalSize: number; usedSize: number; ready: boolean }> {
    return { totalSize: FLASH_TOTAL, usedSize: this.flashUsed, ready: true };
  }

  async downloadBlackbox(onProgress?: (p: { percentComplete: number }) => void): Promise<Uint8Array> {
    const out = new Uint8Array(this.flashUsed);
    for (let i = 0; i < out.length; i++) out[i] = (i * 31 + 7) & 0xff;
    onProgress?.({ percentComplete: 100 });
    return out;
  }

  async eraseDataflash(): Promise<void> {
    this.flashUsed = 0;
  }

  private profiles: BfProfiles = { pid: 0, pidCount: 4, rate: 0, rateCount: 4 };
  async getProfiles(): Promise<BfProfiles> { return { ...this.profiles }; }
  async selectProfile(kind: BfProfileKind, index: number): Promise<CommandResult> {
    this.profiles[kind] = index;
    return { success: true, resultCode: 0, message: `Profile ${index + 1} selected` };
  }

  private names: Record<BfProfileKind, string[]> = { pid: ["FREESTYL", "RACE", "", ""], rate: ["CINEMA", "", "", ""] };
  async getProfileName(kind: BfProfileKind): Promise<string> { return this.names[kind][this.profiles[kind]]; }
  async setProfileName(kind: BfProfileKind, name: string): Promise<CommandResult> {
    this.names[kind][this.profiles[kind]] = name.slice(0, 8);
    return { success: true, resultCode: 0, message: "Profile named" };
  }
  async copyProfile(kind: BfProfileKind, from: number, to: number): Promise<CommandResult> {
    this.names[kind][to] = this.names[kind][from];
    return { success: true, resultCode: 0, message: `Profile ${from + 1} copied to ${to + 1}` };
  }

  async getVtxPowerLevels(): Promise<MspVtxTablePowerLevel[]> { return structuredClone(this.table.powerLevels); }
}

/**
 * Push the demo board's DisplayPort OSD frame now and every 500 ms, as an FC
 * streaming its OSD does: the drone on the ground at home, on its own pack.
 * Returns the interval so the owner can stop it.
 */
export function startMockDisplayPort(cb: (op: DisplayPortOp) => void): ReturnType<typeof setInterval> {
  const charge = DEMO_DRONES.find((d) => d.firmware === "betaflight")?.batteryStart ?? 100;
  const write = (row: number, col: number, text: string) =>
    cb({ kind: "writeString", row, col, attr: 0, fontPage: 0, blink: false, text });
  const emit = () => {
    cb({ kind: "clear" });
    write(1, 8, "ADOS DEMO OSD");
    write(4, 2, "ALT 0m");
    write(4, 20, "SPD 0m/s");
    write(6, 2, `BAT ${demoPackVoltage(charge).toFixed(1)}V`);
    write(6, 20, "SAT 17");
    write(14, 9, "HOME 0m");
    cb({ kind: "draw" });
  };
  emit();
  return setInterval(emit, 500);
}
