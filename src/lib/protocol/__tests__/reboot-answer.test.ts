/**
 * @license GPL-3.0-only
 *
 * A reboot the vehicle refuses is reported as refused; one that restarts it
 * before the answer is out is reported as sent, and is never sent twice.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandQueue } from "../command-queue";
import { cmdReboot } from "../mavlink-adapter/commands/system";
import type { CommandContext } from "../mavlink-adapter/commands/context";

const REBOOT = 246;

function link(send: (data: Uint8Array) => void = () => {}) {
  const commandQueue = new CommandQueue();
  const transport = { isConnected: true, send: vi.fn(send) };
  // What the reboot reads of the context.
  const ctx = { transport, commandQueue, targetSysId: 1, targetCompId: 1, sysId: 255, compId: 190 } as unknown as CommandContext;
  return { ctx, commandQueue, transport };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("reboot", () => {
  it("is refused when the vehicle denies it", async () => {
    const { ctx, commandQueue } = link();
    const result = cmdReboot(ctx);
    commandQueue.handleAck(REBOOT, 2, 1);
    expect(await result).toMatchObject({ success: false, resultCode: 2 });
  });

  it("counts as acknowledged when the vehicle accepts it", async () => {
    const { ctx, commandQueue } = link();
    const result = cmdReboot(ctx);
    commandQueue.handleAck(REBOOT, 0, 1);
    const answer = await result;
    expect(answer.success).toBe(true);
    expect(answer.acknowledged).not.toBe(false);
  });

  it.each([
    ["no answer comes", (queue: CommandQueue) => { void queue; }],
    ["the link goes with the restart", (queue: CommandQueue) => queue.clear()],
  ])("counts as sent, once, when %s", async (_, then) => {
    const { ctx, commandQueue, transport } = link();
    const result = cmdReboot(ctx);
    then(commandQueue);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await result).toMatchObject({ success: true, acknowledged: false });
    expect(transport.send).toHaveBeenCalledTimes(1);
  });

  it("fails when the link cannot carry it", async () => {
    const { ctx } = link(() => { throw new Error("receive only"); });
    expect((await cmdReboot(ctx)).success).toBe(false);
  });
});
