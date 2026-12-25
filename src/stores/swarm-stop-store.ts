"use client";

/**
 * @module SwarmStopStore
 * @description The last swarm stop sent from this browser, and what became of
 * it on every drone.
 *
 * One press sends the latched stop to every paired ground station, which
 * spread it over the swarm radio, and to every drone's own agent, plus a Pause
 * to every drone: the latch stops the swarm layer, and Pause stops whatever
 * else is flying the drone. All of it goes out at once, and nothing waits for
 * a node that does not answer. Every result stays per drone; the verdict drawn
 * from them is `slotStopVerdict`.
 *
 * Held app-wide so the stop pressed on the dashboard is still being checked
 * when the operator opens a cockpit. Not persisted: a reloaded page reads the
 * latch from the beacons instead.
 *
 * @license GPL-3.0-only
 */

import { create } from "zustand";

import type { StopSend } from "@/lib/hud/swarm-stop";
import type { NodeCommandSinkOptions } from "@/lib/nodes/command-sink";
import { memberLanes, stationLane, type SwarmLanes, type SwarmStopAnswer } from "@/lib/swarm/stop-lanes";
import type { SwarmMember } from "@/lib/swarm/swarm-members";

export interface SwarmStopRun {
  sentAtMs: number;
  members: readonly SwarmMember[];
  latch: Readonly<Record<string, StopSend>>;
  pause: Readonly<Record<string, StopSend>>;
  /** The lowest epoch a transmitting node answered with: what a drone that
   * heard the stop over the radio holds at least. */
  airEpoch: number | null;
  /** The lowest epoch any other node answered with. */
  localEpoch: number | null;
  /** Requests still out. */
  open: number;
}

/** What handing the swarm back came to. */
export interface SwarmResumeResult {
  /** At least one node took the resume, so the latch is being cleared. */
  cleared: boolean;
  /** Why no node took it, when none did. */
  reason: string | null;
  handedBack: SwarmMember[];
  refused: { member: SwarmMember; message: string | null }[];
}

interface SwarmStopStore {
  run: SwarmStopRun | null;
  /** Send the stop. A second press starts over with fresh requests. */
  stop: (members: readonly SwarmMember[], stationIds: readonly string[], options: NodeCommandSinkOptions) => Promise<void>;
  /** Clear the latch on every node, then hand every drone back to the swarm. */
  resume: (
    members: readonly SwarmMember[],
    stationIds: readonly string[],
    options: NodeCommandSinkOptions,
  ) => Promise<SwarmResumeResult>;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The epoch a drone has to report to have taken this stop. */
export function stopEpoch(run: SwarmStopRun): number | null {
  return run.airEpoch ?? run.localEpoch;
}

const lower = (a: number | null, b: number): number => (a === null ? b : Math.min(a, b));

export const useSwarmStopStore = create<SwarmStopStore>((set, get) => ({
  run: null,

  async stop(members, stationIds, options) {
    const lanes = new Map<string, SwarmLanes>(members.map((m) => [m.key, memberLanes(m, options)]));
    const stations = stationIds.flatMap((id) => stationLane(id, options) ?? []);
    const start = (lane: unknown): StopSend => ({ state: lane ? "sending" : "none" });
    const sentAtMs = Date.now();
    const run: SwarmStopRun = {
      sentAtMs,
      members,
      latch: Object.fromEntries(members.map((m) => [m.key, start(lanes.get(m.key)?.post)])),
      pause: Object.fromEntries(members.map((m) => [m.key, start(lanes.get(m.key)?.pause)])),
      airEpoch: null,
      localEpoch: null,
      open: 0,
    };
    // A newer press owns the store; answers to this one are dropped then.
    let latest = run;
    const update = (change: (r: SwarmStopRun) => Partial<SwarmStopRun>) => {
      if (get().run !== latest) return;
      latest = { ...latest, ...change(latest) };
      set({ run: latest });
    };
    const heard = (answer: SwarmStopAnswer) =>
      update((r) =>
        answer.onAir
          ? { airEpoch: lower(r.airEpoch, answer.epoch) }
          : { localEpoch: lower(r.localEpoch, answer.epoch) },
      );

    const requests: (() => Promise<void>)[] = [];
    for (const post of stations) requests.push(() => post("stop").then(heard, () => {}));
    for (const { key } of members) {
      const lane = lanes.get(key);
      const post = lane?.post;
      if (post) {
        const note = (send: StopSend) => update((r) => ({ latch: { ...r.latch, [key]: send } }));
        requests.push(() =>
          post("stop").then(
            (answer) => {
              heard(answer);
              note({ state: "ok" });
            },
            (error) => note({ state: "failed", reason: messageOf(error) }),
          ),
        );
      }
      const pause = lane?.pause;
      if (pause) {
        const note = (send: StopSend) => update((r) => ({ pause: { ...r.pause, [key]: send } }));
        requests.push(() =>
          pause().then(
            (result) => note(result.ok ? { state: "ok" } : { state: "failed", reason: result.message }),
            (error) => note({ state: "failed", reason: messageOf(error) }),
          ),
        );
      }
    }
    latest = { ...run, open: requests.length };
    set({ run: latest });
    await Promise.all(requests.map((send) => send().finally(() => update((r) => ({ open: r.open - 1 })))));
  },

  async resume(members, stationIds, options) {
    const lanes = members.map((member) => ({ member, lane: memberLanes(member, options) }));
    const posts = [
      ...stationIds.flatMap((id) => stationLane(id, options) ?? []),
      ...lanes.flatMap(({ lane }) => lane.post ?? []),
    ];
    // Every node is told at once, and the first one that takes it clears the
    // latch for the fleet: a node that never answers holds nothing up.
    try {
      await Promise.any(posts.map((post) => post("resume")));
    } catch (error) {
      const first: unknown = error instanceof AggregateError ? error.errors[0] : error;
      return { cleared: false, reason: first === undefined ? null : messageOf(first), handedBack: [], refused: [] };
    }
    set({ run: null });

    // The latch is off; each pilot still holds until it is handed back.
    const result: SwarmResumeResult = { cleared: true, reason: null, handedBack: [], refused: [] };
    await Promise.all(
      lanes.map(async ({ member, lane }) => {
        if (!lane.handBack) {
          result.refused.push({ member, message: null });
          return;
        }
        try {
          const { ok, message } = await lane.handBack();
          if (ok) result.handedBack.push(member);
          else result.refused.push({ member, message });
        } catch (error) {
          result.refused.push({ member, message: messageOf(error) });
        }
      }),
    );
    return result;
  },
}));
