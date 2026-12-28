/**
 * The main-tier hold takes a renewed lease under one per-tab holder, shares it
 * between surfaces, releases it after a grace, never promotes a ground
 * station, and retries a failed promotion and a failed renewal while still
 * held.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VideoTier } from "@/lib/agent/agent-api.generated";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import {
  acquireMainTier,
  TIER_LEASE_S,
  TIER_PROMOTE_RETRY_MS,
  TIER_RELEASE_GRACE_MS,
  TIER_RETRY_BACKOFF_MS,
  TIER_RENEW_MS,
  tierHolderId,
  type MainTierClient,
} from "@/lib/video/main-tier-hold";

function fakeClient(
  videoTier: string | undefined,
  { profile = "drone" }: { profile?: string } = {},
) {
  const applied = (p: VideoTier) => ({
    tier: p,
    dual: false,
    width: 1280,
    height: 720,
    fps: 30,
    bitrate_kbps: 4000,
    ceiling_kbps: null,
    base_tier: "thumb",
    leases: [],
  });
  const setVideoTier = vi.fn(
    async (p: VideoTier, _lease?: { holder: string; ttlS: number }) => applied(p),
  );
  const releaseVideoTier = vi.fn(async (_holder: string) => applied("thumb"));
  const getFullStatus = vi.fn(async () => ({
    profile,
    telemetry: videoTier === undefined ? {} : { video_tier: videoTier },
  }));
  const client = {
    getFullStatus,
    setVideoTier,
    releaseVideoTier,
  } as unknown as MainTierClient;
  return { client, getFullStatus, setVideoTier, releaseVideoTier };
}

/** Let the promote chain's awaits settle. */
const settle = () => vi.advanceTimersByTimeAsync(0);

let agentSeq = 0;
let agent = "";

