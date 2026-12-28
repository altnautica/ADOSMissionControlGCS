/**
 * @module stores/fleet-focus-store
 * @description The drones this window holds at full quality through their
 * ground station. Focus is a lease on the station: taken under one holder id
 * per window, renewed every {@link FOCUS_RENEW_MS} for {@link FOCUS_TTL_S}
 * seconds, and released when the last surface lets go or the page is hidden or
 * closed. The lease of a window that crashed runs out by itself.
 *
 * The station holds a limited number of leases. A new one may push out the
 * oldest: that drone then reads `granted: false` with the station's reason. It
 * keeps being renewed, which the station answers with the same refusal and
 * without taking the place back; letting go and focusing again asks afresh.
 *
 * Requests for one drone run one at a time, so a release never overtakes the
 * request it ends. A new request waits for the releases under way at its
 * station: the channel room or the place it asks for may be the one just let go.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { create } from "zustand";
import { describeAgentError } from "@/lib/agent/agent-client/transport";
import { focusFleetMember, releaseFleetFocus } from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { VIDEO_HIDDEN_GRACE_MS } from "@/lib/video/webrtc/video-transport";

export const FOCUS_TTL_S = 30;
export const FOCUS_RENEW_MS = 10_000;
/** The wait after a request the station did not answer. */
export const FOCUS_RETRY_MS = 3000;

export interface FocusState {
  /** Null while the first request is under way. */
  granted: boolean | null;
  /** Why the drone is not at full quality, in words for the operator. */
  reason: string | null;
}

interface FleetFocusStore {
  byDevice: Readonly<Record<string, FocusState>>;
  /** Hold a drone at full quality. Counted: pair each call with one
   *  `unfocus`. */
  focus: (deviceId: string, ctx: RequestContext) => void;
  unfocus: (deviceId: string) => void;
}

interface Lease {
  deviceId: string;
  ctx: RequestContext;
  holders: number;
  /** The station the last request went to, until it is released there. */
  asked: RequestContext | null;
  /** The next request is due. */
  due: boolean;
  busy: boolean;
  /** Settles once the requests under way have been answered. */
  settled: Promise<void>;
  timer: ReturnType<typeof setTimeout> | undefined;
  lastAnswerAt: number;
}

