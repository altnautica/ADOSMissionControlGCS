/**
 * The RC override as the flight controller's only receiver: what keeps a frame
 * on the wire, what takes it off, and what it does when the mode ranges are
 * unknown or change under it.
 *
 * @license GPL-3.0-only
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MspRcOverride } from '@/lib/protocol/msp/msp-rc-override';
import type { ModeRange } from '@/lib/protocol/msp/msp-mode-map';
import { MSP, FEATURE_FLAG } from '@/lib/protocol/msp/msp-constants';
import { connectBoard, u32 } from '../../helpers/fake-msp-board';

const ARM = 0;
const WAYPOINT = 28;
const POSHOLD = 11;
const range = (boxId: number, auxChannel: number, rangeStart = 1700, rangeEnd = 2100): ModeRange => ({ boxId, auxChannel, rangeStart, rangeEnd });

/** An override and the frames it sent, each as its PWM values. */
function link(modeRanges: ModeRange[] | null) {
  const frames: number[][] = [];
  const rc = new MspRcOverride({
    send: (p) => frames.push(Array.from({ length: p.length / 2 }, (_, i) => p[i * 2] | (p[i * 2 + 1] << 8))),
    modeRanges,
    rxMspEnabled: true,
  });
  return { rc, frames, last: () => frames[frames.length - 1] };
}
const THROTTLE = 2;
const AUX1 = 4;
const AUX2 = 5;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('keeping the picture on the wire', () => {
  it('repeats a switch at 25 Hz until the override ends', () => {
    const { rc, frames, last } = link([range(ARM, 0)]);
    rc.setAux(0, 1900);
    vi.advanceTimersByTime(4000);
    expect(frames.length).toBe(101);
    expect(last()[AUX1]).toBe(1900);
    rc.destroy();
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBe(101);
  });

  it('adds nothing to a live stick stream, which already carries the switches', () => {
    const { rc, frames, last } = link([range(ARM, 0)]);
    rc.setAux(0, 1900);
    frames.length = 0;
    for (let i = 0; i < 50; i++) {
      vi.advanceTimersByTime(20);
      rc.sendSticks(0.5, 0, 0.6, 0);
    }
    expect(frames.length).toBeLessThanOrEqual(52);
    expect(last()[AUX1]).toBe(1900);
    rc.destroy();
  });

  it('goes quiet when the sticks are released, so the flight controller sees a lost receiver', () => {
    const { rc, frames, last } = link([range(ARM, 0)]);
    rc.setAux(0, 1900);
    rc.sendSticks(1, 1, 0.6, 1);
    rc.releaseSticks();
    expect(last().slice(0, 4)).toEqual([1500, 1500, 1600, 1500]);
    const released = frames.length;
    vi.advanceTimersByTime(2000);
    expect(frames.length).toBe(released);
    rc.destroy();
  });

  it('never repeats a deflection whose source stopped without releasing it', () => {
    const { rc, frames } = link([range(ARM, 0)]);
    rc.sendSticks(1, 0, 0.6, 0);
    vi.advanceTimersByTime(3000);
    expect(frames[frames.length - 1][0]).toBe(1500);
    expect(frames.length).toBeLessThan(20);
    rc.destroy();
  });

  it('keeps a raised navigation mode flying after the sticks are released', () => {
    const { rc, frames, last } = link([range(ARM, 0), range(WAYPOINT, 1)]);
    rc.setAux(0, 1900);
    rc.sendSticks(0, 0, 0.6, 0);
    rc.setSwitches({ on: WAYPOINT }, 'automatic');
    rc.releaseSticks();
    const released = frames.length;
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBeGreaterThan(released + 20);
    expect(last().slice(AUX1, AUX2 + 1)).toEqual([1900, 1900]);
    rc.destroy();
  });

  it('holds a height at the throttle it was engaged with, or mid stick with nobody on the sticks', () => {
    const flown = link([range(POSHOLD, 1)]);
    flown.rc.sendSticks(0, 0, 0.4, 0);
    flown.rc.setSwitches({ on: POSHOLD }, 'altitude');
    flown.rc.sendSticks(0, 0, 0.9, 0);
    flown.rc.releaseSticks();
    expect(flown.last()[THROTTLE]).toBe(1400);
    flown.rc.destroy();

    const unattended = link([range(POSHOLD, 1)]);
    unattended.rc.setSwitches({ on: POSHOLD }, 'altitude');
    expect(unattended.last()[THROTTLE]).toBe(1500);
    unattended.rc.destroy();
  });

  it('keeps out of the command line and comes back after it', () => {
    const { rc, frames } = link([range(ARM, 0)]);
    rc.setAux(1, 1000);
    rc.setSuspended(true);
    const before = frames.length;
    vi.advanceTimersByTime(1000);
    expect(rc.setAux(0, 1900).ok).toBe(false);
    expect(frames.length).toBe(before);
    rc.setSuspended(false);
    vi.advanceTimersByTime(200);
    expect(frames.length).toBeGreaterThan(before);
    rc.destroy();
  });
});

