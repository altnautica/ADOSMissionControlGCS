"use client";

/**
 * @module command/swarm-view/use-swarm-focus
 * @description The drones this board holds at full quality. Focus is a lease on
 * the drone's ground station (`stores/fleet-focus-store`): several drones can
 * have it, the station decides how many, and one it has no room for says why.
 * It is not Pin, which is personal and costs no airtime, and not the selection
 * of the drone the station's own controls are on.
 *
 * `SwarmView` calls this once and hands it to the table and the video rail, so
 * both show one state. Everything is let go when the board closes.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFleetFocusStore } from "@/stores/fleet-focus-store";
import { memberOf } from "@/stores/ground-station/fleet-members-store";

export interface SwarmFocus {
  /** The drones asked for here. */
  held: ReadonlySet<string>;
  /** Take a drone into focus, or let it go. */
  toggle: (deviceId: string) => void;
}

export function useSwarmFocus(): SwarmFocus {
  const holding = useRef(new Set<string>());
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());

  const toggle = useCallback((deviceId: string) => {
    const { focus, unfocus } = useFleetFocusStore.getState();
    if (holding.current.delete(deviceId)) {
      unfocus(deviceId);
    } else {
      const station = memberOf(deviceId);
      if (!station) return;
      holding.current.add(deviceId);
      focus(deviceId, station.ctx);
    }
    setHeld(new Set(holding.current));
  }, []);

  useEffect(() => {
    const mine = holding.current;
    return () => {
      for (const deviceId of mine) useFleetFocusStore.getState().unfocus(deviceId);
      mine.clear();
    };
  }, []);

  return useMemo(() => ({ held, toggle }), [held, toggle]);
}
