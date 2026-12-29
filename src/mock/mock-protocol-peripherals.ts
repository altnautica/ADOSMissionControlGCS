/**
 * The demo FC's peripherals and stored plans: the geofence and rally points,
 * the vehicle camera, Betaflight's LED strip, mode and adjustment ranges,
 * serial ports, OSD font and onboard storage. `MockProtocol` extends this, so
 * the demo vehicle carries them without growing mock-protocol.ts.
 *
 * @license GPL-3.0-only
 */

import type {
  CameraInformationCallback, CommandResult, FenceElement, MspAdjustmentRange, MspModeRange, MspSerialPort,
  RallyPointItem, VehicleInfo,
} from "@/lib/protocol/types";
import type { StripLed } from "@/lib/protocol/types/betaflight";
import type { SlotWrite } from "@/lib/protocol/types/protocol/facets";
import { MOCK_FENCE_POLYGON } from "./mock-protocol-data";
import { MockRanges } from "./mock-protocol-ranges";
import { MockBfStorage } from "./mock-protocol-bf-storage";
import { MockCamera } from "./mock-protocol-camera";

function ok(message = "OK"): CommandResult { return { success: true, resultCode: 0, message }; }

/** MSP firmwares: no MAVLink camera behind them. */
const MSP_FIRMWARES: Partial<Record<VehicleInfo["firmwareType"], true>> = { betaflight: true, inav: true };

export abstract class MockProtocolPeripherals {
  private rallyPoints: RallyPointItem[] = [];
  private fenceElements: FenceElement[] = [];

  abstract emitStatusText(severity: number, text: string): void;
  abstract getVehicleInfo(): VehicleInfo;
  abstract setParameter(name: string, value: number): Promise<CommandResult>;

  /** One answer per name, as the real adapter gives. */
  async setParameters(values: ReadonlyMap<string, number>): Promise<ReadonlyMap<string, CommandResult>> {
    const results = new Map<string, CommandResult>();
    for (const [name, value] of values) results.set(name, await this.setParameter(name, value));
    return results;
  }

  // ── Commands ───────────────────────────────────────────
  /** COMMAND_LONG: the vehicle camera acks its own commands; the rest are accepted. */
  async sendCommand(commandId: number, params: number[] = []): Promise<CommandResult> {
    return (await this.camera.ackCommand(commandId, params)) ?? ok("Command sent");
  }

  // ── Vehicle camera (MAVLink) ───────────────────────────
  private camera = new MockCamera(() => !MSP_FIRMWARES[this.getVehicleInfo().firmwareType]);
  onCameraInformation(cb: CameraInformationCallback): () => void { return this.camera.onCameraInformation(cb); }
  imageStartCapture(): Promise<CommandResult> { return this.camera.imageStartCapture(); }
  setCameraZoom(step: 1 | -1): Promise<CommandResult> { return this.camera.setCameraZoom(step); }

