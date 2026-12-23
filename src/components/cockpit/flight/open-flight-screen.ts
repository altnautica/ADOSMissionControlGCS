/**
 * @module cockpit/flight/open-flight-screen
 * @description The Fly action of the fleet list rows and the drone page
 * header: select the drone and open its Cockpit tab, which covers the whole
 * viewport. The drone page keeps Overview as its default tab; only Fly lands
 * on the flight screen.
 *
 * @license GPL-3.0-only
 */

import { guardLeave } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";

/**
 * `onOpened` runs once the drone is selected. Unsaved edits are asked about
 * first, on the selected drone too: the Cockpit tab closes the page that holds
 * them. Leaving another drone may then ask its own question.
 */
export function openFlightScreen(droneId: string, onOpened?: () => void): void {
  guardLeave(() =>
    useDroneManager.getState().selectDrone(droneId, () => {
      useUiStore.getState().setPendingDetailTab("cockpit");
      onOpened?.();
    }),
  );
}
