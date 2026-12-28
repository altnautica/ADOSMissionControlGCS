/**
 * The manual-control stream is an RC override, so it needs a reason to run.
 *
 * On an MSP flight controller the same 50 Hz frame that carries the sticks
 * carries every AUX channel with them, so an override that opens on its own is
 * an override that can arm the aircraft. These tests pin the conditions: the
 * operator has to opt in, a gamepad has to actually be reporting, the aircraft
 * has to be armed, and the mode has to be one where the pilot holds the
 * sticks. They also pin the separation between reading a gamepad and
 * transmitting one, because a keybinding panel needs the former and must never
 * open the latter.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const sendManualControl = vi.fn();
const releaseManualControl = vi.fn();
/**
 * `manualControlHz` is a gate as much as a cadence: the stream reads it and
 * sends nothing at 0, which is what an MSP link reports when its flight
 * controller would discard the frames.
 */
const protocol = {
  isConnected: true,
  sendManualControl,
  releaseManualControl,
  manualControlHz: 50,
  getCapabilities() {
    return { manualControlHz: protocol.manualControlHz };
  },
};

vi.mock('@/stores/drone-manager', () => ({
  useDroneManager: {
    getState: () => ({ getSelectedProtocol: () => protocol }),
  },
}));

import { acquireGamepadPolling } from '@/lib/input/gamepad-poller';
import { startManualControlStream, stopManualControlStream } from '@/lib/input/manual-control-stream';
import { useInputStore } from '@/stores/input-store';
import { useDroneStore } from '@/stores/drone-store';

/** Releases for every hold a test took, dropped in `afterEach`. */
const releases: Array<() => void> = [];

function fakePad(axes: number[] = [0, 0, 0, 0]): Gamepad {
  return {
    axes,
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
    connected: true,
    id: 'test pad',
    index: 0,
    mapping: 'standard',
    timestamp: 0,
  } as unknown as Gamepad;
}

/** Put every gate condition in the "allowed" position. */
function allowEverything() {
  // A live stick sample. `manualControlTick` refuses to transmit one older
  // than ~3 frames, because a hidden tab pauses the RAF reader while the
  // setTimeout transmit chain keeps running and would otherwise re-send a
  // frozen stick position to an armed aircraft.
  useInputStore.getState().setAxes([0, 0, 0, 0]);
  useInputStore.getState().setManualControlEnabled(true);
  useInputStore.getState().setController('gamepad');
  useDroneStore.getState().setArmState('armed');
  useDroneStore.getState().setFlightMode('STABILIZE');
  protocol.isConnected = true;
  protocol.manualControlHz = 50;
}

