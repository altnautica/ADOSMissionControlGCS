"use client";

/**
 * @module SwarmBeaconBridge
 * @description The single feed into `swarm-beacon-store`, from two sources:
 * the LAN poll below and, in demo mode, the synthetic swarm bus in
 * `@/mock/swarm-beacons`. Either way this is the store's ONLY writer — polls
 * every LAN-paired ground station's `GET /api/swarm/neighbors` at the bus
 * rate (2 Hz) and upserts the decoded beacon rows keyed by fleet slot.
 *
 * Ground stations are read from the LAN-paired store, matching
 * `RelayedDroneBridge`: this is the local-first direct path, and a
 * cloud-paired ground station has no browser-reachable host to poll.
 *
 * Three behaviours that are not optional:
 *
 *   - Each station is polled in its own loop and its rows are written as its
 *     answer arrives, so a slow or dead station never ages out the aircraft
 *     another one is hearing.
 *   - A stale row is EVICTED, never dimmed and kept. Every tick prunes rows
 *     past `SWARM_BEACON_STALE_MS` against the GCS clock, so a drone whose bus
 *     died disappears from the board within 3 s even if the ground station
 *     keeps listing it. Rendering a dead aircraft's last position as current is
 *     the fabricated-reading failure this exists to prevent.
 *   - A dead host is RETRIED at a fixed pace, never hammered. After a few
 *     unanswered polls at the bus rate its loop waits `RETRY_MS` between
 *     polls; the first real answer snaps it back to 2 Hz. Without this the
 *     bridge would fire 172 800 doomed requests a day at a powered-off
 *     ground station, and with a growing backoff it would notice a rebooted
 *     one late.
 *
 * Renders nothing — pure bridge component, mounted once in `ShellBridges`
 * beside the presence bridges.
 *
 * @license GPL-3.0-only
 */

import { useEffect } from "react";

import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { isDemoMode } from "@/lib/utils";
import {
  useSwarmBeaconStore,
  SWARM_BEACON_STALE_MS,
  type SwarmBeaconRow,
  type SwarmStopState,
} from "@/stores/swarm-beacon-store";
import {
  fetchSwarmNeighbors,
  parseSwarmNeighbors,
  type SwarmNeighborsSnapshot,
} from "@/lib/agent/swarm-neighbors-client";
import { resolveLanAgentUrl } from "@/lib/agent/resolve-agent";

/** The swarm bus beacons at 2 Hz, so polling faster buys nothing. */
const POLL_MS = 500;

/** Fixed recovery retry for a ground station that stops answering, or runs
 * no swarm bus yet. A recovery loop retries at a fixed 2-5 s, forever. */
const RETRY_MS = 3000;

/** Unanswered polls retried at the bus rate before the fixed retry: a
 * dropped poll or two is not an outage, and waiting `RETRY_MS` after one
 * would let the stale sweep evict rows that are still beaconing. */
const MISSES_BEFORE_RETRY = 4;

/** The stations' latest answers folded into a single write. */
export interface MergedSwarmPoll {
  rows: SwarmBeaconRow[];
  /** The snapshot whose `fleetId` / `counters` are written alongside the rows.
   * With several ground stations these are fleet-wide facts, so any provisioned
   * answer will do — but a snapshot whose bus is not running (`fleetId: null`)
   * is never chosen over one that is, or a healthy receiver's identity would be
   * discarded in favour of a booting node's absence of one. `slots` (the fleet
   * registry) rides the same choice, for the same reason: two ground stations
   * cannot disagree about which slots the fleet has issued. */
  snapshot: SwarmNeighborsSnapshot;
  /** True when any ground station's swarm radio is open, false when every
   * reply says its radio is closed, null when none carried the radio state. */
  radioListening: boolean | null;
  /** True when any ground station reports a peer on its own slot, false when
   * every reply that carried the flag says none, null when none carried it. */
  slotConflict: boolean | null;
  /** The newest swarm stop state any station holds, null when none said. */
  swarmStop: SwarmStopState | null;
}

/**
 * Merge the stations' snapshots into a single row set. Two ground stations
 * in the same fleet hear the same aircraft, so the most recently sent beacon
 * of a slot wins — taking the last writer instead would let a distant
 * receiver's aged copy overwrite a close one's current fix.
 */
export function mergeSnapshots(
  snapshots: readonly SwarmNeighborsSnapshot[],
): MergedSwarmPoll | null {
  if (snapshots.length === 0) return null;

  const bySlot = new Map<number, SwarmBeaconRow>();
  for (const snap of snapshots) {
    for (const row of snap.rows) {
      const seen = bySlot.get(row.slot);
      if (!seen || row.receivedAtMs - row.ageMs > seen.receivedAtMs - seen.ageMs) {
        bySlot.set(row.slot, row);
      }
    }
  }
  const provisioned = snapshots.find((snap) => snap.fleetId !== null);
  const radios = snapshots.flatMap((snap) => (snap.radio ? [snap.radio] : []));
  const conflicts = snapshots.flatMap((snap) =>
    snap.slotConflict === null ? [] : [snap.slotConflict],
  );
  const stops = snapshots.flatMap((snap) => (snap.swarmStop ? [snap.swarmStop] : []));
  return {
    rows: Array.from(bySlot.values()),
    snapshot: provisioned ?? snapshots[0],
    radioListening:
      radios.length === 0 ? null : radios.some((radio) => radio.open),
    slotConflict: conflicts.length === 0 ? null : conflicts.some(Boolean),
    swarmStop: stops.reduce<SwarmStopState | null>((best, s) => (best && best.epoch >= s.epoch ? best : s), null),
  };
}

