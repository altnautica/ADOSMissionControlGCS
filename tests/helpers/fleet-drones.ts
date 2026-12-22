/**
 * Test seam for the fleet projection. Component tests that assert on how a
 * surface renders given fleet rows mock `@/stores/node-registry/use-fleet-drones`
 * with {@link fleetDronesModuleMock} and seed rows with {@link setFixtureFleet},
 * instead of building registry entries whose projection yields those rows.
 *
 *   vi.mock("@/stores/node-registry/use-fleet-drones", async (importOriginal) =>
 *     (await import("<relative>/tests/helpers/fleet-drones")).fleetDronesModuleMock(
 *       await importOriginal(),
 *     ),
 *   );
 *
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { create } from "zustand";
import type { FleetDrone } from "@/lib/types";
import type * as FleetDronesModule from "@/stores/node-registry/use-fleet-drones";

const useFixtureFleet = create<{ drones: FleetDrone[] }>(() => ({ drones: [] }));

/** Replace the fleet the mocked projection serves. */
export function setFixtureFleet(fleet: { drones: FleetDrone[] }): void {
  useFixtureFleet.setState({ drones: fleet.drones });
}

export function fleetDronesModuleMock(
  actual: typeof FleetDronesModule,
): typeof FleetDronesModule {
  function useFleetDrones<T>(
    selector?: (drones: FleetDrone[]) => T,
    isEqual?: (a: T, b: T) => boolean,
  ): T | FleetDrone[] {
    const last = useRef<{ value: T } | null>(null);
    return useFixtureFleet((s) => {
      if (!selector) return s.drones;
      const next = selector(s.drones);
      if (last.current && isEqual?.(last.current.value, next)) return last.current.value;
      last.current = { value: next };
      return next;
    });
  }
  return {
    ...actual,
    getFleetDrones: () => useFixtureFleet.getState().drones,
    getFleetDrone: (id: string) => useFixtureFleet.getState().drones.find((d) => d.id === id),
    useFleetDrones: useFleetDrones as typeof FleetDronesModule.useFleetDrones,
  };
}
