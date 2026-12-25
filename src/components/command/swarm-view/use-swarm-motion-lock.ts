"use client";

/**
 * @module command/swarm-view/use-swarm-motion-lock
 * @description Which of the selected drones may fly formation or flocking.
 *
 * Each node keeps the modes that move the aircraft locked until its own
 * `swarm.experimental_motion` is on, so the flag is read from every selected
 * node's config: one unlocked drone says nothing about the next. A node not
 * read yet, or that did not answer, is absent from the result and is never
 * offered as unlocked.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";

import type { FleetConfigWriter } from "@/hooks/use-fleet-config-write";
import { readConfigPath } from "@/components/command/settings/use-node-config";
import { SWARM_CONFIG_KEYS, swarmModeLocked } from "@/lib/swarm/config-keys";

/** How often the flag is read again while the selection stands, ms. */
export const MOTION_LOCK_REFRESH_MS = 30_000;

const NONE: ReadonlyMap<string, boolean> = new Map();

/** Whether each of `deviceIds` keeps swarm motion locked, for those read. */
export function useSwarmMotionLock(
  deviceIds: readonly string[],
  readConfig: FleetConfigWriter["readConfig"],
): ReadonlyMap<string, boolean> {
  const [locks, setLocks] = useState(NONE);
  // The caller's array is rebuilt on every beacon; the ids are what counts.
  const key = JSON.stringify([...deviceIds].sort());

  useEffect(() => {
    let live = true;
    const ids = JSON.parse(key) as string[];
    const note = (id: string, locked: boolean | null) => {
      if (!live) return;
      setLocks((prev) => {
        if ((prev.get(id) ?? null) === locked) return prev;
        const next = new Map(prev);
        if (locked === null) next.delete(id);
        else next.set(id, locked);
        return next;
      });
    };
    const readAll = () => {
      for (const id of ids) {
        readConfig(id).then(
          (config) => note(id, swarmModeLocked("formation", readConfigPath(config, SWARM_CONFIG_KEYS.experimentalMotion))),
          () => note(id, null),
        );
      }
    };
    readAll();
    const timer = ids.length > 0 ? setInterval(readAll, MOTION_LOCK_REFRESH_MS) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [key, readConfig]);

  return locks;
}