describe('mode ranges that are unknown or change', () => {
  it('sends nothing until the ranges are known', () => {
    const { rc, frames } = link(null);
    expect(rc.blockedReason).toMatch(/mode ranges/);
    expect(rc.sendSticks(0, 0, 0, 0).ok).toBe(false);
    expect(rc.setAux(0, 1000).ok).toBe(false);
    expect(rc.engageCut().ok).toBe(false);
    expect(frames).toEqual([]);
    rc.setModeRanges([range(ARM, 0)]);
    expect(rc.blockedReason).toBeNull();
    expect(rc.sendSticks(0, 0, 0, 0).ok).toBe(true);
    rc.destroy();
  });

  it('stops repeating when the ranges are lost', () => {
    const { rc, frames } = link([range(ARM, 0)]);
    rc.setAux(0, 1900);
    rc.setModeRanges(null);
    const before = frames.length;
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBe(before);
    rc.destroy();
  });

  it('moves a resting switch out of an arm range that moved onto it', () => {
    const { rc, last } = link([range(ARM, 0)]);
    rc.sendSticks(0, 0, 0, 0);
    expect(last()[AUX1]).toBe(1000);
    rc.setModeRanges([range(ARM, 0, 900, 1300)]);
    rc.sendSticks(0, 0, 0, 0);
    expect(last()[AUX1]).toBeGreaterThanOrEqual(1300);
    rc.destroy();
  });

  it('keeps a held switch up across a read that finds the same ranges, and widens for a new channel', () => {
    const { rc, last } = link([range(ARM, 0)]);
    rc.setAux(0, 1900);
    rc.setModeRanges([range(ARM, 0), range(WAYPOINT, 7)]);
    vi.advanceTimersByTime(100);
    expect(last()[AUX1]).toBe(1900);
    expect(last()).toHaveLength(12);
    rc.destroy();
  });
});

describe('the ranges of a connected board', () => {
  /** One MSP_MODE_RANGES slot; steps are 25 us from 900. */
  const slot = (boxId: number, aux: number, start: number, end: number) => [boxId, aux, (start - 900) / 25, (end - 900) / 25];
  const rxMsp = [MSP.MSP_FEATURE_CONFIG, u32(1 << FEATURE_FLAG.RX_MSP)] as const;

  beforeEach(() => { vi.useRealTimers(); });

  it('blocks the override when they cannot be read, and refuses to arm', async () => {
    const { adapter, board } = await connectBoard('BTFL', { replies: [rxMsp, [MSP.MSP_MODE_RANGES, () => null]] });
    expect(adapter.getManualControlBlockedReason()).toMatch(/mode ranges/);
    expect(adapter.getCapabilities().manualControlHz).toBe(0);
    adapter.sendManualControl(0, 0, 0, 0, 0);
    expect((await adapter.arm()).success).toBe(false);
    expect(board.payloads(MSP.MSP_SET_RAW_RC)).toEqual([]);
    await adapter.disconnect();
  });

  it('disarms on the arm range as it was last changed, not as it was at connect', async () => {
    let ranges = slot(ARM, 0, 1700, 2100);
    const { adapter, board } = await connectBoard('BTFL', {
      replies: [
        rxMsp,
        [MSP.MSP_MODE_RANGES, () => ranges],
        [MSP.MSP_MODE_RANGES_EXTRA, [1, 0, 0, 0]],
        [MSP.MSP_SET_MODE_RANGE, () => { ranges = slot(ARM, 0, 900, 1300); return []; }],
      ],
    });
    await adapter.setModeRanges([{ index: 0, rule: range(ARM, 0, 900, 1300) }]);
    expect((await adapter.disarm()).success).toBe(true);
    const frame = board.payloads(MSP.MSP_SET_RAW_RC).at(-1)!;
    expect(frame[AUX1 * 2] | (frame[AUX1 * 2 + 1] << 8)).toBeGreaterThanOrEqual(1300);
    await adapter.disconnect();
  });
});
