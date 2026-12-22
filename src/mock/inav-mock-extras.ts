/**
 * The demo iNav FC's MSP storage, ranges and programming framework: mode and
 * adjustment ranges, the receiver config, onboard flash, DisplayPort OSD,
 * logic conditions, programming PIDs, fixed-wing approaches and rate
 * dynamics. `INavMockProtocol` extends this, so the demo vehicle carries the
 * whole MSP and iNav facets without growing inav-mock-protocol.ts.
 *
 * @license GPL-3.0-only
 */

import type {
  BfRxConfig, CommandResult, MspAdjustmentRange, MspModeRange,
} from "@/lib/protocol/types";
import type {
  INavFwApproach,
  INavLogicCondition,
  INavProgrammingPid,
  INavProgrammingPidStatus,
} from "@/lib/protocol/types/inav";
import type { DisplayPortOp } from "@/lib/protocol/msp/decoders/config/displayport";
import { INAV_LIMITS } from "@/lib/protocol/msp/msp-decoders-inav";
import { MockRanges } from "./mock-protocol-ranges";
import { MockBfStorage, startMockDisplayPort } from "./mock-protocol-bf-storage";
import { createMockBfRx } from "./mock-bf-rx";

function ok(message = "OK"): CommandResult { return { success: true, resultCode: 0, message }; }

/** iNav's MAX_PROGRAMMING_PID_COUNT. */
const PROGRAMMING_PIDS = 4;

const EMPTY_LOGIC: INavLogicCondition = {
  enabled: false, activatorId: -1, operation: 0, operandAType: 0, operandAValue: 0,
  operandBType: 0, operandBValue: 0, flags: 0,
};

const EMPTY_PID: INavProgrammingPid = {
  enabled: false, setpointType: 0, setpointValue: 0, measurementType: 0, measurementValue: 0,
  gains: { P: 0, I: 0, D: 0, FF: 0 },
};

export abstract class INavMockExtras {
  private ranges = new MockRanges();
  private storage = new MockBfStorage();
  private rx = createMockBfRx();
  private displayPortTimers = new Set<ReturnType<typeof setInterval>>();
  private logic: INavLogicCondition[] = Array.from({ length: INAV_LIMITS.LOGIC_CONDITIONS }, (_, i) =>
    // The first rule holds while home is more than 200 m away.
    (i === 0 ? { ...EMPTY_LOGIC, enabled: true, operation: 2, operandAType: 2, operandAValue: 1, operandBType: 0, operandBValue: 200 } : { ...EMPTY_LOGIC }));
  private pids: INavProgrammingPid[] = Array.from({ length: PROGRAMMING_PIDS }, () => ({ ...EMPTY_PID, gains: { ...EMPTY_PID.gains } }));
  private approaches: INavFwApproach[] = Array.from({ length: INAV_LIMITS.FW_APPROACHES }, (_, number) => ({
    number, approachDirection: 0, landHeading2: 0, isSeaLevelRef: false,
    ...(number === 0 ? { approachAlt: 5000, landAlt: 500, landHeading1: 90 } : { approachAlt: 0, landAlt: 0, landHeading1: 0 }),
  }));

  // ── Mode and adjustment ranges ─────────────────────────
  async getModeBoxes() { return this.ranges.boxes(); }
  async getModeRanges() { return this.ranges.modeRanges(); }
  async setModeRanges(r: MspModeRange[]): Promise<CommandResult> { return this.ranges.setModeRanges(r); }
  async getAdjustmentRanges() { return this.ranges.adjustmentRanges(); }
  async setAdjustmentRanges(r: MspAdjustmentRange[]): Promise<CommandResult> { return this.ranges.setAdjustmentRanges(r); }

  // ── Receiver ───────────────────────────────────────────
  getRxConfig() { return this.rx.getRxConfig(); }
  setRxConfig(cfg: BfRxConfig) { return this.rx.setRxConfig(cfg); }
  getRxMap() { return this.rx.getRxMap(); }
  setRxMap(map: number[]) { return this.rx.setRxMap(map); }

  // ── Onboard flash, VTX, DisplayPort ────────────────────
  getDataflashSummary() { return this.storage.getDataflashSummary(); }
  downloadBlackbox(...a: Parameters<MockBfStorage["downloadBlackbox"]>) { return this.storage.downloadBlackbox(...a); }
  eraseDataflash() { return this.storage.eraseDataflash(); }
  getProfiles() { return this.storage.getProfiles(); }
  selectProfile(...a: Parameters<MockBfStorage["selectProfile"]>) { return this.storage.selectProfile(...a); }
  getVtxPowerLevels() { return this.storage.getVtxPowerLevels(); }
  onDisplayPort(cb: (op: DisplayPortOp) => void): () => void {
    const id = startMockDisplayPort(cb);
    this.displayPortTimers.add(id);
    return () => { clearInterval(id); this.displayPortTimers.delete(id); };
  }

  // ── Programming framework ──────────────────────────────
  async downloadLogicConditions(): Promise<INavLogicCondition[]> { return this.logic.map((c) => ({ ...c })); }
  async uploadLogicConditions(rules: INavLogicCondition[]): Promise<CommandResult> {
    rules.forEach((r, i) => { if (i < this.logic.length) this.logic[i] = { ...r }; });
    return ok(`${rules.length} logic conditions saved`);
  }
  /** Live value per slot: an enabled condition reads 1 (true), a disabled one 0. */
  async downloadLogicConditionsStatus(): Promise<number[]> { return this.logic.map((c) => (c.enabled ? 1 : 0)); }
  async downloadProgrammingPids(): Promise<INavProgrammingPid[]> { return this.pids.map((p) => ({ ...p, gains: { ...p.gains } })); }
  async uploadProgrammingPids(rules: INavProgrammingPid[]): Promise<CommandResult> {
    rules.forEach((r, i) => { if (i < this.pids.length) this.pids[i] = { ...r, gains: { ...r.gains } }; });
    return ok(`${rules.length} programming PIDs saved`);
  }
  async downloadProgrammingPidStatus(): Promise<INavProgrammingPidStatus[]> { return this.pids.map((_, id) => ({ id, output: 0 })); }

  // ── Fixed-wing approach, rate dynamics ─────────────────
  async getFwApproach(): Promise<INavFwApproach[]> { return this.approaches.map((a) => ({ ...a })); }
  async setFwApproach(a: INavFwApproach): Promise<CommandResult> {
    if (a.number < 0 || a.number >= this.approaches.length) return { success: false, resultCode: -1, message: `No approach slot ${a.number}` };
    this.approaches[a.number] = { ...a };
    return ok("Approach saved");
  }

  /** Stop every DisplayPort stream; the subclass calls this on disconnect. */
  protected stopDisplayPort(): void {
    for (const id of this.displayPortTimers) clearInterval(id);
    this.displayPortTimers.clear();
  }
}