describe("acquireMainTier", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    agentSeq += 1;
    agent = `http://agent-${agentSeq}.example.com:8080`;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses one valid holder id per tab", () => {
    const id = tierHolderId();
    expect(id).toMatch(/^[A-Za-z0-9._:-]{1,64}$/);
    expect(tierHolderId()).toBe(id);
  });

  it("leases main, renews at a third of the lease, releases after the grace", async () => {
    const { client, setVideoTier, releaseVideoTier } = fakeClient("thumb");
    const release = acquireMainTier(agent, client);
    await settle();
    const lease = { holder: tierHolderId(), ttlS: TIER_LEASE_S };
    expect(setVideoTier.mock.calls).toEqual([["main", lease]]);
    expect(TIER_RENEW_MS).toBe((TIER_LEASE_S * 1000) / 3);
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS);
    expect(setVideoTier.mock.calls).toEqual([["main", lease], ["main", lease]]);
    release();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS - 1);
    expect(releaseVideoTier).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(releaseVideoTier.mock.calls).toEqual([[tierHolderId()]]);
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS * 3);
    expect(setVideoTier).toHaveBeenCalledTimes(2);
  });

  it("leases a drone already on main so a later demotion does not stick", async () => {
    const { client, setVideoTier } = fakeClient("main");
    acquireMainTier(agent, client);
    await settle();
    expect(setVideoTier).toHaveBeenCalledTimes(1);
  });

  it("never promotes a ground station or a status without the tier", async () => {
    const gs = fakeClient("thumb", { profile: "ground-station" });
    const old = fakeClient(undefined);
    acquireMainTier(agent, gs.client);
    acquireMainTier(`${agent}/old`, old.client);
    await settle();
    expect(gs.setVideoTier).not.toHaveBeenCalled();
    expect(old.setVideoTier).not.toHaveBeenCalled();
  });

  it("shares one lease between surfaces and keeps it while any holds it", async () => {
    const { client, setVideoTier, releaseVideoTier } = fakeClient("thumb");
    const a = acquireMainTier(agent, client);
    const b = acquireMainTier(agent, client);
    await settle();
    expect(setVideoTier).toHaveBeenCalledTimes(1);
    a();
    a();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(releaseVideoTier).not.toHaveBeenCalled();
    b();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(releaseVideoTier).toHaveBeenCalledTimes(1);
  });

  it("a re-acquire inside the grace cancels the release", async () => {
    const { client, releaseVideoTier } = fakeClient("thumb");
    const first = acquireMainTier(agent, client);
    await settle();
    first();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS / 2);
    const second = acquireMainTier(agent, client);
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(releaseVideoTier).not.toHaveBeenCalled();
    second();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(releaseVideoTier).toHaveBeenCalledTimes(1);
  });

  it("retries a refused promotion on the next poll and renews the lease it takes", async () => {
    const { client, setVideoTier, releaseVideoTier } = fakeClient("thumb");
    setVideoTier.mockRejectedValueOnce(new AgentHttpError(503, "restarting"));
    const release = acquireMainTier(agent, client);
    await settle();
    expect(setVideoTier).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(TIER_PROMOTE_RETRY_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(3);
    release();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(releaseVideoTier).toHaveBeenCalledTimes(1);
  });

  it("gives up only when no tier route answers", async () => {
    const { client, setVideoTier, releaseVideoTier } = fakeClient("thumb");
    setVideoTier.mockRejectedValueOnce(new AgentHttpError(404, "not found"));
    const release = acquireMainTier(agent, client);
    await settle();
    await vi.advanceTimersByTimeAsync(TIER_PROMOTE_RETRY_MS + TIER_RENEW_MS);
    release();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(1);
    expect(releaseVideoTier).not.toHaveBeenCalled();
  });

  it("retries a failed renewal within two seconds, with backoff", async () => {
    const { client, setVideoTier } = fakeClient("thumb");
    acquireMainTier(agent, client);
    await settle();
    setVideoTier.mockRejectedValueOnce(new Error("network"));
    // A reply that did not land `main` is a failure too, not a renewal.
    setVideoTier.mockResolvedValueOnce({
      tier: "thumb",
      dual: false,
      width: 320,
      height: 180,
      fps: 1,
      bitrate_kbps: 100,
      ceiling_kbps: null,
      base_tier: "thumb",
      leases: [],
    });
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(TIER_RETRY_BACKOFF_MS[0]);
    expect(setVideoTier).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(TIER_RETRY_BACKOFF_MS[1] - 1);
    expect(setVideoTier).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(setVideoTier).toHaveBeenCalledTimes(4);
    // Back on the normal cadence once a renewal lands.
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS - 1);
    expect(setVideoTier).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(setVideoTier).toHaveBeenCalledTimes(5);
  });

  it("retries a rate-limited promotion and renews the lease it then takes", async () => {
    const { client, getFullStatus, setVideoTier } = fakeClient("thumb");
    getFullStatus.mockRejectedValueOnce(new AgentHttpError(429, "slow down"));
    acquireMainTier(agent, client);
    await settle();
    expect(setVideoTier).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(TIER_RETRY_BACKOFF_MS[0]);
    const lease = { holder: tierHolderId(), ttlS: TIER_LEASE_S };
    expect(getFullStatus).toHaveBeenCalledTimes(2);
    expect(setVideoTier.mock.calls).toEqual([["main", lease]]);
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS);
    expect(setVideoTier.mock.calls).toEqual([["main", lease], ["main", lease]]);
  });

  it("keeps retrying a rate-limited lease request while held, and stops on release", async () => {
    const { client, setVideoTier } = fakeClient("thumb");
    setVideoTier.mockRejectedValue(new AgentHttpError(429, "slow down"));
    const release = acquireMainTier(agent, client);
    await settle();
    for (const delay of TIER_RETRY_BACKOFF_MS) await vi.advanceTimersByTimeAsync(delay);
    expect(setVideoTier).toHaveBeenCalledTimes(TIER_RETRY_BACKOFF_MS.length + 1);
    release();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS + TIER_RENEW_MS * 2);
    expect(setVideoTier).toHaveBeenCalledTimes(TIER_RETRY_BACKOFF_MS.length + 1);
  });

  it("stops retrying once the last surface lets go", async () => {
    const { client, getFullStatus, setVideoTier, releaseVideoTier } =
      fakeClient("thumb");
    getFullStatus.mockRejectedValue(new AgentHttpError(429, "slow down"));
    const release = acquireMainTier(agent, client);
    await settle();
    release();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS + TIER_RENEW_MS);
    expect(getFullStatus).toHaveBeenCalledTimes(1);
    expect(setVideoTier).not.toHaveBeenCalled();
    expect(releaseVideoTier).not.toHaveBeenCalled();
  });

  it("resumes a failing promotion when a surface returns inside the grace", async () => {
    const { client, setVideoTier, releaseVideoTier } = fakeClient("thumb");
    setVideoTier.mockRejectedValueOnce(new AgentHttpError(503, "restarting"));
    setVideoTier.mockRejectedValueOnce(new AgentHttpError(503, "restarting"));
    const release = acquireMainTier(agent, client);
    await settle();
    expect(setVideoTier).toHaveBeenCalledTimes(1);
    release();
    // The retry lands while no surface holds the drone, so it stops there.
    await vi.advanceTimersByTimeAsync(TIER_PROMOTE_RETRY_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(1);
    const again = acquireMainTier(agent, client);
    await settle();
    expect(setVideoTier).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(TIER_PROMOTE_RETRY_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(TIER_RENEW_MS);
    expect(setVideoTier).toHaveBeenCalledTimes(4);
    again();
    await vi.advanceTimersByTimeAsync(TIER_RELEASE_GRACE_MS);
    expect(releaseVideoTier).toHaveBeenCalledTimes(1);
  });
});
