"use client";

/**
 * @module command/swarm-view/use-swarm-stop
 * @description The swarm stop as every surface shows it: who it goes to, the
 * verdict per slot, and the two commands.
 *
 * With no stop sent from this browser the rows still say what each drone
 * reports, so a stop pressed on another station, or before a page reload,
 * reads the same way.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useMemo } from "react";

import { useNodeCommandLane } from "@/components/command/nodes-view/use-node-command-lane";
import { useFleetNodes } from "@/hooks/use-fleet-nodes";
import { useClockTick } from "@/lib/agent/freshness";
import { slotStopVerdict, type SlotStopReading, type SlotStopVerdict } from "@/lib/hud/swarm-stop";
import { swarmMembers, unslottedMembers, type SwarmMember } from "@/lib/swarm/swarm-members";
import { useClockStore } from "@/stores/clock-store";
import {
  selectSwarmFleetSlots,
  selectSwarmRows,
  useSwarmBeaconStore,
  type SwarmBeaconRow,
} from "@/stores/swarm-beacon-store";
import { stopEpoch, useSwarmStopStore, type SwarmResumeResult, type SwarmStopRun } from "@/stores/swarm-stop-store";

export interface SlotStopRow {
  member: SwarmMember;
  verdict: SlotStopVerdict;
}

export interface SwarmStopView {
  /** Every slot the fleet issued or the radio hears. */
  members: SwarmMember[];
  /** The stop sent from here, if any. */
  run: SwarmStopRun | null;
  /** One verdict per drone the stop went to. */
  rows: SlotStopRow[];
  /** Some station or drone still holds a stop. */
  latched: boolean;
  stop: () => void;
  resume: () => Promise<SwarmResumeResult>;
}

function readingOf(row: SwarmBeaconRow | undefined, now: number): SlotStopReading | null {
  if (!row) return null;
  return {
    latched: row.stopLatched,
    epoch: row.stopEpoch,
    airborne: row.airborne,
    ghost: row.ghost,
    ageMs: row.ageMs + Math.max(0, now - row.receivedAtMs),
  };
}

export function useSwarmStop(): SwarmStopView {
  const nodes = useFleetNodes();
  const options = useNodeCommandLane();
  const beacons = useSwarmBeaconStore(selectSwarmRows);
  const registered = useSwarmBeaconStore(selectSwarmFleetSlots);
  const held = useSwarmBeaconStore((s) => s.swarmStop);
  const run = useSwarmStopStore((s) => s.run);
  useClockTick();
  const now = useClockStore((s) => s.now);

  const members = useMemo(() => swarmMembers(registered, beacons, nodes), [registered, beacons, nodes]);
  const targets = useMemo(() => (members.length > 0 ? members : unslottedMembers(nodes)), [members, nodes]);
  const stationIds = useMemo(
    () => nodes.filter((node) => node.profile === "ground-station").map((node) => node.deviceId),
    [nodes],
  );

  const rows = useMemo(() => {
    const beaconBySlot = new Map(beacons.map((row) => [row.slot, row]));
    return (run?.members ?? members).map((member): SlotStopRow => {
      const reading = readingOf(member.slot === null ? undefined : beaconBySlot.get(member.slot), now);
      return {
        member,
        verdict: slotStopVerdict(
          run
            ? {
                epoch: stopEpoch(run),
                latch: run.latch[member.key],
                pause: run.pause[member.key],
                reading,
                elapsedMs: now - run.sentAtMs,
              }
            : {
                epoch: held?.latched ? held.epoch : null,
                latch: { state: "none" },
                pause: { state: "none" },
                reading,
                elapsedMs: Infinity,
              },
        ),
      };
    });
  }, [run, members, beacons, held, now]);

  const stop = useCallback(() => {
    void useSwarmStopStore.getState().stop(targets, stationIds, options);
  }, [targets, stationIds, options]);
  const resume = useCallback(
    () => useSwarmStopStore.getState().resume(targets, stationIds, options),
    [targets, stationIds, options],
  );

  return {
    members,
    run,
    rows,
    latched: held?.latched === true || beacons.some((row) => row.stopLatched),
    stop,
    resume,
  };
}