  // ── Fence / Rally ──────────────────────────────────────
  // PX4 stores the geofence as a mission plan (mission_type = fence). Round-trip
  // the uploaded elements so the demo mission-fence path is real, not a no-op.
  async uploadFenceMission(elements: FenceElement[]): Promise<CommandResult> {
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, 500);
    await promise;
    this.fenceElements = elements.map((el) => ({ ...el }));
    this.emitStatusText(6, `Fence uploaded (${elements.length} elements)`);
    return ok("Fence uploaded");
  }
  async downloadFenceMission(): Promise<FenceElement[]> {
    if (this.fenceElements.length > 0) return this.fenceElements.map((el) => ({ ...el }));
    // No fence uploaded yet: return the mock polygon as a single inclusion zone.
    return [{
      kind: "polygon",
      role: "inclusion",
      vertices: MOCK_FENCE_POLYGON.map((p) => ({ lat: p.lat, lon: p.lon })),
    }];
  }
  async uploadRallyPoints(pts: RallyPointItem[]): Promise<CommandResult> {
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, 300);
    await promise;
    this.rallyPoints = pts.map((p) => ({ ...p }));
    this.emitStatusText(6, `${pts.length} rally points uploaded`);
    return ok("Rally points uploaded");
  }
  async downloadRallyPoints() { return [...this.rallyPoints]; }

  // ── Betaflight LED strip (mock) ────────────────────────
  /** Two LEDs on each arm; the rest of the 32 slots empty. */
  private leds: StripLed[] = Array.from({ length: 32 }, (_, i) => {
    const place = ([[2, 2], [3, 3], [13, 2], [12, 3], [2, 13], [3, 12], [13, 13], [12, 12]] as const)[i];
    return { x: place?.[0] ?? 0, y: place?.[1] ?? 0, fn: 0, overlays: 0, color: place && i >= 4 ? 5 : 0, directions: 0, params: 0 };
  });
  private ledColors = Array.from({ length: 16 }, (_, i) => ({ h: Math.round((i * 360) / 16), s: 255, v: 255 }));
  private ledModes = [
    ...Array.from({ length: 36 }, (_, i) => ({ mode: Math.floor(i / 6), fun: i % 6, color: (Math.floor(i / 6) + (i % 6)) % 16 })),
    ...Array.from({ length: 11 }, (_, fun) => ({ mode: 6, fun, color: fun })),
    { mode: 7, fun: 0, color: 0 },
  ];
  async getLedStripConfig(): Promise<StripLed[]> { return this.leds.map((l) => ({ ...l })); }
  async setLedStripConfig(leds: readonly { index: number; led: StripLed }[]): Promise<CommandResult> {
    for (const { index, led } of leds) this.leds[index] = { ...led };
    return ok("LED config written");
  }
  async getLedColors() { return this.ledColors.map((c) => ({ ...c })); }
  async setLedColors(colors: { h: number; s: number; v: number }[]): Promise<CommandResult> { this.ledColors = colors.map((c) => ({ ...c })); return ok("LED colors written"); }
  async getLedStripModeColors() { return this.ledModes.map((m) => ({ ...m })); }
  async setLedStripModeColors(entries: { mode: number; fun: number; color: number }[]): Promise<CommandResult> {
    this.ledModes = this.ledModes.map((m) => entries.find((e) => e.mode === m.mode && e.fun === m.fun) ?? m);
    return ok("Mode colors written");
  }

  // ── Mode and adjustment ranges (mock) ──────────────────
  private ranges = new MockRanges("betaflight");
  async getModeBoxes() { return this.ranges.boxes(); }
  async getModeRanges() { return this.ranges.modeRanges(); }
  async setModeRanges(r: readonly SlotWrite<MspModeRange>[]): Promise<CommandResult> { return this.ranges.setModeRanges(r); }
  async getAdjustmentRanges() { return this.ranges.adjustmentRanges(); }
  async setAdjustmentRanges(r: readonly SlotWrite<MspAdjustmentRange>[]): Promise<CommandResult> { return this.ranges.setAdjustmentRanges(r); }

  // ── Betaflight serial ports (mock, MSP2 32-bit mask) ───
  private serialPorts: MspSerialPort[] = [
    { identifier: 20, functions: 1, mspBaudRate: 0, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0 }, // USB VCP: MSP
    { identifier: 51, functions: 1 << 16, mspBaudRate: 5, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0 }, // UART1: FrSky OSD (bit 16)
    { identifier: 52, functions: 1 << 6, mspBaudRate: 0, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0 }, // UART2: Serial RX
    { identifier: 53, functions: 1 << 1, mspBaudRate: 0, gpsBaudRate: 5, telemetryBaudRate: 0, blackboxBaudRate: 0 }, // UART3: GPS
    { identifier: 54, functions: 1 << 11, mspBaudRate: 0, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0 }, // UART4: SmartAudio
  ];
  async getSerialConfig(): Promise<MspSerialPort[]> { return this.serialPorts.map((p) => ({ ...p })); }
  async setSerialConfig(ports: MspSerialPort[]): Promise<CommandResult> {
    this.serialPorts = ports.map((p) => ({ ...p }));
    return ok("Serial config written");
  }
  serialFunctionBits(): number { return 0xffffffff; }
  async sendDshotCommand(): Promise<CommandResult> { return ok("DShot command sent"); }
  async uploadOsdFont(glyphs: Uint8Array[], onProgress?: (done: number, total: number) => void): Promise<CommandResult> { onProgress?.(glyphs.length, glyphs.length); return ok(`Uploaded ${glyphs.length} font glyphs`); }
  private bfStorage = new MockBfStorage();
  getOsdConfig() { return this.bfStorage.getOsdConfig(); }
  writeOsdLayout(...a: Parameters<MockBfStorage["writeOsdLayout"]>) { return this.bfStorage.writeOsdLayout(...a); }
  getOsdCanvas() { return this.bfStorage.getOsdCanvas(); }
  getSdCardSummary() { return this.bfStorage.getSdCardSummary(); }
  getVtxTable() { return this.bfStorage.getVtxTable(); }
  setVtxTable(...a: Parameters<MockBfStorage["setVtxTable"]>) { return this.bfStorage.setVtxTable(...a); }
  getDataflashSummary() { return this.bfStorage.getDataflashSummary(); }
  downloadBlackbox(...a: Parameters<MockBfStorage["downloadBlackbox"]>) { return this.bfStorage.downloadBlackbox(...a); }
  eraseDataflash() { return this.bfStorage.eraseDataflash(); }
  getProfiles() { return this.bfStorage.getProfiles(); }
  selectProfile(...a: Parameters<MockBfStorage["selectProfile"]>) { return this.bfStorage.selectProfile(...a); }
  getProfileName(...a: Parameters<MockBfStorage["getProfileName"]>) { return this.bfStorage.getProfileName(...a); }
  setProfileName(...a: Parameters<MockBfStorage["setProfileName"]>) { return this.bfStorage.setProfileName(...a); }
  copyProfile(...a: Parameters<MockBfStorage["copyProfile"]>) { return this.bfStorage.copyProfile(...a); }
  getVtxPowerLevels() { return this.bfStorage.getVtxPowerLevels(); }
}
