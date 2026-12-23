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
import type { SlotWrite } from "@/lib/protocol/types/protocol/facets";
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
  private ranges = new MockRanges("inav");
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

  abstract setParameter(name: string, value: number): Promise<CommandResult>;
  /** One answer per name, as the real adapter gives. */
  async setParameters(values: ReadonlyMap<string, number>): Promise<ReadonlyMap<string, CommandResult>> {
    const results = new Map<string, CommandResult>();
    for (const [name, value] of values) results.set(name, await this.setParameter(name, value));
    return results;
  }

  // ── Mode and adjustment ranges ─────────────────────────
  async getModeBoxes() { return this.ranges.boxes(); }
  async getModeRanges() { return this.ranges.modeRanges(); }
  async setModeRanges(r: readonly SlotWrite<MspModeRange>[]): Promise<CommandResult> { return this.ranges.setModeRanges(r); }
  async getAdjustmentRanges() { return this.ranges.adjustmentRanges(); }
  async setAdjustmentRanges(r: readonly SlotWrite<MspAdjustmentRange>[]): Promise<CommandResult> { return this.ranges.setAdjustmentRanges(r); }

  // ── Receiver ───────────────────────────────────────────
  getRxConfig() { return this.rx.getRxConfig(); }
  setRxConfig(cfg: BfRxConfig) { return this.rx.setRxConfig(cfg); }
  getRxMap() { return this.rx.getRxMap(); }
  setRxMap(map: number[]) { return this.rx.setRxMap(map); }

  // ── Onboard flash, VTX, DisplayPort ────────────────────
  getSdCardSummary() { return this.storage.getSdCardSummary(); }
  /** iNav has no message for either. */
  async getOsdCanvas(): Promise<null> { return null; }
  async getVtxTable(): Promise<null> { return null; }
  setVtxTable(...a: Parameters<MockBfStorage["setVtxTable"]>) { return this.storage.setVtxTable(...a); }
  getDataflashSummary() { return this.storage.getDataflashSummary(); }
  downloadBlackbox(...a: Parameters<MockBfStorage["downloadBlackbox"]>) { return this.storage.downloadBlackbox(...a); }
  eraseDataflash() { return this.storage.eraseDataflash(); }
  getProfiles() { return this.storage.getProfiles(); }
  selectProfile(...a: Parameters<MockBfStorage["selectProfile"]>) { return this.storage.selectProfile(...a); }
  getProfileName(...a: Parameters<MockBfStorage["getProfileName"]>) { return this.storage.getProfileName(...a); }
  setProfileName(...a: Parameters<MockBfStorage["setProfileName"]>) { return this.storage.setProfileName(...a); }
  copyProfile(...a: Parameters<MockBfStorage["copyProfile"]>) { return this.storage.copyProfile(...a); }
  getVtxPowerLevels() { return this.storage.getVtxPowerLevels(); }
  onDisplayPort(cb: (op: DisplayPortOp) => void): () => void {
    const id = startMockDisplayPort(cb);
    this.displayPortTimers.add(id);
    return () => { clearInterval(id); this.displayPortTimers.delete(id); };
  }

  // ── Programming framework ──────────────────────────────
  async downloadLogicConditions(): Promise<INavLogicCondition[]> { return this.logic.map((c) => ({ ...c })); }
  async uploadLogicConditions(changes: readonly SlotWrite<INavLogicCondition>[]): Promise<CommandResult> {
    const missing = changes.find(({ index }) => !this.logic[index]);
    if (missing) return { success: false, resultCode: -1, message: `No logic condition ${missing.index}` };
    for (const { index, rule } of changes) this.logic[index] = { ...rule };
    return ok(`${changes.length} logic conditions written`);
  }
  /** Live value per slot: an enabled condition reads 1 (true), a disabled one 0. */
  async downloadLogicConditionsStatus(): Promise<number[]> { return this.logic.map((c) => (c.enabled ? 1 : 0)); }
  async downloadProgrammingPids(): Promise<INavProgrammingPid[]> { return this.pids.map((p) => ({ ...p, gains: { ...p.gains } })); }
  async uploadProgrammingPids(changes: readonly SlotWrite<INavProgrammingPid>[]): Promise<CommandResult> {
    const missing = changes.find(({ index }) => !this.pids[index]);
    if (missing) return { success: false, resultCode: -1, message: `No programming PID ${missing.index}` };
    for (const { index, rule } of changes) this.pids[index] = { ...rule, gains: { ...rule.gains } };
    return ok(`${changes.length} programming PIDs written`);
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
