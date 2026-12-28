/**
 * @module video/main-tier-hold
 * @description Holds a LAN-direct drone on the `main` video tier while a
 * detail surface plays it (the focused drone's Agent-tab feed, the Overview Fly
 * pane, the cockpit canvas), and lets go when the last one closes.
 *
 * A radio drone boots on the `low` tier (640x360 at 10 fps) so a fleet powering
 * up together does not flood the shared channel, and waits to be asked for more.
 * The hold is a lease on the agent's `POST /api/video/tier`:
 * - this tab takes the lease under one stable holder id, renews it at a third
 *   of the lease, and releases it with `DELETE` when the last surface closes,
 *   so a closed or crashed tab expires on its own and never strands the drone
 *   on `main`;
 * - a renewal is checked: one that failed or came back without a live lease is
 *   retried after {@link TIER_RETRY_BACKOFF_MS} (1 s, then 2 s, then every
 *   4 s), so one dropped request never lets the lease lapse;
 * - the surfaces sharing the one session share one lease, counted per agent;
 * - the release waits {@link TIER_RELEASE_GRACE_MS}, so moving between two
 *   detail surfaces does not respawn the encoder twice;
 * - a ground station is never promoted;
 * - a failed promotion is retried for as long as some surface still holds the
 *   drone: a 429 (the request burst while a detail view mounts) after
 *   {@link TIER_RETRY_BACKOFF_MS}, anything else on the next status poll
 *   ({@link TIER_PROMOTE_RETRY_MS}). Only a 404 (no tier route answered)
 *   ends it.
 * Fleet tiles never take a hold: a grid stays on the fleet's allocation.
 *
 * @license GPL-3.0-only
 */

import type { AgentClient } from "@/lib/agent/client";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";

/** The agent calls a hold makes; the connected `AgentClient` in practice. */
export type MainTierClient = Pick<
  AgentClient,
  "getFullStatus" | "setVideoTier" | "releaseVideoTier"
>;

/** How long the last released hold waits before releasing the lease. */
export const TIER_RELEASE_GRACE_MS = 5_000;

/** The lease this tab asks for; renewed at a third of it, so two renewals in
 * a row can fail before it lapses. */
export const TIER_LEASE_S = 30;
export const TIER_RENEW_MS = (TIER_LEASE_S * 1000) / 3;

/** The waits before each retry of a failed renewal or a rate-limited (429)
 * promotion; the last one repeats. */
export const TIER_RETRY_BACKOFF_MS: readonly number[] = [1_000, 2_000, 4_000];

/** The wait before retrying a promotion that failed any other way: the
 * agent's status poll cadence. */
export const TIER_PROMOTE_RETRY_MS = 3_000;

const HOLDER_KEY = "ados.videoTierHolder";

function newHolderId(): string {
  const raw =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  return `mc:${raw}`;
}

let holderId: string | undefined;

/** One holder id per browser tab, stable across reloads of that tab. */
export function tierHolderId(): string {
  if (holderId) return holderId;
  try {
    const stored = sessionStorage.getItem(HOLDER_KEY);
    if (stored && /^[A-Za-z0-9._:-]{1,64}$/.test(stored)) {
      holderId = stored;
      return stored;
    }
    holderId = newHolderId();
    sessionStorage.setItem(HOLDER_KEY, holderId);
  } catch {
    holderId ??= newHolderId();
  }
  return holderId;
}

/** How this hold ended up holding the drone. */
type Outcome = "lease" | "none";

interface Hold {
  count: number;
  client: MainTierClient;
  outcome: Promise<Outcome>;
  /** The promotion gave up because no surface held the drone at a retry;
   * a re-acquire inside the grace starts it again. */
  abandoned: boolean;
  renewTimer: ReturnType<typeof setTimeout> | undefined;
  releaseTimer: ReturnType<typeof setTimeout> | undefined;
}

const holds = new Map<string, Hold>();

