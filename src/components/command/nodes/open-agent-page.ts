/**
 * @module nodes/open-agent-page
 * @description Open one page of a node's Agent tab from anywhere: on the node
 * already on screen, or on another one, which is selected first.
 * @license GPL-3.0-only
 */

import { guardLeave } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";

/** Unsaved edits are asked about first: either move closes the page that holds
 * them. */
export function openAgentPage(page: string, nodeId?: string): void {
  const open = () => {
    const ui = useUiStore.getState();
    ui.setPendingDetailTab("agent");
    ui.setPendingAgentPanel(page);
  };
  guardLeave(() => {
    if (nodeId === undefined) open();
    else useDroneManager.getState().selectDrone(nodeId, open);
  });
}