describe('manual-control stream gating', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sendManualControl.mockReset();
    releaseManualControl.mockClear();
    navigator.getGamepads = () => [fakePad()] as unknown as ReturnType<Navigator['getGamepads']>;
    useInputStore.getState().resetInput();
    useInputStore.getState().setManualControlEnabled(false);
    useDroneStore.getState().setArmState('disarmed');
    useDroneStore.getState().setFlightMode('STABILIZE');
  });

  afterEach(() => {
    stopManualControlStream();
    releases.splice(0).forEach((release) => release());
    vi.useRealTimers();
  });

  it('reading a gamepad does not transmit one', () => {
    releases.push(acquireGamepadPolling());
    allowEverything();
    vi.advanceTimersByTime(500);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('transmits once every condition is met', () => {
    startManualControlStream();
    allowEverything();
    vi.advanceTimersByTime(200);
    expect(sendManualControl).toHaveBeenCalled();
  });

  it('pauses while the tab is hidden and resumes when it is visible again', () => {
    let hidden = false;
    const spy = vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    try {
      startManualControlStream();
      allowEverything();
      vi.advanceTimersByTime(100);
      expect(sendManualControl).toHaveBeenCalled();

      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      sendManualControl.mockClear();
      vi.advanceTimersByTime(500);
      expect(sendManualControl).not.toHaveBeenCalled();

      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      // A fresh stick sample, as the reader produces once the tab is back.
      useInputStore.getState().setAxes([0, 0, 0, 0]);
      vi.advanceTimersByTime(100);
      expect(sendManualControl).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('holds off until the operator opts in', () => {
    startManualControlStream();
    allowEverything();
    useInputStore.getState().setManualControlEnabled(false);
    vi.advanceTimersByTime(200);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('holds off while the aircraft is disarmed', () => {
    startManualControlStream();
    allowEverything();
    useDroneStore.getState().setArmState('disarmed');
    vi.advanceTimersByTime(200);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('holds off in a mode the autopilot is flying', () => {
    startManualControlStream();
    allowEverything();
    useDroneStore.getState().setFlightMode('AUTO');
    vi.advanceTimersByTime(200);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('holds off when no gamepad is reporting', () => {
    startManualControlStream();
    allowEverything();
    useInputStore.getState().setController('none');
    vi.advanceTimersByTime(200);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('holds off when the link says it would discard the frames', () => {
    startManualControlStream();
    allowEverything();
    // What an MSP adapter reports when the flight controller's receiver is not
    // set to MSP: every frame would be parsed and thrown away.
    protocol.manualControlHz = 0;
    vi.advanceTimersByTime(200);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('stops transmitting when the gamepad reader stops', () => {
    releases.push(acquireGamepadPolling());
    startManualControlStream();
    allowEverything();
    vi.advanceTimersByTime(100);
    expect(sendManualControl).toHaveBeenCalled();

    sendManualControl.mockClear();
    releases.splice(0).forEach((release) => release());
    vi.advanceTimersByTime(200);
    expect(sendManualControl).not.toHaveBeenCalled();
  });

  it('hands throttle over in the 0..1 range the protocol documents', () => {
    startManualControlStream();
    allowEverything();
    // Throttle stick fully down reads -1 on the bipolar axis.
    useInputStore.getState().setAxes([0, 0, -1, 0]);
    vi.advanceTimersByTime(40);

    expect(sendManualControl).toHaveBeenCalled();
    const throttle = sendManualControl.mock.calls[0][2];
    expect(throttle).toBe(0);
  });

  /** Keep a fresh stick sample coming while time passes, as the reader does. */
  function fly(ms: number) {
    for (let t = 0; t < ms; t += 20) {
      useInputStore.getState().setAxes([0, 0, 0, 0]);
      vi.advanceTimersByTime(20);
    }
  }

  it('releases the sticks three times on every allowed-to-blocked edge', () => {
    startManualControlStream();
    allowEverything();
    useDroneStore.getState().setFlightMode('AUTO');
    fly(100);
    // Nothing was ever sent, so there is nothing to release.
    expect(releaseManualControl).not.toHaveBeenCalled();

    for (let edge = 1; edge <= 2; edge++) {
      useDroneStore.getState().setFlightMode('LOITER');
      sendManualControl.mockClear();
      fly(100);
      expect(sendManualControl).toHaveBeenCalled();
      expect(releaseManualControl).toHaveBeenCalledTimes(3 * (edge - 1));

      useDroneStore.getState().setFlightMode('AUTO');
      fly(200);
      expect(releaseManualControl).toHaveBeenCalledTimes(3 * edge);
    }
  });

  it('releases the sticks when the stream stops and when the tab is hidden', () => {
    startManualControlStream();
    allowEverything();
    fly(60);
    stopManualControlStream();
    expect(releaseManualControl).toHaveBeenCalledTimes(3);

    const spy = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    try {
      startManualControlStream();
      fly(60);
      spy.mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(releaseManualControl).toHaveBeenCalledTimes(6);
    } finally {
      spy.mockRestore();
    }
  });

  it('skips a frame on one slow read and releases once the reader is gone', () => {
    startManualControlStream();
    allowEverything();
    fly(60);
    vi.advanceTimersByTime(100);
    expect(releaseManualControl).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(releaseManualControl).toHaveBeenCalledTimes(3);
  });

  it('keeps streaming after one send throws', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    sendManualControl.mockImplementationOnce(() => {
      throw new Error('send backlog full');
    });
    startManualControlStream();
    allowEverything();
    fly(100);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(sendManualControl.mock.calls.length).toBeGreaterThan(2);
    logged.mockRestore();
  });
});
