/**
 * @module protocol/command-resend.test
 * @description A command whose repeat is harmless is sent again when no
 * COMMAND_ACK arrives, with the COMMAND_LONG confirmation byte incremented; a
 * command that would act twice is sent once; any ACK stops the resends. A
 * command that a newer one replaces is settled and never sent again.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { CommandQueue } from "../command-queue";

/** The confirmation byte of each COMMAND_LONG frame sent. */
const confirmations = (frames: Uint8Array[]) => frames.map((f) => f[10 + 32]);

afterEach(() => {
  vi.useRealTimers();
});

describe("resend on a lost COMMAND_ACK", () => {
  it("resends a mode change with the confirmation incremented until acked", async () => {
    vi.useFakeTimers();
    const q = new CommandQueue(3000);
    const sent: Uint8Array[] = [];
    const result = q.sendCommand(176, [1, 4, 0, 0, 0, 0, 0], (d) => sent.push(d), 1, 1, 255, 190);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(confirmations(sent)).toEqual([0, 1, 2]);
    q.handleAck(176, 0, 1);
    expect((await result).success).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(sent).toHaveLength(3);
  });

  it("sends a camera trigger once", async () => {
    vi.useFakeTimers();
    const q = new CommandQueue(3000);
    const sent: Uint8Array[] = [];
    const result = q.sendCommand(203, [0, 0, 0, 0, 1, 0, 0], (d) => sent.push(d), 1, 1, 255, 190);
    await vi.advanceTimersByTimeAsync(3000);
    expect(sent).toHaveLength(1);
    expect((await result).success).toBe(false);
  });

  it("stops resending once the vehicle reports progress", async () => {
    vi.useFakeTimers();
    const q = new CommandQueue(3000);
    const sent: Uint8Array[] = [];
    void q.sendCommand(400, [1, 0, 0, 0, 0, 0, 0], (d) => sent.push(d), 1, 1, 255, 190);
    q.handleAck(400, 5, 1); // IN_PROGRESS
    await vi.advanceTimersByTimeAsync(2500);
    expect(sent).toHaveLength(1);
    q.clear();
  });
});

describe("a newer command replaces an older one", () => {
  const SET_MODE = 176;
  const RTL = 20;
  const REPOSITION = 192;
  const PAUSE = 193;
  const REQUEST_MESSAGE = 512;

  /** The command id of each frame sent, in order. */
  function harness() {
    vi.useFakeTimers();
    const q = new CommandQueue(3000);
    const sent: number[] = [];
    const send = (command: number, param1 = 0, param2 = 0, targetSys = 1) =>
      q.sendCommand(command, [param1, param2, 0, 0, 0, 0, 0], () => sent.push(command), targetSys, 1, 255, 190);
    return { q, sent, send };
  }

  it("does not resend an unanswered LOITER after RTL", async () => {
    const { q, sent, send } = harness();
    const loiter = send(SET_MODE, 1, 5);
    await vi.advanceTimersByTimeAsync(600);
    const rtl = send(RTL);
    expect(await loiter).toEqual({ success: false, resultCode: -1, message: "superseded" });
    q.handleAck(RTL, 0, 1);
    expect((await rtl).success).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([SET_MODE, RTL]);
  });

  it("does not retry a temporarily rejected mode after RTL", async () => {
    const { q, sent, send } = harness();
    const mode = send(SET_MODE, 1, 3);
    q.handleAck(SET_MODE, 1, 1);
    await vi.advanceTimersByTimeAsync(500);
    void send(RTL);
    expect((await mode).message).toBe("superseded");
    q.handleAck(RTL, 0, 1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([SET_MODE, RTL]);
  });

  it("does not take the late ack of the replaced mode for the newer one", async () => {
    const { q, send } = harness();
    void send(SET_MODE, 1, 5);
    await vi.advanceTimersByTimeAsync(100);
    const newer = send(SET_MODE, 1, 6);
    q.handleAck(SET_MODE, 0, 1); // the older command's
    q.handleAck(SET_MODE, 2, 1); // the newer command's: denied
    expect(await newer).toMatchObject({ success: false, resultCode: 2 });
  });

  it("still settles the newer mode when the older one's ack was lost", async () => {
    const { q, sent, send } = harness();
    void send(SET_MODE, 1, 5);
    await vi.advanceTimersByTimeAsync(100);
    const newer = send(SET_MODE, 1, 6);
    q.handleAck(SET_MODE, 0, 1);
    await vi.advanceTimersByTimeAsync(1000);
    q.handleAck(SET_MODE, 0, 1);
    expect((await newer).success).toBe(true);
    expect(sent).toHaveLength(3);
  });

  it("lets a continuous reposition replace only older repositions", async () => {
    const { q, send } = harness();
    void send(PAUSE);
    const first = send(REPOSITION, -1, 0);
    void send(REPOSITION, -1, 0);
    expect((await first).message).toBe("superseded");
    expect(q.getSnapshot().map((e) => e.command)).toEqual([PAUSE, REPOSITION]);

    void send(REPOSITION, -1, 1); // changes mode: takes over from both
    expect(q.getSnapshot().map((e) => e.command)).toEqual([REPOSITION]);
    q.clear();
  });

  it("leaves other vehicles and unrelated commands pending", () => {
    const { q, send } = harness();
    void send(SET_MODE, 1, 5, 2);
    void send(REQUEST_MESSAGE);
    void send(RTL);
    expect(q.getSnapshot().map((e) => e.command)).toEqual([SET_MODE, REQUEST_MESSAGE, RTL]);
    q.clear();
  });
});