async function attemptPromote(client: MainTierClient, holder: string): Promise<Outcome> {
  const full = await client.getFullStatus();
  if (full.profile === "ground-station") return "none";
  // No reported tier means the video service is not publishing one yet.
  if (typeof full.telemetry?.video_tier !== "string") return "none";
  // The agent answers every set with its live `leases` list
  // (`ados-control` `video_tier.rs`), so a set that lands holds a lease.
  await client.setVideoTier("main", { holder, ttlS: TIER_LEASE_S });
  return "lease";
}

function retryDelay(attempt: number): number {
  return TIER_RETRY_BACKOFF_MS[Math.min(attempt, TIER_RETRY_BACKOFF_MS.length - 1)];
}

/** Promote, retrying a failed attempt while `wanted()` holds. */
async function promote(
  client: MainTierClient,
  holder: string,
  wanted: () => boolean,
): Promise<Outcome> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await attemptPromote(client, holder);
    } catch (err) {
      // A 404 means no tier route answered: nothing to retry. Anything
      // else (a pipeline mid-restart answering 503, a dropped request, a 429
      // for this tab's request budget) is transient, and giving up on it left
      // the drone on `thumb` for as long as the view stayed open.
      if (err instanceof AgentHttpError && err.status === 404) return "none";
      const delay =
        err instanceof AgentHttpError && err.status === 429
          ? retryDelay(attempt)
          : TIER_PROMOTE_RETRY_MS;
      const backoff = Promise.withResolvers<void>();
      setTimeout(backoff.resolve, delay);
      await backoff.promise;
      if (!wanted()) return "none";
    }
  }
}

/** A renewal that came back with the drone on `main`. */
async function renewOnce(client: MainTierClient, holder: string): Promise<boolean> {
  try {
    const applied = await client.setVideoTier("main", { holder, ttlS: TIER_LEASE_S });
    return applied?.tier === "main";
  } catch {
    return false;
  }
}

/** Promote `hold` and, once it holds a lease, keep renewing it while live. */
function startPromotion(agentUrl: string, hold: Hold, holder: string): void {
  hold.abandoned = false;
  const live = () => holds.get(agentUrl) === hold;
  const outcome = promote(hold.client, holder, () => live() && hold.count > 0).then((o) => {
    if (o === "none" && live() && hold.count === 0) hold.abandoned = true;
    return o;
  });
  hold.outcome = outcome;
  const scheduleRenew = (delay: number, failures: number) => {
    hold.renewTimer = setTimeout(() => {
      void renewOnce(hold.client, holder).then((ok) => {
        if (!live()) return;
        if (ok) scheduleRenew(TIER_RENEW_MS, 0);
        else scheduleRenew(retryDelay(failures), failures + 1);
      });
    }, delay);
  };
  void outcome.then((o) => {
    if (o === "lease" && live()) scheduleRenew(TIER_RENEW_MS, 0);
  });
}

/**
 * Hold the agent at `agentUrl`. Returns the release; calling it
 * more than once releases once.
 */
export function acquireMainTier(agentUrl: string, client: MainTierClient): () => void {
  const holder = tierHolderId();
  let hold = holds.get(agentUrl);
  if (hold) {
    clearTimeout(hold.releaseTimer);
    hold.releaseTimer = undefined;
    hold.count += 1;
    // A promotion that stopped retrying while every surface had let go must
    // resume now one holds the drone again, or it stays on a low tier.
    if (hold.abandoned) startPromotion(agentUrl, hold, holder);
  } else {
    const created: Hold = {
      count: 1,
      client,
      outcome: Promise.resolve("none"),
      abandoned: false,
      renewTimer: undefined,
      releaseTimer: undefined,
    };
    holds.set(agentUrl, created);
    startPromotion(agentUrl, created, holder);
    hold = created;
  }
  const held = hold;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held.count -= 1;
    if (held.count > 0) return;
    held.releaseTimer = setTimeout(() => {
      if (held.count > 0 || holds.get(agentUrl) !== held) return;
      holds.delete(agentUrl);
      clearTimeout(held.renewTimer);
      void held.outcome
        .then((outcome) => {
          if (outcome === "lease") return held.client.releaseVideoTier(holder);
          return undefined;
        })
        .catch(() => {});
    }, TIER_RELEASE_GRACE_MS);
  };
}