/** Empty the board, unless it already is. */
function clearBoard(): void {
  const store = useSwarmBeaconStore.getState();
  if (store.lastUpdatedMs !== null) store.clear();
}

function writeSnapshots(snapshots: readonly SwarmNeighborsSnapshot[]): void {
  const merged = mergeSnapshots(snapshots);
  if (!merged) return;
  const { fleetId, counters, slots } = merged.snapshot;
  if (fleetId === null) {
    // Answered, but no ground station in reach is running a swarm bus, so
    // there is no fleet identity to record. Writing the config default 1
    // here would make an unprovisioned node look like a healthy fleet-1
    // node that had simply heard nobody — the exact confusion the route
    // returns null to prevent.
    clearBoard();
    return;
  }
  useSwarmBeaconStore
    .getState()
    .upsertBeacons(merged.rows, fleetId, counters, slots, merged.radioListening, merged.slotConflict, merged.swarmStop);
}

/** DEMO MODE: the fake is injected as a WIRE payload rather than as store
 * rows, so the demo exercises the real parser too — a contract drift then
 * breaks the demo, instead of the demo silently drifting from what a real
 * agent sends. Loaded on demand so the mock never reaches a production
 * bundle. */
async function pollDemo(): Promise<void> {
  const { demoSwarmNeighborsPayload } = await import("@/mock/swarm-beacons");
  const now = Date.now();
  const snapshot = parseSwarmNeighbors(demoSwarmNeighborsPayload(now), now);
  if (snapshot) writeSnapshots([snapshot]);
}

interface StationLoop {
  timer?: ReturnType<typeof setTimeout>;
  stopped: boolean;
}

/** Polls ground stations, one loop each, and writes what they hear. */
class StationPollers {
  private readonly loops = new Map<string, StationLoop>();
  /** Each station's last answer. One older than the stale window is dropped,
   * so a station that went silent cannot keep its rows on the board. */
  private readonly latest = new Map<string, { at: number; snapshot: SwarmNeighborsSnapshot }>();

  /** Poll exactly the ground stations paired now. */
  sync(): void {
    const paired = new Set(
      useLocalNodesStore
        .getState()
        .nodes.filter((n) => n.profile === "ground-station")
        .map((n) => n.deviceId),
    );
    for (const id of Array.from(this.loops.keys())) if (!paired.has(id)) this.stop(id);
    for (const id of paired) if (!this.loops.has(id)) this.start(id);
    // No ground station paired at all: nothing can be beaconing to us, so
    // the board must be empty rather than frozen on the last fleet seen.
    if (paired.size === 0) clearBoard();
  }

  stopAll(): void {
    for (const id of Array.from(this.loops.keys())) this.stop(id);
  }

  private stop(id: string): void {
    const loop = this.loops.get(id);
    if (loop) {
      loop.stopped = true;
      clearTimeout(loop.timer);
    }
    this.loops.delete(id);
    this.latest.delete(id);
  }

  private start(id: string): void {
    const loop: StationLoop = { stopped: false };
    this.loops.set(id, loop);
    let misses = 0;
    const poll = async () => {
      const station = useLocalNodesStore.getState().nodes.find((n) => n.deviceId === id);
      if (!station) return; // unpaired: the next sync ends this loop
      const snapshot = await fetchSwarmNeighbors(
        resolveLanAgentUrl(id) ?? station.hostname,
        station.apiKey,
      );
      if (loop.stopped) return;
      misses = snapshot ? 0 : misses + 1;
      if (snapshot) this.accept(id, snapshot);
      // No answer keeps whatever rows are still inside the stale window (a
      // dropped poll is not an outage); the sweep retires them on schedule.
      const waiting = snapshot ? snapshot.fleetId === null : misses >= MISSES_BEFORE_RETRY;
      loop.timer = setTimeout(() => void poll(), waiting ? RETRY_MS : POLL_MS);
    };
    void poll();
  }

  private accept(id: string, snapshot: SwarmNeighborsSnapshot): void {
    const now = Date.now();
    this.latest.set(id, { at: now, snapshot });
    for (const [other, answer] of Array.from(this.latest)) {
      if (now - answer.at >= SWARM_BEACON_STALE_MS) this.latest.delete(other);
    }
    writeSnapshots(Array.from(this.latest.values(), (answer) => answer.snapshot));
  }
}

export function SwarmBeaconBridge() {
  useEffect(() => {
    const stations = new StationPollers();

    function tick() {
      if (isDemoMode()) {
        stations.stopAll();
        void pollDemo();
      } else {
        stations.sync();
      }
      // Prune on every tick, so eviction is driven by the GCS clock rather
      // than by a poll happening to succeed.
      useSwarmBeaconStore.getState().dropStale(Date.now(), SWARM_BEACON_STALE_MS);
    }

    tick();
    const timer = setInterval(tick, POLL_MS);

    return () => {
      clearInterval(timer);
      stations.stopAll();
      useSwarmBeaconStore.getState().clear();
    };
  }, []);

  return null;
}
