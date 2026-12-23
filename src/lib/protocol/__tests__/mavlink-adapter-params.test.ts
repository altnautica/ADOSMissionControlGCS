/**
 * @module protocol/mavlink-adapter-params.test
 * @description The bulk parameter download state machine, exercised with a
 * fake transport that never actually decodes MAVLink — `getAllParameters`
 * only needs `transport.isConnected` and `transport.send`, and the download
 * itself is driven by feeding synthetic `ParameterValue` frames straight into
 * `ctx.parameterDownload.params` the way `handleParamValueFrame` would.
 *
 * Covers two real bugs fixed together: a second concurrent `getAllParameters`
 * call used to silently abandon the first caller's promise (two competing
 * `ParamDownloadState` objects, only the newer one still fed by incoming
 * frames), and a fixed 3-retry-round cap gave up on a lossy link that was
 * still genuinely converging, well short of the 120s hard timeout that
 * already bounds the whole download.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  getAllParameters,
  retryMissingParams,
  setParameter,
  finishParamDownload,
  ParamDownloadIncompleteError,
  type ParamContext,
} from "../mavlink-adapter/params";
import { RECEIVE_ONLY_REFUSAL } from "../command-refusal";
import type { ParameterValue, Transport } from "../types";

function fakeTransport(): Transport {
  return {
    type: "websocket",
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    isConnected: true,
  } as unknown as Transport;
}

function makeCtx(): ParamContext {
  return {
    transport: fakeTransport(),
    firmwareHandler: null,
    targetSysId: 1,
    targetCompId: 1,
    sysId: 255,
    compId: 190,
    paramCache: new Map(),
    PARAM_CACHE_TTL_MS: 300000,
    parameterDownload: null,
    downloadedParamNames: null,
    onParameter: () => () => {},
  };
}

function param(index: number, count: number, name = `P${index}`): ParameterValue {
  return { name, value: index, type: 9, index, count };
}

describe("getAllParameters re-entrancy", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shares one download instead of starting a second one", async () => {
    const ctx = makeCtx();

    const first = getAllParameters(ctx);
    // A second call while the first is in flight must NOT replace
    // ctx.parameterDownload with a competing state object.
    const dlBefore = ctx.parameterDownload;
    const second = getAllParameters(ctx);
    expect(ctx.parameterDownload).toBe(dlBefore);
    expect(ctx.parameterDownload?.resolvers.length).toBe(2);

    // Simulate two PARAM_VALUE frames landing (as the frame handler would
    // write them) and the download completing.
    ctx.parameterDownload!.total = 2;
    ctx.parameterDownload!.params.set(0, param(0, 2));
    ctx.parameterDownload!.params.set(1, param(1, 2));
    finishParamDownload(ctx);

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toHaveLength(2);
    expect(secondResult).toHaveLength(2);
    expect(ctx.parameterDownload).toBeNull();
  });
});

describe("retryMissingParams convergence", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps retrying while each round shrinks the missing set", () => {
    const ctx = makeCtx();
    void getAllParameters(ctx);
    const dl = ctx.parameterDownload!;
    dl.total = 100;
    // 40 of 100 collected — 60 missing.
    for (let i = 0; i < 40; i++) dl.params.set(i, param(i, 100));

    retryMissingParams(ctx);
    expect(ctx.parameterDownload).not.toBeNull(); // still going
    expect(dl.noProgressRounds).toBe(0);

    // Round genuinely shrinks the gap: 70 collected now, 30 missing.
    for (let i = 40; i < 70; i++) dl.params.set(i, param(i, 100));
    retryMissingParams(ctx);
    expect(ctx.parameterDownload).not.toBeNull();
    expect(dl.noProgressRounds).toBe(0);
    expect(dl.lastMissingCount).toBe(30);
  });

  it("gives up after twenty consecutive rounds with no answer, not a fixed round count", async () => {
    const ctx = makeCtx();
    const download = getAllParameters(ctx);
    const dl = ctx.parameterDownload!;
    dl.total = 10;
    dl.params.set(0, param(0, 10)); // 9 missing, never closes

    // Twenty silent rounds are tolerated (a lossy link still inside the hard
    // backstop); the next one gives up.
    for (let round = 1; round <= 20; round++) {
      retryMissingParams(ctx);
      expect(ctx.parameterDownload).not.toBeNull();
    }
    retryMissingParams(ctx);
    expect(ctx.parameterDownload).toBeNull();
    // Giving up is an incomplete download, never a complete list.
    const err = await download.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ParamDownloadIncompleteError);
    expect(err).toMatchObject({ received: 1, total: 10, params: [param(0, 10)] });
  });

  it("goes on from what an unfinished download had, with what was written since", async () => {
    const ctx = makeCtx();
    const first = getAllParameters(ctx).catch((e: unknown) => e);
    ctx.parameterDownload!.total = 4;
    for (const i of [0, 1, 2]) ctx.parameterDownload!.params.set(i, param(i, 4));
    finishParamDownload(ctx);
    expect(await first).toBeInstanceOf(ParamDownloadIncompleteError);
    ctx.paramCache.set("P1", { value: 99, timestamp: 0, type: 9, index: 1, count: 4 });

    const send = vi.spyOn(ctx.transport!, "send").mockClear();
    const second = getAllParameters(ctx);
    // One request, for the one that is missing.
    expect(send).toHaveBeenCalledTimes(1);
    expect(ctx.parameterDownload!.params.size).toBe(3);
    ctx.parameterDownload!.params.set(3, param(3, 4));
    finishParamDownload(ctx);
    expect((await second).map((p) => p.value)).toEqual([0, 99, 2, 3]);
  });

  it("starts again when most of the list was missing", async () => {
    const ctx = makeCtx();
    const first = getAllParameters(ctx).catch(() => {});
    ctx.parameterDownload!.total = 10;
    ctx.parameterDownload!.params.set(0, param(0, 10));
    finishParamDownload(ctx);
    await first;
    void getAllParameters(ctx).catch(() => {});
    expect(ctx.parameterDownload!.params.size).toBe(0);
  });

  it("finishes immediately once nothing is missing", () => {
    const ctx = makeCtx();
    void getAllParameters(ctx);
    const dl = ctx.parameterDownload!;
    dl.total = 3;
    for (let i = 0; i < 3; i++) dl.params.set(i, param(i, 3));

    retryMissingParams(ctx);
    expect(ctx.parameterDownload).toBeNull();
  });
});

describe("getAllParameters on a link that cannot send", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fails fast with the refusal on a receive-only link and arms nothing", async () => {
    const ctx = makeCtx();
    ctx.transport = { ...fakeTransport(), canCommand: false } as Transport;
    await expect(getAllParameters(ctx)).rejects.toThrow(RECEIVE_ONLY_REFUSAL);
    expect(ctx.parameterDownload).toBeNull();
  });

  it("rejects and clears both timers when the first send throws", async () => {
    const ctx = makeCtx();
    const send = vi.fn(() => { throw new Error("link refused"); });
    ctx.transport = { ...fakeTransport(), send } as Transport;
    await expect(getAllParameters(ctx)).rejects.toThrow("link refused");
    expect(ctx.parameterDownload).toBeNull();
    // No timer left to fire into a dead download.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fails every waiter instead of throwing from the retry timer", async () => {
    const ctx = makeCtx();
    const send = vi.fn();
    ctx.transport = { ...fakeTransport(), send } as Transport;
    const settled = Promise.allSettled([getAllParameters(ctx), getAllParameters(ctx)]);
    ctx.parameterDownload!.total = 5;
    send.mockImplementation(() => { throw new Error("link dropped"); });
    // The 5 s inactivity timer runs retryMissingParams, whose send throws.
    vi.advanceTimersByTime(5000);
    const results = await settled;
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(results[0]).toMatchObject({ reason: new Error("link dropped") });
    expect(ctx.parameterDownload).toBeNull();
  });
});

describe("setParameter write path", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A ctx whose onParameter subscriptions are observable and drivable. */
  function writeCtx() {
    const subs = new Set<(p: ParameterValue) => void>();
    const ctx = makeCtx();
    ctx.onParameter = (cb: (p: ParameterValue) => void) => {
      subs.add(cb);
      return () => subs.delete(cb);
    };
    return {
      ctx,
      subs,
      echo: (name: string, value: number) => {
        for (const cb of [...subs]) cb({ name, value, type: 9, index: 0, count: 1 });
      },
      sent: () => (ctx.transport!.send as unknown as { mock: { calls: unknown[] } }).mock.calls.length,
    };
  }

  it("resolves on the vehicle's echo and releases its subscription", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "SR0_POSITION", 4);
    expect(h.subs.size).toBe(1);
    h.echo("SR0_POSITION", 4);
    const result = await promise;
    expect(result.success).toBe(true);
    expect(h.subs.size).toBe(0);
  });

  it("retransmits a lost write instead of failing on the first miss", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "SR0_POSITION", 4);
    expect(h.sent()).toBe(1);

    // MAVLink puts retransmission on the GCS: the vehicle answers a write with
    // a PARAM_VALUE echo and nothing else, so silence means resend.
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.sent()).toBe(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.sent()).toBe(3);

    // The echo for the third attempt still resolves it successfully.
    h.echo("SR0_POSITION", 4);
    expect((await promise).success).toBe(true);
  });

  it("leaks no subscription when every attempt is lost", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "SR0_POSITION", 4);
    await vi.advanceTimersByTimeAsync(4000);
    const result = await promise;
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/no answer after 3 attempts/);
    // The timeout path used to resolve without unsubscribing, so a bulk panel
    // save on a lossy link left one permanent callback per failed write.
    expect(h.subs.size).toBe(0);
  });

  it("says a value is in use but not stored when only a read answers", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "SR0_POSITION", 4);
    // Three silent writes, then the vehicle is asked what it holds.
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.sent()).toBe(4);
    h.echo("SR0_POSITION", 4);
    const result = await promise;
    expect(result).toMatchObject({ success: false, value: 4 });
    expect(result.message).toMatch(/did not confirm storing/);
    expect(h.subs.size).toBe(0);
  });

  it("reports a value the vehicle refused to take", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "SR0_POSITION", 4);
    h.echo("SR0_POSITION", 0); // clamped or rejected by the FC
    const result = await promise;
    expect(result.success).toBe(false);
    expect(result.message).toBe("the vehicle kept 0");
    expect(h.subs.size).toBe(0);
  });

  it("does not take the late answer to an earlier read for a refusal", async () => {
    const h = writeCtx();
    h.ctx.paramCache.set("GPS2_POS_Z", { value: 0.01, timestamp: 0, type: 9, index: 0, count: 1 });
    const crossed = setParameter(h.ctx, "GPS2_POS_Z", 0);
    h.echo("GPS2_POS_Z", 0.01);
    h.echo("GPS2_POS_Z", 0);
    expect(await crossed).toMatchObject({ success: true, value: 0 });

    h.ctx.paramCache.set("GPS2_POS_Z", { value: 0.01, timestamp: 0, type: 9, index: 0, count: 1 });
    const kept = setParameter(h.ctx, "GPS2_POS_Z", 0);
    h.echo("GPS2_POS_Z", 0.01);
    await vi.advanceTimersByTimeAsync(400);
    expect(await kept).toMatchObject({ success: false, message: "the vehicle kept 0.01" });
    expect(h.subs.size).toBe(0);
  });

  it("refuses a name that is not in the vehicle's list, without sending or waiting", async () => {
    const h = writeCtx();
    h.ctx.downloadedParamNames = new Set(["SR0_POSITION"]);
    expect(await setParameter(h.ctx, "FENCE_ALT_MAX", 4)).toMatchObject({ success: false, message: "not on this vehicle" });
    expect(h.sent()).toBe(0);
  });

  it("reports the value the vehicle stored", async () => {
    const h = writeCtx();
    h.ctx.paramCache.set("GRIP_TYPE", { value: 1, timestamp: 0, type: 2, index: 0, count: 1 });
    const promise = setParameter(h.ctx, "GRIP_TYPE", 3.7);
    h.echo("GRIP_TYPE", 4);
    expect(await promise).toMatchObject({ success: true, value: 4 });
  });

  describe("while the parameter list streams", () => {
    it("waits past the value from before the write for its echo", async () => {
      const h = writeCtx();
      void getAllParameters(h.ctx).catch(() => {});
      const promise = setParameter(h.ctx, "SR0_POSITION", 4);
      h.echo("SR0_POSITION", 2);
      h.echo("SR0_POSITION", 4);
      expect(await promise).toMatchObject({ success: true, value: 4 });
      finishParamDownload(h.ctx);
    });

    it("still reports a value the vehicle keeps to itself", async () => {
      const h = writeCtx();
      void getAllParameters(h.ctx).catch(() => {});
      const promise = setParameter(h.ctx, "SR0_POSITION", 4);
      h.echo("SR0_POSITION", 2);
      await vi.advanceTimersByTimeAsync(3000);
      expect(await promise).toMatchObject({ success: false, value: 2 });
      expect(h.subs.size).toBe(0);
      finishParamDownload(h.ctx);
    });
  });

  it("accepts the float32 echo of a large value the vehicle stored", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "BRD_SERIAL_NUM", 1234567.89);
    h.echo("BRD_SERIAL_NUM", Math.fround(1234567.89)); // 1234567.875 on the wire
    expect((await promise).success).toBe(true);
  });

  it("rejects a small value the vehicle stored differently", async () => {
    const h = writeCtx();
    const promise = setParameter(h.ctx, "ATC_RAT_RLL_I", 0.0002);
    h.echo("ATC_RAT_RLL_I", 0.0009);
    expect((await promise).success).toBe(false);
  });
});