function newHolderId(): string {
  // `randomUUID` needs a secure context; a LAN page is plain http.
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `mc:${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** This window's holder id. Kept in memory only: a window opened from this one
 *  starts with a copy of its session storage and must not share the id. */
export const FOCUS_HOLDER = newHolderId();

const PENDING: FocusState = { granted: null, reason: null };

const leases = new Map<string, Lease>();
/** The page is hidden or going away: nothing is held. */
let away = false;
let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

export const useFleetFocusStore = create<FleetFocusStore>(() => ({
  byDevice: {},
  focus(deviceId, ctx) {
    listenToPage();
    let lease = leases.get(deviceId);
    if (!lease) {
      lease = {
        deviceId,
        ctx,
        holders: 0,
        asked: null,
        due: true,
        busy: false,
        settled: Promise.resolve(),
        timer: undefined,
        lastAnswerAt: Date.now(),
      };
      leases.set(deviceId, lease);
    }
    lease.ctx = ctx;
    lease.holders += 1;
    if (lease.holders === 1) {
      lease.due = true;
      lease.lastAnswerAt = Date.now();
      setFocusState(deviceId, PENDING);
    }
    void pump(lease);
  },
  unfocus(deviceId) {
    const lease = leases.get(deviceId);
    if (!lease || lease.holders === 0) return;
    lease.holders -= 1;
    if (lease.holders > 0) return;
    clearTimeout(lease.timer);
    setFocusState(deviceId, null);
    void pump(lease);
  },
}));

function setFocusState(deviceId: string, next: FocusState | null): void {
  useFleetFocusStore.setState((s) => {
    const last = s.byDevice[deviceId];
    if (next === null) {
      if (!last) return s;
      const byDevice = { ...s.byDevice };
      delete byDevice[deviceId];
      return { byDevice };
    }
    if (last && last.granted === next.granted && last.reason === next.reason) return s;
    return { byDevice: { ...s.byDevice, [deviceId]: next } };
  });
}

function isWanted(lease: Lease): boolean {
  return lease.holders > 0 && !away;
}

function schedule(lease: Lease, delayMs: number): void {
  clearTimeout(lease.timer);
  lease.timer = setTimeout(() => {
    lease.due = true;
    void pump(lease);
  }, delayMs);
}

/** The releases under way at the station `lease` asks. */
function releasesBefore(lease: Lease): Promise<void>[] {
  const others = [...leases.values()].filter(
    (o) => o !== lease && o.busy && !isWanted(o) && o.ctx.baseUrl === lease.ctx.baseUrl,
  );
  return others.map((o) => o.settled);
}

/** Take or renew the lease. */
async function ask(lease: Lease): Promise<void> {
  const before = releasesBefore(lease);
  if (before.length > 0) {
    await Promise.all(before);
    // Still due: the loop asks again for what is wanted now.
    return;
  }
  const { deviceId, ctx } = lease;
  lease.due = false;
  lease.asked = ctx;
  try {
    const answer = await focusFleetMember(ctx, deviceId, FOCUS_HOLDER, FOCUS_TTL_S);
    if (!isWanted(lease)) return;
    lease.lastAnswerAt = Date.now();
    setFocusState(deviceId, { granted: answer.granted, reason: answer.granted ? null : answer.reason });
    schedule(lease, FOCUS_RENEW_MS);
    // A drone of this window that made room learns why at once, not at its
    // next renewal.
    for (const id of answer.released) {
      const other = leases.get(id);
      if (!other || other === lease || other.ctx.baseUrl !== ctx.baseUrl) continue;
      other.due = true;
      void pump(other);
    }
  } catch (err) {
    if (!isWanted(lease)) return;
    // The station keeps the lease until it runs out, so a lost renewal changes
    // nothing before that.
    if (Date.now() - lease.lastAnswerAt >= FOCUS_TTL_S * 1000) {
      setFocusState(deviceId, {
        granted: false,
        reason: describeAgentError(err, "The ground station did not answer."),
      });
    }
    schedule(lease, FOCUS_RETRY_MS);
  }
}

/** Run a drone's requests one after another until the station holds what this
 *  window wants. */
async function pump(lease: Lease): Promise<void> {
  if (lease.busy) return;
  lease.busy = true;
  const { promise, resolve } = Promise.withResolvers<void>();
  lease.settled = promise;
  for (;;) {
    if (lease.asked && (!isWanted(lease) || lease.asked !== lease.ctx)) {
      const ctx = lease.asked;
      lease.asked = null;
      lease.due = true;
      // A lost release runs out with the lease.
      await releaseFleetFocus(ctx, lease.deviceId, FOCUS_HOLDER).catch(() => undefined);
    } else if (isWanted(lease) && lease.due) {
      await ask(lease);
    } else {
      break;
    }
  }
  lease.busy = false;
  resolve();
  if (lease.holders === 0) leases.delete(lease.deviceId);
}

function leavePage(): void {
  clearTimeout(hiddenTimer);
  if (away) return;
  away = true;
  for (const lease of leases.values()) {
    clearTimeout(lease.timer);
    if (lease.holders > 0) setFocusState(lease.deviceId, PENDING);
    // The page may be gone before the request in flight is answered, so its
    // release does not wait for it.
    if (lease.busy && lease.asked) {
      void releaseFleetFocus(lease.asked, lease.deviceId, FOCUS_HOLDER).catch(() => undefined);
    }
    void pump(lease);
  }
}

function returnToPage(): void {
  clearTimeout(hiddenTimer);
  if (!away) return;
  away = false;
  for (const lease of leases.values()) {
    lease.due = true;
    lease.lastAnswerAt = Date.now();
    void pump(lease);
  }
}

/** Follow the page: a hidden one lets go when its players close, a closing one
 *  at once. */
function listenToPage(): void {
  if (listening) return;
  listening = true;
  document.addEventListener("visibilitychange", () => {
    clearTimeout(hiddenTimer);
    if (document.visibilityState === "hidden") hiddenTimer = setTimeout(leavePage, VIDEO_HIDDEN_GRACE_MS);
    else returnToPage();
  });
  window.addEventListener("pagehide", leavePage);
  window.addEventListener("pageshow", returnToPage);
}

/**
 * Hold `deviceId` at full quality while `active` and the caller is mounted.
 * Undefined while nothing is asked.
 */
export function useFleetFocusLease(
  deviceId: string | null | undefined,
  ctx: RequestContext | null | undefined,
  active: boolean,
): FocusState | undefined {
  useEffect(() => {
    if (!active || !deviceId || !ctx) return;
    const { focus, unfocus } = useFleetFocusStore.getState();
    focus(deviceId, ctx);
    return () => unfocus(deviceId);
  }, [active, deviceId, ctx]);
  const state = useFleetFocusStore((s) => (deviceId ? s.byDevice[deviceId] : undefined));
  return active ? state : undefined;
}
